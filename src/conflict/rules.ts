// ABADDON City War: the rules. One authority owns every important world-state change: faction membership, incidents
// and their objectives, health, incapacitation, arrests, prison sentences, bribes, escapes, rewards and city control.
// Clients only send intents (commands); the authority checks each against its own state and positions and answers
// with the new state. The same code runs in the page for solo play (with bots) and in server/citywar-server.ts for
// shared multiplayer, so the rules cannot drift apart. It has no DOM and no three.js; its only import is a type.
import { blocks, shieldCmd, shieldMelee, shieldView, stunned } from './shields.ts';
import type { Walls } from './walls.ts';
import { badName } from './filter.ts';
import { AVE_T, ST_S, fromGrid, heading, nextWaypoint, roadName, snapRoad, toGrid } from '../vehicles/grid.ts';
import { BREAKIN, JACKABLE, VEH_VMAX, classForSlot, slotKey, tierForSlot } from '../vehicles/specs.ts';
import {
  WEAPONS, ARMORS, ARMORY_R, DEPOTS, LOADOUT_WINDOW, cleanLoadout, falloff, hitChance, pickZone, absorb, ZONE_MUL,
  type Loadout, type Zone,
} from './arms.ts';
import { atStoreArmory, ownsGun, shopCmd } from './stores.ts';
import { relicCmd, tickRelic } from './relic.ts';
import { DONATE, dnDay, dnWhy, donateCmd, tickDonate } from './donate.ts';
import { playCmd, playEvent, tickPlay } from './comeback.ts';
import { bankAct, bankView } from './econ.ts';
import { havocCmd, havocView, launch, throwFrag, tickHavoc, type HavocState } from './havoc.ts';
import { scarAt, scarView, tickScars } from './scars.ts';
import { soloCmd, soloMove, tickSolo, tagsView, type TagState } from './solo.ts';
import { tickYard, yardHit, YARD } from './yard.ts';
import { COPS, chaseClock, chaseSpot, hurtUnit, ramUnit, tickCops } from './cops.ts';
import { recordThreat, threatView, districtKey, type ThreatState } from './threat.ts';
import { stripGo, stripJoin, stripLeave, stripOpen, stripView, tickStrip, type StripRace } from './strip.ts';
import { acceptSniper, arriveSniper, expireSniper, fireSniper, leaveSniper, makeSniperContract, sniperView, type SniperContract } from './sniper-contracts.ts';

export type Side = 'h' | 'v';
/** W3: the price of an instant refill to full health. */
export function refillPrice(hp: number, max: number) {
  return Math.round(CFG.refillBase + Math.max(0, max - hp) * CFG.refillPerHp);
}
export type PState = 'ACTIVE' | 'DOWNED' | 'ARRESTED' | 'IMPRISONED';
export type IncStatus = 'CREATED' | 'ACTIVE' | 'ESCALATING' | 'RESOLVING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
/** Story stage of an incident, shown to players. */
export type IncStage = 'crime' | 'police' | 'standoff' | 'heroes' | 'escape' | 'resolved';
export type CityStatus = 'HERO_CONTROLLED' | 'DESTROYER_CONTROLLED' | 'CONTESTED' | 'UNDER_ATTACK' | 'RECOVERING';

/** Balancing. All times in seconds, distances in metres, money in ABADDON credits (in-game only, never real money). */
/** Bumped when the rules change in a way worth checking on a live server (shown in /status). */
export const RULES_VERSION = 4;

export const CFG = {
  sentence: 240, // 4 minutes behind bars
  heroDown: 8, // heroes recover at their base after this
  downTime: 30, // an incapacitated Destroyer who is not arrested gets back up after this
  recoverHp: 0.35,
  // P7: getting health back. A meal at a food spot, a first-aid kit (bought at a pharmacy, carried, used anywhere) and
  // slow recovery when nobody has hurt you for a while. All of it is the authority's: the client only asks.
  mealHp: 40,
  mealCost: 15,
  mealCool: 25,
  foodR: 16,
  kitHp: 65,
  kitCost: 90,
  kitMax: 2,
  // W3: health bought on the spot (any time, even under fire) and spare lives that get you back up at 0 health
  refillBase: 20,
  refillPerHp: 2.5,
  refillCool: 18,
  lifeCost: 650,
  lifeMax: 2,
  lifeHp: 0.6,
  lifeGrace: 1.6,
  kitCool: 10,
  restDelay: 10, // seconds without being hurt before resting heals
  restRate: 1.5, // hp per second
  restCap: 0.6, // resting heals up to this share of full health; food and kits go to full
  dayPay: 50, // N16: the first session of a new day pays this (from the second day played). Missing days costs nothing.
  welcomeBack: 300, // N16: coming back after two or more days away
  arrestRange: 2.6,
  arrestHold: 1.6,
  transport: 4, // arrested -> in prison
  maxDmg: 45,
  hitRange: 4.6,
  hitGap: 0.22,
  maxSpeed: 15,
  /** A driver's position may move this fast (m/s): the fastest vehicle's top speed with margin (src/vehicles/specs.ts). */
  vehMaxSpeed: 72,
  /** Vehicle damage and repairs (V2): a crash costs condition by its speed, a garage puts it right for credits. */
  crashMin: 3, // m/s: below this a knock costs nothing
  crashK: 2.4, // condition lost per m/s above crashMin
  crashMax: 45, // the most one crash can take
  /** UI3: a car wrecked in a crash smokes, catches fire and blows up this long after (s); the blast hurts whoever is
   * still in it or close by (the authority's numbers: in the car, or within blastR metres, falling off with distance). */
  burnFuse: 5,
  blastIn: 70,
  blastNear: 45,
  blastR: 7,
  repairRange: 18,
  repairPerPt: 2, // credits per point of condition
  repairMin: 15,
  carsMax: 200, // vehicle records kept (the oldest unattended go first)
  /** V3 theft: police attention (heat 0..5) from stealing, alarms and carjacking; it cools one level a while. */
  heatCool: 40, // seconds per level once nobody saw anything new
  takenFor: 600, // a stolen parked car is gone from its spot this long, for everyone
  jackGap: 20, // one carjacking per player per this many seconds
  /** V4 police on the road: patrols that witness, pursuits that search for a described car, busts and impound. */
  speeding: 22, // m/s (about 80 km/h on Midtown's 25 mph streets): sustained for speedingFor s near police
  speedingFor: 3,
  witnessR: 150, // a patrol or pursuit unit this close sees an offence
  unitSpeed: 17, // a unit searching drives this fast (m/s), more when it has the suspect in sight
  seeR: 45, // a unit sees a described car this close; a different car only at seeOther, someone on foot at seeFoot
  seeOther: 14,
  seeFoot: 16,
  bustR: 8, // stopped this close to a unit for bustTime: busted
  bustTime: 3,
  fine: 100, // a Hero who is pulled over pays this (never below 0)
  respray: 120, // a new paint job at a garage: the description no longer fits
  buyGap: 3, // seconds between two purchases (a double tap buys one car)
  useGap: 15, // seconds between two cars brought to the street
  useR: 40, // a car brought to you stops within this many metres
  // V5: the car trade, jobs, events
  tradeR: 25, // how close to the dealer / chop shop / precinct counter
  sellK: 0.5, // a dealer pays this share of the list price (times the condition)
  chopK: 0.3, // a chop shop pays this share for a stolen car
  insureK: 0.12, // insurance, once per car: this share of the list price
  impoundFee: 250, // getting an uninsured car back from the impound
  fetchFee: 50, // an owned car brought to a garage or the dealer
  ownedMax: 3,
  jobFor: 300, // a job has this many seconds to be done
  jobGap: 5,
  raceCool: 120, // an event pays out once per this many seconds per player
  // V6: Heroes pulling over wanted Destroyers; armoured convoys
  pullR: 8, // a Hero's car this close to a stopped wanted Destroyer's car ...
  pullTime: 3, // ... for this long: pulled over and arrested
  convoyEvery: 480, // seconds between convoys (while both sides have someone online)
  // City Pulse: something unexpected somewhere in Midtown every minute or two, for whoever is playing (any side, solo
  // or online, with or without the other side present). What comes next is drawn at random; rarer ones pay more.
  pulseFirst: 40,
  pulseGapMin: 60,
  pulseGapMax: 140,
  pulseLife: 210,
  pulseGrab: 4, // m: close enough to take the bag
  pulseHome: 26, // m: a Hero hands the bag in at the precinct
  convoyHp: 100,
  convoySpeed: 11,
  crackR: 12, // Destroyers this close to a stopped van, no Hero as close, for crackTime: it is open
  crackTime: 20,
  convoyPay: 400, // shared by the Destroyers who open it
  escortPay: 150, // each Hero within 60 m when it arrives
  offenceGap: 20, // the same offence counts once per this many seconds
  /** Players enter the city at a random clear street spot within this many metres of their team's base. */
  spawnR: 150,
  /**
   * When opponents are in the city, a player enters (or comes back) this far from one of them: close enough to reach
   * on foot within about a minute (250 m in a straight line is about 300 m along the streets: a minute's run at
   * 5.2 m/s, 35 s sprinting), not so close that the fight starts on arrival.
   */
  spawnNear: [50, 250] as [number, number],
  wallSlack: 0.3, // server: how deep (m) a reported position may be inside a footprint (rounding)
  wallCut: 0.8, // server: how deep the straight line between two reports may cut a building corner
  facingCos: 0.17, // server: melee target within about 80 degrees of the attacker's facing
  workRange: 6,
  pickRange: 2.4,
  extractRange: 10,
  holdRange: 14,
  incidentLimit: 420, // the operation fails for the Destroyers after 7 minutes
  maxIncidents: 2,
  siteCooldown: 90,
  call911: 5, // a civilian calls it in
  policeSpeed: 25, // driving with sirens, about 90 km/h
  policeDelay: 6,
  heroAlertAfterPolice: 20,
  extractHold: 8, // loading the van
  officerHp: 60,
  officerRange: 32,
  officerCool: 1.15,
  officerHit: 0.42,
  officerDmg: 7,
  officerSpeed: 4,
  startCash: 300,
  arrestReward: 120,
  bribeBase: 140,
  bribePerSec: 1,
  bribeChance: 0.62,
  bribePenalty: 60,
  bribeLock: 120,
  backdoorOpen: 45,
  digTime: 28,
  digRange: 1.6,
  toolRange: 1.4,
  guardFov: 0.62, // cos of half-angle (about 52 degrees)
  guardSight: 9,
  caughtPenalty: 90,
  escapeLock: 90,
  tunnelOpen: 30,
  distractTime: 15,
  distractCool: 60,
  wanted: 120,
  sideLock: 600,
  recovering: 60,
  balanceSlack: 3,
};

export const INCIDENT_TYPES = {
  store_robbery: { title: 'Store robbery', obj: 'loot', work: 30, reward: 350, police: 4, severity: 1, control: 10 },
  bank_robbery: { title: 'Bank robbery', obj: 'loot', work: 55, reward: 900, police: 7, severity: 3, control: 25 },
  gem_theft: { title: 'High-value theft', obj: 'loot', work: 40, reward: 650, police: 5, severity: 2, control: 18 },
  takeover: { title: 'Building takeover', obj: 'hold', work: 75, reward: 600, police: 6, severity: 2, control: 22 },
} as const;
export type IncType = keyof typeof INCIDENT_TYPES;

/**
 * Incident sites at real Midtown corners (positions in the game frame of public/data/nyc-midtown.json, door = the
 * sidewalk in front of the storefront). The businesses are fictional. `types` lists which incidents the site supports.
 */
export const SITES = [
  { id: 'bodega44', name: 'Corner bodega', where: '9th Ave & W 44th St', x: -1232.4, z: 2418.5, ax: -1241, az: 2405, types: ['store_robbery'] as IncType[], extract: 'x1' },
  { id: 'bank42', name: 'Midtown Mercantile Bank', where: '7th Ave & W 42nd St', x: -822.8, z: 2808.4, ax: -842, az: 2814, types: ['bank_robbery'] as IncType[], extract: 'x1' },
  { id: 'gems47', name: 'Forty-Seventh Gem Exchange', where: 'W 47th St & 6th Ave', x: -391, z: 2594, ax: -407, az: 2594, types: ['gem_theft'] as IncType[], extract: 'x2' },
  { id: 'plaza41', name: 'Transit plaza', where: '8th Ave & W 41st St', x: -1137, z: 2754.1, ax: -1122, az: 2755, types: ['takeover'] as IncType[], extract: '' },
];
export const EXTRACTS = {
  x1: { name: 'Getaway van, 10th Ave & W 39th St', x: -1694, z: 2626.7 },
  x2: { name: 'Getaway van, 11th Ave & W 52nd St', x: -1403.9, z: 1599.6 },
};
/** Repair garages (fictional businesses) at real Midtown intersections, positioned from the street grid in
 * public/data/nyc-midtown.json. 11th and 10th Avenues are where Midtown's car dealers and service shops cluster. */
export const GARAGES = [
  { id: 'g11_46', name: 'Westside Auto Body', where: '11th Ave & W 46th St', x: -1624, z: 2012.5 },
  { id: 'g10_38', name: 'Tenth Avenue Motor Works', where: '10th Ave & W 38th St', x: -1712.2, z: 2695.7 },
  { id: 'g8_55', name: 'Hell\'s Kitchen Tire & Repair', where: '8th Ave & W 55th St', x: -578, z: 1773.6 },
];
/** P7: where to eat and where first-aid kits are sold (fictional businesses at real Midtown intersections). */
export const FOOD = [
  { id: 'f8_44', name: 'Halal cart', where: '8th Ave & W 44th St', kind: 'food' as const, ...fromGrid(0, 0) },
  { id: 'f9_50', name: 'Ninth Avenue deli', where: '9th Ave & W 50th St', kind: 'food' as const, ...fromGrid(0, 0) },
  { id: 'f7_40', name: 'Slice joint', where: '7th Ave & W 40th St', kind: 'food' as const, ...fromGrid(0, 0) },
  { id: 'f10_53', name: 'Taco truck', where: '10th Ave & W 53rd St', kind: 'food' as const, ...fromGrid(0, 0) },
  { id: 'f11_42', name: 'Diner', where: '11th Ave & W 42nd St', kind: 'food' as const, ...fromGrid(0, 0) },
  { id: 'rx8_48', name: 'Pharmacy', where: '8th Ave & W 48th St', kind: 'rx' as const, ...fromGrid(0, 0) },
  { id: 'rx6_45', name: 'Pharmacy', where: '6th Ave & W 45th St', kind: 'rx' as const, ...fromGrid(0, 0) },
  { id: 'rx10_40', name: 'Pharmacy', where: '10th Ave & W 40th St', kind: 'rx' as const, ...fromGrid(0, 0) },
];
/** Patrol loop of the police units on the road (V4): intersection centres from the street grid (src/vehicles/grid.ts). */
const X = (st: number, ave: number) => fromGrid(ST_S[st - 30], AVE_T[ave]);
for (const f of FOOD) {
  const m = /^(\d+)\w* Ave & W (\d+)/.exec(f.where)!;
  Object.assign(f, X(+m[2], { 12: 0, 11: 1, 10: 2, 9: 3, 8: 4, 7: 5, 6: 6 }[+m[1]]!));
}
export const PATROL = [
  X(54, 4), // 8th Ave & W 54th St (by the precinct)
  X(42, 4), // 8th Ave & W 42nd St
  X(42, 5), // 7th Ave & W 42nd St
  X(44, 3), // 9th Ave & W 44th St
  X(52, 1), // 11th Ave & W 52nd St
];
/** Police dispatch: the Midtown North precinct block, W 54th St & 8th Ave. */
export const PRECINCT = { x: -633, z: 1846.7 };
/** V5: where cars are bought and sold (fictional businesses at real intersections; 11th Avenue is where Midtown's
 * dealers are), where stolen cars are broken up, and the impound counter at the precinct. */
const onAve = (st: number, ave: number, ds: number, dt: number) => {
  const p = fromGrid(ST_S[st - 30] + ds, AVE_T[ave] + dt);
  return { x: p.x, z: p.z, hd: Math.atan2(fromGrid(1, 0).x - fromGrid(0, 0).x, fromGrid(1, 0).z - fromGrid(0, 0).z) };
};
export const DEALER = { name: 'Westside Motor Mart', where: '11th Ave & W 54th St', ...X(54, 1), lot: onAve(54, 1, 10, -6.8) };
// 12th Avenue at W 38th St runs between the convention centre and the piers: the yard is a block in, on 11th Avenue
export const CHOP = { name: 'Pier 76 Salvage', where: '11th Ave & W 38th St', ...X(38, 1) };
export const IMPOUND = { name: 'Midtown North impound', where: '8th Ave & W 54th St', ...X(54, 4), lot: onAve(54, 4, 24, 9) };
/** List prices (credits). Police cars are not for sale. */
export const PRICES: Record<string, number> = { compact: 900, van: 1100, sedan: 1200, taxi: 1300, suv: 1600, muscle: 2600, sports: 3800 };
/** Driving reputation a dealer wants to see before selling the fast ones. */
export const REP_NEED: Record<string, number> = { muscle: 10, sports: 25 };
/** Upgrades by level: engine (power and top speed), tyres (grip), armour (crash damage). */
export const MODS: Record<string, number[]> = { eng: [400, 900, 1600], tyre: [300, 700], arm: [500, 1100] };
/** V6: the armoured cash van's route: down 11th Avenue from W 57th St, across W 42nd St to the bank at 7th Avenue. */
export const CONVOY_ROUTE = [X(57, 1), X(42, 1), X(42, 5)];
/** Driving events on the grid (start, checkpoints, finish), with par and gold times (s). */
export const EVENTS = [
  { id: 'tt11', k: 'trial', name: '11th Avenue sprint', from: '11th Ave & W 34th St', pts: [X(34, 1), X(40, 1), X(46, 1), X(52, 1), X(57, 1)], par: 75, gold: 62, pay: 200, gpay: 150 },
  { id: 'loop', k: 'race', name: "Hell's Kitchen loop", from: '8th Ave & W 42nd St', pts: [X(42, 4), X(50, 4), X(57, 4), X(57, 2), X(50, 2), X(42, 2), X(42, 4)], par: 160, gold: 135, pay: 300, gpay: 200 },
  { id: 'drift', k: 'drift', name: 'Theatre District drift', from: '9th Ave & W 44th St', pts: [X(44, 3), X(44, 2), X(46, 2), X(46, 3), X(48, 3), X(48, 2)], par: 70, gold: 55, pay: 0, gpay: 0 },
];

/* ---------------------------------------------------------------- prison layout (local metres, origin = hall centre)
   Cell block hall x -15..15, z -6..6; six cells along the north wall (z 6..10); the yard south of the hall
   (x -15..15, z -30..-6); the guard office and back door at the west end; a loose drain in the yard's far corner. */
export const PRISON = {
  cells: [-12.5, -7.5, -2.5, 2.5, 7.5, 12.5].map((x) => ({ x, z: 8 })),
  guardPost: { x: -13, z: 0 }, // the guard who can be bribed, by the office door
  backdoor: { x: -16.5, z: 0 },
  exit: { x: -26, z: 0 }, // end of the back corridor
  tunnel: { x: 12.5, z: -28 },
  tunnelExit: { x: 12.5, z: -28 }, // crawling into the opened drain
  distract: { x: -8, z: -14 }, // a weight bench: starting a fight there pulls the guards over
  tools: [
    { x: 13.5, z: 3.5 },
    { x: -9, z: -24 },
    { x: 4, z: -9 },
    { x: -12.5, z: 9 },
  ],
  release: { x: 0, z: 0 },
};
/** Guard patrols: closed loops walked at constant speed. Position is a function of time, so every client draws them
 * where the authority checks them. */
export const GUARD_PATHS = [
  { speed: 1.25, pts: [[-12, -2], [12, -2], [12, 2], [-12, 2]] },
  { speed: 1.4, pts: [[-13, -9], [13, -9], [13, -22], [-13, -22]] },
  { speed: 1.1, pts: [[6, -26], [-12, -26], [-12, -12], [6, -12]] },
];
export function guardAt(i: number, t: number, distractUntil = 0, distractStart = 0) {
  const g = GUARD_PATHS[i];
  if (distractUntil > t && i > 0) {
    // guards 2 and 3 walk to the disturbance and stay there, facing it
    const p = PRISON.distract,
      k = Math.min(1, (t - distractStart) / 4);
    const b = pathPos(g, distractStart);
    const tx = p.x + (i === 1 ? 1.5 : -1.5),
      tz = p.z + 1;
    return { x: b.x + (tx - b.x) * k, z: b.z + (tz - b.z) * k, dx: p.x - tx, dz: p.z - tz };
  }
  return pathPos(g, t);
}
function pathPos(g, t) {
  const pts = g.pts;
  let total = 0;
  const seg = [];
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k],
      b = pts[(k + 1) % pts.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    seg.push(l);
    total += l;
  }
  let s = (t * g.speed) % total;
  for (let k = 0; k < pts.length; k++) {
    if (s <= seg[k]) {
      const a = pts[k],
        b = pts[(k + 1) % pts.length],
        f = s / seg[k];
      return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, dx: b[0] - a[0], dz: b[1] - a[1] };
    }
    s -= seg[k];
  }
  return { x: pts[0][0], z: pts[0][1], dx: 1, dz: 0 };
}
export function guardSees(i: number, t: number, x: number, z: number, du = 0, ds = 0) {
  const g = guardAt(i, t, du, ds);
  const vx = x - g.x,
    vz = z - g.z,
    d = Math.hypot(vx, vz);
  if (d > CFG.guardSight) return false;
  if (d < 1.2) return true;
  const fl = Math.hypot(g.dx, g.dz) || 1;
  return (vx * g.dx + vz * g.dz) / (d * fl) > CFG.guardFov;
}

/* ---------------------------------------------------------------- state */
export type Stats = { captures: number; arrested: number; escapes: number; won: number; lost: number; bribes: number; incidents: number; rep?: number; jobs?: number; races?: number; activeCar?: string;
  /** The Strip: races won, and net wins against bots (their skill follows it) */
  stripWon?: number; stripBot?: number;
  /** launch: meals eaten, first-aid kits used, days played in a row, the last day played, today's contracts */
  /** Solo (solo.ts): boxes tagged or scrubbed, landmarks found, camera bests set, shops bought, the rank paid for, and
   * the record (landmarks, camera bests, shops) */
  tags?: number; marks?: number; camPb?: number; bizBought?: number; rk?: number; solo?: import('./solo.ts').SoloRec;
  tix?: number; homes?: number; hvD?: number; hvN?: number; wrecked?: number; torched?: number; gutted?: number; relic?: number; relics?: number; dnd?: { day: number; n: number; sum: number }; gifted?: number; helped?: number; rebuilt?: number; shop?: import('./stores.ts').ShopRec;
  meals?: number; kitsUsed?: number; refills?: number; lives?: number; shd?: string; frag?: number; streak?: number; lastDay?: number; days?: number; stars?: number; cb?: import('./comeback.ts').CbRec;
  /** N18: only in the saved account row (server/hub.ts progress), never kept in stats while playing */
  bank?: number; led?: import('./econ.ts').Tx[]; dly?: { day: number; base: Record<string, number>; done: string[] } };
/** Launch: three contracts a day, the same for everyone, drawn from this pool by the day's number. Progress is counted
 * from the authority's own stats, so only things the authority decided count. */
