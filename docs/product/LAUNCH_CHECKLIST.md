# ABADDON launch checklist

Last checked 14 December 2026, against the live build at https://abaddon-api.splendorbenjamin4.workers.dev/.
Built on `docs/product/ABADDON_LAUNCH_RESEARCH_AND_PLAN.md` and `ABADDON_GLOBAL_CONFLICT_RESEARCH.md`.

Status words: **done** (built, tested, deployed), **owner** (only the owner can do it: an account, money, a
decision or a real device), **next** (useful, not needed for launch day).

Measurements were taken in a headless browser with SwiftShader (software rendering, no GPU) and on a local Node
game server. They show what changed and how big it is. They are not real phone or PC frame rates.

## A. Launch blockers

| # | Item | Status | Notes |
|---|---|---|---|
| A1 | Account sign-up emails | **owner** | Sign-ups require an email confirmation, and Supabase's built-in mailer sends only a few emails an hour, for testing. Real players may never get the confirmation email. Fix one of two ways: add your own SMTP sender in Supabase (Authentication → Emails → SMTP; several providers have free tiers, but each is a new service, so it is your choice), or turn off "Confirm email" (Authentication → Sign In / Providers → Email). Guest play is not affected. |
| A2 | Contact details on the privacy page | **owner** | `public/privacy.html` says contact details will be listed before launch. Give an address to publish, ideally a dedicated one rather than a personal email. |
| A3 | Workers Paid ($5 a month) or not | **owner** | Free plan: about 110 player-hours of online play a day. After that, online play stops until 00:00 UTC and everyone continues solo with a message. This is already built and tested ("city full" and offline fallback). |
| A4 | Test on real devices | **owner** | At least one mid-range Android, one iPhone, one laptop with Intel graphics, one desktop with a dedicated GPU. My frame timings come from software rendering only. |

## B. Built for launch

| # | Item | Status | Evidence |
|---|---|---|---|
| B1 | PC performance | **done** | Game logic per frame on the desktop "high" preset: 14.1 ms → 6.3–6.6 ms (same machine, after warm-up). Weak PCs (4 cores or fewer, Intel/integrated/software GPUs) start on medium. Crowd size is now part of automatic quality. |
| B2 | A close button on every temporary card, including chat | **done** | Activities, briefs, pulse pill, city alerts (fixed today: the × was missing on alerts), toasts, hints, chat. Chat stays closed once closed. |
| B3 | Clip quality | **done** | 1920 px on PC at 60 fps, 14 Mbit/s; 1280 px at 30 fps on phones, 6 Mbit/s. H.264 is used where the browser supports it, otherwise VP9. |
| B4 | Activities easy to find | **done** | "Activities" button (Tab or I on PC): health, jobs, robbery, stopping a crime, car shop, my cars, dealer and garage pins, Today's contracts. Phone HUD buttons now respond to taps (they were under the touch layer). |
| B5 | Missions on the map, briefing on arrival | **done** | New objectives give one feed line and a map pin; the description shows within 30 m. Pulse pill no longer overlaps alerts. |
| B6 | Solid world | **done** | People and cars collide with lamp posts, trees, hydrants, signal poles, bins and traffic cars. Test: a car at 14 m/s into a lamp post stops 0.26 m from it. |
| B7 | Ways to gain health | **done** | Food spots (+40), first-aid kits (buy and use, +65), resting heals slowly up to 60%. All checked by the server. |
| B8 | Daily contracts and streak | **done** | Three contracts a day, paid once by the server; streak bonus from day 2. Shown under Activities → Today. |
| B9 | Chat safety | **done** | Server-side word filter on chat and names; tap a name to mute that player. |
| B10 | Share previews and app icons | **done** | og/twitter tags with a 1200×630 image; manifest icons 192/512; Apple touch icon. |
| B11 | Privacy and Terms pages | **done** | `/privacy.html`, `/terms.html`, linked from Settings. Say what is stored, where, and that in-game money is never real money. |
| B12 | Error reports | **done** | Script errors go to `/report` on the Worker and appear in Workers Logs. No account, name or location; capped at 5 per session and 5 per minute per address. |
| B13 | Load test | **done** | 80 clients on the Node server: all joined, command round-trip p50 0.6 ms, p95 21 ms, p99 37 ms; server ~35% of one core. The 81st player is refused with "city full" and plays solo. |
| B14 | Less data per player | **done** | Unchanged city, prison, pulse and event data is no longer re-sent 10 times a second. 30 players: 53 → 46.5 KB/s per player. |
| B15 | Supabase security advisor | **done** | Revoked public execute on `rls_auto_enable()`. The remaining notice (RLS on `citywar_state` with no policies) is intended: only the server key reads it. |
| B16 | All test suites | **done** | citywar 456/0, security 65/0, vehicles 44/0, war 32/0, server 60/0; all three typechecks clean. |

## C. Owner actions that help but do not block

| # | Item | Notes |
|---|---|---|
| C1 | Analytics | Cloudflare Web Analytics is free. Create a site in the dashboard and send me the token, or put the game on a domain proxied by Cloudflare and switch it on there. |
| C2 | Domain | The workers.dev address works. With your own domain, update `og:url` and `og:image` in `index.html`. |
| C3 | Leaked-password protection | Supabase Auth → Password security, if your plan offers it. |
| C4 | Age rating | The game shows gun violence and robbery. Decide on a minimum age (13+ or 16+ is typical) and I will add it to the Terms. |
| C5 | Seed clips | Record 10–20 clips with the built-in recorder (bag grab, escape, getaway, car reveal) and post them before launch. |

## D. Next (after launch)

| # | Item | Why |
|---|---|---|
| D1 | Pack player and police positions into binary messages | Each player still receives ~46 KB/s at 30 players (~170 MB an hour on mobile data). |
| D2 | Load-test the Cloudflare Durable Object itself | The 80-client test ran on the Node server, which uses the same game code (`server/hub.ts`) but a different host. |
| D3 | Server-run criminal crews for a lone Hero | Something to fight when no Destroyers are online. |
| D4 | Bounties, squads and invite links | Brings friends in. |
| D5 | Splash loading video | Parked. Space shot rendered; city capture ready. No plane model exists yet. |
| D6 | More than one city online | Needs Workers Paid for sharding. |
