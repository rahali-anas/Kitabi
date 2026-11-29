/**
 * DeepSeek Peak Guard — Host half.
 *
 * Owns the three things the composer-dock status line shows:
 * 1. the current DeepSeek V4 peak / off-peak price phase and its countdown;
 * 2. the peak queue — prompts the user holds while the price is at peak, sent
 *    by the Host itself once off-peak opens (or on request);
 * 3. the account balance watch, its low-balance threshold, and the warning.
 *
 * Exposure:
 * - the `peakGuard` service, read by the Client dock and its panel through the
 *   plugin's JSON-RPC channel on the shared `/api` carrier;
 * - the `deepseek_peak_guard` agent tool;
 * - the `/peak` command (status, pause, resume, plus free text to hold).
 *
 * The module imports no Harness package: a bundle linked from the workspace
 * resolves only its own files, so the service base class and the user-message
 * factory are taken from the live instance through the plugin context.
 *
 * @module @local/deepseek-peak-guard
 */
import { isPeakAt, priceOf, pricingSnapshot, setHolidayCalendar } from './phase.js'

/** A Client may force at most one extra balance read per this interval. */
const CLIENT_BALANCE_THROTTLE_MS = 20_000
/** The scheduler never sleeps longer than this, so a clock or calendar edit is picked up promptly. */
const MAX_TICK_MS = 30_000
const MAX_QUEUE = 100
/** The plugin's own JSON-RPC endpoint on the Connection's authenticated `/api` channel. */
const RPC_ENDPOINT = 'peak-guard'
/** The plugin's own HTTP route on the web listener (no leading slash here). */
const ROUTE = 'plugins/deepseek-peak-guard/rpc'

const now = () => Date.now()

/** A queue entry as the Client and the tool read it. */
function entryView(entry) {
  return {
    id: entry.id,
    text: entry.text,
    createdAt: entry.createdAt,
    dueAt: entry.dueAt,
    waitingForBalance: entry.waitingForBalance,
  }
}

/** `HH:MM` Beijing clock reading of an instant. */
function beijingClock(instant) {
  const shifted = new Date(instant + 8 * 60 * 60_000)
  return `${String(shifted.getUTCHours()).padStart(2, '0')}:${String(shifted.getUTCMinutes()).padStart(2, '0')}`
}