export const DAILY = [
  { k: 'jobs2', label: 'Finish 2 jobs', stat: 'jobs', need: 2, pay: 150 },
  { k: 'jobs4', label: 'Finish 4 jobs', stat: 'jobs', need: 4, pay: 320 },
  { k: 'race', label: 'Finish a race or driving event', stat: 'races', need: 1, pay: 120 },
  { k: 'meal', label: 'Eat a meal at a food spot', stat: 'meals', need: 1, pay: 40 },
  { k: 'won', label: 'Win an operation (pull it off, or stop it)', stat: 'won', need: 1, pay: 200 },
  { k: 'kit', label: 'Patch yourself up with a first-aid kit', stat: 'kitsUsed', need: 1, pay: 60 },
] as const;
/** The UTC day number for a time in seconds. */
export const dayOf = (t: number) => Math.floor(t / 86400);
export function dailyFor(day: number) {
  const out: (typeof DAILY)[number][] = [];
  let h = (day * 2654435761) >>> 0;
  while (out.length < 3) {
    h = (h * 1103515245 + 12345) >>> 0;
    const c = DAILY[h % DAILY.length];
    if (!out.some((o) => o.stat === c.stat)) out.push(c);
  }
  return out;
}
export type Player = {
  id: string;
  name: string;
  side: Side;
  bot: boolean;
  /** Body the player picked (0 man, 1 woman): cosmetic, so others draw the right character. */
  gd?: number;
  online: boolean;
  st: PState;
  hp: number;
  max: number;
  x: number;
  z: number;
  pt: number; // time of the last accepted position
  cash: number;
  downAt: number;
  downBy: string;
  arrestBy: string;
  arrestStart: number;
  arrestAt: number;
  sentenceEnd: number;
  cell: number;
  px: number; // position inside the prison (local)
  pz: number;
  hasTool: boolean;
  tool: number; // which tool spot holds this prisoner's tool
  backdoorUntil: number;
  bribeLock: number;
  bribes: number[]; // times of recent bribe attempts
  escapeLock: number;
  wantedUntil: number;
  sideLock: number;
  lastHit: number;
  /** Recent authoritative vehicle impacts, keyed by target. */
  ramHits?: Record<string, number>;
  lastHurt: number;
  /** P7: first-aid kits carried, when the last meal and the last kit were. */
  kits?: number;
  /** W3: when the last instant refill was; until when a spare life's moment of grace lasts (no damage). */
  refAt?: number;
  /** W8: raising the Dawnstone (relic.ts), and when one was last raised */
  relic?: { t0: number; x: number; z: number };
  relicAt?: number;
  /** W9: people coming over to give (donate.ts), and when this Hero last asked */
  dn?: { t0: number; x: number; z: number; n: number; got: number; sum: number; next: number; k: number };
  dnAt?: number;
  graceTo?: number;
  ateAt?: number;
  kitAt?: number;
  inc: string;
  carrying: boolean;
  lastN: number;
  tele: number; // bumped when the authority moves the player (respawn, release, escape)
  stats: Stats;
  ry?: number; // facing (yaw) the client last reported; forward is (sin ry, cos ry)
  /** The kind of vehicle the player is driving ('' on foot). While set, positions may move at vehicle speeds and the
   * player cannot strike or shoot. */
  veh?: string;
  /** The vehicle record (state.cars) the player is driving. */
  car?: string;
  lastCrash?: number;
  lastCrashLost?: number;
  /** V3: a break-in in progress (which parked car, when it started, how long it takes, how much noise so far). */
  brk?: { key: string; t: number; need: number; noise: number; tier: number };
  /** Police attention 0..5 and when it last rose (V3 theft, V4 traffic offences and pursuits). */
  heat?: number;
  heatAt?: number;
  threat?: ThreatState;
  lastJack?: number;
  /** V4: the description the police are working from, when a unit last saw them, offence cooldowns, speeding and
   * stopped-by-police timers, heading (from accepted positions). */
  desc?: Desc;
  seenAt?: number;
  offT?: Record<string, number>;
  spdT?: number;
  bustT?: number;
  /** cops.ts: when this chase began and how long the police keep at it; nothing new sticks until calmUntil */
  chaseAt?: number;
  chaseFor?: number;
  calmUntil?: number;
  copCool?: number;
  lastRam?: number;
  hd?: number;
  pullT?: number;
  /** Showroom: when they last bought a car and last had one brought (repeat guards). */
  buyAt?: number;
  useAt?: number;
  atk?: number; // the client's latest attack (count * 8 + kind), so other players see the swing; no game effect
  em?: number; // the dance emote the client is doing (characters/dances.ts, 1-based; 0 none); no game effect
  lastSelfHurt?: number;
  /** Weapons and armour (src/conflict/arms.ts); added on first use, so older saves load. */
  kit?: Kit;
  /** V5: cars they own, a job in progress, an event run, when each event last paid, personal bests. */
  garage?: Owned[];
  job?: Job;
  jobAt?: number;
  run?: Run;
  /** N16: a play in progress (comeback.ts) */
  play?: import('./comeback.ts').PlayRun;
  paidAt?: Record<string, number>;
  best?: Record<string, number>;
  /** The Strip: when they last raced, and today's winnings from the house (capped). */
  stripAt?: number;
  stripDay?: { d: number; net: number };
  /** Solo (solo.ts): a box being sprayed or scrubbed, when each camera and box last counted, today's paid tags. */
  spray?: { id: string; t: number };
  camT?: Record<string, number>;
  tagT?: Record<string, number>;
  tagDay?: { d: number; n: number };
};
/** What a player carries, as the authority keeps it. */
export type Kit = {
  lo: Loadout; // the chosen loadout: refilled at armories, on entering the city and on coming back
  w: [string, string, string]; // what is actually carried in the melee, sidearm and primary slots ('' = empty)
  ammo: Record<string, { m: number; r: number }>; // per carried gun: rounds in the magazine and in reserve
  sel: number; // -1 fists, 0 melee, 1 sidearm, 2 primary
  ready: number; // time the weapon in hand can be used (drawing it)
  rel: number; // time the reload in progress completes (0: none)
  relS: number; // last credited shell boundary (start for magazine reloads)
  relAt?: number; // original reload start, for observer animation synchronization
  relN?: number; // reload generation, distinct even when interrupted and restarted in one tick
  bud: number; // fire-rate budget (shots), refilled with time
  budT: number;
  worn: Record<string, number>; // armour id -> durability left
  win: number; // the loadout may be changed anywhere until then
  spd: number; // recent speed (m/s), from accepted positions: the authority's own idea of moving or still
  sh: number; // shots fired (others play them)
  shT: string; // target of the last shot ('' none)
  shH: number; // pellets / bullets of the last shot that hit
  shB?: number; // W4: rounds of the last shot a gun shield stopped
  shW: string; // weapon of the last shot
};
export type Item = { id: string; k: 'w' | 'ammo'; w?: string; m?: number; r?: number; x: number; z: number; t: number };
export type Officer = {
  id: string;
  inc: string;
  x: number;
  z: number;
  hp: number;
  st: 'enroute' | 'post' | 'arrest' | 'down' | 'gone';
  px: number;
  pz: number;
  tgt: string;
  cool: number;
  arrT: number;
  car: number;
};
export type Incident = {
  id: string;
  type: IncType;
  site: string;
  st: IncStatus;
  stage: IncStage;
  by: string[];
  heroes: string[];
  started: number;
  called: number; // when the 911 call came in (0 = not yet)
  eta: number; // police arrival time
  arrived: number;
  alerted: number; // when the Heroes were alerted
  prog: number;
  workBy?: Record<string, number>; // authoritative contribution, not proximity
  loot: { carrier: string; x: number; z: number; state: 'inside' | 'carried' | 'dropped' | 'secured' | 'escaped' };
  units: number;
  backup: boolean;
  winner: '' | Side;
  ended: number;
  reason: string;
  severity: number;
  load?: number;
};
/** N18: events meant for one player only (money, rewards, progress): the view for anyone else leaves them out. */
export const PRIVATE_EVENTS = new Set(['bank', 'play', 'unlock', 'daily', 'heal', 'rank', 'mark', 'cam', 'solo', 'strip', 'job', 'trade', 'event', 'threat']);
export type GameEvent = { n: number; t: number; k: string; m: string; side?: Side | ''; to?: string; inc?: string; a?: any };
export type City = {
  id: string;
  name: string;
  control: number; // -100 (Destroyers) .. 100 (Heroes)
  status: CityStatus;
  lastEnd: number;
  history: { inc: string; type: IncType; site: string; winner: Side; at: number; reason: string }[];
  totals: { heroWins: number; destroyerWins: number; arrests: number; escapes: number };
  /** W6: how wrecked the city is (0..100, havoc.ts), and since when it has fallen to the Destroyers */
  threatEmergency?: boolean;
  districtThreat?: Record<string, number>;
  /** Persisted public incident evidence, independent of any suspect case. */
  publicThreat?: ThreatState;
  investigationCooldown?: Record<string, number>;
  wreck?: number;
  wreckT?: number;
  wreckLvl?: number;
  fallen?: number;
};
export type WorldState = {
  v: 1;
  now: number;
  seq: number;
  nextId: number;
  city: City;
  players: Record<string, Player>;
  incidents: Record<string, Incident>;
  officers: Record<string, Officer>;
  prison: { tunnel: number; tunnelOpenUntil: number; distractUntil: number; distractStart: number; distractCool: number; toolsTaken: number[]; inm?: Record<string, any>; blows?: { from: string; to: string; t: number }[]; added?: Record<string, number> };
  siteCool: Record<string, number>;
  events: GameEvent[];
  /** Weapons and ammunition lying in the street (dropped, or left by someone who went down). */
  items?: Record<string, Item>;
  /** Vehicles a player has been in (V2: class, where, condition, who is at the wheel). Added on first use. */
  cars?: Record<string, VCar>;
  /** V3: parked cars taken from their spot (slot key -> until when), so they are gone for every player. */
  taken?: Record<string, number>;
  /** V4: police cars on the road, and roadblocks set up ahead of a suspect. */
  units?: Record<string, Unit>;
  blocks?: Record<string, { id: string; x: number; z: number; hd: number; until: number; tgt: string }>;
  /** V5: event heats (players who started together) and the best five of each event. */
  heats?: Record<string, { id: string; ev: string; t: number; n: number; done: string[] }>;
  board?: Record<string, { name: string; time: number; score: number }[]>;
  /** V6: the armoured convoy on the road (one at a time) and when the next one leaves. */
  convoy?: Convoy | null;
  convoyNext?: number;
  /** City Pulse: the surprise on now (one at a time), when the next one comes, and the kind of the last one. */
  pulse?: Pulse | null;
  pulseNext?: number;
  pulseLast?: string;
  /** The Strip: the race lined up or running on 12th Ave (one at a time). */
  strip?: StripRace | null;
  /** Solo: who holds each signal box (solo.ts). */
  tags?: TagState;
  /** N7: storefront damage, launcher shells in flight, fire engines on the road (havoc.ts). */
  havoc?: HavocState;
  /** Reserved state for Live Sniper Contracts; gated until settlement is durable. */
  sniper?: SniperContract;
  /** W6: battle scars at fight sites (scars.ts). */
  scars?: Record<string, import('./scars.ts').Scar>;
};
export type PulseKind = 'bag' | 'crate' | 'hotlap' | 'rush';
/** rare: 0 common, 1 rare, 2 jackpot */
export type Pulse = { id: string; k: PulseKind; rare: 0 | 1 | 2; x: number; z: number; where: string; t: number; until: number; st: 'live' | 'carried' | 'done'; by?: string; pay?: number; mult?: number; ev?: string; item?: string; w?: string };
export const PULSE_NAMES: Record<PulseKind, string> = { bag: 'Lost courier bag', crate: 'Weapons crate', hotlap: 'Hot lap', rush: 'Rush hour' };
export const RARITY = ['', 'Rare', 'Jackpot'];
/** A police car on the road (V4): patrolling its loop, or after a suspect (searching their last known position). */
export type Unit = { id: string; x: number; z: number; hd?: number; st: 'patrol' | 'pursuit' | 'investigation' | 'escort' | 'wreck'; /** condition (cops.ts) */ hp?: number; burnAt?: number; blown?: boolean; gone?: number; tgt: string; wp: number; lkx: number; lkz: number; seen: number; /** the sighting a search sweeps around */ skx?: number; skz?: number };
/** What witnesses gave the police: the car (class, paint, plate) and where it was last seen, heading which way. */
export type Desc = { cls: string; color: number; plate: string; x: number; z: number; hd: number; t: number; foot?: boolean; where?: string; dir?: string };
/** A vehicle the authority knows about. Condition 100 = new, 0 = wrecked (it will not drive). */
export type VCar = {
  id: string;
  cls: string;
  x: number;
  z: number;
  cond: number;
  driver: string;
  at: number;
  /** V3 identity: plate, paint, who owns it ('' = a stranger), whether it is reported stolen, what happened to it. */
  plate?: string;
  color?: number;
  owner?: string;
  stolen?: boolean;
  alarmUntil?: number;
  /** UI3: wrecked in a crash: on fire until it blows up (game time); burned out after. */
  burnAt?: number;
  blown?: boolean;
  hist?: { t: number; k: string; by?: string }[];
  /** V4: the police have this car's description on file (until resprayed); impounded at the precinct. */
  flagged?: boolean;
  impound?: boolean;
  /** V5: insured (impound release free, repairs half price); upgrades bought at a garage; the job it belongs to. */
  ins?: boolean;
  mods?: Mods;
  job?: string;
  /** Showroom: paint finish, rims, calipers, tint. Heading it was left at (radians, game yaw). */
  look?: Look;
  hd?: number;
};
export type Mods = { eng?: number; tyre?: number; arm?: number };
/** How a car looks beyond its colour (showroom): paint finish, rim finish, brake calipers, window tint. Indexes into
 * the lists below; every one is a real change to the model's own materials (src/vehicles/look.ts). */
export type Look = { fin?: number; rim?: number; cal?: number; tint?: number };
export const FINISHES = ['Gloss', 'Metallic', 'Matte', 'Pearl'];
export const RIMS = ['Silver', 'Gunmetal', 'Satin black', 'Bronze'];
export const CALIPERS = ['Grey', 'Red', 'Yellow', 'Blue'];
export const TINTS = ['Clear', 'Light tint', 'Dark tint'];
/** Only valid indexes survive (anything else is the default). */
export function cleanLook(l: any): Look {
  const ix = (v: any, n: number) => (Number.isInteger(v) && v >= 0 && v < n ? v : 0);
  return { fin: ix(l?.fin, FINISHES.length), rim: ix(l?.rim, RIMS.length), cal: ix(l?.cal, CALIPERS.length), tint: ix(l?.tint, TINTS.length) };
}
const sameLook = (a: Look | undefined, b: Look) => JSON.stringify(cleanLook(a)) === JSON.stringify(b);
/** A car a player owns (kept with their account's progress, so it follows them to another city). */
export type Owned = { id: string; cls: string; color: number; plate: string; ins: boolean; mods: Mods; look?: Look; km?: number; got?: number };
export type Job = { k: 'taxi' | 'delivery' | 'recovery'; st: 'pickup' | 'go'; px: number; pz: number; dx: number; dz: number; from: string; to: string; dist: number; t0: number; until: number; car?: string; cond0?: number };
export type Convoy = { id: string; x: number; z: number; hd: number; i: number; hp: number; st: 'moving' | 'stopped' | 'cracked' | 'arrived'; crack: number; t: number; idle: number; ends: number };
export type Run = { id: string; i: number; t0: number; score: number; heat: string };
export type Cmd =
  | { t: 'buy' | 'sell' | 'chop' | 'insure' | 'mod' | 'fetch' | 'release' | 'job' | 'race' | 'quit' | 'use' | 'paint'; cls?: string; color?: number; k?: string; id?: string; look?: Look; n?: number }
  | { t: 'eat' | 'medkit'; k?: 'buy' | 'use'; n?: number }
  | { t: 'life'; k: 'refill' | 'buy'; n?: number }
  | { t: 'shield'; k: 'buy' | 'up' | 'down'; w: 'g' | 'c'; n?: number }
  | { t: 'throw'; x?: number; z?: number; ry?: number; n?: number }
  | { t: 'strip'; k: 'open' | 'join' | 'leave' | 'go'; stake?: number; bots?: number; n?: number }
  | { t: 'sniper'; k: 'accept' | 'arrive' | 'fire' | 'leave'; id: string; yaw?: number; pitch?: number; n?: number }
  | { t: 'solo'; k: 'tag' | 'buy' | 'collect'; id: string; n?: number }
  | { t: 'shop'; k: string; id?: string; item?: string; n?: number }
  | { t: 'join'; name: string; side: Side; bot?: boolean; gd?: number; n?: number }
  | { t: 'pos'; x: number; z: number; ry?: number; a?: number; em?: number; n?: number }
  | { t: 'veh'; on: boolean; kind?: string; vid?: string; slot?: { x: number; z: number; k: string }; jack?: { x: number; z: number; k: string; c?: number }; color?: number; n?: number }
  | { t: 'breakin'; x: number; z: number; k: string; noise?: number; n?: number }
  | { t: 'offence'; k: string; n?: number }
  | { t: 'respray'; color: number; n?: number }
  | { t: 'vdmg'; s: number; n?: number }
  | { t: 'ram'; u: string; s: number; n?: number }
  | { t: 'repair'; n?: number }
  | { t: 'hurt'; dmg: number; n?: number }
  | { t: 'start'; site: string; n?: number }
  | { t: 'hit'; to: string; dmg: number; k?: string; ry?: number; n?: number }
  | { t: 'arrest'; to: string; n?: number }
  | { t: 'bribe'; n?: number }
  | { t: 'dig'; n?: number }
  | { t: 'distract'; n?: number }
  | { t: 'leave'; n?: number }
  | { t: 'loadout'; w: string[]; a: string[]; n?: number }
  | { t: 'equip'; s: number; n?: number }
  | { t: 'reload'; n?: number }
  | { t: 'shoot'; to?: string; ry: number; aim?: boolean; n?: number; x?: number; z?: number }
  | { t: 'havoc'; k: string; id?: string; n?: number }
  | { t: 'relic'; k: string; n?: number }
  | { t: 'donate'; k: string; n?: number }
  | { t: 'play'; k: 'go' | 'quit'; id?: string; not?: string; n?: number }
  | { t: 'bank'; k: 'deposit' | 'withdraw' | 'send'; amt?: number; to?: string; rid?: string; n?: number }
  | { t: 'drop'; n?: number }
  | { t: 'pickup'; id: string; n?: number };
export type Result = { ok: boolean; why?: string; a?: any };
/**
 * A decided outcome the authority reports to whoever hosts it (server/war.ts scores the global war from these). Only
 * the authority creates them, from its own state: an incident it resolved, an arrest it completed, an escape it
 * allowed, a change of who controls the district. Nothing a client sends becomes one directly.
 */
export type WarEvent =
  | { k: 'incident'; inc: string; type: IncType; site: string; winner: Side; reason: string; by: string[]; heroes: string[] }
  | { k: 'arrest'; who: string; by: string }
  | { k: 'escape'; who: string; how: 'bribe' | 'tunnel' }
  | { k: 'district'; from: CityStatus; to: CityStatus; control: number };

const newStats = (): Stats => ({ captures: 0, arrested: 0, escapes: 0, won: 0, lost: 0, bribes: 0, incidents: 0, rep: 0, jobs: 0, races: 0, tags: 0, marks: 0, camPb: 0, bizBought: 0, rk: 1, days: 0, stars: 0, lastDay: 0 });
const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

/** How many dance emotes there are (characters/dances.ts DANCES.length; a test checks they agree). */
export const EMOTES = 11;
export class Authority {
  s: WorldState;
  /** Building footprints (src/conflict/walls.ts). Set on the server: movement and hits through walls are refused,
   *  positions must stay in the district, and melee hits must be in front of the attacker. Solo play leaves it null. */
  walls: Walls | null = null;
  rng: () => number;
  bases: Record<Side, { x: number; z: number }>;
  /** Set by the server (server/hub.ts): decided outcomes for the global war. Solo play leaves it unset. */
  onWar: ((e: WarEvent) => void) | null = null;
  /** Deliberately off: there is not yet a crash-safe reward settlement host. */
  sniperEnabled = false;
  private lastHeld: CityStatus | '' = '';
  constructor(bases: Record<Side, { x: number; z: number }>, saved?: WorldState | null, now = Date.now() / 1000, rng = Math.random) {
    this.bases = bases;
    this.rng = rng;
    this.s =
      saved && saved.v === 1
        ? saved
        : {
            v: 1,
            now,
            seq: 0,
            nextId: 1,
            city: {
              id: 'manhattan',
              name: 'Manhattan',
              control: 40,
              status: 'HERO_CONTROLLED',
              lastEnd: 0,
              history: [],
              totals: { heroWins: 0, destroyerWins: 0, arrests: 0, escapes: 0 },
            },
            players: {},
            incidents: {},
            officers: {},
            prison: { tunnel: 0, tunnelOpenUntil: 0, distractUntil: 0, distractStart: 0, distractCool: 0, toolsTaken: [] },
            siteCool: {},
            events: [],
          };
    this.s.now = Math.max(this.s.now, now);
  }
  id(p: string) {
    return p + this.s.nextId++;
  }
  /** W9: what the Hero's own screen needs for the help button (the reason it is off, today's numbers). */
  dnView(p: Player) {
    const d = dnDay(this as any, p);
    return { why: dnWhy(this as any, p), on: p.dn ? { got: p.dn.got, sum: p.dn.sum } : null, today: d.sum, left: Math.max(0, DONATE.perDay - d.n), at: p.dnAt ?? -1e9 };
  }
  ev(k: string, m: string, o: Partial<GameEvent> = {}) {
    const e = { n: ++this.s.seq, t: this.s.now, k, m, ...o };
    this.s.events.push(e);
    if (this.s.events.length > 80) this.s.events.splice(0, this.s.events.length - 80);
    return e;
  }
  /** Players of a side that count for balance: humans who are online. */
  humans(side: Side) {
    return Object.values(this.s.players).filter((p) => p.side === side && !p.bot && p.online).length;
  }

