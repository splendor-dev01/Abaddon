// Embedded PostgreSQL integration test. This exercises SQL semantics, not a multi-process database race.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const dir = `.arena/sniper-test-${process.pid}`;
fs.mkdirSync('.arena', { recursive: true });
const db = new PGlite(dir);
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key);
  create table public.player_progress (
    user_id uuid primary key references auth.users(id), name text not null, side text not null,
    cash integer not null default 0, stats jsonb not null default '{}', updated_at timestamptz not null default now()
  );
`);
await db.exec(fs.readFileSync('supabase/migrations/20261215120000_sniper_settlement.sql', 'utf8'));
const a = '11111111-1111-4111-8111-111111111111', b = '22222222-2222-4222-8222-222222222222';
await db.query('insert into auth.users(id) values ($1), ($2)', [a, b]);
await db.query(`insert into public.player_progress(user_id,name,side,cash,stats) values
  ($1, 'A', 'h', 20, '{"bank":100,"led":[]}'), ($2, 'B', 'v', 20, '{"bank":50,"led":[]}')`, [a, b]);
const started = (await db.query('select now() as n')).rows[0].n;
await db.query('select public.sniper_open($1,$2,$3)', ['contract-1', 'meridian', started]);
await db.query('select public.sniper_open($1,$2,$3)', ['contract-1', 'meridian', started]);
await assert.rejects(db.query('select public.sniper_open($1,$2,$3)', ['contract-1', 'glass', started]));
const first = await db.query('select (public.sniper_settle($1,$2)).*', ['contract-1', a]);
assert.equal(first.rows[0].winner, a);
const retry = await db.query('select (public.sniper_settle($1,$2)).*', ['contract-1', b]);
assert.equal(retry.rows[0].winner, a);
const rows = (await db.query('select user_id,stats,economy_revision from public.player_progress order by user_id')).rows;
assert.equal(rows[0].stats.bank, 250100);
assert.equal(rows[0].stats.led[0].a, 250000);
assert.equal(rows[0].stats.led[0].k, 'sniper');
assert.equal(Number(rows[0].economy_revision), 1);
assert.equal(rows[1].stats.bank, 50);
assert.equal(Number((await db.query('select count(*) n from public.sniper_awards')).rows[0].n), 1);
await assert.rejects(db.query(`insert into public.player_progress(user_id,name,side,cash,stats)
  values ($1,'A','h',20,'{"bank":100}') on conflict(user_id) do update set stats=excluded.stats,economy_revision=excluded.economy_revision`, [a]), /stale economy revision/);
assert.equal((await db.query('select stats from public.player_progress where user_id=$1', [a])).rows[0].stats.bank, 250100);
await db.query('select public.sniper_open($1,$2,$3)', ['contract-2', 'glass', started]);
await assert.rejects(db.query('select public.sniper_settle($1,$2)', ['contract-2', '33333333-3333-4333-8333-333333333333']), /account progress missing/);
assert.equal((await db.query('select winner from public.sniper_contracts where id=$1', ['contract-2'])).rows[0].winner, null);
assert.equal((await db.query(`select has_function_privilege('authenticated','public.sniper_settle(text,uuid)','EXECUTE') as allowed`)).rows[0].allowed, false);
assert.equal((await db.query(`select has_function_privilege('service_role','public.sniper_settle(text,uuid)','EXECUTE') as allowed`)).rows[0].allowed, true);
await db.query('select public.sniper_open($1,$2,$3)', ['expired', 'meridian', new Date(Date.now() - 3600000)]);
await assert.rejects(db.query('select public.sniper_settle($1,$2)', ['expired', a]), /not available/);
await db.query('select public.sniper_open($1,$2,$3)', ['rollback', 'glass', started]);
await assert.rejects(db.transaction(async tx => {
  await tx.query('select public.sniper_settle($1,$2)', ['rollback', b]);
  throw new Error('simulated transaction failure');
}), /simulated transaction failure/);
assert.equal((await db.query('select winner from public.sniper_contracts where id=$1', ['rollback'])).rows[0].winner, null);
assert.equal((await db.query('select stats from public.player_progress where user_id=$1', [b])).rows[0].stats.bank, 50);
await db.close();
const reopened = new PGlite(dir);
assert.equal((await reopened.query('select winner from public.sniper_contracts where id=$1', ['contract-1'])).rows[0].winner, a);
assert.equal((await reopened.query('select stats from public.player_progress where user_id=$1', [a])).rows[0].stats.bank, 250100);
await reopened.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log('Embedded Postgres: durable settlement, retry, rollback, privilege and stale snapshot tests passed.');
