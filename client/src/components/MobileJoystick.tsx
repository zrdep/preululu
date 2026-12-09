import { useRef, useState, type MutableRefObject, type PointerEvent } from 'react';
import type { MoveVector } from './Scene3D';

interface MobileJoystickProps {
  moveVectorRef: MutableRefObject<MoveVector>;
}

const MAX_RADIUS = 44;

export function MobileJoystick({ moveVectorRef }: MobileJoystickProps) {
  const baseRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const updateFromClient = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;

    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }

    setKnob({ x: dx, y: dy });
    // Para frente na tela (dy negativo) = y positivo no plano 3D
    moveVectorRef.current.x = dx / MAX_RADIUS;
    moveVectorRef.current.y = -dy / MAX_RADIUS;
  };

  const reset = () => {
    activePointerId.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    moveVectorRef.current.x = 0;
    moveVectorRef.current.y = 0;
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setActive(true);
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    reset();
  };

  return (
    <div
      ref={baseRef}
      className={`mobile-joystick ${active ? 'active' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      role="application"
      aria-label="Analógico para mover a câmera"
    >
      <div className="mobile-joystick-ring" />
      <div
        className="mobile-joystick-knob"
        style={{ transform: `translate3d(${knob.x}px, ${knob.y}px, 0)` }}
      />
    </div>
  );
}
