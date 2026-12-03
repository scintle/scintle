import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ask } from '../server/ask.ts';
import { CALLS, startResearch } from '../server/jobs/research.ts';
import { openDb, type Db } from '../server/store/db.ts';
import { createIdea } from '../server/store/ledger.ts';
import { callsLeft, callsToday, DAILY_CALL_CAP, recordCall } from '../server/store/upkeep.ts';

// A model that answers only when told to, so two actions can be in flight at once.
const pending: ((r: unknown) => void)[] = [];
vi.mock('../server/lib/model.ts', () => ({
  callModel: () => new Promise((resolve) => pending.push(resolve)),
}));
const answerAll = (r: unknown): void => {
  for (const resolve of pending.splice(0)) resolve(r);
};
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

// The privacy page promises a daily cap on every model call, including the ones you start (karanb192/awesome-claude-code-mods#598).
const spend = (db: Db, n: number): void => {
  for (let i = 0; i < n; i++) recordCall(db, 'extract', { inputTokens: 1, outputTokens: 1, durationMs: 1 });
};
const anIdea = (db: Db): string => createIdea(db, 'Trip splitter', 'Splitting costs on group trips', { ts: new Date().toISOString(), origin: 'user', payload: {} });

describe('daily call cap', () => {
  it('counts down from the cap', () => {
    const db = openDb(':memory:');
    spend(db, 5);
    expect(callsLeft(db)).toBe(DAILY_CALL_CAP - 5);
  });

  it('stops Ask at the cap without calling the model', async () => {
    const db = openDb(':memory:');
    spend(db, DAILY_CALL_CAP);
    const r = await ask(db, 'which idea was about trips?');
    expect(r.kind).toBe('none');
    expect(r.text).toMatch(/limit of model calls/);
    expect(callsLeft(db)).toBe(0);
  });

  it("doesn't start Research unless all of its calls fit", () => {
    const db = openDb(':memory:');
    const id = anIdea(db);
    spend(db, DAILY_CALL_CAP - (CALLS - 1));
    const job = startResearch(db, mkdtempSync(join(tmpdir(), 'scintle-cap-')), id, () => {});
    const row = db.prepare('SELECT status, error FROM jobs WHERE id = ?').get(job as number) as { status: string; error: string };
    expect(row.status).toBe('failed');
    expect(row.error).toMatch(/limit of model calls/);
    expect(callsLeft(db)).toBe(CALLS - 1);
  });

  // karanb192/awesome-claude-code-mods#598, second review: two overlapping Asks took the count from 199 to 201.
  it('lets only one of two overlapping Asks through when one call is left', async () => {
    const db = openDb(':memory:');
    anIdea(db);
    spend(db, DAILY_CALL_CAP - 1);
    const first = ask(db, 'which idea was about trips?');
    const second = ask(db, 'which idea was about trips?');
    await tick();
    expect(pending).toHaveLength(1);
    answerAll({ output: { kind: 'none', idea: '', text: 'none' }, inputTokens: 1, outputTokens: 1, durationMs: 1, toolResults: [] });
    const replies = await Promise.all([first, second]);
    expect(replies.filter((r) => /limit of model calls/.test(r.text))).toHaveLength(1);
    expect(callsToday(db)).toBe(DAILY_CALL_CAP);
  });

  it('holds all of Research\'s calls while it runs, and gives back the ones it never sends', async () => {
    const db = openDb(':memory:');
    const id = anIdea(db);
    spend(db, DAILY_CALL_CAP - CALLS);
    const job = startResearch(db, mkdtempSync(join(tmpdir(), 'scintle-cap-')), id, () => {});
    expect(callsLeft(db)).toBe(0);
    const r = await ask(db, 'anything?');
    expect(r.text).toMatch(/limit of model calls/);
    await tick();
    answerAll({ error: 'search failed' });
    await tick();
    const row = db.prepare('SELECT status FROM jobs WHERE id = ?').get(job as number) as { status: string };
    expect(row.status).toBe('failed');
    expect(callsLeft(db)).toBe(CALLS - 1);
  });
});
