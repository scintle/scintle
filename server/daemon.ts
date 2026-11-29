/** Find, start and stop scintled. Used by hooks and slash commands; never throws to its caller. */

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from './lib/config.ts';
import { healthProof } from './lib/proof.ts';

type Running = { pid: number; port: number; url: string; token: string };

function info(): { pid: number; port: number } | undefined {
  try {
    return JSON.parse(readFileSync(join(dataDir(), 'server.json'), 'utf8')) as { pid: number; port: number };
  } catch {
    return undefined;
  }
}

/**
 * Who answers on the port, proven without sending the token to whatever listens there. 'old' is a Scintle from
 * before 0.1.10, which refuses `/health?n=` with a 401 and can't give the proof.
 */
async function probe(port: number, token: string): Promise<'ours' | 'old' | 'none'> {
  const nonce = randomBytes(16).toString('hex');
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health?n=${nonce}`, { signal: AbortSignal.timeout(500) });
    if (r.status === 401) return 'old';
    if (!r.ok) return 'none';
    return ((await r.json()) as { proof?: string }).proof === healthProof(nonce, token) ? 'ours' : 'none';
  } catch {
    return 'none';
  }
}

/**
 * Stops a pre-0.1.10 server found on the recorded port with the recorded pid (server.json sits in our 0700
 * folder), so an update doesn't leave two servers on one database. A slow or unknown listener is left alone.
 */
async function retireOld(s: { pid: number; port: number }): Promise<void> {
  try {
    const r = await fetch(`http://127.0.0.1:${s.port}/health`, { signal: AbortSignal.timeout(500) });
    if (!r.ok || ((await r.json()) as { pid?: number }).pid !== s.pid) return;
    process.kill(s.pid, 'SIGTERM');
  } catch {
    return;
  }
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 100));
    try {
      process.kill(s.pid, 0);
    } catch {
      return;
    }
  }
}

function token(): string | undefined {
  try {
    return readFileSync(join(dataDir(), 'token'), 'utf8').trim();
  } catch {
    return undefined;
  }
}

export async function running(): Promise<Running | undefined> {
  const s = info();
  const t = token();
  if (s === undefined || t === undefined) return undefined;
  const who = await probe(s.port, t);
  if (who === 'old') await retireOld(s);
  if (who !== 'ours') return undefined;
  return { ...s, url: `http://127.0.0.1:${s.port}`, token: t };
}

/** A board link that works once, so the token never goes into a process's arguments. */
export async function boardLink(s: Running): Promise<string | undefined> {
  try {
    const r = await fetch(`${s.url}/api/open-code`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-scintle-token': s.token }, body: '{}', signal: AbortSignal.timeout(2000),
    });
    const { code } = (await r.json()) as { code?: string };
    return code ? `${s.url}/?c=${code}` : undefined;
  } catch {
    return undefined;
  }
}

function start(): void {
  mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
  const log = openSync(join(dataDir(), 'scintled.log'), 'a', 0o600);
  try {
    spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', join(import.meta.dirname, 'scintled.ts')], {
      detached: true,
      stdio: ['ignore', log, log],
    }).unref();
  } finally {
    closeSync(log);
  }
}

/** Start if needed and wait for it: for commands a person is waiting on. */
export async function ensure(): Promise<Running | undefined> {
  const up = await running();
  if (up !== undefined) return up;
  start();
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 100));
    const s = await running();
    if (s !== undefined) return s;
  }
  return undefined;
}

export async function stop(): Promise<boolean> {
  const s = info();
  if (s === undefined) return false;
  try {
    process.kill(s.pid, 'SIGTERM');
    return true;
  } catch {
    return false;
  }
}

/**
 * For hooks, which must finish well inside their timeout: post if the server is up, otherwise start it and
 * return. A missed event is harmless; the next one re-reads the whole transcript.
 */
export async function postFromHook(path: string, body: object): Promise<void> {
  const s = await running();
  if (s === undefined) return start();
  await fetch(`${s.url}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-scintle-token': s.token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(1500),
  });
}

/** For commands a person is waiting on: start the server if needed, then post. */
export async function request(path: string, body: object = {}): Promise<unknown> {
  const s = await ensure();
  if (s === undefined) return undefined;
  const r = await fetch(`${s.url}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-scintle-token': s.token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  return r.json();
}