  /** Host-only; clients cannot create contracts. Remains disabled without durable settlement. */
  openSniper(id: string, configId: string) {
    if (!this.sniperEnabled || (this.s.sniper && ['available', 'settling'].includes(this.s.sniper.status))) return false;
    this.s.sniper = makeSniperContract(id, configId, this.s.now);
    return true;
  }
  /* ---------------------------------------------------------------- commands */
  cmd(pid: string, c: Cmd): Result {
    const s = this.s;
    const p = s.players[pid];
    if (c.t === 'join') return this.join(pid, c);
    if (!p) return { ok: false, why: 'not joined' };
    // duplicate or replayed commands are ignored
    if (typeof c.n === 'number') {
      if (c.n <= p.lastN) return { ok: false, why: 'duplicate' };
      p.lastN = c.n;
    }
    switch (c.t) {
      case 'pos':
        return this.pos(p, c.x, c.z, c.ry, c.a, c.em);
      case 'veh':
        return this.veh(p, !!c.on, c.kind, c.vid, c);
      case 'breakin':
        return this.breakin(p, c.x, c.z, c.k, c.noise);
      case 'offence':
        return this.reportOffence(p, c.k);
      case 'respray':
        return this.respray(p, c.color);
      case 'vdmg':
        return this.vdmg(p, c.s);
      case 'ram':
        return ramUnit(this as any, p, String(c.u), c.s);
      case 'repair':
        return this.repair(p);
      case 'eat':
        return this.eat(p);
      case 'medkit':
        return c.k === 'buy' ? this.buyKit(p) : this.useKit(p);
      case 'throw':
        return throwFrag(this as any, p, Number(c.x), Number(c.z), Number(c.ry));
      case 'shield':
        return shieldCmd(this as any, p, c.k, c.w);
      case 'life':
        return c.k === 'buy' ? this.buyLife(p) : this.refill(p);
      case 'buy':
        return this.buy(p, c.cls, c.color, c.look);
      case 'use':
        return this.useCar(p, c.id);
      case 'paint':
        return this.paint(p, c.id, c.color, c.look);
      case 'sell':
        return this.sell(p);
      case 'chop':
        return this.chop(p);
      case 'insure':
        return this.insure(p);
      case 'mod':
        return this.mod(p, c.k);
      case 'fetch':
        return this.fetchCar(p, c.id);
      case 'release':
        return this.releaseCar(p, c.id);
      case 'job':
        return this.startJob(p, c.k);
      case 'race':
        return this.startRun(p, c.id);
      case 'strip':
        return c.k === 'open' ? stripOpen(this as any, p, c.stake, c.bots) : c.k === 'join' ? stripJoin(this as any, p) : c.k === 'leave' ? stripLeave(this as any, p) : c.k === 'go' ? stripGo(this as any, p) : { ok: false, why: 'unknown' };
      case 'sniper': {
        const contract = s.sniper;
        if (!this.sniperEnabled || !contract || c.id !== contract.id) return { ok: false, why: 'Contract unavailable.' };
        if (c.k === 'accept') return acceptSniper(contract, p, s.now);
        if (c.k === 'arrive') return arriveSniper(contract, p, s.now);
        if (c.k === 'fire') return fireSniper(contract, p, s.now, c.yaw, c.pitch, this.walls?.clear3D?.bind(this.walls));
        if (c.k === 'leave') { leaveSniper(contract, p.id); return { ok: true }; }
        return { ok: false, why: 'Unknown contract action.' };
      }
      case 'solo':
        return soloCmd(this as any, p, c);
      case 'havoc':
        return havocCmd(this as any, p, c);
      case 'relic':
        return relicCmd(this as any, p, c);
      case 'donate':
        return donateCmd(this as any, p, c);
      case 'play':
        return playCmd(this as any, p, c);
      case 'bank':
        return bankAct(this as any, p, { k: c.k, n: c.amt, to: c.to, rid: c.rid });
      case 'shop':
        return shopCmd(this as any, p, c, WEAPONS, ARMORS);
      case 'quit':
        return this.quit(p);
      case 'hurt':
        return this.selfHurt(p, c.dmg);
      case 'start':
        return this.start(p, c.site);
      case 'hit':
        return this.hit(p, c.to, c.dmg, c.k, c.ry);
      case 'arrest':
        return this.arrest(p, c.to);
      case 'bribe':
        return this.bribe(p);
      case 'dig':
        return this.dig(p);
      case 'distract':
        return this.distract(p);
      case 'leave':
        if (s.sniper) leaveSniper(s.sniper, p.id);
        p.online = false;
        for (const [id, u] of Object.entries(s.units || {})) if (u.st === 'pursuit' && u.tgt === p.id) delete s.units![id];
        return { ok: true };
      case 'loadout':
        return this.loadout(p, c);
      case 'equip':
        return this.equip(p, c.s);
      case 'reload':
        return this.reload(p);
      case 'shoot':
        return this.shoot(p, c.to, c.ry, !!c.aim, c.x, c.z);
      case 'drop':
        return this.drop(p);
      case 'pickup':
        return this.pickup(p, c.id);
    }
    return { ok: false, why: 'unknown command' };
  }
  join(pid: string, c: { name: string; side: Side; bot?: boolean; gd?: number }): Result {
    const s = this.s;
    if (c.side !== 'h' && c.side !== 'v') return { ok: false, why: 'bad side' };
    let name = String(c.name || 'Player').replace(/[^\w .\-']/g, '').slice(0, 18) || 'Player';
    if (badName(name)) name = 'Player';
    let p = s.players[pid];
    const gd = c.gd === 0 || c.gd === 1 ? c.gd : undefined;
    if (p) {
      p.online = true;
      p.name = name;
      if (gd !== undefined) p.gd = gd;
      if (p.side !== c.side) {
        // switching sides cannot be used to dodge a sentence or an active operation
        if (p.st !== 'ACTIVE') return { ok: false, why: 'You cannot change sides while down or in custody.', a: { side: p.side } };
        if (p.inc) return { ok: false, why: 'You cannot change sides during an operation you are part of.', a: { side: p.side } };
        if (s.now < p.sideLock)
          return { ok: false, why: `You changed sides recently. You can switch again in ${Math.ceil(p.sideLock - s.now)} s.`, a: { side: p.side } };
        if (!p.bot && this.humans(c.side) >= this.humans(p.side) - 1 + CFG.balanceSlack)
          return { ok: false, why: 'That side is full. Join the other side to keep the teams fair.', a: { side: p.side } };
        p.side = c.side;
        p.sideLock = s.now + CFG.sideLock;
        this.place(p, this.spawnPoint(p.side, p.id), 0);
        if (p.kit) {
          p.kit.lo = cleanLoadout(null, p.side);
          this.rearm(p);
        }
      }
      return { ok: true, a: { side: p.side } };
    }
    if (!c.bot && this.humans(c.side) >= this.humans(c.side === 'h' ? 'v' : 'h') + CFG.balanceSlack)
      return { ok: false, why: 'That side is full. Join the other side to keep the teams fair.' };
    p = s.players[pid] = {
      id: pid,
      name,
      side: c.side,
      bot: !!c.bot,
      ...(gd !== undefined ? { gd } : {}),
      online: true,
      st: 'ACTIVE',
      hp: 140,
      max: 140,
      ...this.spawnPoint(c.side),
      pt: s.now,
      cash: CFG.startCash,
      downAt: 0,
      downBy: '',
      arrestBy: '',
      arrestStart: 0,
      arrestAt: 0,
      sentenceEnd: 0,
      cell: 0,
      px: 0,
      pz: 0,
      hasTool: false,
      tool: -1,
      backdoorUntil: 0,
      bribeLock: 0,
      bribes: [],
      escapeLock: 0,
      wantedUntil: 0,
      sideLock: 0,
      lastHit: 0,
      lastHurt: 0,
      inc: '',
      carrying: false,
      lastN: -1,
      tele: 0,
      stats: newStats(),
    };
    if (c.bot) p.max = p.hp = 70;
    return { ok: true, a: { side: p.side, created: true } };
  }
  /**
   * Where a player enters the city: a random clear spot on the street within SPAWN_R of their team's base, so people who
   * join together are spread out (and never stand inside each other). With the building footprints (server), the spot
   * is outside every building with room around it; without them (solo), a few metres around the base.
   */
  spawnPoint(side: Side, self = ''): { x: number; z: number } {
    const b = this.bases[side],
      w = this.walls;
    const clear = (x: number, z: number) =>
      w!.inDistrict(x, z, 0) &&
      w!.depth(x, z) <= 0 && w!.depth(x + 1.5, z) <= 0 && w!.depth(x - 1.5, z) <= 0 && w!.depth(x, z + 1.5) <= 0 && w!.depth(x, z - 1.5) <= 0;
    // near the opponents: a random clear spot within a minute of one of them (real players first, then bots)
    const foes = Object.values(this.s.players).filter((q) => q.id !== self && q.side !== side && q.online && q.st === 'ACTIVE');
    const real = foes.filter((q) => !q.bot);
    const pool = real.length ? real : foes;
    if (w && pool.length) {
      const [r0, r1] = CFG.spawnNear;
      const others = Object.values(this.s.players).filter((q) => q.id !== self && q.online && q.st === 'ACTIVE');
      for (let i = 0; i < 160; i++) {
        const t = pool[Math.floor(this.rng() * pool.length)];
        const a = this.rng() * Math.PI * 2,
          r = r0 + this.rng() * (r1 - r0);
        const x = t.x + Math.cos(a) * r,
          z = t.z + Math.sin(a) * r;
        if (!clear(x, z)) continue;
        if (foes.some((q) => dist(q.x, q.z, x, z) < r0)) continue; // not on top of another opponent either
        if (others.some((q) => dist(q.x, q.z, x, z) < 3)) continue;
        return { x, z };
      }
    }
    if (w)
      for (let i = 0; i < 80; i++) {
        const a = this.rng() * Math.PI * 2,
          r = 10 + this.rng() * (CFG.spawnR - 10);
        const x = b.x + Math.cos(a) * r,
          z = b.z + Math.sin(a) * r;
        if (!w.inDistrict(x, z, 0)) continue;
        if (w.depth(x, z) > 0 || w.depth(x + 1.5, z) > 0 || w.depth(x - 1.5, z) > 0 || w.depth(x, z + 1.5) > 0 || w.depth(x, z - 1.5) > 0) continue;
        return { x, z };
      }
    return { x: b.x + (this.rng() - 0.5) * 8, z: b.z + (this.rng() - 0.5) * 8 };
  }
  place(p: Player, at: { x: number; z: number }, jitter = 6) {
    p.x = at.x + (this.rng() - 0.5) * jitter;
    p.z = at.z + (this.rng() - 0.5) * jitter;
    p.pt = this.s.now;
    p.tele++;
  }
  pos(p: Player, x: number, z: number, ry?: number, a?: number, em?: number): Result {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: false, why: 'bad position' };
    const s = this.s;
    // purely visual (which move the player is swinging); damage still goes through hit()
    if ((p.st === 'ACTIVE' || p.st === 'IMPRISONED') && Number.isInteger(a) && a >= 0 && a < 1e8) p.atk = a;
    // purely visual too: the dance they are doing, on foot, free or in the prison yard
    p.em = (p.st === 'ACTIVE' || p.st === 'IMPRISONED') && !p.veh && Number.isInteger(em) && em! > 0 && em! <= EMOTES ? em : 0;
    if (p.st === 'IMPRISONED') {
      // inside the prison, local coordinates; the walls are the bounds
      const dt = Math.max(0.05, s.now - p.pt);
      const back = { ok: false, why: 'rejected', a: { x: p.px, z: p.pz } };
      if (x < YARD.bounds.x0 || x > YARD.bounds.x1 || z < YARD.bounds.z0 || z > YARD.bounds.z1 || dist(x, z, p.px, p.pz) > CFG.maxSpeed * dt + 2) return back;
      // the back corridor (west of the office door) is only open after a successful bribe
      if (x < -15.5 && (s.now >= p.backdoorUntil || Math.abs(z) > 1.8)) return { ...back, why: 'The back door is locked.' };
      p.px = x;
      p.pz = z;
      p.pt = s.now;
      return { ok: true };
    }
    if (p.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    const dt = Math.max(0.05, s.now - p.pt);
    const back = { ok: false, why: 'rejected', a: { x: p.x, z: p.z, tele: p.tele } };
    // too fast: refuse and tell the client where the authority has them
    if (dist(x, z, p.x, p.z) > (p.veh ? (VEH_VMAX[p.veh] || CFG.vehMaxSpeed) * (1 + 0.05 * (this.carOf(p)?.mods?.eng || 0)) : CFG.maxSpeed) * dt + 3) return back;
    const w = this.walls;
    if (w) {
      // inside a building, through a wall, or out of the district: refused the same way
      if (!w.inDistrict(x, z, 70)) return { ...back, why: 'out of bounds' };
      if (w.depth(x, z) > CFG.wallSlack || !w.clear(p.x, p.z, x, z, CFG.wallCut)) return { ...back, why: 'blocked' };
    }
    if (Number.isFinite(ry)) p.ry = ry;
    const k = this.kit(p);
    k.spd = k.spd * 0.5 + (dist(x, z, p.x, p.z) / dt) * 0.5;
    if (dist(x, z, p.x, p.z) > 0.5) p.hd = Math.atan2(x - p.x, z - p.z);
    // V4: sustained speeding counts when police are near enough to see it
    if (p.veh && k.spd > CFG.speeding) {
      p.spdT = (p.spdT || 0) + dt;
      if (p.spdT > CFG.speedingFor && this.policeNear(x, z, CFG.witnessR)) this.offence(p, 'speeding', 1, `${p.name} was clocked speeding.`);
    } else p.spdT = 0;
    // speed cameras: the speed is the authority's own (from accepted positions), never above what the car can do
    if (p.veh) soloMove(this as any, p, p.x, p.z, x, z, Math.min(k.spd, (VEH_VMAX[p.veh] || CFG.vehMaxSpeed) * (1 + 0.05 * (this.carOf(p)?.mods?.eng || 0))));
    // Swept collision from authority-accepted motion, never a client-reported damage value.
    // Ignore long/stale samples and the position check's rounding allowance: neither is
    // reliable enough to establish the speed or trajectory of an impact.
    if (p.veh && p.online && dt >= 0.1 && dt <= 1) {
      const dx = x - p.x, dz = z - p.z, length2 = dx * dx + dz * dz;
      const speed = Math.sqrt(length2) / dt;
      const max = (VEH_VMAX[p.veh] || CFG.vehMaxSpeed) * (1 + 0.05 * (this.carOf(p)?.mods?.eng || 0));
      if (speed >= 6 && speed <= max * 1.05) {
        const hits = p.ramHits || (p.ramHits = {});
        for (const [id, at] of Object.entries(hits)) if (s.now - at > 3) delete hits[id];
        for (const t of Object.values(s.players)) {
          if (t.id === p.id || !t.online || t.side === p.side || t.st !== 'ACTIVE' || t.veh || s.now - (hits[t.id] ?? -Infinity) < 2) continue;
          const f = Math.max(0, Math.min(1, ((t.x - p.x) * dx + (t.z - p.z) * dz) / length2));
          if (dist(p.x + f * dx, p.z + f * dz, t.x, t.z) > 1.6) continue;
          hits[t.id] = s.now;
          this.damage(t, Math.min(60, Math.max(12, (speed - 4) * 3)), p.id, 'legs');
        }
      }
    }
    p.x = x;
    p.z = z;
    if (p.veh) {
      const c = this.carOf(p);
      if (c) {
        // distance driven in a car of your own (the garage shows it)
        if (c.owner === p.id) {
          const o = this.ownedEntry(p, c);
          if (o) o.km = Math.round(((o.km || 0) + dist(x, z, c.x, c.z) / 1000) * 1000) / 1000;
        }
        c.x = x;
        c.z = z;
        if (dist(x, z, p.x, p.z) > 0.3) c.hd = p.hd;
      }
    }
    p.pt = s.now;
    return { ok: true };
  }
  /** Getting into or out of a vehicle (the classes in src/vehicles/specs.ts; each has its own top speed for the position check). */
  veh(p: Player, on: boolean, kind?: string, vid?: string, c: any = {}): Result {
    if (!on) {
      this.leaveCar(p);
      return { ok: true };
    }
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to drive now.' };
    // V6: the take can go in a car (a getaway); it stays with the driver, and is dropped if they are pulled over
    if (!kind || !Object.prototype.hasOwnProperty.call(VEH_VMAX, kind)) return { ok: false, why: 'unknown vehicle' };
    const s = this.s;
    const cars = (s.cars = s.cars || {});
    this.leaveCar(p);
    let car = vid && typeof vid === 'string' && Object.prototype.hasOwnProperty.call(cars, vid) ? cars[vid] : null;
    // a known car: the same class, near the player, and nobody else at the wheel
    if (car && (car.cls !== kind || dist(car.x, car.z, p.x, p.z) > 9)) car = null;
    if (car && car.impound) return { ok: false, why: 'That car is in the police pound.' };
    // V5: another player's own car stays locked to everyone else; a recovery job's car is for that job's driver
    if (car && car.owner && car.owner !== p.id && s.players[car.owner]) return { ok: false, why: `Locked. It belongs to ${s.players[car.owner].name}.` };
    if (car && car.job && car.job !== p.id) return { ok: false, why: 'Someone else is sent to fetch that car.' };
    if (car && car.driver && car.driver !== p.id && s.players[car.driver]?.online && s.players[car.driver]?.car === car.id)
      return { ok: false, why: 'Someone is already driving that.' };
    let how = '';
    if (!car) {
      // a parked car in the street (theft) or a driver pulled out of traffic (carjacking): the authority checks both
      if (c.slot) {
        const r = this.takeParked(p, kind, c.slot);
        if (!r.ok) return r;
        how = r.how;
      } else if (c.jack) {
        const r = this.jack(p, kind, c.jack);
        if (!r.ok) return r;
        how = 'jacked';
      }
      else return { ok: false, why: 'Which car? Walk up to one first.' };
      car = { id: this.id('car'), cls: kind, x: p.x, z: p.z, cond: 100, driver: '', at: s.now, plate: this.plate(), hist: [] };
      const col = Number(c.color);
      if (Number.isInteger(col) && col >= 0 && col <= 0xffffff) car.color = col;
      if (how) {
        car.stolen = true;
        car.owner = '';
        if (how.includes('alarm')) car.alarmUntil = s.now + 25;
        this.carLog(car, how, p.name);
      }
      cars[car.id] = car;
      this.pruneCars();
    }
    car.driver = p.id;
    car.at = s.now;
    p.veh = kind;
    p.car = car.id;
    return { ok: true, a: { vid: car.id, cond: Math.round(car.cond), plate: car.plate, stolen: !!car.stolen, how, heat: p.heat || 0, alarm: (car.alarmUntil || 0) > s.now } };
  }
  /* ---------------------------------------------------------------- V4: offences, police on the road */
  policeNear(x: number, z: number, r: number) {
    for (const u of Object.values(this.s.units || {})) if (dist(u.x, u.z, x, z) < r) return u;
    for (const o of Object.values(this.s.officers)) if (o.st !== 'gone' && o.st !== 'down' && dist(o.x, o.z, x, z) < r) return o;
    return null;
  }
  /** An offence: once per kind per offenceGap, heat up by n, and the witnesses' description of the player's car. */
  offence(p: Player, k: string, n: number, msg = '') {
    const s = this.s;
    p.offT = p.offT || {};
    if ((p.offT[k] || -1e9) > s.now - CFG.offenceGap) return false;
    p.offT[k] = s.now;
    this.addHeat(p, n);
    this.rep(p, -n);
    if (msg) this.ev('offence', msg, { to: p.id });
    return true;
  }
  /** What a witness saw: the car (if any) and where it went. The car's record is flagged too. */
  describe(p: Player) {
    const c = this.carOf(p);
    p.desc = c
      ? { cls: c.cls, color: c.color ?? -1, plate: c.plate || '', x: p.x, z: p.z, hd: p.hd || 0, t: this.s.now }
      : { cls: '', color: -1, plate: '', x: p.x, z: p.z, hd: p.hd || 0, t: this.s.now, foot: true };
    p.desc.where = roadName(p.x, p.z);
    p.desc.dir = heading(p.hd || 0);
    if (c) c.flagged = true;
  }
  /** Offences only the player's own game can see (red lights, hitting someone and driving off). They can only add to
   * the player's heat, so a client that keeps quiet gains nothing it could not get by driving carefully. */
  reportOffence(p: Player, k: string): Result {
    const H: Record<string, [number, string]> = {
      red: [1, 'ran a red light'],
      hitrun: [1, 'drove off after a crash'],
      ped: [2, 'hit a pedestrian'],
      crash: [0, 'crashed into another car'],
      civ: [2, 'killed a passer-by'],
    };
    // a killed passer-by can be reported on foot too; the rest are driving offences
    if (!H[k] || (!p.veh && k !== 'civ') || p.st !== 'ACTIVE') return { ok: false, why: 'bad report' };
    const [n, what] = H[k];
    const witnessed = !!this.policeNear(p.x, p.z, CFG.witnessR) || n >= 2;
    if (witnessed && n > 0) this.offence(p, k, n, `Police: ${p.name} ${what}.`);
    return { ok: true, a: { heat: p.heat || 0 } };
  }
  /** A new paint job at a garage: the car no longer fits the description on file. Credits only. */
  respray(p: Player, color: number): Result {
    const c = this.carOf(p);
    if (!c) return { ok: false, why: 'Drive the car into a garage first.' };
    if (!GARAGES.find((q) => dist(q.x, q.z, p.x, p.z) < CFG.repairRange)) return { ok: false, why: 'There is no garage here.' };
    if (this.kit(p).spd > 2.5) return { ok: false, why: 'Stop the car first.' };
    if (!Number.isInteger(color) || color < 0 || color > 0xffffff) return { ok: false, why: 'bad colour' };
    if (this.policeNear(p.x, p.z, CFG.seeR)) return { ok: false, why: 'Not with the police watching.' };
    if (p.cash < CFG.respray) return { ok: false, why: `A respray is $${CFG.respray}. You have ${p.cash}.` };
    p.cash -= CFG.respray;
    c.color = color;
    c.flagged = false;
    if (p.desc && !p.desc.foot && p.desc.plate === c.plate) p.desc.color = -2; // the colour on file no longer matches
    this.carLog(c, 'resprayed');
    return { ok: true, a: { color, cash: p.cash } };
  }
  /** Does what a unit sees match what it is looking for? A described car is recognised at seeR; another car only up
   * close; someone on foot at seeFoot. A flagged car (reported before, never resprayed) is recognised anyway. */
  recognise(u: Unit, p: Player) {
    const d = dist(u.x, u.z, p.x, p.z);
    const c = this.carOf(p);
    if (this.walls && !this.walls.clear(u.x, u.z, p.x, p.z, CFG.wallSlack)) return false;
    if (!c) return d < CFG.seeFoot;
    const fits = !!p.desc && !p.desc.foot && p.desc.cls === c.cls && p.desc.color === (c.color ?? -1);
    return d < (fits || c.flagged ? CFG.seeR : CFG.seeOther);
  }
  tickPolice(dt: number) {
    const s = this.s;
    const units = (s.units = s.units || {});
    // Saved sessions may contain obsolete routine patrols; police units exist only for a response.
    for (const [id, u] of Object.entries(units)) if (u.st === 'patrol') delete units[id];
    // units drive the street grid (an L through intersections, never through a block): src/vehicles/grid.ts
    const move = (u: Unit, tx: number, tz: number, spd: number) => {
      let left = spd * dt;
      for (let i = 0; i < 4 && left > 1e-3; i++) {
        if (dist(u.x, u.z, tx, tz) < 0.5) return true;
        const w = nextWaypoint(u.x, u.z, tx, tz);
        const d = dist(u.x, u.z, w.x, w.z);
        if (d < 1e-3) break;
        const k = Math.min(1, left / d);
        u.hd = Math.atan2(w.x - u.x, w.z - u.z);
        u.x += (w.x - u.x) * k;
        u.z += (w.z - u.z) * k;
        left -= d * k;
      }
      return dist(u.x, u.z, tx, tz) < 3;
    };
    // A report can send a car to the reported location even without identifying a suspect.
    // The car never follows or arrests a player. Each district has a cooldown, and the
    // response expires independently of the player case.
    const publicEvents = s.city.publicThreat?.events || [];
    const cooldown = s.city.investigationCooldown || (s.city.investigationCooldown = {});
    for (const key of Object.keys(cooldown)) if (cooldown[key] <= s.now - 900) delete cooldown[key];
    const currentDistricts = new Set(Object.values(units).filter(u => u.st === 'investigation').map(u => u.tgt));
    for (const [key, score] of Object.entries(s.city.districtThreat || {})) {
      if (score < 20 || currentDistricts.has(key) || (cooldown[key] || 0) > s.now || currentDistricts.size >= 3) continue;
      const latest = [...publicEvents].reverse().find(e => districtKey(e.x, e.z) === key && s.now - e.at < 180);
      if (!latest) continue;
      const start = dist(PRECINCT.x, PRECINCT.z, latest.x, latest.z) >= 200 ? PRECINCT : PATROL.reduce((a, b) => dist(b.x, b.z, latest.x, latest.z) > dist(a.x, a.z, latest.x, latest.z) ? b : a);
      const origin = snapRoad(start.x, start.z);
      const u: Unit = { id: this.id('unit'), x: origin.x, z: origin.z, st: 'investigation', tgt: key, wp: 0, lkx: latest.x, lkz: latest.z, seen: s.now + 90 };
      units[u.id] = u;
      cooldown[key] = s.now + 180;
      currentDistricts.add(key);
    }
    // suspects: anyone with heat in the city gets up to that many units (at most 4) looking for them
    const wanted = Object.values(s.players).filter((p) => (p.heat || 0) >= 3 && p.st === 'ACTIVE' && p.online && !!p.desc);
    // the chase clock (cops.ts): heat gone, the clock stops; run out, the police give up
    for (const p of Object.values(s.players)) if (!(p.heat || 0) && p.chaseAt) p.chaseAt = 0;
    for (const p of wanted) {
      if (chaseClock(this as any, p)) continue;
      const mine = Object.values(units).filter((u) => u.st === 'pursuit' && u.tgt === p.id);
      const want = Math.min(4, p.heat || 0);
      // after a cruiser is wrecked, its replacement takes a while
      for (let i = mine.length; i < want && !((p.copCool || 0) > s.now); i++) {
        // the nearest patrol answers; otherwise a car comes out of the precinct
        // Never materialize at the suspect: start at the precinct, or a distant station when nearby.
        const start = dist(PRECINCT.x, PRECINCT.z, p.x, p.z) >= 200 ? PRECINCT : PATROL.reduce((a, b) => dist(b.x, b.z, p.x, p.z) > dist(a.x, a.z, p.x, p.z) ? b : a);
        const origin = snapRoad(start.x, start.z);
        const u: Unit = { id: this.id('unit'), x: origin.x, z: origin.z, st: 'pursuit', tgt: p.id, wp: 0, lkx: 0, lkz: 0, seen: 0 };
        u.st = 'pursuit';
        u.tgt = p.id;
        u.lkx = u.skx = p.desc ? p.desc.x : p.x;
        u.lkz = u.skz = p.desc ? p.desc.z : p.z;
        units[u.id] = u;
      }
      for (const u of mine.slice(want)) delete units[u.id];
    }
    for (const u of Object.values(units)) {
      if (u.st === 'wreck') continue;
      if (u.st === 'investigation') {
        if (s.now >= u.seen) delete units[u.id];
        else move(u, u.lkx, u.lkz, CFG.unitSpeed);
        continue;
      }
      if ((u.st as string) === 'escort') {
        const cv = s.convoy;
        if (!cv || cv.id !== u.tgt) {
          delete units[u.id];
          continue;
        }
        // one ahead of the van, one behind, along its heading
        const off = u.wp === 0 ? 12 : -12;
        move(u, cv.x + Math.sin(cv.hd) * off, cv.z + Math.cos(cv.hd) * off, CFG.convoySpeed + 6);
        continue;
      }
      if (u.st === 'patrol') {
        const w = PATROL[u.wp % PATROL.length];
        if (move(u, w.x, w.z, 11)) u.wp = (u.wp + 1) % PATROL.length;
        continue;
      }
      const p = s.players[u.tgt];
      if (!p || (p.heat || 0) < 3 || p.st !== 'ACTIVE' || !p.online || !p.desc) {
        // called off: back on patrol (extra cars go home)
        delete units[u.id];
        continue;
      }
      const sees = this.recognise(u, p);
      if (sees) {
        u.lkx = u.skx = p.x;
        u.lkz = u.skz = p.z;
        u.seen = s.now;
        p.seenAt = s.now;
        p.heatAt = s.now; // seen: the heat does not cool
        this.describe(p);
      }
      // in sight: close in at the suspect's own pace; otherwise search where they were last seen
      const chase = u.seen > 0 && s.now - u.seen < 2;
      // on the suspect: each cruiser holds its own place in line behind them (cops.ts), never on top of them
      // (rank: how many of the cars on this suspect are nearer to them than this one)
      const du = dist(u.x, u.z, p.x, p.z);
      const rank = Object.values(units).filter((q) => q !== u && q.st === 'pursuit' && q.tgt === p.id && dist(q.x, q.z, p.x, p.z) < du).length;
      const spot = chaseSpot(p, rank);
      const there = move(u, chase ? spot.x : u.lkx, chase ? spot.z : u.lkz, chase ? Math.max(CFG.unitSpeed, this.kit(p).spd + 3) : CFG.unitSpeed);
      // reached the last sighting and nobody there: sweep the nearby streets (a point on a road within ~90 m of it)
      if (there && !chase) {
        // (always round the same sighting, so the search does not wander off; the authority's own random numbers)
        if (u.skx === undefined) ((u.skx = u.lkx), (u.skz = u.lkz));
        const a = this.rng() * Math.PI * 2,
          r = 40 + this.rng() * 50,
          o = p.desc || { x: u.skx!, z: u.skz! },
          q = snapRoad(o.x + Math.sin(a) * r, o.z + Math.cos(a) * r);
        u.lkx = q.x;
        u.lkz = q.z;
      }
    }
    // wrecks burn, cruisers keep apart (cops.ts)
    tickCops(this as any);
    // busted: stopped (or on foot, slow) next to a unit that sees them
    for (const p of wanted) {
      if (!(p.heat || 0)) continue;
      const u = Object.values(units).find((q) => q.st === 'pursuit' && q.tgt === p.id && dist(q.x, q.z, p.x, p.z) < CFG.bustR && this.recognise(q, p));
      if (u && this.kit(p).spd < 2) p.bustT = (p.bustT || 0) + dt;
      else p.bustT = 0;
      if ((p.bustT || 0) >= CFG.bustTime) this.bust(p);
    }
    // a roadblock ahead of a suspect the police are on to (heat 3+), one at a time, for a minute
    s.blocks = s.blocks || {};
    for (const k of Object.keys(s.blocks)) if (s.blocks[k].until < s.now) delete s.blocks[k];
    for (const p of wanted)
      if ((p.heat || 0) >= 3 && p.veh && s.now - (p.seenAt || -1e9) < 3 && !Object.values(s.blocks).some((b) => b.tgt === p.id)) {
        const hd = p.hd || 0;
        const r = snapRoad(p.x + Math.sin(hd) * 140, p.z + Math.cos(hd) * 140);
        // the road's own direction there: the cars park across it
        const g0 = toGrid(r.x, r.z),
          up = fromGrid(g0.s + (r.ave ? 1 : 0), g0.t + (r.ave ? 0 : 1));
        const b = { id: this.id('blk'), x: r.x, z: r.z, hd: Math.atan2(up.x - r.x, up.z - r.z), until: s.now + 60, tgt: p.id };
        s.blocks[b.id] = b;
        this.ev('roadblock', 'Police are setting up a roadblock ahead of you.', { to: p.id });
      }
  }
  /** Pulled over: the car is impounded; a Destroyer goes to prison, a Hero pays a fine. The record stays. */
  bust(p: Player) {
    const s = this.s;
    p.bustT = 0;
    const c = this.carOf(p);
    if (c) {
      c.impound = true;
      c.x = PRECINCT.x;
      c.z = PRECINCT.z;
      this.carLog(c, 'impounded');
    }
    this.leaveCar(p);
    this.clearThreat(p);
    if (p.side === 'v') {
      p.st = 'DOWNED';
      p.downAt = s.now;
      p.downBy = '';
      this.completeArrest(p, 'the police', '');
    } else {
      const f = Math.min(p.cash, CFG.fine);
      p.cash -= f;
      this.ev('busted', `Pulled over. The car is impounded and you pay a $${f} fine.`, { to: p.id });
    }
    p.desc = undefined;
  }
  /* ---------------------------------------------------------------- V5: the car trade, jobs, events, reputation */
  /** Driving reputation: up for jobs and events done well, down for offences. Never below 0. */
  rep(p: Player, n: number) {
    p.stats.rep = Math.max(0, Math.min(999, (p.stats.rep || 0) + n));
  }
  owns(p: Player, c: VCar | null | undefined) {
    return !!c && c.owner === p.id && !!(p.garage || []).find((o) => o.id === c.id);
  }
  ownedEntry(p: Player, c: VCar) {
    return (p.garage || []).find((o) => o.id === c.id);
  }
  syncOwned(p: Player, c: VCar) {
    const o = this.ownedEntry(p, c);
    if (o) Object.assign(o, { cls: c.cls, color: c.color ?? 0, plate: c.plate || '', ins: !!c.ins, mods: { ...(c.mods || {}) }, look: cleanLook(c.look) });
  }
  stopped(p: Player) {
    return this.kit(p).spd < 2.5;
  }
  /** Buy a new car at the dealer. Credits only; the car is the buyer's, on the dealer's lot. */
  buy(p: Player, cls?: string, color?: number, look?: Look): Result {
    const s = this.s;
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to do that now.' };
    if (dist(p.x, p.z, DEALER.x, DEALER.z) > CFG.tradeR + 10) return { ok: false, why: `Buy cars at ${DEALER.name}, ${DEALER.where}.` };
    if (!cls || !Object.prototype.hasOwnProperty.call(PRICES, cls)) return { ok: false, why: 'They do not sell that.' };
    const price = PRICES[cls];
    if ((p.stats.rep || 0) < (REP_NEED[cls] || 0)) return { ok: false, why: `The dealer wants a driving reputation of ${REP_NEED[cls]} for that one. Yours is ${p.stats.rep || 0}.` };
    if ((p.garage || []).length >= CFG.ownedMax) return { ok: false, why: `You own ${CFG.ownedMax} cars already. Sell one first.` };
    if (p.cash < price) return { ok: false, why: `It is $${price}. You have ${p.cash}.` };
    // a second tap (or a resent command) while the first sale goes through buys nothing
    if (s.now - (p.buyAt || -1e9) < CFG.buyGap) return { ok: false, why: 'One moment: the paperwork for your last car is still going through.' };
    p.buyAt = s.now;
    p.cash -= price;
    const cars = (s.cars = s.cars || {});
    const col = Number.isInteger(color) && color! >= 0 && color! <= 0xffffff ? color! : 0x2a3a5c;
    // owned cars keep their id from city to city: made unique, not from this city's counter
    const lk = cleanLook(look);
    const c: VCar = { id: 'own' + Math.floor(this.rng() * 1e9).toString(36) + Math.floor(s.now * 1000).toString(36), cls, x: DEALER.lot.x, z: DEALER.lot.z, cond: 100, driver: '', at: s.now, plate: this.plate(), color: col, owner: p.id, mods: {}, look: lk };
    cars[c.id] = c;
    this.carLog(c, 'sold new', p.name);
    (p.garage = p.garage || []).push({ id: c.id, cls, color: col, plate: c.plate!, ins: false, mods: {}, look: lk, km: 0, got: Math.round(s.now) });
    p.stats.activeCar = c.id; // the new car is the one in use
    this.ev('trade', `${DEALER.name}: your new ${cls} is on the lot, plate ${c.plate}.`, { to: p.id });
    return { ok: true, a: { vid: c.id, cls, color: col, look: lk, plate: c.plate, x: c.x, z: c.z, hd: DEALER.lot.hd, cash: p.cash, price } };
  }
  /** Sell the car you are sitting in, if it is yours, to the dealer. */
  sell(p: Player): Result {
    const c = this.carOf(p);
    if (!c || !this.owns(p, c)) return { ok: false, why: 'Drive a car you own to the dealer.' };
    if (dist(p.x, p.z, DEALER.x, DEALER.z) > CFG.tradeR + 10) return { ok: false, why: `${DEALER.name} is at ${DEALER.where}.` };
    if (!this.stopped(p)) return { ok: false, why: 'Stop the car first.' };
    const mods = Object.entries(c.mods || {}).reduce((a, [k, l]) => a + (MODS[k] || []).slice(0, l || 0).reduce((x, y) => x + y, 0), 0);
    const got = Math.round(PRICES[c.cls] * CFG.sellK * (0.4 + (0.6 * c.cond) / 100) + mods * 0.3);
    p.cash += got;
    p.garage = (p.garage || []).filter((o) => o.id !== c.id);
    this.leaveCar(p);
    delete this.s.cars![c.id];
    this.ev('trade', `${DEALER.name} buys the ${c.cls} for $${got}.`, { to: p.id });
    return { ok: true, a: { got, cash: p.cash, gone: c.id } };
  }
  /** A stolen car broken up for parts. No questions asked, but not with police watching. */
  chop(p: Player): Result {
    const c = this.carOf(p);
    if (!c) return { ok: false, why: 'Bring a car.' };
    if (dist(p.x, p.z, CHOP.x, CHOP.z) > CFG.tradeR + 10) return { ok: false, why: `The chop shop is at ${CHOP.where}.` };
    if (!c.stolen || c.owner) return { ok: false, why: 'They only take cars with no owner asking after them.' };
    if (c.cls === 'police') return { ok: false, why: 'Nobody will touch a police car.' };
    if (!this.stopped(p)) return { ok: false, why: 'Stop the car first.' };
    if (this.policeNear(p.x, p.z, CFG.seeR)) return { ok: false, why: 'Not with the police watching.' };
    const got = Math.round((PRICES[c.cls] || 1000) * CFG.chopK * (0.4 + (0.6 * c.cond) / 100));
    p.cash += got;
    this.leaveCar(p);
    delete this.s.cars![c.id];
    this.ev('trade', `${CHOP.name} breaks up the ${c.cls} for $${got}.`, { to: p.id });
    return { ok: true, a: { got, cash: p.cash, gone: c.id } };
  }
  insure(p: Player): Result {
    const c = this.carOf(p);
    if (!c || !this.owns(p, c)) return { ok: false, why: 'Only a car you own can be insured.' };
    const at = dist(p.x, p.z, DEALER.x, DEALER.z) < CFG.tradeR + 10 || GARAGES.some((g) => dist(g.x, g.z, p.x, p.z) < CFG.repairRange);
    if (!at) return { ok: false, why: 'Insure it at the dealer or a garage.' };
    if (c.ins) return { ok: false, why: 'It is insured already.' };
    const price = Math.round(PRICES[c.cls] * CFG.insureK);
    if (p.cash < price) return { ok: false, why: `Insurance is $${price}. You have ${p.cash}.` };
    p.cash -= price;
    c.ins = true;
    this.syncOwned(p, c);
    return { ok: true, a: { ins: true, price, cash: p.cash } };
  }
  /** An upgrade at a garage, for a car you own. */
  mod(p: Player, k?: string): Result {
    const c = this.carOf(p);
    if (!c || !this.owns(p, c)) return { ok: false, why: 'Upgrades are for cars you own.' };
    if (!k || !MODS[k]) return { ok: false, why: 'unknown upgrade' };
    if (!GARAGES.some((g) => dist(g.x, g.z, p.x, p.z) < CFG.repairRange)) return { ok: false, why: 'Upgrades are fitted at a garage.' };
    if (!this.stopped(p)) return { ok: false, why: 'Stop the car first.' };
    const m = (c.mods = c.mods || {});
    const lv = (m as any)[k] || 0;
    if (lv >= MODS[k].length) return { ok: false, why: 'That is fully upgraded.' };
    const price = MODS[k][lv];
    if (p.cash < price) return { ok: false, why: `That is $${price}. You have ${p.cash}.` };
    p.cash -= price;
    (m as any)[k] = lv + 1;
    this.carLog(c, 'upgraded ' + k);
    this.syncOwned(p, c);
    return { ok: true, a: { mods: { ...m }, price, cash: p.cash } };
  }
  /** A clear place for a car on the street next to (x, z): the road's parking lane or edge, outside every building,
   * clear of other cars, police units and the convoy, within useR of the player. Null if there is none. */
  spawnSpot(x: number, z: number, skip = '') {
    const s = this.s;
    const r = snapRoad(x, z);
    const g0 = toGrid(r.x, r.z);
    // the road's direction there (along the avenue or the street) and its side
    const up = fromGrid(g0.s + (r.ave ? 1 : 0), g0.t + (r.ave ? 0 : 1));
    const hd = Math.atan2(up.x - r.x, up.z - r.z);
    const fx = Math.sin(hd),
      fz = Math.cos(hd),
      sx = Math.cos(hd),
      sz = -Math.sin(hd);
    // start level with the player
    const along0 = (x - r.x) * fx + (z - r.z) * fz;
    const others: { x: number; z: number }[] = [
      ...Object.values(s.cars || {}).filter((c) => c.id !== skip && !c.impound),
      ...Object.values(s.units || {}),
      ...Object.values(s.blocks || {}),
      ...(s.convoy ? [s.convoy] : []),
    ];
    for (const da of [0, 7, -7, 14, -14, 21, -21])
      for (const side of [5.5, -5.5, 3.2, -3.2]) {
        const a = along0 + da;
        const px = r.x + fx * a + sx * side,
          pz = r.z + fz * a + sz * side;
        if (dist(px, pz, x, z) > CFG.useR) continue;
        if (others.some((o) => dist(o.x, o.z, px, pz) < 6.5)) continue;
        const w = this.walls;
        if (w) {
          let clear = w.inDistrict(px, pz, 70);
          // the car's footprint (4.8 x 2 m) and a person's step to its door
          for (const [u, v] of [[0, 0], [2.6, 0], [-2.6, 0], [0, 1.6], [0, -1.6], [0, side > 0 ? -2.6 : 2.6]])
            if (clear && w.depth(px + fx * u + sx * v, pz + fz * u + sz * v) > 0.05) clear = false;
          if (!clear) continue;
        }
        return { x: px, z: pz, hd };
      }
    return null;
  }
  /** Showroom "use this car": one of your cars becomes the car in use, brought to the street beside you. The car you
   * were using before goes back to your garage (it leaves the street), so there is never more than one of yours out
   * at a time. The authority picks the place; the client is never trusted with it. */
  useCar(p: Player, id?: string): Result {
    const s = this.s;
    const o = (p.garage || []).find((q) => q.id === id);
    if (!o) return { ok: false, why: 'That is not one of your cars.' };
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to do that now.' };
    if (p.veh) return { ok: false, why: 'Get out of this car first.' };
    if ((p.heat || 0) > 0) return { ok: false, why: 'Not while the police are looking for you.' };
    const cars = (s.cars = s.cars || {});
    let c = cars[o.id];
    if (c && c.impound) return { ok: false, why: `It is impounded. Get it back at ${IMPOUND.where}.` };
    if (c && c.driver && c.driver !== p.id) return { ok: false, why: 'Someone is driving it.' };
    // already right here: nothing to bring
    if (c && dist(c.x, c.z, p.x, p.z) < CFG.useR) {
      p.stats.activeCar = o.id;
      return { ok: true, a: { vid: c.id, cls: c.cls, color: c.color, look: cleanLook(c.look), plate: c.plate, x: c.x, z: c.z, hd: c.hd ?? 0, cond: Math.round(c.cond), cash: p.cash, gone: [], here: true } };
    }
    if (s.now - (p.useAt || -1e9) < CFG.useGap) return { ok: false, why: `Your last car is still on its way (${Math.ceil(CFG.useGap - (s.now - (p.useAt || 0)))} s).` };
    if (p.cash < CFG.fetchFee) return { ok: false, why: `Delivery is $${CFG.fetchFee}. You have ${p.cash}.` };
    const at = this.spawnSpot(p.x, p.z, o.id);
    if (!at) return { ok: false, why: 'There is no clear space on the street here. Walk to the kerb of a road and try again.' };
    p.cash -= CFG.fetchFee;
    p.useAt = s.now;
    // the car in use before this one goes back to the garage (off the street), unless someone is in it
    const gone: string[] = [];
    for (const q of p.garage || []) {
      const old = cars[q.id];
      if (q.id === o.id || !old || old.driver || old.impound) continue;
      delete cars[q.id];
      gone.push(q.id);
    }
    if (!c) c = cars[o.id] = { id: o.id, cls: o.cls, x: 0, z: 0, cond: 100, driver: '', at: s.now, plate: o.plate, color: o.color, owner: p.id, ins: o.ins, mods: { ...o.mods }, look: cleanLook(o.look) };
    c.x = at.x;
    c.z = at.z;
    c.hd = at.hd;
    c.at = s.now;
    p.stats.activeCar = o.id;
    this.carLog(c, 'brought to ' + roadName(at.x, at.z), p.name);
    return { ok: true, a: { vid: c.id, cls: c.cls, color: c.color, look: cleanLook(c.look), plate: c.plate, x: c.x, z: c.z, hd: at.hd, cond: Math.round(c.cond), cash: p.cash, gone, fee: CFG.fetchFee } };
  }
  /** Showroom paint shop: a new colour and look (finish, rims, calipers, tint) for a car you own, at a garage or the
   * dealer, for the respray price. A new colour also takes it off the police's description, like a respray. */
  paint(p: Player, id?: string, color?: number, look?: Look): Result {
    const o = (p.garage || []).find((q) => q.id === id);
    if (!o) return { ok: false, why: 'That is not one of your cars.' };
    const at = dist(p.x, p.z, DEALER.x, DEALER.z) < CFG.tradeR + 10 || GARAGES.some((g) => dist(g.x, g.z, p.x, p.z) < CFG.repairRange + 10);
    if (!at) return { ok: false, why: 'Paint and wheels are done at a garage or at the dealer.' };
    const col = Number.isInteger(color) && color! >= 0 && color! <= 0xffffff ? color! : o.color;
    const lk = cleanLook(look);
    if (col === o.color && sameLook(o.look, lk)) return { ok: false, why: 'That is how it looks already.' };
    const c = this.s.cars?.[o.id];
    if (c && c.driver && c.driver !== p.id) return { ok: false, why: 'Someone is driving it.' };
    if (this.policeNear(p.x, p.z, CFG.seeR)) return { ok: false, why: 'Not with the police watching.' };
    if (p.cash < CFG.respray) return { ok: false, why: `That is $${CFG.respray}. You have ${p.cash}.` };
    p.cash -= CFG.respray;
    o.color = col;
    o.look = lk;
    if (c) {
      if (c.color !== col) {
        c.flagged = false;
        if (p.desc && !p.desc.foot && p.desc.plate === c.plate) p.desc.color = -2;
      }
      c.color = col;
      c.look = lk;
      this.carLog(c, 'repainted');
    }
    return { ok: true, a: { vid: o.id, color: col, look: lk, cash: p.cash, price: CFG.respray } };
  }
  /** Have one of your cars brought to the dealer or a garage you are at (it is created again in a new city). */
  fetchCar(p: Player, id?: string): Result {
    const o = (p.garage || []).find((q) => q.id === id);
    if (!o) return { ok: false, why: 'That is not one of your cars.' };
    const place = [{ name: DEALER.name, ...DEALER.lot }, ...GARAGES.map((g) => ({ name: g.name, x: g.x, z: g.z, hd: 0 }))].find((q) => dist(q.x, q.z, p.x, p.z) < CFG.tradeR + 10);
    if (!place) return { ok: false, why: 'Cars are brought to the dealer or a garage.' };
    const cars = (this.s.cars = this.s.cars || {});
    let c = cars[o.id];
    if (c && c.impound) return { ok: false, why: `It is impounded. Get it back at ${IMPOUND.where}.` };
    if (c && c.driver) return { ok: false, why: 'Someone is driving it.' };
    if (p.cash < CFG.fetchFee) return { ok: false, why: `Delivery is $${CFG.fetchFee}.` };
    p.cash -= CFG.fetchFee;
    if (!c) c = cars[o.id] = { id: o.id, cls: o.cls, x: 0, z: 0, cond: 100, driver: '', at: this.s.now, plate: o.plate, color: o.color, owner: p.id, ins: o.ins, mods: { ...o.mods } };
    c.x = place.x + 4;
    c.z = place.z;
    c.at = this.s.now;
    return { ok: true, a: { vid: c.id, cls: c.cls, color: c.color, plate: c.plate, x: c.x, z: c.z, hd: place.hd || 0, cond: Math.round(c.cond), cash: p.cash } };
  }
  /** Get an impounded car of yours back: the fee, or nothing if it is insured. */
  releaseCar(p: Player, id?: string): Result {
    const c = id ? this.s.cars?.[id] : undefined;
    if (!c || !this.owns(p, c) || !c.impound) return { ok: false, why: 'None of your cars is impounded.' };
    if (dist(p.x, p.z, IMPOUND.x, IMPOUND.z) > CFG.tradeR + 10) return { ok: false, why: `The impound counter is at ${IMPOUND.where}.` };
    const fee = c.ins ? 0 : CFG.impoundFee;
    if (p.cash < fee) return { ok: false, why: `The release fee is $${fee}.` };
    p.cash -= fee;
    c.impound = false;
    c.x = IMPOUND.lot.x;
    c.z = IMPOUND.lot.z;
    c.at = this.s.now;
    this.carLog(c, 'released');
    return { ok: true, a: { vid: c.id, cls: c.cls, color: c.color, plate: c.plate, x: c.x, z: c.z, hd: IMPOUND.lot.hd, cond: Math.round(c.cond), fee, cash: p.cash } };
  }
  /** A random point on a road (on an avenue, between two cross streets) between lo and hi metres from (x, z). */
  roadPoint(x: number, z: number, lo: number, hi: number) {
    for (let i = 0; i < 40; i++) {
      const ai = 1 + Math.floor(this.rng() * (AVE_T.length - 2));
      const si = Math.floor(this.rng() * (ST_S.length - 1));
      const q = fromGrid(ST_S[si] + 25 + this.rng() * 30, AVE_T[ai]);
      const d = dist(q.x, q.z, x, z);
      if (d >= lo && d <= hi) return q;
    }
    return fromGrid(ST_S[12], AVE_T[3]);
  }
  /** A driving job: a taxi fare (in a taxi), a parcel delivery (any car), or recovering an abandoned stolen car. */
  startJob(p: Player, k?: string): Result {
    const s = this.s;
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to work now.' };
    if (p.job) return { ok: false, why: 'Finish the job you have first.' };
    if (s.now - (p.jobAt || -1e9) < CFG.jobGap) return { ok: false, why: 'One moment.' };
    if (k !== 'taxi' && k !== 'delivery' && k !== 'recovery') return { ok: false, why: 'unknown job' };
    const c = this.carOf(p);
    if (k === 'taxi' && (!c || c.cls !== 'taxi')) return { ok: false, why: 'Fares need a taxi.' };
    if (k === 'delivery' && !c) return { ok: false, why: 'Deliveries need a car.' };
    p.jobAt = s.now;
    const a = this.roadPoint(p.x, p.z, k === 'recovery' ? 300 : 150, k === 'recovery' ? 900 : 600);
    let b: { x: number; z: number } =
      k === 'recovery' ? [...GARAGES].sort((g, h) => dist(g.x, g.z, a.x, a.z) - dist(h.x, h.z, a.x, a.z))[0] : this.roadPoint(a.x, a.z, 400, 1400);
    const job: Job = { k, st: 'pickup', px: a.x, pz: a.z, dx: b.x, dz: b.z, from: roadName(a.x, a.z), to: roadName(b.x, b.z), dist: Math.round(dist(a.x, a.z, b.x, b.z)), t0: 0, until: s.now + CFG.jobFor };
    if (k === 'recovery') {
      const cls = ['sedan', 'compact', 'suv'][Math.floor(this.rng() * 3)];
      const car: VCar = { id: this.id('car'), cls, x: a.x, z: a.z, cond: 55 + Math.round(this.rng() * 40), driver: '', at: s.now, plate: this.plate(), color: [0x141414, 0xb8bcc2, 0x1d2a4a][Math.floor(this.rng() * 3)], owner: '', stolen: true, job: p.id };
      (s.cars = s.cars || {})[car.id] = car;
      this.carLog(car, 'reported abandoned');
      job.car = car.id;
    }
    p.job = job;
    const what = k === 'taxi' ? `A fare is waiting on ${job.from}.` : k === 'delivery' ? `Pick up a parcel on ${job.from}.` : `An abandoned stolen car is on ${job.from}. Bring it to ${roadName(b.x, b.z)}.`;
    this.ev('job', what, { to: p.id });
    return { ok: true, a: { job } };
  }
  quit(p: Player): Result {
    if (p.job) {
      this.endJob(p, false, 'Job dropped.');
      return { ok: true };
    }
    if (p.run) {
      p.run = undefined;
      return { ok: true };
    }
    return { ok: false, why: 'Nothing to quit.' };
  }
  endJob(p: Player, done: boolean, msg: string) {
    const j = p.job;
    if (!j) return;
    if (j.car && this.s.cars?.[j.car]) {
      const c = this.s.cars[j.car];
      if (p.car === c.id) this.leaveCar(p);
      delete this.s.cars[j.car];
    }
    if (!done) this.rep(p, -1);
    p.job = undefined;
    this.ev('job', msg, { to: p.id });
  }
  tickJob(p: Player) {
    const j = p.job,
      s = this.s;
    if (!j) return;
    if (s.now > j.until) return this.endJob(p, false, 'Too slow: the job is gone.');
    const c = this.carOf(p);
    const here = (x: number, z: number, r: number) => dist(p.x, p.z, x, z) < r && this.stopped(p);
    if (j.st === 'pickup') {
      const ok = j.k === 'recovery' ? !!c && c.id === j.car : here(j.px, j.pz, 14) && !!c && (j.k !== 'taxi' || c.cls === 'taxi');
      if (ok) {
        j.st = 'go';
        j.t0 = s.now;
        j.cond0 = c ? c.cond : 100;
        this.ev('job', j.k === 'taxi' ? `"${j.to}, please."` : `Now to ${j.to}.`, { to: p.id });
      }
      return;
    }
    if (!here(j.dx, j.dz, 16) || !c) return;
    if (j.k === 'taxi' && c.cls !== 'taxi') return;
    if (j.k === 'recovery' && c.id !== j.car) return;
    const took = s.now - j.t0;
    let pay = j.k === 'taxi' ? 40 + j.dist * 0.12 : j.k === 'delivery' ? 30 + j.dist * 0.1 : 180 + j.dist * 0.1;
    if (j.k === 'taxi') pay *= 1 + Math.min(0.3, (p.stats.rep || 0) / 100);
    const quick = took < j.dist / 12;
    if (quick) pay *= 1.25;
    if (j.k === 'delivery') pay *= Math.max(0.2, c.cond / Math.max(1, j.cond0 || 100));
    if (j.k === 'recovery') pay *= Math.max(0.3, c.cond / 100);
    pay = Math.round(pay * this.pulseMult('rush'));
    p.cash += pay;
    p.stats.jobs = (p.stats.jobs || 0) + 1;
    this.rep(p, quick ? 3 : 2);
    this.endJob(p, true, `Job done: $${pay}${quick ? ' (quick)' : ''}.`);
  }
  /** Start an event at its start line, in a car, stopped. The clock starts after a 3 second count. */
  startRun(p: Player, id?: string): Result {
    const s = this.s;
    const e = EVENTS.find((q) => q.id === id);
    if (!e) return { ok: false, why: 'unknown event' };
    if (!this.carOf(p)) return { ok: false, why: 'Events are driven: get a car.' };
    if (p.run) return { ok: false, why: 'You are already in an event.' };
    if (dist(p.x, p.z, e.pts[0].x, e.pts[0].z) > 20 || !this.stopped(p)) return { ok: false, why: `Stop at the start line, ${e.from}.` };
    // players who start the same event within 20 s of each other race each other
    const heats = (s.heats = s.heats || {});
    let h = Object.values(heats).find((q) => q.ev === e.id && s.now - q.t < 20);
    if (!h) {
      h = { id: this.id('heat'), ev: e.id, t: s.now, n: 0, done: [] };
      heats[h.id] = h;
    }
    h.n++;
    p.run = { id: e.id, i: 1, t0: s.now + 3, score: 0, heat: h.id };
    return { ok: true, a: { run: p.run } };
  }
  tickRun(p: Player, dt: number) {
    const r = p.run,
      s = this.s;
    if (!r) return;
    const e = EVENTS.find((q) => q.id === r.id)!;
    if (!this.carOf(p)) return (p.run = undefined), void this.ev('event', 'Out of the car: event over.', { to: p.id });
    if (s.now < r.t0) {
      if (dist(p.x, p.z, e.pts[0].x, e.pts[0].z) > 22) {
        p.run = undefined;
        this.ev('event', 'False start.', { to: p.id });
      }
      return;
    }
    if (s.now - r.t0 > e.par * 2) {
      p.run = undefined;
      this.ev('event', `${e.name}: out of time.`, { to: p.id });
      return;
    }
    // drift score (drift events): the angle between where the car points (the client's reported yaw) and where the
    // authority sees it going, at speed; capped per second so no report can make up a score
    if (e.k === 'drift' && Number.isFinite(p.ry) && this.kit(p).spd > 8) {
      const slip = Math.abs(Math.atan2(Math.sin((p.ry as number) - (p.hd || 0)), Math.cos((p.ry as number) - (p.hd || 0))));
      if (slip > 0.2 && slip < 1.2) r.score += Math.min(60, this.kit(p).spd * slip * 4) * dt;
    }
    const cp = e.pts[r.i];
    if (dist(p.x, p.z, cp.x, cp.z) > 18) return;
    r.i++;
    if (r.i < e.pts.length) return;
    // finished
    const time = Math.round((s.now - r.t0) * 100) / 100;
    p.run = undefined;
    p.best = p.best || {};
    const pb = !p.best[e.id] || time < p.best[e.id];
    if (pb) p.best[e.id] = time;
    const board = ((s.board = s.board || {})[e.id] = s.board[e.id] || []);
    board.push({ name: p.name, time, score: Math.round(r.score) });
    board.sort((a, b) => (e.k === 'drift' ? b.score - a.score : a.time - b.time));
    board.splice(5);
    p.stats.races = (p.stats.races || 0) + 1;
    let pay = 0;
    const paid = (p.paidAt = p.paidAt || {});
    const fresh = s.now - (paid[e.id] || -1e9) >= CFG.raceCool;
    if (time <= e.par && fresh) {
      pay = e.k === 'drift' ? Math.min(250, Math.round(r.score / 20)) : e.pay + (time <= e.gold ? e.gpay : 0);
      paid[e.id] = s.now;
      this.rep(p, time <= e.gold ? 5 : 3);
    }
    // head to head: the first of two or more in the same heat wins a bonus
    const h = s.heats?.[r.heat];
    if (h) {
      h.done.push(p.id);
      if (h.n >= 2 && h.done.length === 1 && fresh) pay += 100;
    }
    pay = Math.round(pay * this.pulseMult('hotlap', e.id));
    p.cash += pay;
    const extra = e.k === 'drift' ? ` · drift ${Math.round(r.score)}` : '';
    playEvent(this, p, e.id, time, r.score);
    this.ev('event', `${e.name}: ${time.toFixed(2)} s${extra}${pb ? ' (personal best)' : ''}${pay ? ` · $${pay}` : time > e.par ? ` · par is ${e.par} s` : ''}.`, { to: p.id });
  }
  /* ---------------------------------------------------------------- V6: faction vehicle warfare */
  /** A Hero at the wheel boxes in a wanted Destroyer's car: stopped within pullR for pullTime, it is an arrest. */
  tickPullOver(dt: number) {
    const s = this.s;
    const heroes = Object.values(s.players).filter((q) => q.side === 'h' && q.st === 'ACTIVE' && q.veh);
    for (const d of Object.values(s.players)) {
      if (d.side !== 'v' || d.st !== 'ACTIVE' || !d.veh) {
        d.pullT = 0;
        continue;
      }
      const wanted = (d.heat || 0) > 0 || d.wantedUntil > s.now || d.carrying;
      const h = wanted && this.kit(d).spd < 2 ? heroes.find((q) => dist(q.x, q.z, d.x, d.z) < CFG.pullR) : undefined;
      d.pullT = h ? (d.pullT || 0) + dt : 0;
      if (h && d.pullT >= CFG.pullTime) {
        d.pullT = 0;
        const c = this.carOf(d);
        if (c) {
          c.impound = true;
          c.x = PRECINCT.x;
          c.z = PRECINCT.z;
          this.carLog(c, 'impounded', h.name);
        }
        if (d.carrying) this.dropLoot(d);
        this.leaveCar(d);
        d.heat = 0;
        d.st = 'DOWNED';
        d.downAt = s.now;
        d.downBy = h.id;
        this.completeArrest(d, h.name, h.id);
        this.rep(h, 3);
        this.ev('pulled', `${h.name} boxed in ${d.name}'s car and made the arrest.`, { side: 'h' });
      }
    }
  }
  /** The armoured convoy: a cash van and two police escorts on a fixed route. Destroyers ram it to a stop and hold it
   * to crack it; Heroes escort it in. Everything here is decided by the authority. */
  /** City Pulse multiplier for job or event pay while a Rush hour or Hot lap is on. */
  pulseMult(k: 'rush' | 'hotlap', ev?: string) {
    const q = this.s.pulse;
    if (!q || q.st !== 'live' || q.k !== k || this.s.now > q.until) return 1;
    if (k === 'hotlap' && q.ev !== ev) return 1;
    return q.mult || 1;
  }
  /** A road point in Midtown 120-350 m from (x, z), on open ground (never inside a building). */
  pulseSpot(x: number, z: number) {
    for (let i = 0; i < 16; i++) {
      const a = this.rng() * Math.PI * 2,
        r = 120 + this.rng() * 230;
      const q = snapRoad(x + Math.sin(a) * r, z + Math.cos(a) * r);
      const w = this.walls;
      if (w && (!w.inDistrict(q.x, q.z, 70) || w.depth(q.x, q.z) > 0)) continue;
      return { x: q.x, z: q.z };
    }
    return null;
  }
  /** City Pulse: one surprise at a time; the next is drawn at random (never the same kind twice running). */
  tickPulse() {
    const s = this.s;
    const humans = Object.values(s.players).filter((q) => !q.bot && q.st === 'ACTIVE');
    if (!humans.length) return;
    if (s.pulseNext === undefined) s.pulseNext = s.now + CFG.pulseFirst;
    const q = s.pulse;
    if (q && q.st !== 'done') {
      if (s.now > q.until) {
        if (q.k === 'bag') this.ev('pulse', q.st === 'carried' ? 'The courier bag\'s tracker went dead: nobody gets it.' : 'The courier came back for the bag.', { a: { id: q.id, end: 1 } });
        else if (q.k === 'crate') this.ev('pulse', 'The weapons crate was cleared off the street.', { a: { id: q.id, end: 1 } });
        else this.ev('pulse', `${PULSE_NAMES[q.k]} is over.`, { a: { id: q.id, end: 1 } });
        if (q.item && s.items) delete s.items[q.item];
        q.st = 'done';
        return;
      }
      if (q.k === 'bag') this.tickBag(q, humans);
      if (q.k === 'crate' && (!s.items || !s.items[q.item!]) && q.st === 'live') q.st = 'done';
      return;
    }
    if (q && q.st === 'done') {
      s.pulse = null;
      s.pulseNext = s.now + CFG.pulseGapMin + this.rng() * (CFG.pulseGapMax - CFG.pulseGapMin);
      return;
    }
    if (s.now < s.pulseNext) return;
    // what comes next: weighted, not the same as last time
    const kinds: [PulseKind, number][] = [['bag', 35], ['crate', 25], ['hotlap', 20], ['rush', 20]];
    const pool = kinds.filter(([k]) => k !== s.pulseLast);
    let roll = this.rng() * pool.reduce((a, [, w]) => a + w, 0);
    let k: PulseKind = pool[0][0];
    for (const [kk, w] of pool) if ((roll -= w) <= 0) ((k = kk), (roll = 1e9));
    const rr = this.rng();
    const rare: 0 | 1 | 2 = rr < 0.06 ? 2 : rr < 0.3 ? 1 : 0;
    const who = humans[Math.floor(this.rng() * humans.length)];
    const tag = rare ? `${RARITY[rare].toUpperCase()} · ` : '';
    const base = { id: this.id('pulse'), k, rare, t: s.now, until: s.now + CFG.pulseLife, st: 'live' as const };
    if (k === 'bag' || k === 'crate') {
      const at = this.pulseSpot(who.x, who.z);
      if (!at) return void (s.pulseNext = s.now + 20);
      const where = roadName(at.x, at.z);
      if (k === 'bag') {
        const pay = Math.round(rare === 2 ? 1500 + this.rng() * 1000 : rare === 1 ? 500 + this.rng() * 400 : 150 + this.rng() * 150);
        s.pulse = { ...base, x: at.x, z: at.z, where, pay };
        this.ev('pulse', `${tag}A courier dropped a bag at ${where}. Destroyers keep what's in it; Heroes hand it in at the precinct for a reward.`, { a: { id: s.pulse.id, x: at.x, z: at.z } });
      } else {
        const pick = rare === 2 ? ['rifle', 'sniper'] : rare === 1 ? ['smg', 'shotgun'] : ['pistol', 'shotgun'];
        const wid = pick[Math.floor(this.rng() * pick.length)];
        const W = WEAPONS[wid];
        const it: Item = { id: this.id('it'), k: 'w', w: wid, m: W.mag || 0, r: W.mag ? Math.min(W.reserve, W.mag * 2) : 0, x: at.x, z: at.z, t: s.now + CFG.pulseLife - 180 };
        (s.items = s.items || {})[it.id] = it;
        s.pulse = { ...base, x: at.x, z: at.z, where, item: it.id, w: wid };
        this.ev('pulse', `${tag}A weapons crate fell off a truck at ${where}: a ${W.name} for whoever gets there first.`, { a: { id: s.pulse.id, x: at.x, z: at.z } });
      }
    } else if (k === 'hotlap') {
      const e = EVENTS[Math.floor(this.rng() * EVENTS.length)];
      const mult = rare === 2 ? 4 : rare === 1 ? 3 : 2;
      s.pulse = { ...base, x: e.pts[0].x, z: e.pts[0].z, where: e.from, ev: e.id, mult, until: s.now + 180 };
      this.ev('pulse', `${tag}Hot lap: ${e.name} pays ×${mult} for the next 3 minutes. Start line: ${e.from}.`, { a: { id: s.pulse.id, x: e.pts[0].x, z: e.pts[0].z } });
    } else {
      const mult = rare === 2 ? 3 : 2;
      s.pulse = { ...base, x: who.x, z: who.z, where: 'all of Midtown', mult, until: s.now + 180 };
      this.ev('pulse', `${tag}Rush hour: taxi fares, deliveries and recoveries pay ×${mult} for the next 3 minutes.`, { a: { id: s.pulse.id } });
    }
    s.pulseLast = k;
  }
  /** The bag: the first to reach it takes it. A Destroyer keeps the money (and the police take an interest); a Hero
   * carries it to the precinct. Whoever carries it and goes down drops it where they fall. */
  tickBag(q: Pulse, humans: Player[]) {
    const s = this.s;
    if (q.st === 'carried') {
      const c = s.players[q.by!];
      if (!c || c.st !== 'ACTIVE') {
        if (c) ((q.x = c.x), (q.z = c.z));
        q.st = 'live';
        q.by = '';
        q.where = roadName(q.x, q.z);
        this.ev('pulse', `The courier bag is on the ground at ${q.where}.`, { a: { id: q.id, x: q.x, z: q.z } });
        return;
      }
      q.x = c.x;
      q.z = c.z;
      if (dist(c.x, c.z, PRECINCT.x, PRECINCT.z) < CFG.pulseHome) {
        const pay = Math.round(q.pay! * 1.3);
        c.cash += pay;
        this.rep(c, q.rare ? 6 : 3);
        q.st = 'done';
        this.ev('pulse', `${c.name} handed the courier bag in at the precinct: $${pay} reward.`, { side: 'h', a: { id: q.id, win: c.id, pay, rare: q.rare, end: 1 } });
      }
      return;
    }
    const g = humans.find((p) => dist(p.x, p.z, q.x, q.z) < CFG.pulseGrab);
    if (!g) return;
    if (g.side === 'v') {
      g.cash += q.pay!;
      this.addHeat(g, 1);
      q.st = 'done';
      this.ev('pulse', `${g.name} took the courier bag: $${q.pay}${q.rare === 2 ? '. JACKPOT' : ''}.`, { side: 'v', a: { id: q.id, win: g.id, pay: q.pay, rare: q.rare, end: 1 } });
    } else {
      q.st = 'carried';
      q.by = g.id;
      q.until = Math.max(q.until, s.now + 150);
      this.ev('pulse', `${g.name} has the courier bag: get it to the precinct at 8th Ave & W 54th St.`, { side: 'h', a: { id: q.id, carry: g.id } });
    }
  }
  /** A crate's weapon was picked up. */
  pulseTook(p: Player, itemId: string) {
    const q = this.s.pulse;
    if (!q || q.k !== 'crate' || q.item !== itemId || q.st !== 'live') return;
    q.st = 'done';
    this.ev('pulse', `${p.name} grabbed the ${WEAPONS[q.w!].name} from the weapons crate.`, { side: p.side, a: { id: q.id, win: p.id, rare: q.rare, end: 1 } });
  }
  tickConvoy(dt: number) {
    const s = this.s;
    const online = Object.values(s.players).filter((q) => !q.bot && q.online);
    const both = online.some((q) => q.side === 'h') && online.some((q) => q.side === 'v');
    if (s.convoyNext === undefined) s.convoyNext = s.now + CFG.convoyEvery / 2;
    let cv = s.convoy;
    if (!cv) {
      if (!both || s.now < s.convoyNext) return;
      const a = CONVOY_ROUTE[0];
      cv = s.convoy = { id: this.id('convoy'), x: a.x, z: a.z, hd: 0, i: 1, hp: CFG.convoyHp, st: 'moving', crack: 0, t: s.now, idle: 0, ends: 0 };
      this.ev('convoy', `An armoured cash van is leaving ${roadName(a.x, a.z)} for the bank at 7th Ave & W 42nd St.`, {});
      return;
    }
    const vs = Object.values(s.players).filter((q) => q.side === 'v' && q.st === 'ACTIVE');
    const hs = Object.values(s.players).filter((q) => q.side === 'h' && q.st === 'ACTIVE');
    if (cv.st === 'moving') {
      const w = CONVOY_ROUTE[cv.i];
      let left = CFG.convoySpeed * dt;
      for (let k = 0; k < 4 && left > 1e-3; k++) {
        const nw = nextWaypoint(cv.x, cv.z, w.x, w.z);
        const d = dist(cv.x, cv.z, nw.x, nw.z);
        if (d < 1e-3) break;
        const f = Math.min(1, left / d);
        cv.hd = Math.atan2(nw.x - cv.x, nw.z - cv.z);
        cv.x += (nw.x - cv.x) * f;
        cv.z += (nw.z - cv.z) * f;
        left -= d * f;
      }
      if (dist(cv.x, cv.z, w.x, w.z) < 2) {
        cv.i++;
        if (cv.i >= CONVOY_ROUTE.length) {
          cv.st = 'arrived';
          cv.ends = s.now + 20;
          const esc = hs.filter((q) => dist(q.x, q.z, cv!.x, cv!.z) < 60);
          for (const q of esc) {
            q.cash += CFG.escortPay;
            this.rep(q, 2);
          }
          this.ev('convoy', `The armoured van reached the bank.${esc.length ? ` ${esc.map((q) => q.name).join(', ')} escorted it in ($${CFG.escortPay} each).` : ''}`, { side: 'h' });
        }
      }
    } else if (cv.st === 'stopped') {
      const vin = vs.filter((q) => dist(q.x, q.z, cv!.x, cv!.z) < CFG.crackR);
      const hin = hs.some((q) => dist(q.x, q.z, cv!.x, cv!.z) < CFG.crackR);
      if (vin.length && !hin) cv.crack += dt;
      cv.idle = vin.length ? 0 : cv.idle + dt;
      if (cv.crack >= CFG.crackTime) {
        cv.st = 'cracked';
        cv.ends = s.now + 20;
        const near = vs.filter((q) => dist(q.x, q.z, cv!.x, cv!.z) < 40);
        const each = Math.floor(CFG.convoyPay / Math.max(1, near.length));
        for (const q of near) q.cash += each;
        for (const q of near) this.recordCrime(q, `convoy:${cv.id}:cracked`, 70, cv.x, cv.z, true);
        this.ev('convoy', `${near.map((q) => q.name).join(', ')} cracked the armoured van ($${each} each).`, { side: 'v' });
      } else if (cv.idle > 60) {
        // nobody working on it: the crew gets it going again
        cv.st = 'moving';
        cv.hp = 40;
        cv.crack = 0;
      }
    } else if (s.now > cv.ends) {
      for (const [k, u] of Object.entries(s.units || {})) if ((u.st as string) === 'escort' && u.tgt === cv.id) delete s.units![k];
      s.convoy = null;
      s.convoyNext = s.now + CFG.convoyEvery;
    }
  }
  /* ---------------------------------------------------------------- V3: theft, carjacking, identity */
  plate() {
    const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
    let t = '';
    for (let i = 0; i < 3; i++) t += L[Math.floor(this.rng() * L.length)];
    return t + '-' + String(Math.floor(this.rng() * 10000)).padStart(4, '0');
  }
  carLog(c: VCar, k: string, by?: string) {
    (c.hist = c.hist || []).push({ t: Math.round(this.s.now), k, ...(by ? { by } : {}) });
    if (c.hist.length > 12) c.hist.splice(0, c.hist.length - 12);
  }
  /** Legacy minor offences are capped, unverified reports; they never independently identify a suspect. */
  addHeat(p: Player, n: number) {
    this.recordCrime(p, `minor:${Math.floor(this.s.now / CFG.offenceGap)}`, Math.min(3, Math.max(0, n)), p.x, p.z, false);
  }
  /** Only authority-validated consequences call this. Identity requires a nearby, unobstructed public-site camera. */
  recordCrime(p: Player, id: string, points: number, x: number, z: number, publicReport: boolean) {
    if (!p) return false;
    const t = p.threat || (p.threat = { events: [], receipts: [] });
    const identified = publicReport && p.online && p.st === 'ACTIVE' && dist(p.x, p.z, x, z) <= 30 && (!this.walls || this.walls.clear(p.x, p.z, x, z, CFG.wallSlack));
    const added = recordThreat(t, { id, at: this.s.now, points, x, z, reported: publicReport, identified }, this.s.now);
    if (!added) return false;
    if (publicReport) {
      const global = this.s.city.publicThreat || (this.s.city.publicThreat = { events: [], receipts: [] });
      recordThreat(global, { id, at: this.s.now, points, x, z, reported: true, identified: false }, this.s.now);
    }
    const v = threatView(t, this.s.now);
    if (identified) this.describe(p);
    if (v.level >= 3 && v.identified && p.desc && !p.heat) {
      p.heat = v.level; p.heatAt = this.s.now; p.wantedUntil = this.s.now + 180;
      this.ev('threat', 'Major threat identified. Police are responding from a station.', { to: p.id });
    } else if (p.heat && v.level > p.heat) p.heat = v.level;
    return true;
  }
  /** Resolve pursuit without resurrecting already-consumed incident IDs. */
  clearThreat(p: Player) {
    const s = this.s;
    p.heat = 0; p.heatAt = s.now; p.wantedUntil = 0; p.desc = undefined; p.seenAt = 0;
    p.bustT = 0; p.chaseAt = 0; p.chaseFor = 0; p.pullT = 0; p.arrestBy = ''; p.arrestStart = 0;
    if (p.threat) p.threat.events = [];
    (p as any).emergencyNotified = false;
    for (const [id, u] of Object.entries(s.units || {})) if (u.st === 'pursuit' && u.tgt === p.id) delete s.units![id];
    for (const [id, b] of Object.entries(s.blocks || {})) if (b.tgt === p.id) delete s.blocks![id];
  }
  /** Break-ins are gone: a parked car is unlocked (get in) or locked (it stays shut). Kept as a command so an older
   * client gets a clear answer; an unlocked car needs no break-in. */
  breakin(p: Player, x: number, z: number, k: string, noise?: number): Result {
    const s = this.s;
    if (p.st !== 'ACTIVE' || p.veh) return { ok: false, why: 'Not now.' };
    if (![x, z].every(Number.isFinite) || typeof k !== 'string') return { ok: false, why: 'bad car' };
    if (dist(x, z, p.x, p.z) > BREAKIN.range) return { ok: false, why: 'Get next to the car first.' };
    const tier = tierForSlot(k, x, z);
    if (tier < 0) return { ok: false, why: 'You cannot drive that.' };
    const key = slotKey(x, z);
    if ((s.taken?.[key] || 0) > s.now) return { ok: false, why: 'That car is gone.' };
    void noise;
    if (tier > 0) return { ok: false, why: 'It is locked.' };
    return { ok: true, a: { tier, need: 0, left: 0 } };
  }
  /** Taking a parked car: next to it, the right class for that spot, and unlocked. A locked car stays shut. */
  takeParked(p: Player, kind: string, slot: { x: number; z: number; k: string }): Result & { how?: string } {
    const s = this.s;
    if (!slot || ![slot.x, slot.z].every(Number.isFinite)) return { ok: false, why: 'bad car' };
    if (dist(slot.x, slot.z, p.x, p.z) > BREAKIN.range + 1) return { ok: false, why: 'Get next to the car first.' };
    const cls = classForSlot(slot.k, slot.x, slot.z);
    if (!cls || cls.id !== kind) return { ok: false, why: 'unknown vehicle' };
    const key = slotKey(slot.x, slot.z);
    s.taken = s.taken || {};
    if ((s.taken[key] || 0) > s.now) return { ok: false, why: 'That car is gone.' };
    const tier = tierForSlot(slot.k, slot.x, slot.z);
    if (tier !== 0) return { ok: false, why: 'It is locked.' };
    s.taken[key] = s.now + CFG.takenFor;
    for (const k of Object.keys(s.taken)) if (s.taken[k] <= s.now) delete s.taken[k];
    p.brk = undefined;
    return { ok: true, how: 'stolen' };
  }
  /** Pulling a driver out of traffic. Traffic runs in each player's own game, so the authority cannot see the car:
   * it limits how often, and every carjacking is a loud, witnessed crime. */
  jack(p: Player, kind: string, j: { x: number; z: number; k: string }): Result {
    const s = this.s;
    if (!j || ![j.x, j.z].every(Number.isFinite)) return { ok: false, why: 'bad car' };
    if (JACKABLE[j.k] !== kind && !(j.k === 'sedan' && classForSlot('sedan', j.x, j.z)?.id === kind)) return { ok: false, why: 'unknown vehicle' };
    if (dist(j.x, j.z, p.x, p.z) > 5) return { ok: false, why: 'Get to the driver door first.' };
    if (s.now - (p.lastJack || -1e9) < CFG.jackGap) return { ok: false, why: 'Lie low for a moment first.' };
    p.lastJack = s.now;
    this.addHeat(p, 2);
    this.ev('jack', `${p.name} pulled a driver out of their car.`, { x: j.x, z: j.z, by: p.id } as any);
    return { ok: true };
  }
  /** The player's car record, if they are at the wheel of one. */
  carOf(p: Player): VCar | null {
    const c = p.car && this.s.cars ? this.s.cars[p.car] : null;
    return c && p.veh && c.driver === p.id ? c : null;
  }
  leaveCar(p: Player) {
    const c = this.carOf(p);
    if (c) {
      c.driver = '';
      c.x = p.x;
      c.z = p.z;
      c.at = this.s.now;
    }
    p.veh = '';
    p.car = '';
  }
  pruneCars() {
    const cars = this.s.cars!;
    const ids = Object.keys(cars);
    if (ids.length <= CFG.carsMax) return;
    const idle = ids.filter((id) => !cars[id].driver).sort((a, b) => cars[a].at - cars[b].at);
    for (const id of idle.slice(0, ids.length - CFG.carsMax)) delete cars[id];
  }
  /** A crash at the wheel. The client reports the impact speed; the authority caps it by the speed it measured
   * for this player, so a car can't be wrecked (or repaired) by made-up numbers, and works out the damage itself. */
  vdmg(p: Player, speed: number): Result {
    const c = this.carOf(p);
    if (!c) return { ok: false, why: 'not driving' };
    if (!Number.isFinite(speed) || speed <= 0) return { ok: false, why: 'bad impact' };
    const k = this.kit(p);
    const v = Math.min(speed, k.spd * 1.25 + 4);
    // armour (V5 upgrade) takes 18% off per level
    const lost = Math.min(CFG.crashMax, Math.max(0, v - CFG.crashMin) * CFG.crashK) * (1 - 0.18 * (c.mods?.arm || 0));
    if (lost <= 0) return { ok: true, a: { cond: Math.round(c.cond) } };
    // V6: a Destroyer ramming the convoy's van damages it too (only a crash the authority believes, near the van)
    const cv = this.s.convoy;
    if (cv && p.side === 'v' && (cv.st === 'moving' || cv.st === 'stopped') && dist(cv.x, cv.z, p.x, p.z) < 9 && this.s.now - (p.lastCrash || 0) >= 0.4) {
      cv.hp = Math.max(0, cv.hp - Math.max(2, lost * 1.5));
      if (cv.hp <= 0 && cv.st === 'moving') {
        cv.st = 'stopped';
        cv.idle = 0;
        this.ev('convoy', `The armoured van is stopped on ${roadName(cv.x, cv.z)}! Destroyers: crack it open. Heroes: get there.`, {});
      }
    }
    // a burst of contacts in one crash counts once (the worst of them within 0.4 s)
    if (this.s.now - (p.lastCrash || 0) < 0.4) {
      const extra = Math.max(0, lost - (p.lastCrashLost || 0));
      c.cond = Math.max(0, c.cond - extra);
      p.lastCrashLost = Math.max(p.lastCrashLost || 0, lost);
    } else {
      c.cond = Math.max(0, c.cond - lost);
      p.lastCrash = this.s.now;
      p.lastCrashLost = lost;
      if (lost >= 15) this.carLog(c, 'crash', p.name);
    }
    // UI3: wrecked: it smokes, catches fire and blows up a few seconds later (tickBurn)
    if (c.cond <= 0 && !c.burnAt && !c.blown) {
      c.burnAt = this.s.now + CFG.burnFuse;
      c.x = p.x;
      c.z = p.z;
      this.carLog(c, 'wrecked', p.name);
      this.ev('burn', `${p.name}'s car is on fire!`, { x: p.x, z: p.z, by: p.id, a: { vid: c.id, at: c.burnAt } } as any);
    }
    return { ok: true, a: { cond: Math.round(c.cond), ...(c.burnAt && !c.blown ? { burnAt: c.burnAt } : {}) } };
  }
  /** P7: a meal at a food spot: on foot, standing at one, with the cash; heals mealHp up to full. */
  eat(p: Player): Result {
    const s = this.s;
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to act.' };
    if (p.veh) return { ok: false, why: 'Get out of the car first.' };
    const f = FOOD.find((q) => q.kind === 'food' && dist(q.x, q.z, p.x, p.z) < CFG.foodR);
    if (!f) return { ok: false, why: 'There is nothing to eat here. Food spots are on your map.' };
    if (p.hp >= p.max) return { ok: false, why: 'You are not hungry: your health is full.' };
    if (s.now - (p.ateAt ?? -1e9) < CFG.mealCool) return { ok: false, why: `You just ate. Try again in ${Math.ceil(CFG.mealCool - (s.now - p.ateAt!))} s.` };
    if (s.now - p.lastHurt < 3) return { ok: false, why: 'Not while you are under fire.' };
    if (p.cash < CFG.mealCost) return { ok: false, why: `A meal is $${CFG.mealCost}. You have $${p.cash}.` };
    p.cash -= CFG.mealCost;
    p.ateAt = s.now;
    p.stats.meals = (p.stats.meals || 0) + 1;
    const got = Math.min(CFG.mealHp, p.max - p.hp);
    p.hp += got;
    this.ev('heal', `You eat at the ${f.name.toLowerCase()}: +${Math.round(got)} health.`, { to: p.id });
    return { ok: true, a: { hp: p.hp, cash: p.cash, got: Math.round(got) } };
  }
  /** P7: a first-aid kit from a pharmacy, carried (at most kitMax). */
  buyKit(p: Player): Result {
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to act.' };
    if (p.veh) return { ok: false, why: 'Get out of the car first.' };
    if (!FOOD.some((q) => q.kind === 'rx' && dist(q.x, q.z, p.x, p.z) < CFG.foodR)) return { ok: false, why: 'First-aid kits are sold at pharmacies. They are on your map.' };
    if ((p.kits || 0) >= CFG.kitMax) return { ok: false, why: `You can carry ${CFG.kitMax} kits.` };
    if (p.cash < CFG.kitCost) return { ok: false, why: `A first-aid kit is $${CFG.kitCost}. You have $${p.cash}.` };
    p.cash -= CFG.kitCost;
    p.kits = (p.kits || 0) + 1;
    this.ev('heal', `First-aid kit bought (${p.kits}/${CFG.kitMax}).`, { to: p.id });
    return { ok: true, a: { kits: p.kits, cash: p.cash } };
  }
  /** W3: health bought on the spot: anywhere, on foot or driving, even mid-fight. The price is for the health
   * missing (refillPrice); a cooldown keeps it from making anyone unkillable. */
  refill(p: Player): Result {
    const s = this.s;
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to act.' };
    if (p.hp >= p.max) return { ok: false, why: 'Your health is full.' };
    if (s.now - (p.refAt ?? -1e9) < CFG.refillCool) return { ok: false, why: `Refill again in ${Math.ceil(CFG.refillCool - (s.now - p.refAt!))} s.` };
    const price = refillPrice(p.hp, p.max);
    if (p.cash < price) return { ok: false, why: `A refill is $${price}. You have $${p.cash}.` };
    p.cash -= price;
    p.refAt = s.now;
    const got = p.max - p.hp;
    p.hp = p.max;
    p.stats.refills = (p.stats.refills || 0) + 1;
    this.ev('heal', `Health refilled: +${Math.round(got)} for $${price}.`, { to: p.id });
    return { ok: true, a: { hp: p.hp, cash: p.cash, got: Math.round(got), price, refAt: p.refAt } };
  }
  /** W3: a spare life (at most lifeMax held, kept with the player's progress): at 0 health it is spent instead of going
   * down, and you get back up with lifeHp of your health and a moment of grace. */
  buyLife(p: Player): Result {
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to act.' };
    const n = p.stats.lives || 0;
    if (n >= CFG.lifeMax) return { ok: false, why: `You hold ${CFG.lifeMax} spare lives already.` };
    if (p.cash < CFG.lifeCost) return { ok: false, why: `A spare life is $${CFG.lifeCost}. You have $${p.cash}.` };
    p.cash -= CFG.lifeCost;
    p.stats.lives = n + 1;
    this.ev('heal', `Spare life bought (${n + 1}/${CFG.lifeMax}). At 0 health it gets you back up.`, { to: p.id });
    return { ok: true, a: { lives: n + 1, cash: p.cash, price: CFG.lifeCost } };
  }
  /** P7: use a carried kit anywhere (on foot, not hurt in the last 2 s): heals kitHp up to full. */
  useKit(p: Player): Result {
    const s = this.s;
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to act.' };
    if (!(p.kits! > 0)) return { ok: false, why: 'You have no first-aid kit. Pharmacies sell them.' };
    if (p.hp >= p.max) return { ok: false, why: 'Your health is full.' };
    if (s.now - (p.kitAt ?? -1e9) < CFG.kitCool) return { ok: false, why: `Wait ${Math.ceil(CFG.kitCool - (s.now - p.kitAt!))} s.` };
    if (s.now - p.lastHurt < 2) return { ok: false, why: 'Not while you are under fire.' };
    p.kits! -= 1;
    p.kitAt = s.now;
    p.stats.kitsUsed = (p.stats.kitsUsed || 0) + 1;
    const got = Math.min(CFG.kitHp, p.max - p.hp);
    p.hp += got;
    this.ev('heal', `First aid: +${Math.round(got)} health.`, { to: p.id });
    return { ok: true, a: { hp: p.hp, kits: p.kits, got: Math.round(got) } };
  }
  /** Launch: a new day for a player who is playing: the streak, then today's three contracts. Pays only for what the
   * authority's own stats show; offline players' days do not advance. */
  daily(p: Player) {
    if (p.bot || !p.online) return;
    const st = p.stats;
    const day = dayOf(this.s.now);
    if (!st.dly || st.dly.day !== day) {
      // N16: no streak to lose. Every new day played pays a little; coming back after a while pays more.
      const gap = st.days && Number.isFinite(st.lastDay) ? day - (st.lastDay as number) : 0;
      st.days = (st.days || 0) + 1;
      st.streak = st.lastDay === day - 1 ? (st.streak || 0) + 1 : 1; // kept for old saves; nothing depends on it
      st.lastDay = day;
      const base: Record<string, number> = {};
      for (const c of dailyFor(day)) base[c.stat] = (st as any)[c.stat] || 0;
      st.dly = { day, base, done: [] };
      if (gap >= 3) {
        p.cash += CFG.welcomeBack;
        this.ev('daily', `Welcome back! The city missed you: +$${CFG.welcomeBack}. Today's featured plays pay double stars.`, { to: p.id, a: { welcome: true } });
      } else if (gap >= 1) {
        p.cash += CFG.dayPay;
        this.ev('daily', `Good to see you again: +$${CFG.dayPay}.`, { to: p.id });
      }
    }
    for (const c of dailyFor(day)) {
      if (st.dly.done.includes(c.k)) continue;
      if (((st as any)[c.stat] || 0) - (st.dly.base[c.stat] || 0) < c.need) continue;
      st.dly.done.push(c.k);
      p.cash += c.pay;
      this.ev('daily', `Daily contract done: ${c.label}. +$${c.pay}.`, { to: p.id });
    }
  }
  /** P7: nobody has hurt you for restDelay seconds: health comes back slowly, up to restCap of full. */
  rest(p: Player, dt: number) {
    if (p.st !== 'ACTIVE' || this.s.now - p.lastHurt < CFG.restDelay) return;
    const cap = p.max * CFG.restCap;
    if (p.hp < cap) p.hp = Math.min(cap, p.hp + CFG.restRate * dt);
  }
  /** Repairs at a garage: stopped at one, in a damaged car, with the credits. The price comes from the authority's own
   * record of the car's condition. */
  repair(p: Player): Result {
    const c = this.carOf(p);
    if (!c) return { ok: false, why: 'Drive the car into a garage first.' };
    const g = GARAGES.find((q) => dist(q.x, q.z, p.x, p.z) < CFG.repairRange);
    if (!g) return { ok: false, why: 'There is no garage here.' };
    if (this.kit(p).spd > 2.5) return { ok: false, why: 'Stop the car first.' };
    if (c.blown || c.burnAt) return { ok: false, why: 'It burned out. Nothing left to fix.' };
    if (c.cond >= 99.5) return { ok: false, why: 'Nothing to fix.' };
    const full = Math.max(CFG.repairMin, Math.ceil((100 - c.cond) * CFG.repairPerPt));
    const price = c.ins && this.owns(p, c) ? Math.ceil(full / 2) : full; // insured: half
    if (p.cash < price) return { ok: false, why: `The repair is $${price}. You have ${p.cash}.` };
    p.cash -= price;
    c.cond = 100;
    this.carLog(c, 'repaired', g.name);
    this.ev('repair', `${g.name} fixes the car for $${price}.`, { to: p.id });
    return { ok: true, a: { cond: 100, price, cash: p.cash } };
  }
  start(p: Player, siteId: string): Result {
    const s = this.s;
    const site = SITES.find((q) => q.id === siteId);
    if (!site) return { ok: false, why: 'unknown site' };
    if (p.side !== 'v') return { ok: false, why: 'Only Destroyers start incidents.' };
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to act.' };
    if (dist(p.x, p.z, site.x, site.z) > CFG.workRange + 4) return { ok: false, why: 'Get to the storefront first.' };
    const live = Object.values(s.incidents).filter((i) => !isOver(i));
    if (live.some((i) => i.site === site.id)) return this.joinIncident(p, live.find((i) => i.site === site.id));
    if (live.length >= CFG.maxIncidents) return { ok: false, why: 'The city is already on alert. Join an active operation.' };
    if ((s.siteCool[site.id] || 0) > s.now) return { ok: false, why: `This place is still crawling with police. Try again in ${Math.ceil(s.siteCool[site.id] - s.now)} s.` };
    const type = site.types[0];
    const T = INCIDENT_TYPES[type];
    const inc: Incident = {
      id: this.id('inc'),
      type,
      site: site.id,
      st: 'ACTIVE',
      stage: 'crime',
      by: [p.id],
      heroes: [],
      started: s.now,
      called: 0,
      eta: 0,
      arrived: 0,
      alerted: 0,
      prog: 0,
      loot: { carrier: '', x: site.x, z: site.z, state: 'inside' },
      units: T.police,
      backup: false,
      winner: '',
      ended: 0,
      reason: '',
      severity: T.severity,
    };
    s.incidents[inc.id] = inc;
    p.inc = inc.id;
    p.stats.incidents++;
    this.ev('incident', `${T.title} at the ${site.name}, ${site.where}.`, { inc: inc.id, side: 'v' });
    this.updCity();
    return { ok: true, a: { inc: inc.id } };
  }
  joinIncident(p: Player, inc: Incident): Result {
    if (!inc.by.includes(p.id)) {
      inc.by.push(p.id);
      p.inc = inc.id;
      p.stats.incidents++;
    }
    return { ok: true, a: { inc: inc.id, joined: true } };
  }
  /** A hit claimed by an attacker. The authority checks the attacker, the target, the range and the rate. */
  /** On the server: is the target visible (no building between) and, for a melee hit, in front of the attacker? */
  sightOk(a: Player, x: number, z: number, k?: string, ry?: number): string {
    const w = this.walls;
    if (!w) return '';
    if (!w.clear(a.x, a.z, x, z, CFG.wallSlack)) return 'no line of sight';
    if (k === 's') return ''; // the spin attack hits all around
    const yaw = Number.isFinite(ry) ? ry : a.ry;
    if (!Number.isFinite(yaw)) return 'facing unknown';
    const dx = x - a.x,
      dz = z - a.z,
      d = Math.hypot(dx, dz);
    // within 1 m anything counts (the two positions are a few hundred ms apart)
    if (d > 1 && (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / d < CFG.facingCos) return 'not facing the target';
    return '';
  }
  /**
   * A blow the authority cannot see (a passer-by in the player's own street crowd fighting back) reported by the
   * player against themselves. It can only ever hurt the sender: capped and rate-limited.
   */
  selfHurt(p: Player, dmg: number): Result {
    if (p.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    if (!(dmg > 0)) return { ok: false, why: 'bad damage' };
    if (this.s.now - (p.lastSelfHurt || -99) < 0.5) return { ok: false, why: 'too fast' };
    p.lastSelfHurt = this.s.now;
    this.damage(p, Math.min(10, dmg), '');
    return { ok: true, a: { hp: p.hp } };
  }
  hit(a: Player, to: string, dmg: number, k?: string, ry?: number): Result {
    const s = this.s;
    // inside the prison: another inmate or a guard (checked against the prison's own clock and layout)
    if (a.st === 'IMPRISONED' && (to.startsWith('inm:') || to.startsWith('grd:')))
      return yardHit(this as any, a, to, dmg, guardAt, PRISON.guardPost, PRISON.cells, CFG.hitGap, CFG.maxDmg);
    if (a.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    if (a.veh) return { ok: false, why: 'driving' };
    if (!(dmg > 0)) return { ok: false, why: 'bad damage' };
    // W4: still nursing a hand that hit a combat shield
    if (stunned(this as any, a)) return { ok: false, why: 'hurt' };
    // a melee weapon in hand: its own damage, reach and pace (the authority's numbers, not the client's)
    const mw = WEAPONS[this.inHand(a)];
    const melee = mw && mw.cls === 'melee' && k !== 's' && k !== 'k';
    if (s.now - a.lastHit < (melee ? Math.max(CFG.hitGap, mw.rate * 0.7) : CFG.hitGap)) return { ok: false, why: 'too fast' };
    dmg = melee ? mw.dmg : Math.min(dmg, CFG.maxDmg);
    const reach = melee ? mw.range + 1.6 : CFG.hitRange;
    const o = s.officers[to];
    if (o) {
      if (a.side !== 'v' || o.st === 'down' || o.st === 'gone' || s.now < ((o as any).eta || 0)) return { ok: false, why: 'invalid target' };
      if (dist(a.x, a.z, o.x, o.z) > reach) return { ok: false, why: 'out of range' };
      const why = this.sightOk(a, o.x, o.z, k, ry);
      if (why) return { ok: false, why };
      a.lastHit = s.now;
      o.hp -= dmg;
      if (o.hp <= 0) this.officerDown(o, a);
      return { ok: true, a: { hp: Math.max(0, o.hp) } };
    }
    const t = s.players[to];
    if (!t || !t.online || t.side === a.side || t.st !== 'ACTIVE') return { ok: false, why: 'invalid target' };
    if (dist(a.x, a.z, t.x, t.z) > reach) return { ok: false, why: 'out of range' };
    const why = this.sightOk(a, t.x, t.z, k, ry);
    if (why) return { ok: false, why };
    // W4: a raised combat shield takes the blow, and the attacker feels it
    const sb = shieldMelee(this as any, a, t, k);
    if (sb) return sb;
    a.lastHit = s.now;
    const got = this.damage(t, dmg, a.id);
    return { ok: true, a: { hp: t.hp, dmg: Math.round(got) } };
  }
  /** Damage to a player, after their armour on the zone hit (a random zone when none is given). Returns what got through. */
  damage(t: Player, dmg: number, by: string, zone?: Zone): number {
    const s = this.s;
    const k = this.kit(t);
    const ab = absorb(k.worn, zone || pickZone(this.rng()), dmg);
    for (const id of ab.broke) this.ev('armor', `Your ${ARMORS[id].name.toLowerCase()} is worn through.`, { to: t.id });
    dmg = ab.through;
    if (t.graceTo && s.now < t.graceTo) return 0;
    // W6: a real hit marks the street (a fire's slow burn does not)
    if (dmg >= 5) scarAt(s, t.x, t.z, 'hit');
    t.hp = Math.max(0, t.hp - dmg);
    t.lastHurt = s.now;
    if (t.hp > 0) return dmg;
    // W3: a spare life is spent instead of going down
    if ((t.stats.lives || 0) > 0) {
      t.stats.lives! -= 1;
      t.hp = Math.round(t.max * CFG.lifeHp);
      t.graceTo = s.now + CFG.lifeGrace;
      this.ev('life', `${t.name} gets back up: a spare life${t.stats.lives ? ` (${t.stats.lives} left)` : ''}.`, { x: t.x, z: t.z, by: t.id, a: { id: t.id, left: t.stats.lives, hp: t.hp } } as any);
      return dmg;
    }
    t.st = 'DOWNED';
    scarAt(s, t.x, t.z, 'down');
    this.leaveCar(t);
    t.downAt = s.now;
    t.downBy = by;
    t.arrestBy = '';
    const who = s.players[by] ? s.players[by].name : s.officers[by] ? 'Police' : 'Someone';
    if (t.carrying) this.dropLoot(t);
    this.dropOnDown(t);
    this.ev('down', t.side === 'v' ? `${t.name} is down. Arrest them before they get up!` : `${t.name} is down.`, {
      to: t.id,
      side: t.side,
      a: { by: who },
    });
    return dmg;
  }
  officerDown(o: Officer, a: Player) {
    o.st = 'down';
    o.hp = 0;
    const inc = this.s.incidents[o.inc];
    this.ev('officer', `${a.name} took down a police officer.`, { inc: o.inc, side: 'v' });
    if (inc && !isOver(inc)) {
      const up = Object.values(this.s.officers).filter((q) => q.inc === inc.id && q.st !== 'down' && q.st !== 'gone').length;
      if (up === 0) {
        inc.st = 'ESCALATING';
        if (!inc.alerted) this.alertHeroes(inc, 'Police overwhelmed');
        else this.ev('overwhelmed', 'The police line has fallen. Heroes, hold them off!', { inc: inc.id, side: 'h' });
      } else if (!inc.backup && up <= inc.units / 2 && inc.severity >= 2) {
        inc.backup = true;
        this.dispatch(inc, 3, 12);
        this.ev('backup', 'Officers down. Backup units are on the way.', { inc: inc.id });
      }
    }
  }
  arrest(a: Player, to: string): Result {
    const s = this.s;
    const t = s.players[to];
    if (a.side !== 'h') return { ok: false, why: 'Only Heroes can arrest.' };
    if (a.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    if (!t || t.side !== 'v' || t.st !== 'DOWNED') return { ok: false, why: 'They are not incapacitated.' };
    if (dist(a.x, a.z, t.x, t.z) > CFG.arrestRange) return { ok: false, why: 'Get closer to make the arrest.' };
    if (t.arrestBy && t.arrestBy !== a.id && s.now - t.arrestStart < CFG.arrestHold + 1) return { ok: false, why: 'Already being arrested.' };
    // pressing again while already holding keeps the hold going (it does not restart it)
    if (t.arrestBy === a.id) return { ok: true, a: { hold: CFG.arrestHold, left: Math.max(0, CFG.arrestHold - (s.now - t.arrestStart)) } };
    t.arrestBy = a.id;
    t.arrestStart = s.now;
    return { ok: true, a: { hold: CFG.arrestHold } };
  }
  completeArrest(t: Player, byName: string, by: string) {
    const s = this.s;
    this.clearThreat(t);
    t.st = 'ARRESTED';
    t.arrestAt = s.now;
    t.carrying = false;
    t.stats.arrested++;
    s.city.totals.arrests++;
    const a = s.players[by];
    if (a) {
      a.stats.captures++;
      a.cash += CFG.arrestReward;
    }
    const inc = s.incidents[t.inc];
    if (inc && a && !inc.heroes.includes(a.id)) inc.heroes.push(a.id);
    if (this.onWar) this.onWar({ k: 'arrest', who: t.id, by });
    this.ev('arrest', `${t.name} was arrested by ${byName} and is being taken to the Midtown Detention Center.`, { to: t.id, side: 'h' });
  }
  bribe(p: Player): Result {
    const s = this.s;
    if (p.st !== 'IMPRISONED') return { ok: false, why: 'You are not in prison.' };
    if (dist(p.px, p.pz, PRISON.guardPost.x, PRISON.guardPost.z) > 3) return { ok: false, why: 'Talk to the guard by the office door.' };
    if (s.now < p.bribeLock) return { ok: false, why: `The guard won't talk to you. Wait ${Math.ceil(p.bribeLock - s.now)} s.` };
    if (s.now < p.backdoorUntil) return { ok: false, why: 'The back door is already open.' };
    const price = this.bribePrice(p);
    if (p.cash < price) return { ok: false, why: `You need $${price}. You have ${p.cash}.` };
    p.bribes = p.bribes.filter((t) => s.now - t < 1800);
    const chance = Math.max(0.15, CFG.bribeChance - 0.15 * p.bribes.length);
    p.bribes.push(s.now);
    p.stats.bribes++;
    if (this.rng() < chance) {
      p.cash -= price;
      this.clearThreat(p);
      p.backdoorUntil = s.now + CFG.backdoorOpen;
      this.ev('bribe', `The guard pockets $${price} and unlocks the back door. You have ${CFG.backdoorOpen} seconds.`, { to: p.id });
      return { ok: true, a: { success: true, price } };
    }
    const lost = Math.round(price / 2);
    p.cash -= lost;
    p.sentenceEnd += CFG.bribePenalty;
    p.bribeLock = s.now + CFG.bribeLock;
    this.ev('bribe', `The guard keeps $${lost} and reports you. Your sentence grows by ${CFG.bribePenalty} s.`, { to: p.id });
    return { ok: true, a: { success: false, lost } };
  }
  bribePrice(p: Player) {
    return Math.round(CFG.bribeBase + Math.max(0, p.sentenceEnd - this.s.now) * CFG.bribePerSec);
  }
  /** One second-long dig action at the loose drain; progress is shared by every prisoner who digs. */
  dig(p: Player): Result {
    const s = this.s,
      P = s.prison;
    if (p.st !== 'IMPRISONED') return { ok: false, why: 'You are not in prison.' };
    if (s.now < p.escapeLock) return { ok: false, why: `The guards are watching you. Wait ${Math.ceil(p.escapeLock - s.now)} s.` };
    if (!p.hasTool) return { ok: false, why: 'You need something to dig with. Search the prison.' };
    if (dist(p.px, p.pz, PRISON.tunnel.x, PRISON.tunnel.z) > CFG.digRange + 0.6) return { ok: false, why: 'Dig at the loose drain in the yard corner.' };
    if (P.tunnelOpenUntil > s.now) return { ok: true, a: { open: true } };
    for (let i = 0; i < GUARD_PATHS.length; i++)
      if (guardSees(i, s.now, p.px, p.pz, P.distractUntil, P.distractStart)) {
        p.sentenceEnd += CFG.caughtPenalty;
        p.escapeLock = s.now + CFG.escapeLock;
        p.hasTool = false;
        P.tunnel = Math.max(0, P.tunnel - 0.35);
        this.ev('caught', `A guard caught ${p.name} digging. Tool confiscated, ${CFG.caughtPenalty} s added.`, { to: p.id, side: 'v' });
        return { ok: true, a: { caught: true } };
      }
    P.tunnel = Math.min(1, P.tunnel + 1 / CFG.digTime);
    if (P.tunnel >= 1) {
      P.tunnelOpenUntil = s.now + CFG.tunnelOpen;
      P.tunnel = 0;
      this.ev('tunnel', `The drain gives way. The tunnel is open for ${CFG.tunnelOpen} seconds!`, { side: 'v' });
    }
    return { ok: true, a: { tunnel: P.tunnel } };
  }
  distract(p: Player): Result {
    const s = this.s,
      P = s.prison;
    if (p.st !== 'IMPRISONED') return { ok: false, why: 'You are not in prison.' };
    if (dist(p.px, p.pz, PRISON.distract.x, PRISON.distract.z) > 2.5) return { ok: false, why: 'Start trouble at the weight bench.' };
    if (P.distractCool > s.now) return { ok: false, why: `The yard is too tense. Wait ${Math.ceil(P.distractCool - s.now)} s.` };
    P.distractStart = s.now;
    P.distractUntil = s.now + CFG.distractTime;
    P.distractCool = s.now + CFG.distractCool;
    p.sentenceEnd += 20;
    this.ev('distract', `${p.name} starts a fight at the weight bench. The yard guards rush over.`, { side: 'v' });
    return { ok: true };
  }

  /* ---------------------------------------------------------------- simulation */
  /* ---------------------------------------------------------------- weapons and armour (src/conflict/arms.ts) */
  /** The player's kit, created with their side's standard loadout the first time it is needed. */
  kit(p: Player): Kit {
    if (!p.kit) {
      const lo = cleanLoadout(null, p.side);
      p.kit = {
        lo, w: ['', '', ''], ammo: {}, sel: 2, ready: 0, rel: 0, relS: 0, bud: 1, budT: this.s.now, worn: {},
        win: this.s.now + LOADOUT_WINDOW, spd: 0, sh: 0, shT: '', shH: 0, shW: '',
      };
      this.issue(p);
      p.kit.ready = 0;
    }
    return p.kit;
  }
  /** Hand out the whole loadout: every weapon with full ammunition, every armour piece new. */
  issue(p: Player) {
    const k = p.kit!;
    k.w = [...k.lo.w] as [string, string, string];
    k.ammo = {};
    for (const id of k.w) if (id && WEAPONS[id].mag) k.ammo[id] = { m: WEAPONS[id].mag, r: WEAPONS[id].reserve };
    k.worn = {};
    for (const id of k.lo.a) k.worn[id] = ARMORS[id].dur;
    if (!k.w[k.sel]) k.sel = k.w[2] ? 2 : k.w[1] ? 1 : -1;
    k.rel = 0;
    k.ready = this.s.now + 0.3;
  }
  /** Came back into the city (respawn, release, side change): a fresh kit, and a while to change the loadout. */
  rearm(p: Player) {
    const k = this.kit(p);
    this.issue(p);
    k.win = this.s.now + LOADOUT_WINDOW;
  }
  /** At a faction base (their own) or a supply depot. */
  atArmory(p: Player) {
    const b = this.bases[p.side];
    if (dist(p.x, p.z, b.x, b.z) <= ARMORY_R * 2) return true;
    if (DEPOTS.some((d) => dist(p.x, p.z, d.x, d.z) <= ARMORY_R)) return true;
    return atStoreArmory(p); // a gun store, or the player's own home (stores.ts)
  }
  loadout(p: Player, c: { w: string[]; a: string[] }): Result {
    if (p.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    const k = this.kit(p);
    const s = this.s;
    if (s.now > k.win && !this.atArmory(p))
      return { ok: false, why: 'Change your loadout at an armory: your base or a supply depot (or just after you enter the city).' };
    if (s.now - p.lastHurt < 5) return { ok: false, why: 'Not while you are under fire.' };
    const lo = cleanLoadout(c, p.side);
    // a weapon with a price is bought once at a gun store (stores.ts) before it can go in a loadout
    for (const id of lo.w) if (id && WEAPONS[id].price > 0 && !ownsGun(p, id)) return { ok: false, why: `Buy the ${WEAPONS[id].name} at a gun store first ($${WEAPONS[id].price.toLocaleString('en-US')}).` };
    k.lo = lo;
    this.issue(p);
    return { ok: true, a: { lo: k.lo } };
  }
  /** The weapon in hand ('' for fists). */
  inHand(p: Player) {
    const k = this.kit(p);
    return k.sel >= 0 ? k.w[k.sel] || '' : '';
  }
  /** Finish a reload whose time is up (a shotgun loads the shells it had time for). */
  settleReload(p: Player, interrupt = false) {
    const k = this.kit(p),
      s = this.s;
    if (!k.rel) return;
    const id = this.inHand(p),
      w = WEAPONS[id],
      a = k.ammo[id];
    if (!w || !a) {
      k.rel = 0;
      return;
    }
    if (w.perShell) {
      const n = Math.min(w.mag - a.m, a.r, Math.floor((Math.min(s.now, k.rel) - k.relS) / w.perShell + 1e-6));
      // Credit completed shells on each authority tick, retaining fractional progress for the next shell.
      a.m += n;
      a.r -= n;
      k.relS += n * w.perShell;
      if (s.now >= k.rel || interrupt || a.m >= w.mag || a.r <= 0) k.rel = 0;
      return;
    }
    if (s.now >= k.rel) {
      const n = Math.min(w.mag - a.m, a.r);
      a.m += n;
      a.r -= n;
      k.rel = 0;
    } else if (interrupt) k.rel = 0; // a magazine reload cut short loads nothing
  }
  equip(p: Player, sl: number): Result {
    if (p.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    if (![-1, 0, 1, 2].includes(sl)) return { ok: false, why: 'bad slot' };
    const k = this.kit(p);
    if (sl >= 0 && !k.w[sl]) return { ok: false, why: 'Nothing in that slot.' };
    if (sl === k.sel) return { ok: true };
    this.settleReload(p, true);
    k.sel = sl;
    k.ready = this.s.now + (sl >= 0 ? WEAPONS[k.w[sl]].draw : 0.15);
    return { ok: true };
  }
  reload(p: Player): Result {
    if (p.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    const k = this.kit(p),
      s = this.s;
    const id = this.inHand(p),
      w = WEAPONS[id],
      a = k.ammo[id];
    if (!w || !w.mag || !a) return { ok: false, why: 'Nothing to reload.' };
    if (k.rel) return { ok: true, a: { until: k.rel } };
    if (a.m >= w.mag) return { ok: false, why: 'Magazine full.' };
    if (a.r <= 0) return { ok: false, why: 'No ammunition left. Restock at an armory or pick some up.' };
    k.relS = s.now;
    k.relAt = s.now;
    k.relN = (k.relN || 0) + 1;
    k.rel = s.now + (w.perShell ? w.perShell * Math.min(w.mag - a.m, a.r) : w.reload);
    return { ok: true, a: { until: k.rel } };
  }
  /**
   * A shot. The authority checks the weapon, the ammunition and the rate, takes the round, and decides the hit itself:
   * the client only says who it was aiming at (`to`, optional) and its facing. Damage, zone and armour are rolled here.
   */
  shoot(p: Player, to: string | undefined, ry: number, aimed: boolean, ax?: number, az?: number): Result {
    const s = this.s;
    if (p.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    if (p.veh) return { ok: false, why: 'driving' };
    const k = this.kit(p);
    const id = this.inHand(p),
      w = WEAPONS[id];
    if (!w || !w.mag) return { ok: false, why: 'No gun in hand.' };
    const a = k.ammo[id];
    if (s.now + 0.12 < k.ready) return { ok: false, why: 'too fast' };
    // firing a shotgun mid-reload keeps the shells already loaded
    if (k.rel) {
      if (w.perShell) this.settleReload(p, true);
      else {
        this.settleReload(p);
        if (k.rel) return { ok: false, why: 'Reloading.' };
      }
    }
    if (!a || a.m <= 0) return { ok: false, why: 'empty' };
    // fire rate: a budget of shots refilled with time (the authority's clock moves in 100 ms steps)
    k.bud = Math.min(Math.max(1.5, 0.25 / w.rate), k.bud + (s.now - k.budT) / w.rate);
    k.budT = s.now;
    if (k.bud < 0.85) return { ok: false, why: 'too fast' };
    k.bud -= 1;
    a.m--;
    k.sh++;
    k.shT = '';
    k.shH = 0;
    k.shB = 0;
    k.shW = id;
    if (Number.isFinite(ry)) p.ry = ry;
    // W6: the brass stays where the shooter stood
    scarAt(s, p.x, p.z, 'shot');
    // shooting gives Destroyers away to the police
    // Firing alone does not identify a major criminal threat; verified damage is scored on impact.
    // N7: a launcher round is a shell in flight, burst by the authority where it lands (havoc.ts)
    if (w.cls === 'launcher') {
      const r = launch(this as any, p, Number(ax), Number(az), ry, id === 'rpg' ? 'rpg' : 'gl');
      return { ok: true, a: { m: a.m, hits: 0, ...r.a } };
    }
    if (!to) return { ok: true, a: { m: a.m, hits: 0 } };
    // a police car (cops.ts): the same range, facing and line-of-sight rules; no hit zones on a car
    if (to.startsWith('u:')) {
      const u = s.units && s.units[to.slice(2)];
      k.shT = to;
      if (!u || u.st === 'wreck') return { ok: true, a: { m: a.m, hits: 0, why: 'invalid target' } };
      const d = dist(p.x, p.z, u.x, u.z);
      if (d > w.range) return { ok: true, a: { m: a.m, hits: 0, why: 'out of range' } };
      const yaw = Number.isFinite(ry) ? ry : p.ry;
      if (d > 2.5 && Number.isFinite(yaw) && (Math.sin(yaw!) * (u.x - p.x) + Math.cos(yaw!) * (u.z - p.z)) / d < w.cone)
        return { ok: true, a: { m: a.m, hits: 0, why: 'not facing the target' } };
      if (this.walls && !this.walls.clear(p.x, p.z, u.x, u.z, CFG.wallSlack)) return { ok: true, a: { m: a.m, hits: 0, why: 'no line of sight' } };
      // a car is a big target: hit at the gun's chance as if aimed, falling off with range
      const ch = Math.min(0.95, hitChance(w, d, true, k.spd > 1.2) * 1.3);
      let hits = 0;
      for (let i = 0; i < w.pellets; i++) if (this.rng() < ch) hits++;
      const dmg = hits * w.dmg * falloff(w, d) * 0.6;
      k.shH = hits;
      if (hits) this.offence(p, 'copshot', 2, `Police: ${p.name} opened fire on a police car.`);
      const hp = dmg > 0 ? hurtUnit(this as any, u, dmg, p) : (u.hp ?? COPS.unitHp);
      return { ok: true, a: { m: a.m, hits, dmg: Math.round(dmg), hp: Math.round(hp) } };
    }
    // the target
    const o = s.officers[to];
    const t = o ? null : s.players[to];
    const tx = o ? o.x : t ? t.x : NaN,
      tz = o ? o.z : t ? t.z : NaN;
    if (o) {
      if (p.side !== 'v' || o.st === 'down' || o.st === 'gone' || s.now < ((o as any).eta || 0)) return { ok: true, a: { m: a.m, hits: 0, why: 'invalid target' } };
    } else if (!t || !t.online || t.side === p.side || t.st !== 'ACTIVE') return { ok: true, a: { m: a.m, hits: 0, why: 'invalid target' } };
    const d = dist(p.x, p.z, tx, tz);
    k.shT = to;
    if (d > w.range) return { ok: true, a: { m: a.m, hits: 0, why: 'out of range' } };
    const yaw = Number.isFinite(ry) ? ry : p.ry;
    if (d > 1.5 && Number.isFinite(yaw) && (Math.sin(yaw!) * (tx - p.x) + Math.cos(yaw!) * (tz - p.z)) / d < w.cone)
      return { ok: true, a: { m: a.m, hits: 0, why: 'not facing the target' } };
    if (this.walls && !this.walls.clear(p.x, p.z, tx, tz, CFG.wallSlack)) return { ok: true, a: { m: a.m, hits: 0, why: 'no line of sight' } };
    // aiming slows a player to a walk: faster than that, the authority does not count the shot as aimed
    const moving = k.spd > 1.2;
    const aim = aimed && k.spd < 3.6;
    const ch = hitChance(w, d, aim, moving);
    const f = falloff(w, d);
    // W4: a raised gun shield facing the shooter stops every round that would have struck
    if (t && blocks(this as any, t, 'g', p.x, p.z)) {
      let blk = 0;
      for (let i = 0; i < w.pellets; i++) if (this.rng() < Math.max(ch, 0.6)) blk++;
      k.shB = Math.max(1, blk);
      return { ok: true, a: { m: a.m, hits: 0, blk: k.shB, hp: t.hp } };
    }
    let hits = 0,
      total = 0,
      zn: Zone | '' = '';
    for (let i = 0; i < w.pellets; i++) {
      if (this.rng() >= ch) continue;
      hits++;
      const zone = pickZone(this.rng(), aim ? w.headAim : 0);
      // W1: the zone that took the round is told back to the shooter alone (their bullet camera shows it)
      if (!zn || zone === 'head') zn = zone;
      const dmg = w.dmg * f * ZONE_MUL[zone];
      if (o) total += dmg;
      else total += this.damage(t!, dmg, p.id, zone);
      if (t && t.st !== 'ACTIVE') break;
    }
    k.shH = hits;
    if (o && total > 0) {
      o.hp -= total;
      if (o.hp <= 0) this.officerDown(o, p);
    }
    return { ok: true, a: { m: a.m, hits, dmg: Math.round(total), hp: o ? Math.max(0, o.hp) : t!.hp, ...(zn ? { zn } : {}) } };
  }
  /** Put the weapon in hand down on the street (someone else can pick it up). */
  drop(p: Player): Result {
    if (p.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    const k = this.kit(p);
    if (k.sel < 0 || !k.w[k.sel]) return { ok: false, why: 'Nothing in hand to drop.' };
    this.dropWeapon(p, k.sel);
    k.sel = -1;
    return { ok: true };
  }
  dropWeapon(p: Player, sl: number) {
    const k = this.kit(p),
      s = this.s;
    const id = k.w[sl];
    if (!id) return;
    this.settleReload(p, true);
    const a = k.ammo[id];
    s.items = s.items || {};
    const it: Item = { id: this.id('it'), k: 'w', w: id, m: a ? a.m : 0, r: a ? a.r : 0, x: p.x + this.rng() - 0.5, z: p.z + this.rng() - 0.5, t: s.now };
    s.items[it.id] = it;
    k.w[sl] = '';
    delete k.ammo[id];
    // the street holds a limited number of things: the oldest go first
    const all = Object.values(s.items).sort((a, b) => a.t - b.t);
    while (all.length > 40) delete s.items[all.shift()!.id];
  }
  pickup(p: Player, id: string): Result {
    if (p.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    const s = this.s;
    const it = s.items && s.items[id];
    if (!it) return { ok: false, why: 'It is gone.' };
    if (dist(p.x, p.z, it.x, it.z) > CFG.pickRange + 0.6) return { ok: false, why: 'Get closer to pick it up.' };
    const k = this.kit(p);
    if (it.k === 'ammo') {
      // ammunition for the guns carried, a magazine's worth each (at most a full reserve)
      let any = false;
      for (const wid of k.w) {
        const w = WEAPONS[wid];
        if (!w || !w.mag) continue;
        const a = (k.ammo[wid] = k.ammo[wid] || { m: 0, r: 0 });
        const add = Math.min(w.mag * (w.pellets > 1 ? 1.5 : 1), w.reserve - a.r);
        if (add > 0) {
          a.r += Math.round(add);
          any = true;
        }
      }
      if (!any) return { ok: false, why: 'You are carrying all the ammunition you can.' };
      delete s.items[id];
      return { ok: true, a: { ammo: true } };
    }
    const w = WEAPONS[it.w!];
    if (!w) return { ok: false, why: 'bad item' };
    const sl = w.slot;
    // the same gun: take its rounds
    if (k.w[sl] === it.w) {
      const a = (k.ammo[it.w!] = k.ammo[it.w!] || { m: 0, r: 0 });
      const add = Math.min(w.reserve * 1.5 - a.r, (it.m || 0) + (it.r || 0));
      if (add <= 0) return { ok: false, why: 'You are carrying all the ammunition you can.' };
      a.r += add;
      delete s.items[id];
      this.pulseTook(p, id);
      return { ok: true, a: { ammo: true } };
    }
    this.settleReload(p, true);
    if (k.w[sl]) this.dropWeapon(p, sl);
    k.w[sl] = it.w!;
    if (w.mag) k.ammo[it.w!] = { m: it.m || 0, r: it.r || 0 };
    delete s.items[id];
    this.pulseTook(p, id);
    k.sel = sl;
    k.ready = s.now + w.draw;
    return { ok: true, a: { w: it.w } };
  }
  /** Down: the primary weapon and a box of rounds fall to the street. */
  dropOnDown(p: Player) {
    const k = this.kit(p),
      s = this.s;
    if (k.w[2]) this.dropWeapon(p, 2);
    s.items = s.items || {};
    const it: Item = { id: this.id('it'), k: 'ammo', x: p.x + this.rng() * 1.2 - 0.6, z: p.z + this.rng() * 1.2 - 0.6, t: s.now };
    s.items[it.id] = it;
    if (k.sel === 2) k.sel = k.w[1] ? 1 : -1;
    k.rel = 0;
  }
  tick(now: number) {
    const s = this.s;
    const dt = Math.min(1, Math.max(0, now - s.now));
    s.now = now;
    if (this.sniperEnabled && s.sniper) expireSniper(s.sniper, now);
    for (const p of Object.values(s.players)) {
      this.tickPlayer(p);
      this.rest(p, dt);
      this.daily(p);
      if (p.kit && p.kit.rel && (s.now >= p.kit.rel || WEAPONS[this.inHand(p)]?.perShell)) this.settleReload(p);
      if (p.job) this.tickJob(p);
      if (p.run) this.tickRun(p, dt);
    }
    // things left in the street are cleared after three minutes
    if (s.items) for (const it of Object.values(s.items)) if (now - it.t > 180) delete s.items[it.id];
    for (const inc of Object.values(s.incidents)) this.tickIncident(inc, dt);
    for (const o of Object.values(s.officers)) this.tickOfficer(o, dt);
    this.tickPolice(dt);
    this.tickPullOver(dt);
    this.tickConvoy(dt);
    tickStrip(this as any, dt);
    tickYard(this as any, dt, PRISON.cells);
    tickSolo(this as any);
    tickHavoc(this as any, dt);
    tickScars(s, dt);
    tickRelic(this as any);
    tickDonate(this as any);
    tickPlay(this as any);
    this.tickPulse();
    this.tickBurn();
    if (s.heats) for (const k of Object.keys(s.heats)) if (now - s.heats[k].t > 600) delete s.heats[k];
    this.updCity();
    // forget finished incidents and their officers after two minutes (the city history keeps the outcome)
    for (const inc of Object.values(s.incidents))
      if (isOver(inc) && now - inc.ended > 120) {
        delete s.incidents[inc.id];
        for (const o of Object.values(s.officers)) if (o.inc === inc.id) delete s.officers[o.id];
      }
  }
  /** UI3: burning wrecks blow up when their fuse runs out. The blast is the authority's: it hurts the driver if they
   * are still at the wheel and anyone within blastR metres, less with distance. */
  tickBurn() {
    const s = this.s;
    if (!s.cars) return;
    for (const c of Object.values(s.cars)) {
      if (!c.burnAt || c.blown || s.now < c.burnAt) continue;
      c.blown = true;
      c.burnAt = undefined;
      const d0 = c.driver && s.players[c.driver];
      if (d0) {
        c.x = d0.x;
        c.z = d0.z;
      }
      for (const p of Object.values(s.players)) {
        if (p.st !== 'ACTIVE') continue;
        const inIt = p.id === c.driver && p.veh;
        const d = dist(p.x, p.z, c.x, c.z);
        if (!inIt && d > CFG.blastR) continue;
        const dmg = inIt ? CFG.blastIn : Math.round(CFG.blastNear * (1 - d / CFG.blastR));
        if (dmg > 0) this.damage(p, dmg, '', 'torso');
      }
      if (d0 && d0.veh) this.leaveCar(d0);
      this.carLog(c, 'burned out');
      this.ev('boom', 'A car exploded.', { x: c.x, z: c.z, a: { vid: c.id } } as any);
    }
  }
  tickPlayer(p: Player) {
    const s = this.s;
    if (p.threat) {
      const t = threatView(p.threat, s.now);
      if (p.heat && (t.level < 3 || !t.identified)) this.clearThreat(p);
    } else if (p.heat || p.wantedUntil > s.now) this.clearThreat(p); // migrate legacy wanted state safely

    if (p.st === 'DOWNED') {
      if (p.arrestBy) {
        const a = s.players[p.arrestBy];
        if (!a || a.st !== 'ACTIVE' || dist(a.x, a.z, p.x, p.z) > CFG.arrestRange + 0.6) p.arrestBy = '';
        else if (s.now - p.arrestStart >= CFG.arrestHold) return this.completeArrest(p, a.name, a.id);
      }
      const t = p.side === 'h' ? CFG.heroDown : CFG.downTime;
      if (s.now - p.downAt >= t) {
        p.st = 'ACTIVE';
        if (p.side === 'h') {
          p.hp = p.max;
          this.place(p, this.spawnPoint('h', p.id), 0);
          this.rearm(p);
        } else {
          p.hp = Math.round(p.max * CFG.recoverHp);
          this.ev('recover', `${p.name} got back up and slipped away.`, { to: p.id, side: 'v' });
        }
      }
    } else if (p.st === 'ARRESTED') {
      if (s.now - p.arrestAt >= CFG.transport) {
        p.st = 'IMPRISONED';
        p.sentenceEnd = s.now + CFG.sentence;
        if (s.prison.added) delete s.prison.added[p.id];
        // processed through the infirmary at intake: they were brought in incapacitated
        p.hp = p.max;
        const used = new Set(Object.values(s.players).filter((q) => q.st === 'IMPRISONED' && q !== p).map((q) => q.cell));
        p.cell = [0, 1, 2, 3, 4, 5].find((c) => !used.has(c)) ?? 0;
        p.px = PRISON.cells[p.cell].x;
        p.pz = PRISON.cells[p.cell].z - 0.5;
        p.pt = s.now;
        p.hasTool = false;
        p.tool = Math.floor(this.rng() * PRISON.tools.length);
        p.backdoorUntil = 0;
        p.inc = '';
        p.tele++;
        this.ev('jailed', `${p.name} is behind bars for ${Math.round(CFG.sentence / 60)} minutes.`, { to: p.id, side: 'v' });
      }
    } else if (p.st === 'IMPRISONED') {
      if (!p.hasTool && p.tool >= 0) {
        const tp = PRISON.tools[p.tool];
        if (dist(p.px, p.pz, tp.x, tp.z) < CFG.toolRange) {
          p.hasTool = true;
          this.ev('tool', 'You found a bent steel bar. It could pry open the loose drain in the yard.', { to: p.id });
        }
      }
      if (s.now >= p.sentenceEnd) return this.release(p, 'served', 'has served their sentence and is released.');
      if (s.now < p.backdoorUntil && dist(p.px, p.pz, PRISON.exit.x, PRISON.exit.z) < 2.2)
        return this.release(p, 'bribe', 'slipped out through the back door. Someone was paid off.');
      if (s.prison.tunnelOpenUntil > s.now && dist(p.px, p.pz, PRISON.tunnelExit.x, PRISON.tunnelExit.z) < 2)
        return this.release(p, 'tunnel', 'broke out through a tunnel under the yard!');
    }
  }
  release(p: Player, how: 'served' | 'bribe' | 'tunnel', msg: string) {
    const s = this.s;
    this.clearThreat(p);
    p.inc = '';
    p.st = 'ACTIVE';
    p.hp = p.max;
    p.hasTool = false;
    p.backdoorUntil = 0;
    if (how !== 'served') {
      p.stats.escapes++;
      s.city.totals.escapes++;
      if (this.onWar) this.onWar({ k: 'escape', who: p.id, how });
    }
    this.place(p, this.spawnPoint(p.side, p.id), 0);
    this.rearm(p);
    this.ev(how === 'served' ? 'released' : 'escaped', `${p.name} ${msg}`, { to: p.id, side: how === 'served' ? '' : 'v' });
  }
  dispatch(inc: Incident, n: number, extraDelay = 0) {
    const s = this.s;
    const site = SITES.find((q) => q.id === inc.site);
    const d = dist(PRECINCT.x, PRECINCT.z, site.ax, site.az);
    const eta = s.now + CFG.policeDelay + extraDelay + d / CFG.policeSpeed;
    if (!inc.eta) inc.eta = eta;
    // officers take posts on the street in front of the site, in a half ring facing it
    const base = Object.values(s.officers).filter((o) => o.inc === inc.id).length;
    for (let k = 0; k < n; k++) {
      const a = ((base + k) / Math.max(1, inc.units + 3)) * Math.PI * 2;
      const r = 17 + (k % 2) * 4;
      const o: Officer = {
        id: this.id('cop'),
        inc: inc.id,
        x: site.ax,
        z: site.az,
        hp: CFG.officerHp,
        st: 'enroute',
        px: site.ax + Math.cos(a) * r,
        pz: site.az + Math.sin(a) * r,
        tgt: '',
        cool: eta + 2 + this.rng(),
        arrT: 0,
        car: Math.floor((base + k) / 2),
      };
      (o as any).eta = eta;
      s.officers[o.id] = o;
    }
  }
  alertHeroes(inc: Incident, why: string) {
    inc.alerted = this.s.now;
    if (inc.stage !== 'escape') inc.stage = 'heroes';
    const site = SITES.find((q) => q.id === inc.site);
    this.ev('alert', `${why}: ${INCIDENT_TYPES[inc.type].title.toLowerCase()} at ${site.where}. Heroes, respond!`, { inc: inc.id, side: 'h' });
  }
  tickIncident(inc: Incident, dt: number) {
    const s = this.s;
    if (isOver(inc)) return;
    const T = INCIDENT_TYPES[inc.type];
    const site = SITES.find((q) => q.id === inc.site);
    // 911 call, then dispatch
    const response = inc.by.some(id => { const p = s.players[id]; return p && p.inc === inc.id && p.online && p.st === 'ACTIVE' && (p.heat || 0) >= 3 && !!p.desc && p.threat?.events.some(e => e.id === `operation:${inc.id}:progress` && e.identified); });
    if (!inc.called && response && s.now - inc.started >= CFG.call911) {
      inc.called = s.now;
      inc.stage = inc.stage === 'crime' ? 'police' : inc.stage;
      this.dispatch(inc, inc.units);
      this.ev('dispatch', `911: ${T.title.toLowerCase()} reported at ${site.where}. ${inc.units} officers dispatched from Midtown North.`, { inc: inc.id });
    }
    if (inc.eta && !inc.arrived && s.now >= inc.eta) {
      inc.arrived = s.now;
      if (inc.stage === 'police') inc.stage = 'standoff';
      this.ev('police', 'Police have arrived and are setting up a perimeter.', { inc: inc.id });
    }
    if (inc.arrived && !inc.alerted && (s.now - inc.arrived >= CFG.heroAlertAfterPolice || inc.severity >= 3))
      this.alertHeroes(inc, inc.severity >= 3 ? 'Major incident' : 'Standoff');
    // participants: Destroyers near the site join the operation
    const vs = Object.values(s.players).filter((p) => inc.by.includes(p.id) && p.inc === inc.id && p.side === 'v' && p.st === 'ACTIVE');
    // Participants join explicitly, not merely by walking past the scene.
    const hs = Object.values(s.players).filter((p) => p.side === 'h' && p.st === 'ACTIVE');
    for (const p of hs) if (!inc.heroes.includes(p.id) && dist(p.x, p.z, site.x, site.z) < 80) inc.heroes.push(p.id);
    // objective
    if (T.obj === 'loot') {
      const L = inc.loot;
      if (L.state === 'inside') {
        const workers = vs.filter((p) => dist(p.x, p.z, site.x, site.z) < CFG.workRange && s.now - p.lastHurt > 1.2);
        if (workers.length) {
          const workersNow = workers.slice(0, 2);
          inc.prog = Math.min(1, inc.prog + (dt / T.work) * workersNow.length);
          const work = inc.workBy || (inc.workBy = {});
          for (const worker of workersNow) work[worker.id] = (work[worker.id] || 0) + dt / T.work;
        }
        if (inc.prog >= 1) {
          const c = workers[0];
          L.state = 'carried';
          L.carrier = c.id;
          c.carrying = true;
          inc.stage = 'escape';
          inc.st = 'RESOLVING';
          const x = EXTRACTS[site.extract];
          this.ev('loot', `${c.name} has the loot! Destroyers: get it to the ${x.name}. Heroes: stop them!`, { inc: inc.id });
          if (!inc.alerted) this.alertHeroes(inc, 'Getaway in progress');
        }
      } else if (L.state === 'carried') {
        const c = s.players[L.carrier];
        if (!c || c.st !== 'ACTIVE' || !c.carrying) {
          if (c) this.dropLoot(c);
          else L.state = 'dropped';
        } else {
          L.x = c.x;
          L.z = c.z;
          const x = EXTRACTS[site.extract];
          if (c.side === 'v' && dist(c.x, c.z, x.x, x.z) < CFG.extractRange) inc.load = (inc.load || 0) + dt;
          else inc.load = 0;
          if (c.side === 'v' && inc.load >= CFG.extractHold) {
            L.state = 'escaped';
            c.carrying = false;
            return this.end(inc, 'v', `${c.name} reached the getaway van with the loot.`);
          }
          if (c.side === 'h' && dist(c.x, c.z, site.x, site.z) < CFG.workRange) {
            L.state = 'secured';
            c.carrying = false;
            return this.end(inc, 'h', `${c.name} recovered the stolen goods and returned them.`);
          }
        }
      } else if (L.state === 'dropped') {
        const all = Object.values(s.players).filter((p) => p.st === 'ACTIVE' && !p.carrying);
        const g = all.find((p) => dist(p.x, p.z, L.x, L.z) < CFG.pickRange);
        if (g) {
          L.state = 'carried';
          L.carrier = g.id;
          g.carrying = true;
          this.ev('loot', g.side === 'h' ? `${g.name} recovered the loot. Return it to the ${site.name}!` : `${g.name} grabbed the loot!`, { inc: inc.id });
        }
      }
    } else {
      // hold: Destroyers inside the zone with no Hero contesting it
      const workers = vs.filter((p) => dist(p.x, p.z, site.x, site.z) < CFG.holdRange);
      const inV = workers.length;
      const inH = hs.filter((p) => dist(p.x, p.z, site.x, site.z) < CFG.holdRange).length;
      if (inV && !inH) {
        inc.prog = Math.min(1, inc.prog + dt / T.work);
        const work = inc.workBy || (inc.workBy = {});
        for (const worker of workers) work[worker.id] = (work[worker.id] || 0) + dt / T.work;
      } else if (inH && !inV) inc.prog = Math.max(0, inc.prog - dt / 30);
      if (inc.prog >= 1) return this.end(inc, 'v', 'The Destroyers held the plaza and took it over.');
    }
    // Score actual operation progress once, for participants still working at the site; not by faction or proximity alone.
    if (inc.prog >= 0.5) for (const id of inc.by) {
      const p = s.players[id];
      if (p && p.inc === inc.id && p.st === 'ACTIVE' && (inc.workBy?.[p.id] || 0) >= 0.24 && dist(p.x, p.z, site.x, site.z) < (T.obj === 'loot' ? CFG.workRange : CFG.holdRange))
        this.recordCrime(p, `operation:${inc.id}:progress`, ({store_robbery: 15, bank_robbery: 70, gem_theft: 45, takeover: 70} as const)[inc.type], site.x, site.z, true);
    }
    // A validated, publicly reported operation can alert Heroes even when it is not
    // severe enough to identify a suspect or dispatch a pursuit.
    if (!inc.alerted && inc.prog >= 0.5 && inc.by.some(id => s.players[id]?.threat?.events.some(e => e.id === `operation:${inc.id}:progress` && e.reported)))
      this.alertHeroes(inc, 'Reported operation');
    // failure for the Destroyers: time ran out, or everyone involved is in custody
    if (s.now - inc.started > CFG.incidentLimit) return this.end(inc, 'h', 'The operation ran out of time.');
    const free = inc.by.filter((id) => {
      const p = s.players[id];
      return p && (p.st === 'ACTIVE' || p.st === 'DOWNED') && p.online;
    });
    if (s.now - inc.started > 10 && !free.length) return this.end(inc, 'h', 'Every Destroyer in the operation is in custody.');
  }
  dropLoot(c: Player) {
    const inc = Object.values(this.s.incidents).find((i) => i.loot.carrier === c.id && !isOver(i));
    c.carrying = false;
    if (!inc) return;
    inc.loot.state = 'dropped';
    inc.loot.carrier = '';
    inc.loot.x = c.x;
    inc.loot.z = c.z;
    this.ev('loot', `${c.name} dropped the loot!`, { inc: inc.id });
  }
  end(inc: Incident, winner: Side, reason: string) {
    const s = this.s;
    inc.st = winner === 'v' ? 'COMPLETED' : 'FAILED';
    inc.stage = 'resolved';
    inc.winner = winner;
    inc.ended = s.now;
    inc.reason = reason;
    s.siteCool[inc.site] = s.now + CFG.siteCooldown;
    const T = INCIDENT_TYPES[inc.type];
    // rewards and stats
    for (const id of inc.by) {
      const p = s.players[id];
      if (!p) continue;
      if (winner === 'v') {
        p.stats.won++;
        if (p.st === 'ACTIVE') p.cash += T.reward;
      } else p.stats.lost++;
      if (p.inc === inc.id) p.inc = '';
      p.carrying = false;
    }
    for (const id of inc.heroes) {
      const p = s.players[id];
      if (!p) continue;
      if (winner === 'h') {
        p.stats.won++;
        p.cash += Math.round(T.reward * 0.6);
      } else p.stats.lost++;
    }
    s.city.control = Math.max(-100, Math.min(100, s.city.control + (winner === 'h' ? 1 : -1) * T.control));
    if (winner === 'h') s.city.totals.heroWins++;
    else s.city.totals.destroyerWins++;
    s.city.lastEnd = s.now;
    s.city.history.unshift({ inc: inc.id, type: inc.type, site: inc.site, winner, at: s.now, reason });
    s.city.history.length = Math.min(s.city.history.length, 20);
    for (const o of Object.values(s.officers)) if (o.inc === inc.id && o.st !== 'down') o.st = 'gone';
    this.ev('outcome', (winner === 'h' ? 'Heroes stopped it. ' : 'The Destroyers got away with it. ') + reason, { inc: inc.id, side: winner });
    if (this.onWar)
      this.onWar({ k: 'incident', inc: inc.id, type: inc.type, site: inc.site, winner, reason, by: [...inc.by], heroes: [...inc.heroes] });
    this.updCity();
  }
  tickOfficer(o: Officer, dt: number) {
    const s = this.s;
    if (o.st === 'down' || o.st === 'gone') return;
    const eta = (o as any).eta || 0;
    if (s.now < eta) return; // still driving
    const inc = s.incidents[o.inc];
    const step = (tx: number, tz: number, spd: number) => {
      const d = dist(o.x, o.z, tx, tz);
      if (d < 0.3) return true;
      const k = Math.min(1, (spd * dt) / d);
      o.x += (tx - o.x) * k;
      o.z += (tz - o.z) * k;
      return d < 0.6;
    };
    // arrest an incapacitated Destroyer nearby
    const downed = Object.values(s.players).find(
      (p) => !!inc && inc.by.includes(p.id) && p.inc === inc.id && (p.heat || 0) >= 3 && p.st === 'DOWNED' && dist(p.x, p.z, o.x, o.z) < 26 && (!p.arrestBy || p.arrestBy === o.id),
    );
    if (downed) {
      o.st = 'arrest';
      if (step(downed.x, downed.z, CFG.officerSpeed) || dist(o.x, o.z, downed.x, downed.z) < 1.4) {
        if (downed.arrestBy !== o.id) {
          downed.arrestBy = o.id;
          downed.arrestStart = s.now;
        }
        o.arrT += dt;
        if (o.arrT >= 2.5) {
          o.arrT = 0;
          this.completeArrest(downed, 'the police', '');
          o.st = 'post';
        }
      }
      return;
    }
    o.arrT = 0;
    o.st = 'post';
    step(o.px, o.pz, CFG.officerSpeed);
    if (!inc || isOver(inc)) return;
    // open fire on the nearest active Destroyer in range
    if (s.now < o.cool) return;
    let best: Player = null,
      bd = CFG.officerRange;
    for (const p of Object.values(s.players)) {
      if (!inc.by.includes(p.id) || p.inc !== inc.id || (p.heat || 0) < 3 || p.st !== 'ACTIVE' || !p.online) continue;
      if (this.walls && !this.walls.clear(o.x, o.z, p.x, p.z, CFG.wallSlack)) continue;
      const d = dist(p.x, p.z, o.x, o.z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    o.cool = s.now + CFG.officerCool * (0.8 + this.rng() * 0.5);
    if (!best) { o.tgt = ''; return; }
    o.tgt = best.id;
    const hit = this.rng() < CFG.officerHit * (1 - bd / (CFG.officerRange * 1.6));
    this.ev('shot', '', { to: best.id, inc: o.inc, a: { from: o.id, hit, x: o.x, z: o.z } });
    if (hit) this.damage(best, CFG.officerDmg, o.id);
  }
  updCity() {
    const c = this.s.city,
      now = this.s.now;
    const live = Object.values(this.s.incidents).some((i) => !isOver(i));
    c.status = live
      ? 'UNDER_ATTACK'
      : c.lastEnd && now - c.lastEnd < CFG.recovering
        ? 'RECOVERING'
        : c.control >= 30
          ? 'HERO_CONTROLLED'
          : c.control <= -30
            ? 'DESTROYER_CONTROLLED'
            : 'CONTESTED';
    const districts: Record<string, number> = {};
    const publicThreat = c.publicThreat;
    if (publicThreat) {
      threatView(publicThreat, now);
      for (const e of publicThreat.events) {
        const key = districtKey(e.x, e.z);
        districts[key] = (districts[key] || 0) + e.points * Math.max(0, 1 - (now - e.at) / 900);
      }
    }
    const affected = Object.values(districts).filter(v => v >= 20);
    const emergency = affected.length >= 3 && affected.reduce((a, b) => a + b, 0) >= 180;
    if (emergency && !c.threatEmergency) this.ev('emergency', 'Citywide emergency: severe incidents across multiple districts.');
    c.threatEmergency = emergency;
    c.districtThreat = Object.fromEntries(Object.entries(districts).filter(([,v]) => v >= 20).map(([k,v]) => [k, Math.round(v)]));
    // who holds the district (ignoring the passing attack/recovery states); reported when it changes hands
    const held: CityStatus = c.control >= 30 ? 'HERO_CONTROLLED' : c.control <= -30 ? 'DESTROYER_CONTROLLED' : 'CONTESTED';
    if (this.lastHeld && held !== this.lastHeld && this.onWar)
      this.onWar({ k: 'district', from: this.lastHeld, to: held, control: c.control });
    this.lastHeld = held;
  }
  /** What a client needs: everything except other players' private details. */
  view(forId?: string) {
    const s = this.s;
    const players: Record<string, any> = {};
    // players who left are kept by the authority (sentences keep running) but not sent to everyone else, unless a live
    // operation still names them or they are still serving a sentence: the update stays small however many people have
    // ever played
    const named = new Set<string>();
    for (const inc of Object.values(s.incidents))
      if (!isOver(inc)) {
        for (const id of inc.by) named.add(id);
        if (inc.loot.carrier) named.add(inc.loot.carrier);
      }
    for (const p of Object.values(s.players)) {
      const own = p.id === forId;
      const serving = p.st === 'IMPRISONED' && p.sentenceEnd > s.now;
      if (!p.online && !p.bot && !own && !serving && !named.has(p.id)) continue;
      const k = this.kit(p);
      players[p.id] = {
        id: p.id,
        name: p.name,
        side: p.side,
        ...(p.gd === 0 || p.gd === 1 ? { gd: p.gd } : {}),
        bot: p.bot,
        online: p.online,
        st: p.st,
        hp: Math.round(p.hp * 10) / 10,
        max: p.max,
        x: p.x,
        z: p.z,
        px: p.px,
        pz: p.pz,
        cell: p.cell,
        carrying: p.carrying,
        wanted: p.wantedUntil > s.now,
        heat: p.heat || 0,
        ...(own ? { threat: p.threat ? threatView(p.threat, s.now) : { score: 0, level: 0, identified: false, reported: false, districts: 0 } } : {}),
        // the car they are driving, so everyone can draw it (V6): class, paint, plate, condition
        ...(p.veh && this.carOf(p) ? { car: { ...this.carView(this.carOf(p)!), hd: Math.round((p.hd || 0) * 100) / 100 } } : {}),
        downAt: p.downAt,
        arrestBy: p.arrestBy,
        tele: p.tele,
        atk: p.atk || 0,
        em: p.em || 0,
        // W8: raising the Dawnstone (since when), so everyone sees the stone held up
        ...(p.relic ? { rk: p.relic.t0 } : {}),
        // W9: asking the street for help (since when)
        ...(p.dn ? { dk: p.dn.t0 } : {}),
        ry: p.ry,
        stats: p.stats,
        // what others see: the weapon in hand, its shots (count, target, hits), reloading, the armour worn
        w: this.inHand(p),
        sh: k.sh,
        shT: k.shT,
        shH: k.shH,
        shW: k.shW,
        // Visible empty-action state only; exact ammunition remains private to its owner.
        se: (this.inHand(p) === 'pistol' || this.inHand(p) === 'smg' || this.inHand(p) === 'rifle' || this.inHand(p) === 'sniper' || this.inHand(p) === 'rpg') && (k.ammo[this.inHand(p)]?.m ?? 0) === 0,
        ...(k.shB ? { shB: k.shB } : {}),
        ...shieldView(this as any, p, own),
        rl: k.rel ? 1 : 0,
        ...(k.rel ? { rla: k.relAt ?? k.relS, rln: k.relN || 0 } : {}),
        ar: Object.keys(k.worn),
        ...(own
          ? {
              kits: p.kits || 0,
              lives: p.stats.lives || 0,
              frag: p.stats.frag || 0,
              relic: p.stats.relic || 0,
              relicAt: p.relicAt ?? -1e9,
              ...(p.side === 'h' ? { dnv: this.dnView(p) } : {}),
              refAt: p.refAt ?? -1e9,
              kit: {
                w: k.w,
                sel: k.sel,
                ammo: k.ammo,
                worn: k.worn,
                lo: k.lo,
                win: k.win,
                rel: k.rel,
                relS: k.relS,
                ready: k.ready,
                armory: this.atArmory(p),
              },
            }
          : {}),
        ...(own || p.bot
          ? {
              cash: p.cash,
              sentenceEnd: p.sentenceEnd,
              hasTool: p.hasTool,
              tool: p.tool,
              backdoorUntil: p.backdoorUntil,
              bribeLock: p.bribeLock,
              escapeLock: p.escapeLock,
              sideLock: p.sideLock,
              bribePrice: p.st === 'IMPRISONED' ? this.bribePrice(p) : 0,
              inc: p.inc,
              desc: p.desc,
              seenAt: p.seenAt || 0,
              // V5: own cars (and where each is: in this city, impounded, or not brought here yet), the job, the event
              activeCar: p.stats.activeCar || '',
              garage: (p.garage || []).map((o) => {
                const c = s.cars?.[o.id];
                return { ...o, here: !!c, impound: !!c?.impound, x: c ? Math.round(c.x * 10) / 10 : 0, z: c ? Math.round(c.z * 10) / 10 : 0, hd: c ? Math.round((c.hd || 0) * 100) / 100 : 0, cond: c ? Math.round(c.cond) : 100, driven: !!c?.driver };
              }),
              job: p.job,
              jobCar: p.job?.car && s.cars?.[p.job.car] ? (({ id, cls, color, x, z }) => ({ id, cls, color, x, z }))(s.cars[p.job.car]) : undefined,
              run: p.run,
              best: p.best || {},
              // N18: the banking app (balances, ledger, the money point here)
              bank: p.bot ? undefined : bankView(this, p),
              play: p.play ? { id: p.play.id, t0: p.play.t0, until: p.play.until, m: p.play.m, feat: p.play.feat } : undefined,
            }
          : {}),
      };
    }
    const taken: string[] = [];
    if (s.taken) for (const k in s.taken) if (s.taken[k] > s.now && taken.length < 200) taken.push(k);
    return {
      now: s.now, seq: s.seq, city: (({ publicThreat, investigationCooldown, ...city }) => city)(s.city), incidents: s.incidents, officers: s.officers, prison: s.prison, siteCool: s.siteCool, players, events: forId ? s.events.filter((e) => !e.to || e.to === forId || !PRIVATE_EVENTS.has(e.k)) : s.events, items: s.items || {}, taken,
      sniper: this.sniperEnabled && s.sniper ? sniperView(s.sniper, forId || '', s.now) : null,
      units: s.units || {}, blocks: s.blocks || {}, board: s.board || {}, convoy: s.convoy || null, strip: stripView(s.strip), tags: tagsView(s.tags), havoc: havocView(s), scars: scarView(s), pulse: s.pulse && s.pulse.st !== 'done' ? s.pulse : null,
      // players' own cars parked in the street (everyone sees them; only the owner can open them)
      parked: Object.values(s.cars || {})
        .filter((c) => c.owner && !c.driver && !c.impound && s.players[c.owner])
        .map((c) => ({ id: c.id, cls: c.cls, color: c.color ?? -1, look: cleanLook(c.look), x: Math.round(c.x * 10) / 10, z: Math.round(c.z * 10) / 10, hd: Math.round((c.hd || 0) * 100) / 100, own: c.owner })),
    };
  }
  carView(c: VCar) {
    return { id: c.id, cls: c.cls, color: c.color ?? -1, plate: c.plate || '', cond: Math.round(c.cond), stolen: !!c.stolen, alarm: (c.alarmUntil || 0) > this.s.now, own: c.owner || '', ins: !!c.ins, mods: c.mods || {}, look: cleanLook(c.look) };
  }
  /** Saved state: everything, players' command counters reset (a reconnecting client starts counting again). */
  save(): WorldState {
    const c = JSON.parse(JSON.stringify(this.s)) as WorldState;
    for (const p of Object.values(c.players)) p.lastN = -1;
    return c;
  }
}
export function isOver(i: Incident) {
  return i.st === 'COMPLETED' || i.st === 'FAILED' || i.st === 'CANCELLED';
}
export type View = ReturnType<Authority['view']>;
/** An account's saved cars (server/hub.ts loads them from Supabase): only well-formed entries, at most ownedMax. */
export function cleanGarage(list: any[]): Owned[] {
  const out: Owned[] = [];
  for (const o of list) {
    if (!o || typeof o.id !== 'string' || !/^own[a-z0-9]{1,30}$/.test(o.id) || !Object.prototype.hasOwnProperty.call(PRICES, o.cls)) continue;
    const lv = (k: string) => Math.max(0, Math.min(MODS[k].length, Math.floor(Number(o.mods?.[k]) || 0)));
    out.push({
      id: o.id,
      cls: o.cls,
      color: Number.isInteger(o.color) && o.color >= 0 && o.color <= 0xffffff ? o.color : 0x2a3a5c,
      plate: typeof o.plate === 'string' ? o.plate.slice(0, 12) : '',
      ins: !!o.ins,
      mods: { eng: lv('eng'), tyre: lv('tyre'), arm: lv('arm') },
      look: cleanLook(o.look),
      km: Math.max(0, Math.min(1e6, Number(o.km) || 0)),
      got: Number.isFinite(o.got) ? Math.floor(o.got) : 0,
    });
    if (out.length >= CFG.ownedMax) break;
  }
  return out;
}
