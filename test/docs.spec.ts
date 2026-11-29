import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { digest, ingestDocs } from '../server/ingest/docs.ts';
import { pendingTurns, segments } from '../server/extract/segment.ts';
import { openDb } from '../server/store/db.ts';

describe('document digest', () => {
  it('keeps the title, headings and each section opening, and drops code', () => {
    const d = digest('# Trail alerts\nHikers drive hours to closed trails.\n\n```js\nsecret()\n```\n## Decision\nStart with one park.\n');
    expect(d).toContain('# Trail alerts');
    expect(d).toContain('Hikers drive hours');
    expect(d).toContain('## Decision');
    expect(d).not.toContain('secret()');
  });
});

describe('document ingest', () => {
  const doc = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'scintle-docs-'));
    mkdirSync(join(dir, 'plans'));
    const p = join(dir, 'plans', 'trail.md');
    writeFileSync(p, '# Trail alerts plan\nOnly one park first.\n');
    return p;
  };

  it('becomes a one-turn session that extraction will read', () => {
    const db = openDb(':memory:');
    const p = doc();
    expect(ingestDocs(db, [p], true)).toBe(1);
    const id = (db.prepare("SELECT id FROM sessions WHERE harness = 'doc'").get() as { id: string }).id;
    const segs = segments(pendingTurns(db, id));
    expect(segs).toHaveLength(1);
    expect(segs[0]?.[0]).toMatchObject({ role: 'doc', files: [p] });
    expect(ingestDocs(db, [p], true)).toBe(0);
  });

  it('skips a document that a transcript still on disk wrote', () => {
    const db = openDb(':memory:');
    const p = doc();
    db.prepare("INSERT INTO sessions (id, harness, parser, parser_match, transcript_path) VALUES ('s', 'claude-code', 'p', 'exact', '/x')").run();
    db.prepare("INSERT INTO turns (session_id, seq, role, text, files_written) VALUES ('s', 0, 'assistant', '', ?)").run(JSON.stringify([p]));
    expect(ingestDocs(db, [p], true)).toBe(0);
  });

  it('stores no text before consent', () => {
    const db = openDb(':memory:');
    ingestDocs(db, [doc()], false);
    expect(db.prepare('SELECT COUNT(*) AS n FROM turns').get()).toEqual({ n: 0 });
  });
});

describe('only what the person added is read (D25)', () => {
  it('reads nothing outside Claude folder until a folder is added, and forgets it on remove', async () => {
    const { addFolder, discoverDocs, removeFolder } = await import('../server/ingest/docs.ts');
    const db = openDb(':memory:');
    const base = mkdtempSync(join(process.env['HOME'] ?? tmpdir(), '.scintle-test-'));
    try {
      mkdirSync(join(base, 'specs'));
      writeFileSync(join(base, 'README.md'), '# Trail alerts\n');
      writeFileSync(join(base, 'CHANGELOG.md'), '# Changes\n');
      writeFileSync(join(base, 'specs', 'v1.md'), '# v1\n');
      db.prepare("INSERT INTO sessions (id, harness, parser, parser_match, transcript_path, cwd) VALUES ('s', 'claude-code', 'p', 'exact', '/x', ?)").run(base);
      expect(discoverDocs(db).filter((p) => p.startsWith(base))).toEqual([]);
      expect(addFolder(db, base).ok).toBe(true);
      expect(discoverDocs(db).filter((p) => p.startsWith(base)).sort()).toEqual([join(base, 'README.md'), join(base, 'specs', 'v1.md')]);
      ingestDocs(db, discoverDocs(db).filter((p) => p.startsWith(base)), true);
      expect(removeFolder(db, base)).toBe(2);
      expect(db.prepare("SELECT COUNT(*) AS n FROM turns WHERE role = 'doc'").get()).toEqual({ n: 0 });
      expect(addFolder(db, process.env['HOME'] ?? '/').ok).toBe(false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe('links in an added folder (GHSA-632g-22hp-9g2q)', () => {
  it('skips a link to a file outside the folder and a link to a folder, without throwing', async () => {
    const { addFolder, discoverDocs } = await import('../server/ingest/docs.ts');
    const db = openDb(':memory:');
    const base = mkdtempSync(join(process.env['HOME'] ?? tmpdir(), '.scintle-test-'));
    const outside = mkdtempSync(join(tmpdir(), 'scintle-outside-'));
    try {
      mkdirSync(join(base, 'proj'));
      writeFileSync(join(outside, 'id_ed25519'), '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQ\n-----END OPENSSH PRIVATE KEY-----\n');
      symlinkSync(join(outside, 'id_ed25519'), join(base, 'proj', 'notes.md'));
      symlinkSync('.', join(base, 'proj', 'loop.md'));
      writeFileSync(join(base, 'proj', 'README.md'), '# Real doc\n');
      expect(addFolder(db, join(base, 'proj')).ok).toBe(true);
      const found = discoverDocs(db).filter((p) => p.startsWith(base));
      expect(found).toEqual([join(base, 'proj', 'README.md')]);
      // Even handed a link directly, ingest neither reads it nor throws.
      expect(() => ingestDocs(db, [join(base, 'proj', 'notes.md'), join(base, 'proj', 'loop.md'), ...found], true)).not.toThrow();
      const texts = (db.prepare("SELECT text FROM turns WHERE role = 'doc'").all() as { text: string }[]).map((r) => r.text);
      expect(texts).toHaveLength(1);
      expect(texts.join('')).not.toContain('PRIVATE KEY');
    } finally {
      rmSync(base, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('redacts a whole document before the digest cuts it', () => {
    const db = openDb(':memory:');
    const dir = mkdtempSync(join(tmpdir(), 'scintle-docs-'));
    try {
      mkdirSync(join(dir, 'plans'));
      const p = join(dir, 'plans', 'keys.md');
      // One long section: the digest keeps 320 characters, which would cut off the END line.
      writeFileSync(p, `-----BEGIN OPENSSH PRIVATE KEY-----\n${'A'.repeat(600)}\n-----END OPENSSH PRIVATE KEY-----\n`);
      ingestDocs(db, [p], true);
      const t = (db.prepare("SELECT text FROM turns WHERE role = 'doc'").get() as { text: string }).text;
      expect(t).not.toContain('BEGIN OPENSSH');
      expect(t).not.toContain('AAAAAAAAAA');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
