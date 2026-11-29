// The board server's front door, against a real scintled on a throwaway data folder. GHSA-632g-22hp-9g2q.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { healthProof } from '../server/lib/proof.ts';

const home = mkdtempSync(join(tmpdir(), 'scintle-auth-'));
const env = { ...process.env, SCINTLE_HOME: home, SCINTLE_PORT: '4951', CI: '1' };
const cli = (...args: string[]): string =>
  execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', 'server/cli.ts', ...args], { env, encoding: 'utf8' });
let base = '';
let token = '';
const json = { 'content-type': 'application/json' };

async function openCode(): Promise<string> {
  const r = await fetch(`${base}/api/open-code`, { method: 'POST', headers: { ...json, 'x-scintle-token': token }, body: '{}' });
  return ((await r.json()) as { code: string }).code;
}

/** Opens the board with a code; returns the session cookie it set. */
async function session(): Promise<string> {
  const r = await fetch(`${base}/?c=${await openCode()}`, { redirect: 'manual' });
  expect(r.status).toBe(302);
  return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

beforeAll(() => {
  base = cli('ensure').trim();
  token = readFileSync(join(home, 'token'), 'utf8').trim();
}, 15_000);

afterAll(() => {
  cli('stop');
  rmSync(home, { recursive: true, force: true });
});

describe('scintled front door', () => {
  it('proves it holds the token without sending it', async () => {
    const r = (await (await fetch(`${base}/health?n=0123456789abcdef0123`)).json()) as { proof: string };
    expect(r.proof).toBe(healthProof('0123456789abcdef0123', token));
    expect(JSON.stringify(r)).not.toContain(token);
  });

  it('opens the board with a one-time code, never the token', async () => {
    const byToken = await fetch(`${base}/?t=${token}`, { redirect: 'manual' });
    expect(byToken.headers.get('set-cookie')).toBeNull();

    const code = await openCode();
    const first = await fetch(`${base}/?c=${code}`, { redirect: 'manual' });
    expect(first.status).toBe(302);
    const cookie = first.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('HttpOnly');
    expect(cookie).not.toContain(token);
    const again = await fetch(`${base}/?c=${code}`, { redirect: 'manual' });
    expect(again.headers.get('set-cookie')).toBeNull();
  });

  it('gives a code only to a token holder, not to a board session', async () => {
    const cookie = await session();
    const r = await fetch(`${base}/api/open-code`, { method: 'POST', headers: { ...json, cookie }, body: '{}' });
    expect(r.status).toBe(403);
  });

  it('lets the board post JSON from its own origin', async () => {
    const cookie = await session();
    const r = await fetch(`${base}/api/sync/dismiss`, { method: 'POST', headers: { ...json, cookie, 'sec-fetch-site': 'same-origin' }, body: '{}' });
    expect(r.status).toBe(200);
  });

  it('refuses what a page on another port could send with the cookie', async () => {
    const cookie = await session();
    const plain = await fetch(`${base}/api/telemetry`, { method: 'POST', headers: { 'content-type': 'text/plain', cookie }, body: '{"on":true}' });
    expect(plain.status).toBe(403);
    const sameSite = await fetch(`${base}/api/telemetry`, { method: 'POST', headers: { ...json, cookie, 'sec-fetch-site': 'same-site' }, body: '{"on":true}' });
    expect(sameSite.status).toBe(403);
    const crossSite = await fetch(`${base}/api/state`, { headers: { cookie, 'sec-fetch-site': 'cross-site' } });
    expect(crossSite.status).toBe(403);
  });

  it('refuses a made-up session cookie', async () => {
    const r = await fetch(`${base}/api/state`, { headers: { cookie: `scintle=${token}` } });
    expect(r.status).toBe(401);
  });
});

describe('finding the server', () => {
  it('refuses a listener on the recorded port that cannot prove the token', async () => {
    const { createServer } = await import('node:http');
    const { writeFileSync } = await import('node:fs');
    const seen: string[] = [];
    const impostor = createServer((req, res) => {
      seen.push(JSON.stringify(req.headers));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true,"proof":"nope"}');
    });
    await new Promise<void>((r) => impostor.listen(0, '127.0.0.1', () => r()));
    const port = (impostor.address() as { port: number }).port;
    const dir = mkdtempSync(join(tmpdir(), 'scintle-squat-'));
    writeFileSync(join(dir, 'server.json'), JSON.stringify({ pid: 1, port }));
    writeFileSync(join(dir, 'token'), 'secret-token-value');
    const was = process.env['SCINTLE_HOME'];
    process.env['SCINTLE_HOME'] = dir;
    try {
      const { running } = await import('../server/daemon.ts');
      expect(await running()).toBeUndefined();
      expect(seen.join('')).not.toContain('secret-token-value');
    } finally {
      if (was === undefined) delete process.env['SCINTLE_HOME'];
      else process.env['SCINTLE_HOME'] = was;
      impostor.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
