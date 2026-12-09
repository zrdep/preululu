import { useEffect, useRef } from 'react';

/**
 * Fundo minimalista monocromático para Login e Lobby:
 * grade sutil de peças de quebra-cabeça revelada suavemente pelo cursor.
 */
export function StudioBackdrop() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onMove = (e: PointerEvent) => {
      el.style.setProperty('--mx', `${e.clientX}px`);
      el.style.setProperty('--my', `${e.clientY}px`);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  return (
    <div ref={ref} className="studio-backdrop" aria-hidden="true">
      <div className="studio-backdrop-pattern" />
      <div className="studio-backdrop-glow" />
      <div className="studio-backdrop-vignette" />
    </div>
  );
}
