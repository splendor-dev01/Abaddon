# Player Empire: research

What "build your own life" systems in open-world games do well, what goes wrong, and what that means for ABADDON. This
draws on general, widely known design patterns of the genre (owned property, businesses that earn while you are away,
in-game phones, player-to-player money). It copies no game's names, art, layouts or numbers.

## 1. What players come back for

| Pattern | Why it works | Risk | ABADDON decision |
|---|---|---|---|
| A place that is yours | Ownership is a reason to return: a home to rest in, a garage of cars you earned | Empty rooms feel like a menu, not a place | Homes already give rest, loadout and lie-low (N6). Next: interiors with furniture the player places, saved by the server. |
| A business that earns | Money while you are away makes the return feel rewarded | Idle income turns into a chore ("go collect"), or an exploit when the client reports time away | Income computed only from server timestamps, capped (the existing shop safes already do this: `solo.ts safeOf`, 6 h cap). Collect by visiting, never forced. |
| A phone | One familiar place for money, property and messages; fast on a touch screen | Fake screens that show numbers nothing backs | Every phone screen reads the authority's own view; an app ships only when its system works. |
| Player-to-player money | Friends help each other; crews pool money | Money laundering between alt accounts, duplication through retries, scams | Bank-to-bank only, request ids (a retry cannot pay twice), per-transfer and daily caps, a confirm tap, a ledger line on both sides. |
| Visible progress | A next goal always in sight | Grind walls | The N16 ladder and short plays already give this; empire systems feed money into it, not new walls. |

## 2. Failure modes to avoid

1. **Trusting the client with time or money.** Offline income from a client-sent duration, or a client-reported sale,
   is the classic exploit. Rule: the server keeps the timestamps and computes everything.
2. **Double spends on retries.** A mobile connection drops after a transfer was applied but before the answer
   arrives; the client retries. Without idempotency the money moves twice. Rule: every money request carries a request
   id; the authority remembers recent ids and answers a repeat with the first answer.
3. **Negative balances.** Any path that subtracts without a check eventually produces debt the game never designed.
   Rule: every subtraction is preceded by a balance check in the same synchronous step.
4. **Hidden money.** Rewards paid into an account the player cannot see feel like nothing happened. (Found in this
   codebase: speed cameras, landmarks, ranks and N16 star rewards were paid into a bank the player could not see and
   that was not saved to the account. Fixed by the banking app below.)
5. **Chores.** Businesses that punish absence (stock rots, staff quit) push players away. Rule: absence costs nothing;
   presence pays a bonus.

## 3. Mobile considerations

- One-thumb reach: phone panel on the right, large buttons (44 px or more), amount chips so typing is optional.
- Landscape phones are short (390 px): the panel pins to the top and scrolls; side cards hide while it is open.
- Numeric keyboard for amounts (`inputmode="numeric"`).
- Two-step confirm for anything that cannot be undone (sending money to another player).

## 4. What ships first, and why

The bank is the foundation: every later system (homes, garage, businesses, jobs) earns and spends through it. So the
order is bank, then homes with interiors, then the garage, then one business end to end, then jobs, the city-event
director and reputation. See `docs/architecture/ABADDON_PLAYER_EMPIRE_ARCHITECTURE.md`.

## 5. Open question for the owner

The Player Empire brief arrived cut off partway through Part 7 ("Use NPC interactions..."). Parts 7 onward (NPC
interactions and anything after) need the rest of the text before they are designed.
