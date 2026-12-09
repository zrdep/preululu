import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { ArrowLeft, Check, Eraser, Paintbrush, RotateCw, Trash2 } from 'lucide-react';
import { updateMyAvatar, type User } from '../lib/api';

interface OrbCustomizerModalProps {
  user: User;
  onUpdated: (user: User) => void;
  onClose: () => void;
}

type ToolMode = 'rotate' | 'paint' | 'erase';

const BASE_SWATCHES = [
  '#f59e0b',
  '#ef4444',
  '#2f8cff',
  '#10b981',
  '#a855f7',
  '#ec4899',
  '#fafafa',
  '#27272a',
];

const BRUSH_SWATCHES = [
  '#111115',
  '#fafafa',
  '#ef4444',
  '#f59e0b',
  '#22c55e',
  '#2f8cff',
  '#a855f7',
  '#ec4899',
];

const TEX_W = 512;
const TEX_H = 256;

function createFrontTextOverlayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Em SphereGeometry, u = 0.25 (x = 256 em 1024px) é exatamente a face +Z (frente)
  const cx = canvas.width * 0.25;
  const cy = canvas.height * 0.5;

  ctx.save();
  ctx.font = '700 44px "Space Grotesk", Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.strokeText('FRENTE', cx, cy);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillText('FRENTE', cx, cy);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createStudioWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#523826';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 90; i++) {
    const y = (i / 90) * 512;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(24, 14, 8, 0.22)' : 'rgba(138, 102, 74, 0.14)';
    ctx.lineWidth = 1.2 + (i % 3);
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 24) {
      const py = y + Math.sin(x * 0.015 + i * 0.4) * 3;
      if (x === 0) ctx.moveTo(x, py);
      else ctx.lineTo(x, py);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.MirroredRepeatWrapping;
  tex.wrapT = THREE.MirroredRepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

interface PaintableSphereProps {
  baseColor: string;
  paintTexture: THREE.CanvasTexture;
  tool: ToolMode;
  showFrontLabel: boolean;
  onStrokeStart: (uv: THREE.Vector2) => void;
  onStrokeMove: (uv: THREE.Vector2) => void;
  onStrokeEnd: () => void;
}

function PaintableSphere({
  baseColor,
  paintTexture,
  tool,
  showFrontLabel,
  onStrokeStart,
  onStrokeMove,
  onStrokeEnd,
}: PaintableSphereProps) {
  const drawingRef = useRef(false);
  const frontMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const frontOpacityRef = useRef(showFrontLabel ? 1 : 0);

  const frontOverlayTex = useMemo(() => createFrontTextOverlayTexture(), []);
  const woodTex = useMemo(() => createStudioWoodTexture(), []);

  useEffect(() => {
    return () => {
      frontOverlayTex.dispose();
      woodTex.dispose();
    };
  }, [frontOverlayTex, woodTex]);

  // Fade suave de 2 segundos ao começar a desenhar (e reaparece ao limpar)
  useFrame((_, delta) => {
    const mat = frontMatRef.current;
    if (!mat) return;
    const dt = Math.min(delta, 0.05);
    if (showFrontLabel) {
      frontOpacityRef.current = Math.min(1, frontOpacityRef.current + dt * 2.5);
    } else {
      frontOpacityRef.current = Math.max(0, frontOpacityRef.current - dt / 2.0);
    }
    mat.opacity = frontOpacityRef.current;
    mat.visible = frontOpacityRef.current > 0.005;
  });

  const handleDown = (e: ThreeEvent<PointerEvent>) => {
    if (tool === 'rotate') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!e.uv) return;
    e.stopPropagation();
    drawingRef.current = true;
    onStrokeStart(e.uv);
  };

  const handleMove = (e: ThreeEvent<PointerEvent>) => {
    if (!drawingRef.current || tool === 'rotate' || !e.uv) return;
    e.stopPropagation();
    onStrokeMove(e.uv);
  };

  const handleUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    onStrokeEnd();
  };

  useEffect(() => {
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  });

  return (
    <>
      <color attach="background" args={['#141419']} />
      <fog attach="fog" args={['#141419', 10, 24]} />

      <hemisphereLight args={['#ffffff', '#27272a', 0.9]} />
      <directionalLight position={[4.5, 8, 5.5]} intensity={1.55} color="#fff7ed" castShadow />
      <directionalLight position={[-5, 4, -4]} intensity={0.55} color="#e4e4e7" />

      <group position={[0, 0.2, 0]}>
        {/* Esfera base (cor da bolinha muda instantaneamente sem apagar o desenho!) */}
        <mesh
          castShadow
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
        >
          <sphereGeometry args={[1.18, 56, 56]} />
          <meshStandardMaterial color={baseColor} roughness={0.32} metalness={0.1} />
        </mesh>

        {/* Camada transparente de pintura sobre a esfera */}
        <mesh raycast={() => null}>
          <sphereGeometry args={[1.186, 56, 56]} />
          <meshStandardMaterial
            map={paintTexture}
            transparent
            alphaTest={0.01}
            roughness={0.36}
            metalness={0.05}
          />
        </mesh>

        {/* Palavra "FRENTE" escrita na frente da bolinha (some suavemente em 2s ao desenhar) */}
        <mesh raycast={() => null}>
          <sphereGeometry args={[1.196, 40, 40]} />
          <meshBasicMaterial
            ref={frontMatRef}
            map={frontOverlayTex}
            transparent
            opacity={showFrontLabel ? 1 : 0}
            depthWrite={false}
          />
        </mesh>

        {/* Sombra de contato da bolinha sobre a mesa */}
        <ContactShadows
          position={[0, -1.24, 0]}
          opacity={0.55}
          scale={7}
          blur={2.1}
          far={3.5}
          color="#000000"
        />

        {/* Mesa quadradinha de madeira de estúdio com 4 pés */}
        <group position={[0, -1.39, 0]}>
          <mesh receiveShadow castShadow>
            <boxGeometry args={[4.8, 0.28, 4.8]} />
            <meshStandardMaterial map={woodTex} roughness={0.6} metalness={0.05} />
          </mesh>
          <mesh position={[0, -0.18, 0]}>
            <boxGeometry args={[4.56, 0.08, 4.56]} />
            <meshStandardMaterial color="#18181d" roughness={0.45} metalness={0.6} />
          </mesh>
          {(
            [
              [-2.0, -2.0],
              [2.0, -2.0],
              [-2.0, 2.0],
              [2.0, 2.0],
            ] as [number, number][]
          ).map(([x, z], idx) => (
            <mesh key={idx} position={[x, -1.55, z]} castShadow>
              <boxGeometry args={[0.18, 2.8, 0.18]} />
              <meshStandardMaterial color="#141418" roughness={0.48} metalness={0.6} />
            </mesh>
          ))}
        </group>
      </group>

      <OrbitControls
        target={[0, 0.12, 0]}
        enablePan={false}
        enableZoom={true}
        minDistance={3.2}
        maxDistance={7.5}
        enableRotate={true}
        mouseButtons={{
          LEFT: tool === 'rotate' ? THREE.MOUSE.ROTATE : undefined,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.ROTATE,
        }}
        touches={{
          ONE: tool === 'rotate' ? THREE.TOUCH.ROTATE : undefined,
          TWO: THREE.TOUCH.DOLLY_ROTATE,
        }}
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 1.85}
        minPolarAngle={0.25}
      />
    </>
  );
}

