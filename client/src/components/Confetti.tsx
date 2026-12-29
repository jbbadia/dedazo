import { useMemo } from 'react';

const COLORS = ['#c8ff4d', '#ff6b5e', '#8f7bff', '#3ee6c4', '#ffc53d', '#ff7ac8'];

export function Confetti({ pieces = 90 }: { pieces?: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: pieces }, (_, i) => ({
        left: `${Math.random() * 100}%`,
        background: COLORS[i % COLORS.length],
        animationDelay: `${Math.random() * 0.6}s`,
        animationDuration: `${2.2 + Math.random() * 1.8}s`,
        '--drift': `${(Math.random() - 0.5) * 240}px`,
        '--spin': `${(Math.random() - 0.5) * 1440}deg`,
      })),
    [pieces],
  );
  return (
    <div className="confetti" aria-hidden>
      {bits.map((style, i) => (
        <i key={i} style={style as React.CSSProperties} />
      ))}
    </div>
  );
}
