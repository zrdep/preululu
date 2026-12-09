import { useEffect, useRef } from 'react';
import { PuzzlePieceShape } from './PuzzlePieceShape';

/**
 * Fundo do Login e Lobby: uma "mesa" noturna com peças coloridas
 * espalhadas que flutuam devagar e reagem ao cursor em profundidade (parallax).
 */
const PIECES = [
  { x: 6, y: 12, s: 120, r: -18, c: 'var(--pl-tone-1)', z: 1.0 },
  { x: 84, y: 8, s: 92, r: 24, c: 'var(--pl-tone-3)', z: 0.6 },
  { x: 90, y: 62, s: 150, r: -8, c: 'var(--pl-tone-2)', z: 1.3 },
  { x: 12, y: 74, s: 84, r: 36, c: 'var(--pl-tone-4)', z: 0.7 },
  { x: 70, y: 86, s: 64, r: 12, c: 'var(--pl-tone-1)', z: 0.4 },
  { x: 28, y: 4, s: 52, r: 48, c: 'var(--pl-tone-2)', z: 0.35 },
  { x: 2, y: 44, s: 58, r: -30, c: 'var(--pl-tone-3)', z: 0.45 },
  { x: 62, y: 2, s: 44, r: -40, c: 'var(--pl-tone-4)', z: 0.3 },
  { x: 40, y: 90, s: 70, r: 64, c: 'var(--pl-tone-3)', z: 0.5 },
  { x: 96, y: 34, s: 48, r: 80, c: 'var(--pl-tone-1)', z: 0.3 },
];

export function StudioBackdrop() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;

    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty('--mx', `${e.clientX}px`);
        el.style.setProperty('--my', `${e.clientY}px`);
        el.style.setProperty('--px', `${(e.clientX / window.innerWidth - 0.5) * 2}`);
        el.style.setProperty('--py', `${(e.clientY / window.innerHeight - 0.5) * 2}`);
      });
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return (
    <div ref={ref} className="studio-backdrop" aria-hidden="true">
      <div className="studio-backdrop-pattern" />
      <div className="studio-backdrop-glow" />
      <div className="studio-pieces">
        {PIECES.map((p, i) => (
          <div
            key={i}
            className="studio-piece"
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              width: p.s,
              height: p.s,
              ['--depth' as string]: p.z,
              ['--rot' as string]: `${p.r}deg`,
              ['--delay' as string]: `${i * -1.7}s`,
              ['--dur' as string]: `${9 + (i % 4) * 2.5}s`,
            }}
          >
            <PuzzlePieceShape className="studio-piece-svg" color={p.c} />
          </div>
        ))}
      </div>
      <div className="studio-backdrop-vignette" />
    </div>
  );
}
