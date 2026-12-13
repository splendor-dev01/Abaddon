# ABADDON Global Conflict: research

Status: written December 2026 for the Global Conflict MVP (one district, persistent faction war).
This document keeps **verified findings** (what a source actually says) apart from **recommendations** (what we
decided to do in ABADDON). Anything not checked against a source is marked *unverified*.

## 1. What we looked at and how

Published reporting and official posts were read in this session for Helldivers 2, PlanetSide 2, Sea of Thieves,
GTA Online, Foxhole, Roblox, Destiny 2 and Cloudflare Durable Objects. Fortnite, Battlefield and Red Dead Online were
on the list. No sources were read for them in this pass, so the notes on them in §3 are general design knowledge and
are marked *unverified*. No game was played for this document, and no claims are made about any game's internal
numbers.

## 2. Verified findings

| Game | Finding | Source (publication, topic) |
|---|---|---|
| Helldivers 2 | A community-wide war runs through "Major Orders": shared objectives over campaigns that usually last one to three weeks. Players feel part of one war. | PC Gamer, GamesRadar+, Helldivers wiki (helldivers.wiki.gg): Galactic War / Major Orders coverage |
| Helldivers 2 | A common criticism: individual contribution is slow or invisible. Players cannot see what their mission changed, and some orders seem decided by the developers regardless of the result. | PC Gamer, VideoGamer and ComicBook coverage of Major Order outcomes |
| Helldivers 2 | Planet liberation depends on the share of players attacking, so splitting players over many targets makes progress stall (the "participation" problem). | Helldivers wiki; GamesRadar+ |
| PlanetSide 2 | Continent locks used to end abruptly and confused players. A 2017 update ("Meltdown" alerts) restructured how a continent is won so that the ending is announced and contested. | planetside2.com developer letters; Massively OP |
| PlanetSide 2 | Faction population imbalance has never been fully solved. Tools include bonuses for the underpopulated faction, a storm mechanic targeting a faction with ≥60% of the attacking population, and the NSO faction being auto-assigned to the side with the fewest players. | planetside2.com developer letters; Massively OP |
| Sea of Thieves | The stated design pillar is "players creating stories together". The developers iterate weekly on community feedback. | Game Informer; Xbox Wire interviews |
| GTA Online | Griefing in public sessions deters newcomers. The game offers little onboarding and a long grind to reach the content that matters. | Kotaku, Sportskeeda, PlayStation Universe |
| Foxhole | A persistent, player-driven war in which logistics carries as much weight as fighting. The community once ran a "logistics strike". Balance between factions is a recurring difficulty. | PC Gamer, NME, ModDB, Wikipedia |
| Roblox | Playing with friends is the strongest retention driver in Roblox's own developer guidance (a 2018 DevRel post claims ~70% of engagement is social). Roblox ranks experiences on retention, including 28-day retention. | Roblox DevRel on Medium; Game Developer; about.roblox.com |
| Destiny 2 | GDC 2025 talk (Blaine): how changes are communicated to players matters as much as the changes. Bungie formed a retention strike team. | GDC Vault; GamesRadar+; PC Gamer |
| Cloudflare | Durable Objects are on the free plan (SQLite-backed). The free plan includes 100,000 requests a day and 13,000 GB-s of duration a day. With the WebSocket Hibernation API, idle connected sockets incur no duration charges. | developers.cloudflare.com (Durable Objects pricing and limits) |

## 3. Unverified notes (general knowledge, not checked this pass)

- Fortnite: limited-time live events that everyone sees at once create a shared moment; seasons reset the battle
  pass but not the player's identity. *unverified*
- Battlefield: conquest-style tickets make the state of the match readable at a glance (one number per side). *unverified*
- Red Dead Online: posse play and roles give a reason to group; the free-roam griefing complaints resemble GTA Online's. *unverified*

## 4. Lessons, mapped to ABADDON (recommendations)

1. **Contribution must be visible at once** (Helldivers 2 criticism). After every decided outcome, the server tells
   each player who took part how many points they brought, by name. The world history row names the players.
   *Implemented: `warp` message, toast, history row.*
2. **The war must be real, never scripted** (Helldivers 2 criticism of outcomes that look predetermined). The score
   moves only from outcomes the server's authority decided. Nobody hand-edits it, and the database refuses to lower it.
   *Implemented: `server/war.ts`, `war_commit()` and the triggers.*
3. **Endings must be announced and contested** (PlanetSide 2 Meltdown). A district only changes hands through
   control built up by operations. Each change is announced as history. *Implemented for Midtown. The announced
   countdown to a flip is postponed.*
4. **Population imbalance will happen** (PlanetSide 2). The MVP already spawns players near opponents and keeps side
   balance within a slack (rules `balanceSlack`). Uncontested operations count half, so a side that plays at quiet
   hours cannot run up the score unopposed. *Implemented: uncontested ×0.5. An underdog bonus is postponed until we have
   real population data.*
5. **Onboarding and protection from griefing** (GTA Online). Guests play at once with no sign-up, and their points
   count. The objective card says what to do. Arrest/escape cooldowns per pair and daily budgets per player stop
   farming. *Implemented.*
6. **Players creating stories together** (Sea of Thieves). The world history is a list of stories ("Bank robbery at
   7th Ave & W 42nd St: the Heroes stopped it — Nova, Iris"), not only numbers. *Implemented.*
7. **Friends drive retention** (Roblox). Squads and invites are postponed (no fake buttons until they work). The
   world and crew chat that already exist are the social layer for now.
8. **Communicate changes** (Destiny 2). The command screen explains in one line how points are earned. Solo play
   says plainly that it does not count.

## 5. MVP scope vs postponed

| In the MVP (built) | Postponed (reason) |
|---|---|
| One district (Midtown) with operations, police, arrests, prison, escapes (existing City War) | More districts and cities (needs content and population) |
| Persistent global score per faction that never resets (Supabase `world_war`, increase-only) | Seasons (the brief asks for a war that never resets; seasons could reset rewards, never the war) |
| World history (Supabase `world_history`) on the command screen and in the feed | A public web page of the history outside the game |
| Points only from server-decided outcomes, with farming limits | Underdog bonus / population balancing beyond spawn placement |
| Guest play, with the guest's progress moving to an account on sign-in | Squads, invites, friends list |
| Per-player contribution feedback | Personal leaderboards (needs moderation of names first) |
| Multi-client network test, deploy on Cloudflare free plan | Load test beyond ~30 players per Durable Object |

## 6. Feasibility on free tiers

- Gameplay stays in one Durable Object, as before: 10 states a second per player, which the hub already trims for
  bandwidth.
- The war adds no per-tick traffic. Totals ride along in the once-a-second full state (two numbers), and history is
  sent only when it happens. Supabase receives at most one `war_commit` RPC every 10 seconds, and only while
  something scored. That is a few hundred rows a day at most, far inside the free tier.
- No paid service was added.

## 7. Implementation order (as done)

1. Authority hook `onWar` in `src/conflict/rules.ts` (decided outcomes only; solo play leaves it unset).
2. Ledger `server/war.ts` (scoring, limits, history, additions-only saving) + unit tests `tests/war.test.ts`.
3. Hub wiring `server/hub.ts` (score, broadcast history, credit players, totals in the full state, `/war`).
4. Persistence: Node file `war.json`, Cloudflare via Supabase RPC `war_commit` (migration
   `supabase/migrations/20261213120000_global_war.sql`).
5. Client: `src/conflict/warfront.ts`, `link.ts` messages, command screen (score, history, account status), toasts.
6. Network test with four real WebSocket players (`npm run test:server`), then deploy.
