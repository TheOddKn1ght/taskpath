import { useEffect, useRef, useState } from 'react';
import type { Board } from '../types.js';
import { plannedToday } from './store';

export function DayComplete({ board }: { board: Board }) {
  const [burst, setBurst] = useState(0);
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (burst && board.tasks.some((task) => plannedToday(task, board.day))) setBurst(0);
  }, [board, burst]);
  useEffect(() => {
    const celebrate = () => setBurst((n) => n + 1);
    window.addEventListener('taskpath:day-complete', celebrate);
    return () => window.removeEventListener('taskpath:day-complete', celebrate);
  }, []);
  useEffect(() => {
    if (!burst) return;
    const timer = setTimeout(() => setBurst(0), 2600);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const animations: Animation[] = [];
    if (!motion.matches && layer.current) {
      // Two fans of paper, with gravity pulling each strip back down.
      Array.from(layer.current.children).forEach((strip, i) => {
        const side = i % 2 ? 1 : -1;
        const reach = 20 + Math.random() * 72;
        const lift = 48 + Math.random() * 52;
        const spin = (1 + Math.random()) * 360;
        const frames = Array.from({ length: 21 }, (_, step) => {
          const t = step / 20;
          return {
            transform: `translate(${side * (reach * t - 48)}vw, ${lift * t * (t - 1.35) + 48 * t * t}vh) rotate(${side * spin * t}deg) rotateX(${720 * t}deg)`,
            opacity: Math.min(1, (1 - t) * 4),
          };
        });
        animations.push(
          strip.animate(frames, {
            duration: 1200 + Math.random() * 500,
            delay: Math.random() * 140,
          }),
        );
      });
    }
    const stop = () => animations.forEach((animation) => animation.cancel());
    motion.addEventListener('change', stop);
    return () => {
      clearTimeout(timer);
      motion.removeEventListener('change', stop);
      stop();
    };
  }, [burst]);
  return (
    <>
      <div role="status" className="day-complete">
        {burst ? 'All done for today!' : null}
      </div>
      {burst > 0 && (
        <div className="confetti" aria-hidden="true" ref={layer}>
          {Array.from({ length: 54 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      )}
    </>
  );
}
