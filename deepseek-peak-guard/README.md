# DeepSeek peak guard

A status line under the message composer that answers three questions: is DeepSeek
API pricing at peak right now, what is held back until it is not, and how much
balance is left.

## What it shows

- **Price phase.** `Peak` or `Off-peak` with a dot, and the countdown to the next
  switch (the point of the status line, so it is the largest reading).
- **Held prompts.** How many prompts you have put in the peak queue.
- **Pause control.** Holds every new prompt until off-peak. During peak hours the
  control reads *Peak pause on*: prompts you hold then send themselves when
  off-peak starts.
- **Balance.** Your DeepSeek account balance. It turns into a red *Low balance*
  warning once it falls at or below the threshold you set.

Click any part of the line to open the panel: the peak windows and the next
switch, the held prompts with *Send now* and *Remove*, the balance with the
**Warn below** threshold, and the current list prices.

## The peak / off-peak calendar

Prices follow the official DeepSeek API pricing page: peak is **Beijing time,
Monday to Friday, 09:00-12:00 and 14:00-18:00, excluding Chinese statutory public
holidays**; every other moment — including all of Saturday, Sunday, and public
holidays — is off-peak, and off-peak costs half of peak.

The plugin does not guess the calendar from your local clock: it always converts
to Beijing time, so the reading is the same anywhere in the world.

## Holding prompts until off-peak

The plugin holds prompts; it never interrupts a turn that is already running.

- **`/peak <text>`** puts a prompt in this session's queue. It is sent when the
  queue may drain: the end of the current peak window plus the safety margin.
- **`/peak pause`** holds every new prompt, including outside peak hours, until
  `/peak resume`. During peak hours this happens automatically.
- **`/peak resume`** releases the pause and sends the queue now, in order.
- **`/peak`** prints the phase, the queue, the balance, and the current price.

The agent tool `deepseek_peak_guard` offers the same operations (`status`,
`hold`, `pause_window`, `release`, `set_threshold`).

Queued prompts survive in the Host process while the plugin is loaded. If the
balance withholds them (see below), they wait for the balance instead of the clock.

## The balance watch

The Host reads the DeepSeek account balance through the signed-in DeepSeek
account (the same wallet the Account settings show: recharge balance plus bonus).
It re-reads it every `balancePollSeconds`, shows it in the status line, and
publishes one warning each time the total crosses the **Warn below** threshold,
which is saved in this plugin row's configuration.

If the account is signed out, the line shows *Balance n/a* and the panel explains
that signing in to DeepSeek enables the watch.

Set `withholdAtZeroOrBelow: false` to keep sending queued prompts even when the
balance reaches zero (the default waits for the balance to recover so a queue
does not spend the last of an exhausted account).

## Configuration

| Field | Default | Meaning |
|---|---|---|
| `warnBelow` | `20` | Balance threshold for the warning, in the account currency. |
| `currency` | `CNY` | Wallet currency to read (`CNY` or `USD`). |
| `pauseQueue` | `true` | Hold prompts automatically during peak hours. |
| `drainMarginSeconds` | `30` | Safety margin after a peak window before the queue sends. |
| `drainStaggerSeconds` | `3` | Spacing between queued prompts as they send. |
| `balancePollSeconds` | `60` | Balance re-read interval (minimum 30). |
| `withholdAtZeroOrBelow` | `true` | Wait for the balance to recover at zero. |
| `holidays` | — | Extra all-day off-peak dates (`YYYY-MM-DD`) for a new year's calendar. |
| `holidayYears` | — | Years whose built-in holiday rows `holidays` replaces. |

## Limitations

- **The calendar is data, not an API.** The built-in holiday rows for 2026 and
  2027 are best-effort and may be wrong for a specific year; weekends and the
  daily peak windows are exact. Update a year with `holidays` + `holidayYears`,
  or wait for a plugin release that refreshes the table.
- **Holding, not intercepting.** Pressing Enter during peak still sends the
  message right away unless a pause or the peak queue holds it. Use `/peak
  pause` or `/peak <text>` during peak hours.
- **The window's edge.** A request that starts inside a peak window is billed at
  peak even if it finishes after the switch; the queue therefore sends after the
  window ends plus the margin, and never before.
- **Page open.** The status line and the warning refresh while the DeepSeek
  Harness window is open; the Host keeps the queue and the phase timer running
  either way.
