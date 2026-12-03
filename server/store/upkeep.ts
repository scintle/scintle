/** Model-call accounting and the purge that keeps Scintle from becoming a transcript archive (D5). */

import { existsSync } from 'node:fs';
import { REDACT_VERSION } from '../lib/redact.ts';
import { redactFully } from '../lib/text.ts';
import { transact, type Db } from './db.ts';

export const DAILY_CALL_CAP = Number(process.env['SCINTLE_DAILY_CALLS'] ?? 200);

type CallResult = { error: string } | { inputTokens: number; outputTokens: number; durationMs: number };

type CallKind = 'extract' | 'research' | 'ask' | 'logo';

export function recordCall(db: Db, kind: CallKind, r: CallResult): void {
  const ok = !('error' in r);
  db.prepare('INSERT INTO calls (ts, kind, ok, input_tokens, output_tokens, duration_ms) VALUES (?, ?, ?, ?, ?, ?)')
    .run(new Date().toISOString(), kind, ok ? 1 : 0, ok ? r.inputTokens : 0, ok ? r.outputTokens : 0, ok ? r.durationMs : 0);
}

/** Today's calls with the tokens and time they used. */
export function usageToday(db: Db): { calls: number; inputTokens: number; outputTokens: number; minutes: number } {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const r = db.prepare('SELECT COUNT(*) AS n, SUM(input_tokens) AS i, SUM(output_tokens) AS o, SUM(duration_ms) AS d FROM calls WHERE ts >= ?')
    .get(midnight.toISOString()) as { n: number; i: number | null; o: number | null; d: number | null };
  return { calls: r.n, inputTokens: r.i ?? 0, outputTokens: r.o ?? 0, minutes: Math.round((r.d ?? 0) / 6000) / 10 };
}

/**
 * Claim `n` of today's calls before sending any of them, so actions that overlap can't pass the cap together
 * (karanb192/awesome-claude-code-mods#598). Check and claim happen in one write transaction. A claimed call
 * counts as sent until settled; release the ones you end up not sending.
 */
export function reserveCalls(db: Db, kind: CallKind, n = 1): number[] | undefined {
  return transact(db, () => {
    if (callsLeft(db) < n) return undefined;
    const ts = new Date().toISOString();
    const insert = db.prepare('INSERT INTO calls (ts, kind, ok) VALUES (?, ?, 0)');
    return Array.from({ length: n }, () => Number(insert.run(ts, kind).lastInsertRowid));
  });
}

/** Record how a claimed call went. */
export function settleCall(db: Db, id: number, r: CallResult): void {
  const ok = !('error' in r);
  db.prepare('UPDATE calls SET ok = ?, input_tokens = ?, output_tokens = ?, duration_ms = ? WHERE id = ?')
    .run(ok ? 1 : 0, ok ? r.inputTokens : 0, ok ? r.outputTokens : 0, ok ? r.durationMs : 0, id);
}

/** Give back claimed calls that were never sent. */
export function releaseCalls(db: Db, ids: readonly number[]): void {
  const del = db.prepare('DELETE FROM calls WHERE id = ?');
  for (const id of ids) del.run(id);
}

/** Calls since local midnight. */
export function callsToday(db: Db): number {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  return (db.prepare('SELECT COUNT(*) AS n FROM calls WHERE ts >= ?').get(midnight.toISOString()) as { n: number }).n;
}

/** Calls still allowed today. Every model call, automatic or started by you, counts toward the cap. */
export function callsLeft(db: Db): number {
  return Math.max(0, DAILY_CALL_CAP - callsToday(db));
}

export const CAP_REACHED = "today's limit of model calls is reached; try again tomorrow, or raise SCINTLE_DAILY_CALLS";

/** Drop turn text once Claude Code has deleted the transcript. Event quotes and excerpts stay. */
export function purgeDeleted(db: Db): number {
  const live = db.prepare("SELECT id, transcript_path FROM sessions WHERE source_state = 'live'").all() as { id: string; transcript_path: string }[];
  let purged = 0;
  for (const s of live) {
    if (existsSync(s.transcript_path)) continue;
    db.prepare('DELETE FROM turns WHERE session_id = ?').run(s.id);
    db.prepare("UPDATE sessions SET source_state = 'deleted' WHERE id = ?").run(s.id);
    purged++;
  }
  return purged;
}

/** Model reads only run after the person says so, once, on the board (D21). */
export function consented(db: Db): boolean {
  const r = db.prepare("SELECT value FROM meta WHERE key = 'consent'").get() as { value: number } | undefined;
  return r?.value === 1;
}

export function setConsent(db: Db, on: boolean): void {
  db.prepare("INSERT INTO meta (key, value) VALUES ('consent', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(on ? 1 : 0);
}

/** The Claude Code companion: on unless the person turned it off (D32). */
export function companionOn(db: Db): boolean {
  const r = db.prepare("SELECT value FROM meta WHERE key = 'companion'").get() as { value: number } | undefined;
  return r?.value !== 0;
}

export function setCompanion(db: Db, on: boolean): void {
  db.prepare("INSERT INTO meta (key, value) VALUES ('companion', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(on ? 1 : 0);
}

const metaNum = (db: Db, key: string): number =>
  (db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: number } | undefined)?.value ?? 0;
const setMeta = (db: Db, key: string, value: number): void => {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
};

/** Counts idea histories handed to Claude, so the star ask waits until Scintle has helped in a session. */
export function noteHistoryGiven(db: Db): void {
  setMeta(db, 'histories_given', metaNum(db, 'histories_given') + 1);
}

export const STAR_AFTER = { histories: 3, ideas: 5 } as const;

/** One star ask, ever, shared by the board and the companion; it is spent the moment it's shown (D38). */
export function takeStarAsk(db: Db, surface: 'board' | 'session'): { ask: boolean; ideas: number } {
  const ideas = (db.prepare('SELECT COUNT(*) AS n FROM ideas').get() as { n: number }).n;
  const due = consented(db) && metaNum(db, 'star_asked') === 0
    && (surface === 'board' ? ideas >= STAR_AFTER.ideas : metaNum(db, 'histories_given') >= STAR_AFTER.histories);
  if (due) setMeta(db, 'star_asked', 1);
  return { ask: due, ideas };
}

/** "Only new sessions": treat everything already on disk as read, so no backfill is spent. */
export function skipHistory(db: Db): void {
  db.exec('UPDATE sessions SET turns_extracted = (SELECT COALESCE(MAX(seq), -1) FROM turns WHERE turns.session_id = sessions.id)');
}

/** When redaction learns a new shape, run it over what was stored under the old rules, once per version. */
export function reRedact(db: Db): number {
  const row = db.prepare("SELECT value FROM meta WHERE key = 'redact_version'").get() as { value: number } | undefined;
  if ((row?.value ?? 1) >= REDACT_VERSION) return 0;
  let changed = 0;
  transact(db, () => {
    for (const [table, col] of [['turns', 'text'], ['events', 'quote'], ['events', 'excerpt']] as const) {
      const rows = db.prepare(`SELECT rowid AS id, ${col} AS v FROM ${table} WHERE ${col} IS NOT NULL`).all() as { id: number; v: string }[];
      const put = db.prepare(`UPDATE ${table} SET ${col} = ? WHERE rowid = ?`);
      for (const r of rows) {
        const next = redactFully(r.v);
        if (next !== r.v) { put.run(next, r.id); changed++; }
      }
    }
    db.prepare("INSERT INTO meta (key, value) VALUES ('redact_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(REDACT_VERSION);
  });
  return changed;
}
