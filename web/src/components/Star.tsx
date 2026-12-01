/** Star on GitHub: a quiet button, and one ask on the board once Scintle has found enough ideas (D38). */

import { useEffect, useRef, useState } from 'react';
import { post } from '../lib/api';
import { useStore } from '../store';

export const REPO = 'https://github.com/scintle/scintle';

export function StarIcon() {
  return (
    <svg className="star-icon" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path fill="currentColor" d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z" />
    </svg>
  );
}

/** Shown once, ever: the server spends the ask when it says yes, shared with the companion's toast. */
export function StarAsk() {
  const { snap } = useStore();
  const asked = useRef(false);
  const [ideas, setIdeas] = useState<number | null>(null);
  const ready = !!snap?.consent && snap.extracting === null && !snap.telemetry?.askNow && snap.questions.length === 0;
  useEffect(() => {
    if (!ready || asked.current) return;
    asked.current = true;
    post<{ ask: boolean; ideas: number }>('/api/star-ask', { surface: 'board' })
      .then((r) => { if (r.ask) setIdeas(r.ideas); }, () => {});
  }, [ready]);
  if (ideas === null) return null;
  return (
    <div className="question star-ask" role="region" aria-label="Star Scintle">
      <p>✦ Scintle has found {ideas} of your ideas so far. If it's useful, a star on GitHub helps others find it.</p>
      <div className="acts">
        <a className="btn small" href={REPO} target="_blank" rel="noreferrer" onClick={() => setIdeas(null)}><StarIcon />Star on GitHub</a>
        <button className="btn small ghost" onClick={() => setIdeas(null)}>Maybe later</button>
      </div>
    </div>
  );
}