export function OrbCustomizerModal({ user, onUpdated, onClose }: OrbCustomizerModalProps) {
  const [baseColor, setBaseColor] = useState(user.color || '#f59e0b');
  const [brushColor, setBrushColor] = useState('#111115');
  const [brushSize, setBrushSize] = useState(10);
  const [tool, setTool] = useState<ToolMode>('paint');
  const [hasDrawing, setHasDrawing] = useState(Boolean(user.avatarTexture));
  const [showFrontLabel, setShowFrontLabel] = useState(!user.avatarTexture);
  const [confirmClear, setConfirmClear] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  // Canvas transparente APENAS para os traços desenhados (assim mudar a cor base sempre funciona!)
  const { drawCanvas, paintTexture } = useMemo(() => {
    const draw = document.createElement('canvas');
    draw.width = TEX_W;
    draw.height = TEX_H;

    const tex = new THREE.CanvasTexture(draw);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    return { drawCanvas: draw, paintTexture: tex };
  }, []);

  // Carrega pintura transparente salva anteriormente (se existir)
  useEffect(() => {
    if (!user.avatarTexture) return;
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      const dCtx = drawCanvas.getContext('2d');
      if (!dCtx) return;
      dCtx.clearRect(0, 0, TEX_W, TEX_H);
      dCtx.drawImage(img, 0, 0, TEX_W, TEX_H);
      paintTexture.needsUpdate = true;
    };
    img.src = user.avatarTexture;
    return () => {
      active = false;
    };
  }, [user.avatarTexture, drawCanvas, paintTexture]);

  useEffect(() => {
    return () => {
      paintTexture.dispose();
    };
  }, [paintTexture]);

  const uvToPixel = (uv: THREE.Vector2) => ({
    x: uv.x * TEX_W,
    y: (1 - uv.y) * TEX_H,
  });

  const paintDotOrLine = useCallback(
    (from: { x: number; y: number } | null, to: { x: number; y: number }) => {
      const dCtx = drawCanvas.getContext('2d');
      if (!dCtx) return;

      dCtx.save();
      dCtx.lineCap = 'round';
      dCtx.lineJoin = 'round';
      dCtx.lineWidth = brushSize;

      if (tool === 'erase') {
        dCtx.globalCompositeOperation = 'destination-out';
        dCtx.strokeStyle = 'rgba(0,0,0,1)';
        dCtx.fillStyle = 'rgba(0,0,0,1)';
      } else {
        dCtx.globalCompositeOperation = 'source-over';
        dCtx.strokeStyle = brushColor;
        dCtx.fillStyle = brushColor;
      }

      if (from && Math.abs(from.x - to.x) < TEX_W * 0.45) {
        dCtx.beginPath();
        dCtx.moveTo(from.x, from.y);
        dCtx.lineTo(to.x, to.y);
        dCtx.stroke();
      } else {
        dCtx.beginPath();
        dCtx.arc(to.x, to.y, brushSize / 2, 0, Math.PI * 2);
        dCtx.fill();
      }

      dCtx.restore();
      paintTexture.needsUpdate = true;
      if (tool === 'paint') {
        setHasDrawing(true);
        setShowFrontLabel(false);
      }
    },
    [drawCanvas, paintTexture, brushSize, brushColor, tool]
  );

  const handleStrokeStart = useCallback(
    (uv: THREE.Vector2) => {
      const pt = uvToPixel(uv);
      lastPtRef.current = pt;
      paintDotOrLine(null, pt);
    },
    [paintDotOrLine]
  );

  const handleStrokeMove = useCallback(
    (uv: THREE.Vector2) => {
      const pt = uvToPixel(uv);
      paintDotOrLine(lastPtRef.current, pt);
      lastPtRef.current = pt;
    },
    [paintDotOrLine]
  );

  const handleStrokeEnd = useCallback(() => {
    lastPtRef.current = null;
  }, []);

  const handleConfirmClear = () => {
    const dCtx = drawCanvas.getContext('2d');
    dCtx?.clearRect(0, 0, TEX_W, TEX_H);
    paintTexture.needsUpdate = true;
    setHasDrawing(false);
    setShowFrontLabel(true);
    setConfirmClear(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      // Salva APENAS a camada transparente de pintura (a cor base fica salva separada em avatar_color!)
      const textureDataUrl = hasDrawing ? drawCanvas.toDataURL('image/png') : null;
      const { user: updated } = await updateMyAvatar({
        color: baseColor,
        textureDataUrl,
      });
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar bolinha.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="orb-fullscreen ui-interactive" role="dialog" aria-modal="true" aria-label="Customizar bolinha">
      {/* Cena 3D em tela inteira */}
      <div
        className={`orb-full-canvas ${tool !== 'rotate' ? 'painting' : ''}`}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 1.15, 4.9], fov: 40 }}>
          <PaintableSphere
            baseColor={baseColor}
            paintTexture={paintTexture}
            tool={tool}
            showFrontLabel={showFrontLabel}
            onStrokeStart={handleStrokeStart}
            onStrokeMove={handleStrokeMove}
            onStrokeEnd={handleStrokeEnd}
          />
        </Canvas>
      </div>

      {/* Topo flutuante: Voltar à esquerda | Limpar + Salvar à direita */}
      <header className="orb-full-topbar">
        <button type="button" className="hud-pill orb-back-btn" onClick={onClose}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Voltar</span>
        </button>

        <div className="orb-top-actions">
          <button
            type="button"
            className="btn btn-ghost orb-top-btn"
            onClick={() => setConfirmClear(true)}
            disabled={saving}
          >
            <Trash2 size={15} aria-hidden="true" />
            Limpar
          </button>
          <button
            type="button"
            className="btn btn-primary btn-elevated orb-top-btn"
            onClick={handleSave}
            disabled={saving}
          >
            <Check size={16} aria-hidden="true" />
            {saving ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </header>

      {/* Painel lateral flutuante de cores e pincel */}
      <aside className="panel studio-card orb-side-dock" aria-label="Ferramentas de pintura">
        <div className="card-top-sheen" aria-hidden="true" />

        <div className="orb-control-group">
          <span className="orb-control-label">Cor da bolinha</span>
          <div className="swatch-grid">
            {BASE_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`swatch-btn ${baseColor.toLowerCase() === hex ? 'selected' : ''}`}
                style={{ backgroundColor: hex }}
                onClick={() => setBaseColor(hex)}
                aria-label={`Cor base ${hex}`}
              />
            ))}
          </div>
        </div>

        <div className="orb-control-group">
          <span className="orb-control-label">Cor do pincel</span>
          <div className="swatch-grid">
            {BRUSH_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`swatch-btn ${brushColor.toLowerCase() === hex ? 'selected' : ''}`}
                style={{ backgroundColor: hex }}
                onClick={() => {
                  setBrushColor(hex);
                  if (tool === 'erase') setTool('paint');
                }}
                aria-label={`Cor do pincel ${hex}`}
              />
            ))}
          </div>
        </div>

        <div className="orb-control-group">
          <div className="piece-picker-top">
            <label htmlFor="orb-brush-size" className="orb-control-label">
              Pincel
            </label>
            <span className="orb-control-val">{brushSize}px</span>
          </div>
          <input
            id="orb-brush-size"
            type="range"
            min={3}
            max={26}
            value={brushSize}
            onChange={(e) => setBrushSize(Number(e.target.value))}
            className="piece-slider"
          />
        </div>

        {error && <div className="form-error">{error}</div>}
      </aside>

      {/* Barra inferior central: Pintar | Borracha | Girar */}
      <div className="orb-full-bottombar">
        <div className="orb-mode-bar static">
          <button
            type="button"
            className={`orb-mode-btn ${tool === 'paint' ? 'active' : ''}`}
            onClick={() => setTool('paint')}
          >
            <Paintbrush size={16} aria-hidden="true" />
            Pintar
          </button>
          <button
            type="button"
            className={`orb-mode-btn ${tool === 'erase' ? 'active' : ''}`}
            onClick={() => setTool('erase')}
          >
            <Eraser size={16} aria-hidden="true" />
            Borracha
          </button>
          <button
            type="button"
            className={`orb-mode-btn ${tool === 'rotate' ? 'active' : ''}`}
            onClick={() => setTool('rotate')}
          >
            <RotateCw size={16} aria-hidden="true" />
            Girar
          </button>
        </div>
      </div>

      {/* Confirmação simples ao clicar em Limpar */}
      {confirmClear && (
        <div className="orb-confirm-overlay" role="alertdialog" aria-modal="true" aria-label="Confirmar limpar desenho">
          <div className="panel orb-confirm-box">
            <p>Limpar todo o desenho da bolinha?</p>
            <div className="orb-confirm-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setConfirmClear(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmClear}
              >
                Limpar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
