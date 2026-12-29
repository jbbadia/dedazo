import { useEffect, useState } from 'react';

export function Countdown({ remainingMs, since, total, paused }: {
  remainingMs: number;
  since: number;
  total: number;
  paused: boolean;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    if (paused) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [paused, since, remainingMs]);

  const left = Math.max(0, remainingMs - (paused ? 0 : Math.max(0, now - since)));
  const seconds = Math.ceil(left / 1000);
  return (
    <div className={`timer ${seconds <= 5 ? 'urgent' : ''}`} role="timer" aria-label={`${seconds} segundos`}>
      <div className="timer-track">
        <div className="timer-fill" style={{ width: `${Math.min(100, (left / (total * 1000)) * 100)}%` }} />
      </div>
      <span>{seconds}s</span>
    </div>
  );
}