/** A compact duration for command output. */
function humanDuration(seconds) {
  const safe = Math.max(0, Math.round(seconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`
  if (minutes > 0) return `${minutes}m`
  return `${safe}s`
}

/** A money amount with its currency symbol, e.g. `¥12.40`. */
function money(amount, currency) {
  return `${currency === 'USD' ? '$' : '\u00a5'}${Number(amount).toFixed(2)}`
}

/** Normalize the row's configuration, which is plain JSON in this profile. */
function resolveConfig(config = {}) {
  return {
    pauseQueue: config.pauseQueue !== false,
    warnBelow: Number.isFinite(config.warnBelow) ? Number(config.warnBelow) : 20,
    currency: config.currency === 'USD' ? 'USD' : 'CNY',
    drainStaggerSeconds: Number(config.drainStaggerSeconds) >= 0 ? Number(config.drainStaggerSeconds) : 3,
    drainMarginSeconds: Number(config.drainMarginSeconds) >= 0 ? Number(config.drainMarginSeconds) : 30,
    balancePollSeconds: Number(config.balancePollSeconds) >= 30 ? Number(config.balancePollSeconds) : 60,
    withholdAtZeroOrBelow: config.withholdAtZeroOrBelow !== false,
    holidays: Array.isArray(config.holidays) ? config.holidays : [],
  }
}

/**
 * Peak Guard service: price phase, peak queue, and balance watch.
 */
export class PeakGuardService {
  /**
   * @param ctx - owning plugin context.
   * @param config - the plugin row's configuration.
   */
  constructor(ctx, config = {}) {
    this.ctx = ctx
    this.name = 'peakGuard'
    this.config = resolveConfig(config)
    if (this.config.holidays.length > 0) {
      try { setHolidayCalendar(this.config.holidays) }
      catch (error) { this.warn(`deepseek-peak-guard: ignored config.holidays: ${error.message}`) }
    }

    /** @type {Array<{id: string, sessionId: string, text: string, createdAt: number, dueAt: number, waitingForBalance: boolean}>} */
    this.queue = []
    this.seq = 0
    this.paused = false
    this.balance = null
    this.lastBalanceAttempt = 0
    this.warned = false
    this.draining = false
    this.disposed = false
    this.tickTimer = undefined
    /** The phase the previous timer pass observed, to detect the peak/off-peak switch. */
    this.tickWasPeak = undefined
    this.balanceTimer = setInterval(() => {
      this.refreshBalance(false).catch((error) => { this.warn(`deepseek-peak-guard: balance poll failed: ${error?.message ?? error}`) })
    }, this.config.balancePollSeconds * 1000)
    this.balanceTimer?.unref?.()
    // The service fiber's own teardown stops both timers.
    this.ctx.effect(() => () => {
      this.disposed = true
      clearTimeout(this.tickTimer)
      clearInterval(this.balanceTimer)
    }, 'deepseek-peak-guard: timers')
    this.schedule()
    // The first read must never surface as an unhandled rejection: a Host-fatal
    // error here would take the whole Harness down during activation.
    this.refreshBalance(true).catch((error) => this.warn(`deepseek-peak-guard: initial balance read failed: ${error?.message ?? error}`))
  }

  /** Arm the next timer pass: at the phase switch, at the next due prompt, or within the tick ceiling. */
  schedule() {
    clearTimeout(this.tickTimer)
    if (this.disposed) return
    const phase = this.phase()
    const untilSwitch = phase.windowEnd - now() + 1000
    const head = this.queue[0]
    const untilDue = head === undefined ? MAX_TICK_MS : head.dueAt - now()
    const delay = Math.min(Math.max(1000, untilSwitch), Math.max(1000, untilDue), MAX_TICK_MS)
    this.tickTimer = setTimeout(() => { void this.tick() }, delay)
    this.tickTimer?.unref?.()
  }

  /** One timer pass: drain what is due, poll the balance on schedule, and re-arm. */
  async tick() {
    const wasPeak = this.phase().isPeak
    try {
      await this.drain()
      await this.refreshBalance(false)
      if (this.tickWasPeak === true && !wasPeak) this.announcePhaseEnd()
    } catch (error) {
      this.warn(`deepseek-peak-guard: timer pass failed: ${error?.message ?? error}`)
    } finally {
      this.tickWasPeak = wasPeak
      this.schedule()
    }
  }

  // ------------------------------------------------------------------ phase

  /** The current price phase snapshot. */
  phase() {
    return pricingSnapshot(now())
  }

  /** Whether new prompts are currently held. */
  get effectivePause() {
    return this.paused || (this.phase().isPeak && this.config.pauseQueue)
  }

  // ---------------------------------------------------------------- balance

  /** Total spendable balance (recharge plus bonus wallet), or null when unknown. */
  totalBalance() {
    const balance = this.balance
    if (balance === null || balance.amount === null) return null
    return balance.amount + (Number.isFinite(balance.bonus) ? balance.bonus : 0)
  }

  /**
   * Read the Platform balance unless throttled, then publish the warning transition.
   * @param force - bypass the poll interval.
   * @returns the stored balance record.
   */
  async refreshBalance(force = false) {
    if (this.disposed) return this.balance
    if (!force && now() - this.lastBalanceAttempt < this.config.balancePollSeconds * 1000) return this.balance
    this.lastBalanceAttempt = now()
    const currency = this.config.currency
    const fail = (error) => { this.balance = { amount: null, bonus: null, currency, at: now(), error } }
    const service = this.ctx.get('deepseekAccount')
    if (service === undefined) {
      fail('no-account-service')
      return this.balance
    }
    try {
      const client = { version: '1.0.0', locale: 'en', timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60 }
      const details = await service.getBalance(client)
      if (details === null) {
        const { state } = await service.getState()
        fail(state.status === 'signed-out' ? 'signed-out' : 'unavailable')
      } else if (details.status !== 'ready') {
        fail('query-failed')
      } else {
        const wallet = details.value.find(slot => slot.currency === currency) ?? details.value[0]
        const bonusWallet = (details.bonusWallets ?? []).find(slot => slot.currency === (wallet?.currency ?? currency))
        const amount = wallet === undefined ? null : Number(wallet.balance)
        this.balance = {
          amount: Number.isFinite(amount) ? amount : null,
          bonus: bonusWallet === undefined ? null : Number(bonusWallet.balance),
          currency: wallet?.currency ?? currency,
          at: now(),
          error: wallet === undefined ? 'no-wallet' : null,
        }
      }
    } catch (error) {
      fail('unreachable')
      this.warn(`deepseek-peak-guard: balance read failed: ${error?.message ?? error}`)
    }
    this.evaluateBalance()
    return this.balance
  }

  /** Publish the low-balance warning once per crossing of the threshold. */
  evaluateBalance() {
    const total = this.totalBalance()
    if (total === null) return
    if (total > this.config.warnBelow) this.warned = false
    else if (!this.warned) {
      this.warned = true
      this.publish({
        kind: 'balance-low',
        amount: total,
        currency: this.balance.currency,
        threshold: this.config.warnBelow,
        message: `Balance ${money(total, this.balance.currency)} is at or below the warning threshold ${money(this.config.warnBelow, this.balance.currency)}.`,
      })
    }
  }

  // ------------------------------------------------------------------ queue

  /** When the head of the queue may be delivered; null while the balance withholds it. */
  drainAt() {
    const phase = this.phase()
    if (phase.isPeak) return phase.windowEnd + this.config.drainMarginSeconds * 1000
    const total = this.totalBalance()
    if (this.config.withholdAtZeroOrBelow && total !== null && total <= 0) return null
    return now()
  }

  /** Re-time the queue from its current head, preserving order. */
  replan() {
    const base = this.drainAt()
    if (base === null) {
      for (const entry of this.queue) entry.waitingForBalance = true
      return
    }
    const stagger = this.config.drainStaggerSeconds * 1000
    this.queue.forEach((entry, index) => {
      entry.dueAt = base + index * stagger
      entry.waitingForBalance = false
    })
  }

  /** Hold one prompt text for a session until the queue drains. */
  enqueue(sessionId, text) {
    if (this.queue.length >= MAX_QUEUE) return { ok: false, error: 'queue-full' }
    this.seq += 1
    const entry = { id: `pq-${this.seq}`, sessionId, text, createdAt: now(), dueAt: 0, waitingForBalance: false }
    this.queue.push(entry)
    this.replan()
    this.schedule()
    return { ok: true, entry }
  }

  /** Send one entry into its session's inbox; false when the session has no live agent. */
  async deliver(entry) {
    const agent = this.ctx.get('agents')?.get(entry.sessionId)
    if (agent === undefined) return false
    const userMessage = this.ctx.get('createUserMessage')
    const message = typeof userMessage === 'function'
      ? userMessage({ content: [{ type: 'text', text: entry.text }], source: { kind: 'user' } })
      : { role: 'user', content: [{ type: 'text', text: entry.text }], source: { kind: 'user' } }
    agent.followup(message)
    return true
  }

  /** Deliver every entry whose time has come. */
  async drain() {
    if (this.draining) return
    this.draining = true
    let delivered = 0
    try {
      for (;;) {
        const entry = this.queue[0]
        if (entry === undefined || this.effectivePause || entry.dueAt > now() || this.drainAt() === null) break
        let sent = false
        try { sent = await this.deliver(entry) }
        catch (error) {
          this.warn(`deepseek-peak-guard: delivery failed: ${error?.message ?? error}`)
          break
        }
        if (!sent) break
        this.queue.shift()
        delivered += 1
      }
    } finally {
      this.draining = false
      if (delivered > 0) {
        this.replan()
        this.publish({
          kind: 'drained',
          count: delivered,
          message: `Sent ${delivered} prompt${delivered === 1 ? '' : 's'} held by Peak Guard.`,
        })
        this.schedule()
      }
    }
  }

  // ---------------------------------------------------------------- notices

  /** Report a recoverable problem without reading an undeclared `logger` service. */
  warn(message) {
    const logger = this.ctx.get('logger')
    if (typeof logger?.warn === 'function') logger.warn(message)
  }

  /** One result event for the open page; the Client shows it through the composer notices. */
  publish(event) {
    // `broadcast` is a service: reading it without declaring it throw-errors.
    const broadcast = this.ctx.get('broadcast')
    if (typeof broadcast !== 'function') return
    try { broadcast({ type: 'peak-guard/result', ...event, at: now() }) } catch (error) { this.warn(`deepseek-peak-guard: could not broadcast: ${error?.message ?? error}`) }
  }

  /** Tell the page that off-peak opened; the Client explains it in the affected sessions. */
  announcePhaseEnd() {
    this.publish({
      kind: 'phase-end',
      queued: this.queue.length,
      message: this.queue.length === 0
        ? `Off-peak pricing started at ${beijingClock(now())}.`
        : `Off-peak pricing started at ${beijingClock(now())}; the Peak Guard queue is draining now.`,
    })
  }

  // ------------------------------------------------------------- operations

  /** Pause new prompts: the queue holds until resumed. */
  pause() {
    this.paused = true
    this.replan()
    return this.status()
  }

  /**
   * Release the pause.
   * @param drainNow - time the queue for the next seconds and drain it now.
   */
  resume(drainNow = false) {
    this.paused = false
    if (drainNow) {
      const start = now() + this.config.drainStaggerSeconds * 1000
      this.queue.forEach((entry, index) => {
        entry.dueAt = start + index * this.config.drainStaggerSeconds * 1000
        entry.waitingForBalance = false
      })
      this.drain().catch((error) => this.warn(`deepseek-peak-guard: drain failed: ${error?.message ?? error}`))
    } else this.replan()
    this.schedule()
    return this.status()
  }

  /** Everything the Client, the tool, and the command render. */
  status() {
    this.replan()
    const phase = this.phase()
    const total = this.totalBalance()
    return {
      phase,
      paused: this.paused,
      effectivePause: this.effectivePause,
      autoPauseConfigured: this.config.pauseQueue,
      queue: this.queue.map(entryView),
      balance: {
        amount: this.balance?.amount ?? null,
        bonus: this.balance?.bonus ?? null,
        total,
        currency: this.balance?.currency ?? this.config.currency,
        at: this.balance?.at ?? null,
        error: this.balance?.error ?? null,
        threshold: this.config.warnBelow,
        warned: total !== null && total <= this.config.warnBelow,
      },
      settings: {
        warnBelow: this.config.warnBelow,
        pauseQueue: this.config.pauseQueue,
        withholdAtZeroOrBelow: this.config.withholdAtZeroOrBelow,
        drainStaggerSeconds: this.config.drainStaggerSeconds,
        drainMarginSeconds: this.config.drainMarginSeconds,
        balancePollSeconds: this.config.balancePollSeconds,
      },
      prices: {
        peak: priceOf('deepseek-flash', true),
        offPeak: priceOf('deepseek-flash', false),
        proPeak: priceOf('deepseek-v4-pro', true),
        proOffPeak: priceOf('deepseek-v4-pro', false),
      },
      at: now(),
    }
  }

  /** A one-screen summary for the agent tool and the `/peak` command. */
  summary() {
    const status = this.status()
    const phase = status.phase
    const balance = status.balance
    const current = phase.isPeak ? status.prices.peak : status.prices.offPeak
    const lines = [
      `Phase: ${phase.isPeak ? 'PEAK' : 'OFF-PEAK'} (${phase.beijingTime} Beijing${phase.holiday ? ', public holiday' : ''}); ${phase.isPeak ? 'off-peak' : 'peak'} in ${humanDuration(phase.secondsToSwitch)} at ${beijingClock(phase.windowEnd)}.`,
      'Peak windows: Mon\u2013Fri 09:00\u201312:00 and 14:00\u201318:00 Beijing time, excluding Chinese public holidays. Off-peak is half price.',
      `Queue: ${status.queue.length} held${status.paused ? ' (paused by you)' : status.effectivePause ? ' (peak pause on)' : ''}.`,
      ...status.queue.slice(0, 5).map((entry, index) => `  ${index + 1}. \u201c${entry.text.length > 60 ? `${entry.text.slice(0, 57)}\u2026` : entry.text}\u201d \u2192 ${entry.waitingForBalance ? 'waiting for balance' : beijingClock(entry.dueAt)}`),
      `Balance: ${balance.total === null ? `unavailable (${balance.error ?? 'unknown'})` : money(balance.total, balance.currency)}${balance.warned ? ' \u2014 BELOW THRESHOLD' : ''}; warn below ${money(balance.threshold, balance.currency)}.`,
      `Flash now: ${current.cacheMiss} CNY per 1M cache-miss input, ${current.output} CNY per 1M output.`,
    ]
    return lines.join('\n')
  }

  /**
   * Dispatch one operation for the Client channel, the tool, and the command.
   * Every result carries `ok`; a successful one also carries `status`, so the
   * Client can render the new state from any operation without a second call.
   * @param operation - operation name.
   * @param args - named arguments.
   * @returns the JSON-safe result.
   */
  async run(operation, args = {}) {
    switch (operation) {
      case 'snapshot':
        this.refreshBalance(false).catch((error) => this.warn(`deepseek-peak-guard: balance read failed: ${error?.message ?? error}`))
        return { ok: true, status: this.status() }
      case 'pause':
        return { ok: true, status: this.pause() }
      case 'resume':
        return { ok: true, status: this.resume(true) }
      case 'enqueue': {
        const text = String(args.text ?? '').trim()
        if (text.length === 0) return { ok: false, error: 'empty', status: this.status() }
        if (this.ctx.get('agents')?.get(args.sessionId) === undefined) return { ok: false, error: 'unknown-session', status: this.status() }
        const result = this.enqueue(args.sessionId, text)
        if (result.ok) this.drain().catch((error) => this.warn(`deepseek-peak-guard: drain failed: ${error?.message ?? error}`))
        return result.ok ? { ok: true, entry: entryView(result.entry), status: this.status() } : { ...result, status: this.status() }
      }
      case 'remove': {
        const index = this.queue.findIndex(entry => entry.id === args.entryId)
        if (index < 0) return { ok: false, error: 'missing', status: this.status() }
        this.queue.splice(index, 1)
        this.replan()
        this.schedule()
        return { ok: true, status: this.status() }
      }
      case 'sendNow': {
        const entry = this.queue.find(candidate => candidate.id === args.entryId)
        if (entry === undefined) return { ok: false, error: 'missing', status: this.status() }
        try {
          if (!await this.deliver(entry)) return { ok: false, error: 'unknown-session', status: this.status() }
        } catch (error) {
          return { ok: false, error: 'delivery-failed', message: String(error?.message ?? error), status: this.status() }
        }
        this.queue.splice(this.queue.indexOf(entry), 1)
        this.replan()
        this.schedule()
        return { ok: true, status: this.status() }
      }
      case 'balanceNow':
        if (now() - this.lastBalanceAttempt >= CLIENT_BALANCE_THROTTLE_MS) await this.refreshBalance(true)
        return { ok: true, status: this.status() }
      case 'setThreshold': {
        const value = Number(args.warnBelow)
        if (!Number.isFinite(value) || value < 0) return { ok: false, error: 'invalid-threshold', status: this.status() }
        try {
          const entry = this.ctx.fiber?.entry
          const editor = this.ctx.get('configEditor')
          if (entry === undefined || editor === undefined) throw new Error('configuration cannot be saved in this profile')
          await editor.edit(entry, current => ({ ...current, warnBelow: value }))
        } catch (error) {
          return { ok: false, error: 'save-failed', message: String(error?.message ?? error), status: this.status() }
        }
        this.config.warnBelow = value
        this.warned = false
        this.evaluateBalance()
        return { ok: true, status: this.status() }
      }
      case 'acknowledge':
        this.warned = true
        return { ok: true, status: this.status() }
      case 'priceTable':
        return {
          at: now(),
          isPeak: this.phase().isPeak,
          windows: this.phase().peakWindows,
          flash: { peak: priceOf('deepseek-flash', true), offPeak: priceOf('deepseek-flash', false) },
          pro: { peak: priceOf('deepseek-v4-pro', true), offPeak: priceOf('deepseek-v4-pro', false) },
        }
      default:
        throw new Error(`deepseek-peak-guard: unknown operation ${JSON.stringify(operation)}`)
    }
  }

  /** Whether an instant is billed at peak prices; other plugins can read this without the Client API. */
  isPeakAt(instant = now()) {
    return isPeakAt(instant)
  }
}

/** The operations the Client channel accepts. */
const CLIENT_OPERATIONS = new Set(['snapshot', 'pause', 'resume', 'enqueue', 'remove', 'sendNow', 'balanceNow', 'setThreshold', 'acknowledge', 'priceTable'])

/**
 * Register the peak guard service, its Client channel, the agent tool, and `/peak`.
 * @param ctx - Host plugin context.
 * @param config - the plugin row's configuration.
 */
export function apply(ctx, config = {}) {
  const service = new PeakGuardService(ctx, config)

  // The service fiber unloads, and its timers stop, with the plugin row.
  ctx.effect(() => () => { service.disposed = true; clearTimeout(service.tickTimer); clearInterval(service.balanceTimer) }, 'deepseek-peak-guard: service')

  /**
   * Run one Client request body and shape it as a Connection result.
   * @param payload - `{ operation, args }` from the page.
   * @returns the Connection result the bridge frames.
   */
  const dispatch = async (payload) => {
    const operation = payload?.operation
    if (typeof operation !== 'string' || !CLIENT_OPERATIONS.has(operation)) {
      return { ok: false, error: { code: 'peak-guard/invalid-operation', message: `unknown operation ${String(operation)}`, details: {} } }
    }
    try {
      return { ok: true, value: await service.run(operation, payload?.args ?? {}) }
    } catch (error) {
      return { ok: false, error: { code: 'peak-guard/failed', message: String(error?.message ?? error), details: {} } }
    }
  }

  // A route of the plugin's own, first: the web listener matches it before any
  // fallback or shared channel is consulted, so nothing else can answer it.
  ctx.inject(['webServer'], (scope) => {
    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      path: `/${ROUTE}`,
      resource: async (request) => {
        const json = (status, body) => new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        })
        if (request.method !== 'POST') return json(405, { ok: false, error: { code: 'peak-guard/method', message: 'use POST', details: {} } })
        let payload
        try { payload = await request.json() } catch { return json(400, { ok: false, error: { code: 'peak-guard/body', message: 'body must be JSON', details: {} } }) }
        return json(200, { type: 'server-response', rpcId: payload?.rpcId ?? 'peak-guard', result: await dispatch(payload?.payload) })
      },
    }), 'deepseek-peak-guard: route')
  })

  // The same operation on the shared `/api` carrier, for a page whose listener
  // has no route seat. Claiming an unclaimed endpoint keeps it additive.
  ctx.inject(['connection'], (scope) => {
    scope.effect(() => scope.connection.rpc.intercept(
      '/api',
      endpoint => endpoint === RPC_ENDPOINT,
      async (_endpoint, payload) => dispatch(payload),
    ), 'deepseek-peak-guard: shared channel')
  })

  ctx.inject(['tools'], (toolCtx) => {
    toolCtx.effect(() => toolCtx.tools.register({
      name: 'deepseek_peak_guard',
      description: [
        'DeepSeek V4 peak/off-peak pricing helper. Peak hours are Beijing time Monday\u2013Friday 09:00\u201312:00 and',
        '14:00\u201318:00, excluding Chinese public holidays; the off-peak price is half of the peak price.',
        'Actions: `status` (price phase, countdown to the switch, account balance, peak queue);',
        '`hold` (put the given prompt text in this session\u2019s peak queue so it sends at off-peak);',
        '`pause_window` (hold every new prompt until off-peak, even outside peak hours);',
        '`release` (release that pause and send the queue now);',
        '`set_threshold` (warn when the balance drops below an amount).',
      ].join(' '),
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['status', 'hold', 'pause_window', 'release', 'set_threshold'], description: 'Operation to perform.' },
          text: { type: 'string', description: 'Prompt text to hold, for `hold`.' },
          warnBelow: { type: 'number', description: 'Balance amount for `set_threshold`, in the account currency.' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      async execute(args, execContext) {
        await service.refreshBalance(false)
        switch (args.action) {
          case 'status':
            return { content: [{ type: 'text', text: service.summary() }] }
          case 'hold': {
            const sessionId = execContext?.agent?.session?.id
            if (sessionId === undefined) return { content: [{ type: 'text', text: 'No session to hold the prompt in.' }], isError: true }
            const result = await service.run('enqueue', { sessionId, text: String(args.text ?? '') })
            return result.ok
              ? { content: [{ type: 'text', text: `Held until ${beijingClock(result.entry.dueAt)} Beijing time.` }] }
              : { content: [{ type: 'text', text: `Could not hold it: ${result.error}` }], isError: true }
          }
          case 'pause_window':
            service.pause()
            return { content: [{ type: 'text', text: 'New prompts are held until off-peak (or until `release`).' }] }
          case 'release': {
            const status = service.resume(true)
            return { content: [{ type: 'text', text: `Released; ${status.queue.length} held prompt(s) send now.` }] }
          }
          case 'set_threshold': {
            const result = await service.run('setThreshold', { warnBelow: args.warnBelow })
            return result.ok
              ? { content: [{ type: 'text', text: `Warning threshold is now ${money(result.status.balance.threshold, result.status.balance.currency)}.` }] }
              : { content: [{ type: 'text', text: `Threshold not saved: ${result.error}` }], isError: true }
          }
          default:
            return { content: [{ type: 'text', text: `Unknown action ${String(args.action)}` }], isError: true }
        }
      },
    }), 'deepseek-peak-guard: agent tool')
  })

  ctx.inject(['commands'], (commandCtx) => {
    commandCtx.effect(() => commandCtx.commands.register({
      name: 'peak',
      description: 'DeepSeek V4 peak/off-peak price state, the peak queue, and the account balance.',
      input: { hint: 'status | pause | resume | balance <amount> | <text to hold>' },
      async handler(invocation) {
        await service.refreshBalance(false)
        const input = invocation.rawInput.trim()
        if (input === '' || input === 'status') return { kind: 'success', text: service.summary() }
        if (input === 'pause') {
          service.pause()
          return { kind: 'success', text: 'Peak Guard: new prompts are held until you send `/peak resume`.' }
        }
        if (input === 'resume') {
          const status = service.resume(true)
          return { kind: 'success', text: `Peak Guard: resumed; ${status.queue.length} held prompt(s) send now.` }
        }
        if (input.startsWith('balance ')) {
          const result = await service.run('setThreshold', { warnBelow: Number(input.slice('balance '.length).trim()) })
          return result.ok
            ? { kind: 'success', text: `Peak Guard: warning threshold is now ${money(result.status.balance.threshold, result.status.balance.currency)}.` }
            : { kind: 'error', text: `Peak Guard: threshold not saved (${result.error}).` }
        }
        const result = await service.run('enqueue', { sessionId: invocation.agent.session.id, text: input })
        return result.ok
          ? { kind: 'success', text: `Peak Guard: held ${result.status.queue.length} prompt(s); the earliest sends at ${beijingClock(result.entry.dueAt)} Beijing time.` }
          : { kind: 'error', text: `Peak Guard: could not hold the prompt (${result.error}).` }
      },
    }), 'deepseek-peak-guard: /peak command')
  })
}
