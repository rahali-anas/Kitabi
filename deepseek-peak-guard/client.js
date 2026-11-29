/**
 * DeepSeek Peak Guard — Client half.
 *
 * Registers one `conversation.composer.dock` entry: a status line under the
 * composer showing the DeepSeek V4 price phase, the countdown to the next
 * switch, the prompts held by the peak pause, the pause control, and the
 * account balance (which turns into a warning below the user's threshold).
 * Its panel lists the held prompts and edits the warning threshold.
 *
 * Business state lives in the Host half, in the plugin's Remote namespace
 * `peakGuard`. This module calls that namespace over the Connection's shared
 * `/api` carrier, which is the same route a generated Remote call uses, and it
 * imports nothing beyond the module table the page already loads (`react`).
 */
window.__ModuleLoader__.load({
  id: '@local/deepseek-peak-guard',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    // ------------------------------------------------------------------ copy
    const en = {
      peak: 'Peak',
      offPeak: 'Off-peak',
      toOffPeak: 'to off-peak in {time}',
      toPeak: 'to peak in {time}',
      heldNone: 'Nothing held',
      held: '{count} held',
      heldTitle: 'Held for off-peak',
      pause: 'Pause sends',
      resume: 'Resume',
      pausedByUser: 'Sends paused',
      autoPaused: 'Peak pause on',
      balance: 'Balance',
      balanceUnknown: 'Balance n/a',
      signIn: 'Sign in to DeepSeek to watch your balance.',
      low: 'Low balance',
      lowTitle: 'Below your warning threshold of {threshold}',
      acknowledge: 'Dismiss',
      windows: 'Peak windows: Beijing time, Mon\u2013Fri except Chinese public holidays, 09:00\u201312:00 and 14:00\u201318:00. Off-peak is half price.',
      drainsAt: 'Sends at {time}',
      waitsBalance: 'Waiting for the balance',
      emptyQueue: 'Prompts held during peak hours send themselves when off-peak starts.',
      threshold: 'Warn below',
      save: 'Save',
      saved: 'Saved',
      invalid: 'Enter a number',
      saveFailed: 'Not saved: {reason}',
      refresh: 'Refresh',
      remove: 'Remove',
      sendNow: 'Send now',
      prices: 'Price per million tokens',
      flash: 'V4-Flash',
      pro: 'V4-Pro',
      hit: 'Cache hit',
      miss: 'Cache miss',
      out: 'Output',
      peakCol: 'Peak',
      offPeakCol: 'Off-peak',
      close: 'Close',
      unavailable: 'Peak Guard is unavailable',
      loading: 'Loading\u2026',
    }
    const zh = {
      peak: '\u5cf0\u65f6',
      offPeak: '\u95f2\u65f6',
      toOffPeak: '{time}\u540e\u8f6c\u4e3a\u95f2\u65f6',
      toPeak: '{time}\u540e\u8f6c\u4e3a\u5cf0\u65f6',
      heldNone: '\u65e0\u6302\u8d77',
      held: '\u5df2\u6302\u8d77 {count} \u6761',
      heldTitle: '\u7b49\u5f85\u95f2\u65f6\u53d1\u9001',
      pause: '\u6682\u505c\u53d1\u9001',
      resume: '\u6062\u590d\u53d1\u9001',
      pausedByUser: '\u5df2\u6682\u505c',
      autoPaused: '\u5cf0\u65f6\u6682\u505c\u4e2d',
      balance: '\u4f59\u989d',
      balanceUnknown: '\u4f59\u989d\u4e0d\u53ef\u7528',
      signIn: '\u767b\u5f55 DeepSeek \u540e\u5373\u53ef\u76d1\u63a7\u4f59\u989d\u3002',
      low: '\u4f59\u989d\u4e0d\u8db3',
      lowTitle: '\u4f4e\u4e8e\u8b66\u544a\u7ebf {threshold}',
      acknowledge: '\u77e5\u9053\u4e86',
      windows: '\u5cf0\u65f6\u6bb5\uff1a\u5317\u4eac\u65f6\u95f4\uff0c\u5468\u4e00\u81f3\u5468\u4e94\uff08\u4e0d\u542b\u6cd5\u5b9a\u8282\u5047\u65e5\uff09 09:00\u201312:00\u300114:00\u201318:00\u3002\u95f2\u65f6\u4e3a\u5cf0\u65f6\u7684\u4e00\u534a\u3002',
      drainsAt: '{time} \u53d1\u9001',
      waitsBalance: '\u7b49\u5f85\u4f59\u989d\u6062\u590d',
      emptyQueue: '\u5cf0\u65f6\u671f\u95f4\u6302\u8d77\u7684\u6d88\u606f\u4f1a\u5728\u95f2\u65f6\u5f00\u59cb\u540e\u81ea\u52a8\u53d1\u9001\u3002',
      threshold: '\u4f59\u989d\u8b66\u544a\u7ebf',
      save: '\u4fdd\u5b58',
      saved: '\u5df2\u4fdd\u5b58',
      invalid: '\u8bf7\u8f93\u5165\u6570\u5b57',
      saveFailed: '\u672a\u4fdd\u5b58\uff1a{reason}',
      refresh: '\u5237\u65b0',
      remove: '\u79fb\u9664',
      sendNow: '\u7acb\u5373\u53d1\u9001',
      prices: '\u6bcf\u767e\u4e07 tokens \u4ef7\u683c',
      flash: 'V4-Flash',
      pro: 'V4-Pro',
      hit: '\u7f13\u5b58\u547d\u4e2d',
      miss: '\u7f13\u5b58\u672a\u547d\u4e2d',
      out: '\u8f93\u51fa',
      peakCol: '\u5cf0\u65f6',
      offPeakCol: '\u95f2\u65f6',
      close: '\u5173\u95ed',
      unavailable: 'Peak Guard \u4e0d\u53ef\u7528',
      loading: '\u52a0\u8f7d\u4e2d\u2026',
    }

    // --------------------------------------------------------------- styles
    const css = `
.dpg-root {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
  position: relative;
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary);
}
.dpg-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  min-width: 0;
  padding: 1px 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: inherit;
  white-space: nowrap;
  cursor: pointer;
}
.dpg-chip svg { width: 14px; height: 14px; flex: none; }
.dpg-chip:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
.dpg-chip:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dpg-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.dpg-sep { color: var(--dsw-alias-separator-primary); }
.dpg-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--dsw-alias-state-idle-primary); }
.dpg-dot[data-phase='peak'] { background: var(--dsw-alias-state-warn-primary); }
.dpg-dot[data-phase='off-peak'] { background: var(--dsw-alias-state-success-primary); }
.dpg-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  min-height: 20px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  line-height: inherit;
  cursor: pointer;
}
.dpg-toggle[data-on='true'] { border-color: var(--dsw-alias-state-warn-primary); color: var(--dsw-alias-state-warn-primary); }
.dpg-toggle[data-auto='true']:not([data-on='true']) { border-style: dashed; color: var(--dsw-alias-state-warn-primary); }
.dpg-toggle:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dpg-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dpg-alert {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  padding: 1px 8px;
  border-radius: var(--dsw-radius-sm);
  border: 1px solid var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-state-error-primary);
  background: transparent;
  font: inherit;
  cursor: pointer;
}
.dpg-panel {
  position: absolute;
  z-index: 40;
  bottom: calc(100% + 8px);
  right: 0;
  width: min(380px, calc(100vw - 32px));
  box-sizing: border-box;
  padding: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 8px 24px rgb(0 0 0 / 18%);
  white-space: normal;
  text-align: left;
  font-size: 13px;
  line-height: 20px;
}
.dpg-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.dpg-head h3 { margin: 0; font-size: 13px; font-weight: 600; }
.dpg-section { padding: 8px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.dpg-section:first-of-type { border-top: none; padding-top: 8px; }
.dpg-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.dpg-row + .dpg-row { margin-top: 4px; }
.dpg-small { font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
.dpg-strong { font-weight: 600; }
.dpg-list { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; max-height: 220px; overflow: auto; }
.dpg-item { display: flex; flex-direction: column; gap: 4px; padding: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); }
.dpg-text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
.dpg-actions { display: inline-flex; gap: 6px; }
.dpg-mini {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  padding: 2px 8px;
  cursor: pointer;
}
.dpg-mini:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dpg-mini:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dpg-mini:disabled, .dpg-toggle:disabled, .dpg-chip:disabled { opacity: 0.55; cursor: default; }
.dpg-input {
  box-sizing: border-box;
  width: 96px;
  padding: 2px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
}
.dpg-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dpg-grid { display: grid; grid-template-columns: 1fr auto auto; gap: 2px 14px; margin-top: 4px; }
.dpg-grid > span:nth-child(3n+2), .dpg-grid > span:nth-child(3n) { text-align: right; }
.dpg-grid > span[data-active='true'] { color: var(--dsw-alias-label-primary); font-weight: 600; }
.dpg-error { color: var(--dsw-alias-state-error-primary); }
.dpg-warn { color: var(--dsw-alias-state-warn-primary); }
@media (max-width: 560px) { .dpg-countdown { display: none; } }
`

    // --------------------------------------------------------------- helpers
    /** Translate one key with `{name}` placeholders. */
    function translate(dictionary, key, values) {
      const template = dictionary[key] ?? en[key] ?? key
      if (values === undefined) return template
      return template.replace(/\{(\w+)\}/g, (whole, name) => (values[name] === undefined ? whole : String(values[name])))
    }

    /** A compact countdown: `3h 04m`, `12m`, `40s`. */
    function formatCountdown(seconds) {
      const safe = Math.max(0, Math.round(seconds))
      const hours = Math.floor(safe / 3600)
      const minutes = Math.floor((safe % 3600) / 60)
      if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`
      if (minutes > 0) return `${minutes}m`
      return `${safe}s`
    }

    /** The Beijing wall clock reading of an instant. */
    function beijingClock(instant) {
      const shifted = new Date(instant + 8 * 60 * 60_000)
      return `${String(shifted.getUTCHours()).padStart(2, '0')}:${String(shifted.getUTCMinutes()).padStart(2, '0')}`
    }

    /** A balance amount with its currency symbol. */
    function formatMoney(amount, currency) {
      return `${currency === 'USD' ? '$' : '\u00a5'}${amount.toFixed(2)}`
    }

    /** A stable per-page correlation id for one Remote call. */
    function rpcId() {
      if (globalThis.crypto?.randomUUID !== undefined) return globalThis.crypto.randomUUID()
      return `dpg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
    }

    /** The RPC endpoint name the Host claims on its shared channel. */
    const RPC_ENDPOINT = 'peak-guard'
    /** Carriers tried in order: the plugin's own route, then the shared channel. */
    const CARRIERS = ['plugins/deepseek-peak-guard/rpc', 'api/peak-guard']

    /**
     * Call one Peak Guard Host operation.
     *
     * Two carriers reach the same Host operation, and the first that answers
     * with JSON wins: the plugin's own route on the web listener, then the
     * Connection's shared `/api/<endpoint>` RPC channel. Paths resolve against
     * the page root, so a deep link or trailing slash still reaches the Host,
     * and the browser cookie authenticates the request.
     * @param operation - operation name (`snapshot`, `pause`, `enqueue`, ...).
     * @param args - named arguments.
     * @returns the Host's `server-response`, or a failure result.
     */
    async function callRemote(operation, args = {}) {
      const id = rpcId()
      const request = { type: 'client-request', rpcId: id, method: RPC_ENDPOINT, payload: { operation, args } }
      const failure = (code, message) => ({ ok: false, error: { code, message, details: {} } })
      let lastError = 'no carrier answered'
      for (const path of CARRIERS) {
        let response
        try {
          response = await globalThis.fetch(new URL(path, document.baseURI).href, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(request),
            credentials: 'same-origin',
          })
        } catch (error) {
          lastError = `network: ${String(error?.message ?? error)}`
          continue
        }
        if (response.status === 404) {
          // This carrier does not exist on this listener; try the next one.
          lastError = `HTTP 404 on /${path}`
          continue
        }
        if (!response.ok) return failure('transport', `HTTP ${response.status} on /${path}`)
        try {
          return await response.json()
        } catch (error) {
          lastError = `malformed JSON from /${path}`
        }
      }
      return failure('transport', lastError)
    }

    // ------------------------------------------------------------- rendering
    function ClockIcon() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true },
        h('circle', { cx: 8, cy: 8, r: 6.2, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', { d: 'M8 4.6V8l2.4 1.6', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))
    }

    function QueueIcon() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true },
        h('rect', { x: 2, y: 3.2, width: 12, height: 2, rx: 1, fill: 'currentColor' }),
        h('rect', { x: 2, y: 7, width: 12, height: 2, rx: 1, fill: 'currentColor', opacity: 0.65 }),
        h('rect', { x: 2, y: 10.8, width: 8, height: 2, rx: 1, fill: 'currentColor', opacity: 0.4 }))
    }

    function WalletIcon() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true },
        h('rect', { x: 1.8, y: 3.6, width: 12.4, height: 9, rx: 2, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 }),
        h('circle', { cx: 11, cy: 8.1, r: 1.2, fill: 'currentColor' }))
    }

    function WarnIcon() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true },
        h('path', { d: 'M8 2.4 1.8 13.2h12.4L8 2.4Z', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round' }),
        h('path', { d: 'M8 6.4v3', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
        h('circle', { cx: 8, cy: 11.2, r: 0.8, fill: 'currentColor' }))
    }

    /**
     * Follow a transport envelope to the operation result behind it.
     * The Host answers one of two shapes: the operation result itself
     * (`{ ok, status }`) or Connection's envelope around it
     * (`{ ok: true, value: <operation result> }`).
     * @param response - the decoded HTTP response body.
     * @returns `{ status }` on success, or `{ error }` with a readable reason.
     */
    function readResult(response) {
      // A Connection response is wrapped in its own `server-response` envelope;
      // one that has been unwrapped already IS the operation result.
      const transport = response?.type === 'server-response' ? response.result : response
      const ok = transport?.ok === true
      // The status rides under `value` (Connection envelope), under `status`
      // (the operation result), or as the result value itself.
      const candidates = [transport?.value, transport?.status, transport?.value?.status, ok ? transport : undefined]
      for (const candidate of candidates) {
        if (candidate !== undefined && typeof candidate === 'object' && candidate.phase !== undefined && candidate.balance !== undefined) {
          return { status: candidate }
        }
      }
      if (!ok) {
        const reason = transport?.error?.message ?? transport?.error?.code ?? 'host unavailable'
        return { error: String(reason) }
      }
      const rejected = transport?.value?.ok === false ? String(transport.value.error ?? 'rejected') : 'host returned no status'
      return { error: rejected }
    }

    /**
     * The dock entry. Receives the dock's standard Session props plus the
     * notice feed; the status itself comes from the Host.
     * @param props - `inputActions` is the composer notice channel, `notices`
     * the Host-published one-shot events.
     */
    function PeakGuardBar({ inputActions, notices }) {
      const t = useMemoTranslate()
      const [status, setStatus] = useState(null)
      const [failed, setFailed] = useState(null)
      const [open, setOpen] = useState(false)
      const [busy, setBusy] = useState(false)
      const [, setNowTick] = useState(0)
      const [draft, setDraft] = useState('')
      const [feedback, setFeedback] = useState(null)
      const rootRef = useRef(null)
      const panelRef = useRef(null)

      const applyResult = useCallback((response) => {
        const parsed = readResult(response)
        if (parsed.status !== undefined) {
          setStatus(parsed.status)
          setFailed(null)
        } else {
          setFailed(parsed.error)
        }
        return parsed
      }, [])

      // The Host publishes one-shot events (off-peak started, queue drained,
      // low balance); show them in the composer notice channel.
      useEffect(() => {
        if (notices === undefined) return undefined
        const report = (notice) => {
          try { inputActions?.notify?.(notice.level, notice.text) } catch { /* the notice is best effort */ }
        }
        const unsubscribe = notices.subscribe(() => notices.drain(report))
        notices.drain(report)
        return unsubscribe
      }, [notices, inputActions])

      const refresh = useCallback(async () => {
        applyResult(await callRemote('snapshot'))
      }, [applyResult])

      // Poll the Host; the countdown itself re-renders every second locally.
      useEffect(() => {
        let cancelled = false
        const load = async () => {
          const result = await callRemote('snapshot')
          if (!cancelled) applyResult(result)
        }
        void load()
        const timer = setInterval(() => { void load() }, 10_000)
        return () => { cancelled = true; clearInterval(timer) }
      }, [applyResult])

      useEffect(() => {
        const timer = setInterval(() => { setNowTick(value => value + 1) }, 1000)
        return () => { clearInterval(timer) }
      }, [])

      // Keep the threshold draft in step with the Host value. The first render
      // has no status yet, so every level of this read is optional.
      const hostThreshold = status?.settings?.warnBelow
      useEffect(() => {
        if (hostThreshold !== undefined && feedback === null) setDraft(String(hostThreshold))
      }, [hostThreshold, feedback])

      // Escape and outside presses close the panel, like the host's popovers.
      useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        const onPointer = (event) => {
          const target = event.target
          if (rootRef.current?.contains(target) === true) return
          if (panelRef.current?.contains(target) === true) return
          setOpen(false)
        }
        document.addEventListener('keydown', onKey)
        document.addEventListener('pointerdown', onPointer, true)
        return () => {
          document.removeEventListener('keydown', onKey)
          document.removeEventListener('pointerdown', onPointer, true)
        }
      }, [open])

      const run = useCallback(async (operation) => {
        setBusy(true)
        try { applyResult(await operation()) } finally { setBusy(false) }
      }, [applyResult])

      // A missing Session, a Host that has not answered yet, or a failure all
      // render nothing (or the failure line); only a complete status renders.
      if (status === null) {
        // A failing Host stays visible rather than silent, and its reason is in
        // the tooltip so a broken channel can be diagnosed without a console.
        return failed === null
          ? null
          : h('span', { className: 'dpg-root dpg-error', role: 'status', title: failed }, `${t('unavailable')} (${failed})`)
      }
      if (status?.phase?.windowEnd === undefined || status?.balance === undefined || !Array.isArray(status?.queue)) {
        return failed === null ? null : h('span', { className: 'dpg-root dpg-error', role: 'status', title: failed }, t('unavailable'))
      }

      const phase = status.phase
      const balance = status.balance
      const heldCount = status.queue.length
      const seconds = Math.max(0, Math.round((phase.windowEnd - Date.now()) / 1000))
      const countdown = formatCountdown(seconds)

      const saveThreshold = () => {
        const value = Number(draft)
        if (draft.trim() === '' || !Number.isFinite(value) || value < 0) {
          setFeedback({ error: true, text: t('invalid') })
          return
        }
        void run(async () => {
          const response = await callRemote('setThreshold', { warnBelow: value })
          const parsed = readResult(response)
          if (parsed.status !== undefined) setFeedback({ error: false, text: t('saved') })
          else setFeedback({ error: true, text: t('saveFailed', { reason: parsed.error }) })
          return response
        })
      }

      const priceRow = (label, row) => h(React.Fragment, { key: label },
        h('span', null, label),
        h('span', { 'data-active': phase.isPeak ? undefined : 'true' }, row.offPeak),
        h('span', { 'data-active': phase.isPeak ? 'true' : undefined }, row.peak))

      const phaseButton = h('button', {
        type: 'button',
        className: 'dpg-chip',
        title: t('windows'),
        'aria-expanded': open,
        'aria-haspopup': 'dialog',
        onClick: () => { setOpen(value => !value) },
      },
      h('span', { className: 'dpg-dot', 'data-phase': phase.phase, 'aria-hidden': true }),
      h('span', { className: 'dpg-label' }, phase.isPeak ? t('peak') : t('offPeak')),
      h('span', { className: 'dpg-countdown' },
        h('span', { className: 'dpg-sep', 'aria-hidden': true }, ' \u00b7 '),
        phase.isPeak ? t('toOffPeak', { time: countdown }) : t('toPeak', { time: countdown })))

      const queueButton = h('button', {
        type: 'button',
        className: 'dpg-chip',
        title: t('heldTitle'),
        onClick: () => { setOpen(true) },
      },
      h(QueueIcon),
      h('span', { className: 'dpg-label' }, heldCount === 0 ? t('heldNone') : t('held', { count: heldCount })))

      const pauseButton = h('button', {
        type: 'button',
        className: 'dpg-toggle',
        'data-on': status.paused ? 'true' : undefined,
        'data-auto': status.effectivePause && !status.paused ? 'true' : undefined,
        'aria-pressed': status.paused,
        disabled: busy,
        title: status.paused ? t('resume') : t('pause'),
        onClick: () => {
          void run(() => callRemote(status.paused ? 'resume' : 'pause'))
        },
      },
      status.paused ? t('pausedByUser') : status.effectivePause ? t('autoPaused') : t('pause'))

      const balanceButton = balance.warned
        ? h('button', {
          type: 'button',
          className: 'dpg-alert',
          title: balance.error === 'signed-out' ? t('signIn') : t('lowTitle', { threshold: formatMoney(balance.threshold, balance.currency) }),
          onClick: () => { setOpen(true) },
        },
        h(WarnIcon),
        h('span', { className: 'dpg-label' },
          `${t('low')} \u00b7 ${balance.total === null ? t('balanceUnknown') : formatMoney(balance.total, balance.currency)}`))
        : h('button', {
          type: 'button',
          className: 'dpg-chip',
          title: balance.error === 'signed-out' ? t('signIn') : `${t('balance')}${balance.currency === 'USD' ? ' (USD)' : ' (CNY)'}`,
          onClick: () => { setOpen(true) },
        },
        h(WalletIcon),
        h('span', { className: 'dpg-label' },
          balance.total === null ? t('balanceUnknown') : formatMoney(balance.total, balance.currency)))

      const panel = open && h('div', {
        ref: panelRef,
        className: 'dpg-panel',
        role: 'dialog',
        'aria-label': 'DeepSeek Peak Guard',
      },
      h('div', { className: 'dpg-head' },
        h('h3', null, `${phase.isPeak ? t('peak') : t('offPeak')} \u00b7 ${beijingClock(phase.windowEnd)}`),
        h('button', { type: 'button', className: 'dpg-mini', onClick: () => { setOpen(false) } }, t('close'))),
      h('div', { className: 'dpg-section' },
        h('div', { className: 'dpg-small' }, t('windows')),
        h('div', { className: 'dpg-small', style: { marginTop: 2 } },
          `${phase.isPeak ? t('toOffPeak', { time: countdown }) : t('toPeak', { time: countdown })} \u00b7 ${beijingClock(phase.windowEnd)}`)),
      h('div', { className: 'dpg-section' },
        h('div', { className: 'dpg-row' },
          h('span', { className: 'dpg-strong' }, t('heldTitle')),
          h('button', {
            type: 'button',
            className: 'dpg-mini',
            disabled: busy,
            onClick: () => { void run(() => callRemote(status.paused ? 'resume' : 'pause')) },
          }, status.paused ? t('resume') : t('pause'))),
        heldCount === 0
          ? h('div', { className: 'dpg-small', style: { marginTop: 4 } }, t('emptyQueue'))
          : h('ul', { className: 'dpg-list' }, status.queue.map(entry => h('li', { key: entry.id, className: 'dpg-item' },
            h('span', { className: 'dpg-text' }, entry.text),
            h('div', { className: 'dpg-row' },
              h('span', { className: 'dpg-small' },
                entry.waitingForBalance ? t('waitsBalance') : t('drainsAt', { time: beijingClock(entry.dueAt) })),
              h('span', { className: 'dpg-actions' },
                h('button', {
                  type: 'button', className: 'dpg-mini', disabled: busy,
                  onClick: () => { void run(() => callRemote('sendNow', { entryId: entry.id })) },
                }, t('sendNow')),
                h('button', {
                  type: 'button', className: 'dpg-mini', disabled: busy,
                  onClick: () => { void run(() => callRemote('remove', { entryId: entry.id })) },
                }, t('remove')))))))),
      h('div', { className: 'dpg-section' },
        h('div', { className: 'dpg-row' },
          h('span', { className: 'dpg-strong' }, t('balance')),
          h('span', { className: balance.warned ? 'dpg-error dpg-strong' : undefined },
            balance.total === null ? t('balanceUnknown') : formatMoney(balance.total, balance.currency))),
        balance.bonus !== null && balance.bonus !== undefined && h('div', { className: 'dpg-small' },
          `${formatMoney(balance.amount ?? 0, balance.currency)} + ${formatMoney(balance.bonus, balance.currency)}`),
        balance.error === 'signed-out' && h('div', { className: 'dpg-small' }, t('signIn')),
        balance.error === 'unreachable' && h('div', { className: 'dpg-small dpg-error' }, t('balanceUnknown')),
        h('div', { className: 'dpg-row', style: { marginTop: 8 } },
          h('label', { className: 'dpg-small', htmlFor: 'dpg-threshold' }, t('threshold')),
          h('input', {
            id: 'dpg-threshold',
            className: 'dpg-input',
            inputMode: 'decimal',
            value: draft,
            onChange: (event) => { setDraft(event.target.value); setFeedback(null) },
            onKeyDown: (event) => { if (event.key === 'Enter') saveThreshold() },
          })),
        h('div', { className: 'dpg-row', style: { marginTop: 8 } },
          h('span', { className: feedback?.error === true ? 'dpg-small dpg-error' : 'dpg-small' }, feedback?.text ?? ''),
          h('span', { className: 'dpg-actions' },
            h('button', {
              type: 'button', className: 'dpg-mini', disabled: busy,
              onClick: () => { void run(() => callRemote('balanceNow')) },
            }, t('refresh')),
            h('button', { type: 'button', className: 'dpg-mini', disabled: busy, onClick: saveThreshold }, t('save'))))),
      balance.warned && h('div', { className: 'dpg-section' },
        h('div', { className: 'dpg-row' },
          h('span', { className: 'dpg-small dpg-error' }, t('lowTitle', { threshold: formatMoney(balance.threshold, balance.currency) })),
          h('button', {
            type: 'button', className: 'dpg-mini', disabled: busy,
            onClick: () => { void run(() => callRemote('acknowledge')) },
          }, t('acknowledge')))),
      h('div', { className: 'dpg-section' },
        h('div', { className: 'dpg-row dpg-small' },
          h('span', null, t('prices')),
          h('span', null, t('offPeakCol')),
          h('span', null, t('peakCol'))),
        h('div', { className: 'dpg-grid dpg-small' },
          priceRow(`${t('flash')} \u00b7 ${t('miss')}`, { offPeak: status.prices.offPeak.cacheMiss, peak: status.prices.peak.cacheMiss }),
          priceRow(`${t('flash')} \u00b7 ${t('out')}`, { offPeak: status.prices.offPeak.output, peak: status.prices.peak.output }),
          priceRow(`${t('pro')} \u00b7 ${t('miss')}`, { offPeak: status.prices.proOffPeak.cacheMiss, peak: status.prices.proPeak.cacheMiss }),
          priceRow(`${t('pro')} \u00b7 ${t('out')}`, { offPeak: status.prices.proOffPeak.output, peak: status.prices.proPeak.output }))))

      void refresh
      return h('div', { ref: rootRef, className: 'dpg-root', 'data-peak-guard': '' },
        phaseButton,
        h('span', { className: 'dpg-sep', 'aria-hidden': true }, '\u00b7'),
        queueButton,
        h('span', { className: 'dpg-sep', 'aria-hidden': true }, '\u00b7'),
        pauseButton,
        h('span', { className: 'dpg-sep', 'aria-hidden': true }, '\u00b7'),
        balanceButton,
        panel)
    }

    /** The translate seat: the registered dictionary for the active language, or English. */
    let activeDictionary = en
    function useMemoTranslate() {
      return useCallback((key, values) => translate(activeDictionary, key, values), [])
    }

    /**
     * One-shot notices the Host publishes (off-peak started, queue drained, low
     * balance). The dock entry drains this list into the composer notices; the
     * Host's snapshot remains the source of truth for the warning itself.
     */
    function createNoticeFeed() {
      let pending = []
      const listeners = new Set()
      return {
        /** Hand every queued notice to `report` once, and keep listeners watching. */
        drain(report) {
          const batch = pending
          pending = []
          for (const notice of batch) report(notice)
        },
        push(event) {
          const text = String(event?.message ?? '').trim()
          if (text.length === 0) return
          pending.push({ level: event.kind === 'balance-low' ? 'error' : 'info', text })
          for (const listener of listeners) {
            try { listener() } catch { /* one crashed listener must not stop the others */ }
          }
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }
    const hostNotices = createNoticeFeed()

    return {
      inject: ['slots'],
      apply(ctx) {
        const localeService = ctx.get('locale')
        const readLocale = () => {
          const active = localeService?.getSnapshot?.()?.active
          activeDictionary = /^zh/i.test(active ?? '') ? zh : en
        }
        if (localeService !== undefined && typeof localeService.register === 'function') {
          try { ctx.effect(() => localeService.register('deepseekPeakGuard', { zh, en }), 'deepseek-peak-guard: dictionaries') }
          catch { /* the built-in dictionaries still render */ }
          readLocale()
          if (typeof localeService.subscribe === 'function') {
            try { ctx.effect(() => localeService.subscribe(readLocale), 'deepseek-peak-guard: locale') }
            catch { /* the page keeps its current dictionary */ }
          }
        }

        // Package-owned stylesheet, removed with the plugin run.
        if (typeof styles !== 'undefined' && typeof styles.insert === 'function') {
          ctx.effect(() => styles.insert(css), 'deepseek-peak-guard: styles')
        }

        // Host-pushed results ride a forwarded event only in an assembly that
        // selects it; the dock polls the snapshot, so the warning and the
        // queue state stay correct either way.
        const remote = ctx.get('remote')
        if (remote !== undefined && typeof remote.$on === 'function') {
          try {
            ctx.effect(() => remote.$on('peak-guard/result', event => hostNotices.push(event)), 'deepseek-peak-guard: result event')
          } catch { /* this assembly does not forward the plugin event */ }
        }

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'deepseek-peak-guard',
          order: 2,
          inject: () => ({ notices: hostNotices }),
        }, PeakGuardBar))
      },
    }
  },
})
