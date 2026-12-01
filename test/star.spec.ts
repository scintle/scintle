import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../server/store/db.ts';
import { createIdea } from '../server/store/ledger.ts';
import { noteHistoryGiven, setConsent, STAR_AFTER, takeStarAsk } from '../server/store/upkeep.ts';

const ideas = (db: Db, n: number): void => {
  for (let i = 0; i < n; i++) createIdea(db, `Idea ${i}`, 'a problem', { ts: new Date().toISOString(), origin: 'user', payload: {} });
};

describe('star ask (D38)', () => {
  it('waits for consent and enough ideas on the board, then asks once', () => {
    const db = openDb(':memory:');
    ideas(db, STAR_AFTER.ideas);
    expect(takeStarAsk(db, 'board').ask).toBe(false);
    setConsent(db, true);
    expect(takeStarAsk(db, 'board')).toEqual({ ask: true, ideas: STAR_AFTER.ideas });
    expect(takeStarAsk(db, 'board').ask).toBe(false);
  });

  it('asks in a session only after enough histories were handed to Claude', () => {
    const db = openDb(':memory:');
    setConsent(db, true);
    for (let i = 1; i < STAR_AFTER.histories; i++) noteHistoryGiven(db);
    expect(takeStarAsk(db, 'session').ask).toBe(false);
    noteHistoryGiven(db);
    expect(takeStarAsk(db, 'session').ask).toBe(true);
  });

  it('is shared: once the session asked, the board never does', () => {
    const db = openDb(':memory:');
    setConsent(db, true);
    ideas(db, STAR_AFTER.ideas);
    for (let i = 0; i < STAR_AFTER.histories; i++) noteHistoryGiven(db);
    expect(takeStarAsk(db, 'session').ask).toBe(true);
    expect(takeStarAsk(db, 'board').ask).toBe(false);
  });
});
