import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ask } from '../server/ask.ts';
import { CALLS, startResearch } from '../server/jobs/research.ts';
import { openDb, type Db } from '../server/store/db.ts';
import { createIdea } from '../server/store/ledger.ts';
import { callsLeft, DAILY_CALL_CAP, recordCall } from '../server/store/upkeep.ts';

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
});
