# Player Empire: architecture

How "build your own life" fits ABADDON's one-authority design. Research and reasoning are in
`docs/research/ABADDON_PLAYER_EMPIRE_RESEARCH.md`.

## 1. Principles (from the owner's rules)

- One authority decides: the shared rules (`src/conflict/rules.ts` and the modules it calls) run in the page for solo
  play, in the Node hub and in the Cloudflare Durable Object. Clients send intents with ids, never amounts earned,
  durations, ownership or outcomes.
- Every dollar moves through `econ.ts` (`pay`, `charge`, `bankAct`) and leaves a ledger line.
- In-game dollars only. Nothing is bought with real money.
- Slow-changing progress goes to Supabase (`player_progress.stats`, written by the server only). High-frequency state
  never does.
- No screen without a working system behind it.

## 2. Stage plan

| # | System | Server | Client | Status |
|---|---|---|---|---|
| 1 | **Banking app** | `econ.ts bankAct`: deposit and withdraw at a bank or ATM, bank-to-bank transfers between players; request ids, caps, no negative balances; `bankView` in the owner's view; balance and ledger saved with the account (`hub.ts bankRow`, `cleanBank`) | `ui/phone-ui.ts`: the phone (HUD button, P key), Bank, Send money, History | **Shipped** |
| 2 | Homes with interiors | Home layout per owned home in `stats.home` (furniture ids, positions on a grid, colours), validated against a catalogue and the room bounds; buying furniture through `charge` | A procedural three.js room per home (walls, floor, windows, lights), placement mode on a grid, colours | Next |
| 3 | Garage | Owned cars already in `p.garage` (V5); select one to bring to the street through the existing `use` command | Walk-around garage reusing the showroom stage and car models | Planned |
| 4 | First business (a restaurant) | `stats.biz2`: bought, staff, stock, upgrades, last-settled server time; income per server hour from stock and staff, capped offline; supply runs as jobs | Business app on the phone (takings, stock, staff, upgrades), the place in the city | Planned |
| 5 | Jobs and errands with NPCs | `econ.ts` already holds job templates, errand givers and steps (not yet wired into rules.ts); wire them in, then add business-linked jobs | Phone Jobs app; giver NPCs in the street | Planned |
| 6 | City-event director | Builds on City Pulse: schedules rushes, inspections and robberies at player businesses that either side can respond to | Pulse pill and map pins already exist | Planned |
| 7 | Reputation | `econ.ts Rep` exists (work, kind, crime); extend with business, street and civic tracks changed only by authority actions | Phone profile screen | Planned |

## 3. Banking design (shipped)

### Commands

`{ t: 'bank', k: 'deposit' | 'withdraw' | 'send', amt, to?, rid }`, whitelisted in `server/hub.ts COMMANDS`.

- `rid`: 6 to 40 characters `[A-Za-z0-9_-]`, required. The last 30 per player are kept with their answers
  (`econ.rids`); a repeat returns the stored answer with `again: true` and moves nothing. The client reuses the same
  rid for a repeat of the same request within 15 s (a double tap or a lost answer).
- `deposit` / `withdraw`: only within reach of a bank (free) or an ATM ($3 fee), at most $100,000 a move, never more
  than the cash carried or the balance (`bankCmd`, existing).
- `send`: bank to bank, from anywhere; to a human player who exists in this city (not yourself, not a bot); $1 to
  $10,000 per transfer and $25,000 a day per sender (`ECON.sendMax`, `ECON.sendDay`); the receiver is told through a
  private event.

### Atomicity

The authority is single-threaded per city. A command runs its checks and its moves in one synchronous call, so no
other command can interleave between the balance check and the subtraction. Balances are integers and are never
written below zero.

### Privacy

The owner's view carries `bank` (balance, last 25 ledger lines, today's sending room, the money point in reach); other
players' views do not. Events meant for one player (bank, rewards, progress) are now left out of everyone else's view
(`PRIVATE_EVENTS` in rules.ts), so transfer amounts are not sent to third parties.

### Persistence

- Solo: the whole world, including `p.econ`, is saved on the device (LocalLink).
- Online: the account row's `stats` now carries `bank` and `led` (last 25 lines) next to the existing fields. On a
  fresh join the hub restores them through `cleanBank` (finite, non-negative, clamped to $1e9; short strings only).
  They are not copied into `p.stats` while playing (one source of truth: `p.econ`). No schema change: `stats` is
  JSONB.

## 4. Tests

- `npm run test:citywar` section "N18: the banking app": location rules, request-id idempotency (deposit and
  transfer), overdraft refused, junk amounts refused, ATM fee, ledger on both sides, private events, self, absent
  and bot recipients refused, per-transfer and daily caps, the daily reset, no negative balances, view privacy,
  `cleanBank`.
- `npm run test:security`: the bank goes into the saved account row and comes back on another server.
- Browser (production build, PC 1280x720 and phone 844x390): open the phone, Bank away from a money point (nearest
  ATM and map pin), deposit $500 at a bank, withdraw a typed $120, send $75 to another player with the confirm tap,
  history lines; no page errors.
