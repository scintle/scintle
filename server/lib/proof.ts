import { createHash } from 'node:crypto';

/** What /health answers to a nonce: only a holder of the token can compute it. hooks/companion.tsx repeats it. */
export function healthProof(nonce: string, token: string): string {
  return createHash('sha256').update(`scintle-health:${nonce}:${token}`).digest('hex');
}
