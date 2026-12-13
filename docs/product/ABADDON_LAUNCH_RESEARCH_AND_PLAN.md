# ABADDON launch: research, plan and roadmap

Written December 2026. It answers three questions from the owner:

1. Can a lone Hero or Destroyer play comfortably, and stay busy, when nobody from the other side is online?
2. What makes people who see a clip want to play straight away (the "TikTok", GTA and mobile-hit lessons)?
3. What has to be true to launch what exists now, and sell what comes next?

Claims about other products come from the sources listed. Where a figure is self-reported or disputed, it says so.
Nothing here is a promise of player numbers.

## 1. Research

### Lagos Life: the reference launch

Lagos Life is a browser life simulation, released on 1 October 2026. Reported growth, all self-reported by the
creator or repeated from the creator's posts:

| Date | Reported players | Source |
|---|---|---|
| Launch day | anything from about 1,500 to 7,400+ (accounts differ) | [gosub.ng](https://blog.gosub.ng/lagos-life-game), [lagoslifehub.com](https://lagoslifehub.com/updates/) |
| 3–4 days | first 1 million | [brandspurng.com](https://brandspurng.com/2026/10/08/nigerian-made-lagos-life-game-attracts-over-1-million-players-after-launch/) |
| 6 Oct | 2 million | [vanguardngr.com](https://www.vanguardngr.com/2026/10/lagos-life-game-crosses-2-million-users-heres-how-to-play/) |
| 9 Oct | about 4.7 million | [naijafeministsmedia.org.ng](https://naijafeministsmedia.org.ng/lagos-life-surges-past-3m-players-in-days-as-creator-faces-familiar-tech-bro-undermining/) |

What the sources agree on: the game ran in the browser with nothing to install, it was about a place people know,
and it spread through people posting their own funny or relatable moments. **It did not reach a million on day
one.** It took several days of sharing. A plan that needs a million on day one plans for something that, on the
evidence, did not happen even for the example.

### Variable rewards ("you don't know what comes next")

- Rewards that come on a variable schedule keep people acting more steadily than fixed ones. Players often say they
  prefer predictable rewards, though, so the surprise should be on top of a fair, steady base, not instead of one.
  Sources: [Princeton tech report TR-931-12](https://www.cs.princeton.edu/techreports/2012/931.pdf),
  [Kao, MIT CSAIL 2012](https://people.csail.mit.edu/dkao/pdf/kao2012rewardpreference.pdf),
  [Appcues on variable rewards](https://www.appcues.com/blog/variable-rewards).
- Specific claims about how TikTok's feed works are mostly unverified marketing writing; we use the general,
  documented principle (unpredictable, short, frequent), not those claims.

### GTA Online's random and freemode events

- Random Events are short, can be done alone, spawn on their own and avoid repeating ones played recently. Freemode
  Events pick a type at random, and weak events were removed over time.
  Sources: [gta.wiki](https://gta.wiki/w/Random_Events_in_GTA_Online),
  [Rockstar support](https://support.rockstargames.com/articles/1Wgw74PudBdSjUrRC6tCKW/),
  [gtabase.com](https://www.gtabase.com/missions/gta-online/random-events).
- What we take from this: one surprise at a time, mixed kinds, never the same twice running, playable alone, and
  meaningful to both sides when both are there.

### Clips and sharing

- Medal.tv keeps a background replay buffer, cuts highlights automatically, and offers one-click sharing
  ([medal.tv](https://medal.tv/), [GamesBeat interview](https://blog.medal.tv/posts/gamesbeat-medal)). Their
  virality figures are self-reported.
- In the browser the same can be done with `canvas.captureStream()` and `MediaRecorder`: the browser encodes, so no
  video work runs in the game's JavaScript. The Web Share API can share a video file where the browser supports
  sharing files (most phones); elsewhere the clip is saved and the link copied.

### Hosting limits (Cloudflare free plan)

From [Cloudflare's Durable Objects pricing page](https://developers.cloudflare.com/durable-objects/platform/pricing):

- Free plan: 100,000 Durable Object requests a day; WebSocket messages count, 20 incoming messages as one request.
  13,000 GB-s of duration a day. Once a limit is passed, calls fail until 00:00 UTC.
- Workers Paid ($5 a month): 1 million requests a month included, then $0.15 per million.
- Static files (the game itself) are served without using these limits.

ABADDON's client sends at most 5 position updates a second while moving (`src/conflict/link.ts`), so a moving
player costs about 0.25 billed requests a second, about 900 an hour. **The free plan therefore covers roughly 110
player-hours of online play a day.** A busy launch would use that up within minutes. That is why the launch work
below makes sure nobody is ever stuck when it does.

## 2. Answer: can a lone player stay busy?

From the code, before this work:

| Alone as | What there was to do |
|---|---|
| Solo (no server) | everything: bots play the other side, robberies, police, Heroes, prison, cars, jobs, races |
| Online Destroyer, no Heroes | robberies against police, car theft, chop shop, jobs, races, the dealer and showroom |
| Online Hero, no Destroyers | jobs, races, cars. **Nothing to fight and nothing unexpected.** This was the gap. |

Added in this release:

- **City Pulse** (`src/conflict/rules.ts` `tickPulse`, `src/conflict/pulse-ui.ts`): about every 1–2½ minutes the
  city throws something up, with a gold beam, a pill with a countdown, a chime and an alert:
  - **Lost courier bag**: a Destroyer who gets there keeps the cash (and gets police heat); a Hero carries it to the
    precinct for a 30% reward. Whoever carries it and goes down drops it.
  - **Weapons crate**: a real weapon on the street, first come first served.
  - **Hot lap**: one driving event pays ×2 to ×4 for three minutes.
  - **Rush hour**: taxi, delivery and recovery jobs pay ×2 or ×3 for three minutes.
  - Kind drawn at random, never the same twice running; about 24% are **Rare**, 6% **Jackpot** (bigger pay).
  - The authority decides all of it. Clients only see it.
- **Never stranded**: if the online city is full (80 players by default) or cannot be reached for 10 seconds, the
  game says so and switches to a solo city with bots. Before, the player stayed on "Reconnecting…" with an empty
  city.
- **Clips**: the last 15–30 s of play, cut automatically after a highlight, with a Share button.

## 3. Brainstorm and roadmap

Status: **now** = built and tested in this release; **next** = the next work, small enough to do in weeks; **future**
= worth building, needs design or money decisions.

| Idea | Why it keeps a lone player busy or brings friends | Status |
|---|---|---|
| City Pulse surprises (bag, crate, hot lap, rush hour) | something unexpected every couple of minutes, for either side | **now** |
| Never-stranded fallback to a solo city | a busy launch cannot leave anyone on a dead screen | **now** |
| Highlight clips + Share | every player is an ad; the clip carries the game's address | **now** |
| More pulse kinds: a hijacked bus, a celebrity sighting, a blackout block, a police chase to join | more variety in the surprise pool (GTA's lesson: prune the weak ones) | next |
| AI criminal crews online (server bots) for a lone Hero | a real fight when no Destroyers are online | next (costs server work per tick: measure first) |
| Daily streak and three daily contracts | a reason to come back tomorrow | next |
| Bounties: put credits on a rival player | rivalry between friends, shareable | next |
| Squads, invites by link | brings friends in together; links are free advertising | next (task #53) |
| Clip editor (trim, caption, music) | better posts | future (task #52) |
| Seasonal events (a city-wide blackout weekend, election night) | a reason for everyone to come back on the same day | future |
| Many cities online at once (sharding Durable Objects by region or by player count) | needed for more than one full city of players at a time | future: **needs the owner's approval for Workers Paid** |

## 4. Launch plan: launch what exists, sell what comes next

What a new player gets today, in a browser, with no download: a real Midtown Manhattan built from NYC Open Data,
Heroes against Destroyers, robberies with police and getaways, prison and escapes, a car trade with a 3D showroom,
jobs and races, City Pulse surprises, and clips to share.

1. **Day 0, launch what works.** Solo play scales with no server (static files). The online city takes 80 players
   at a time; everyone else plays solo with a clear message, so nobody hits a dead screen.
2. **Seed the clips.** Record 10–20 short clips with the built-in recorder (a jackpot bag, an escape, a getaway, a
   new car reveal). Each carries the game's mark and address. Post them where the audience is.
3. **Every player posts for us.** A highlight makes a clip by itself; the Share button opens the phone's share
   sheet with the video and the link.
4. **Sell the future honestly.** Show the roadmap above as "coming next", never as features that exist.
5. **Watch the numbers that matter**: players per day (Cloudflare analytics), online quota use, clip shares (the
   share sheet does not report these back; count posts by the hashtag).

The owner decides whether to move to Workers Paid before launch. Without it, online play stops for the day once the
free quota is used; solo play goes on.
