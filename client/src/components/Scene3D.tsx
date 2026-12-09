import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';

export interface TableSize {
  width: number;
  depth: number;
}

export interface MoveVector {
  x: number; // -1 (esquerda) .. 1 (direita)
  y: number; // -1 (trás) .. 1 (frente)
}

/**
 * Gera texturas PBR procedurais de madeira nogueira natural (mais clara e legível).
 */
function createWalnutWoodTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const width = 1024;
  const height = 1024;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base madeira nogueira média (bem visível sob luz de estúdio)
  cCtx.fillStyle = '#5B402D';
  cCtx.fillRect(0, 0, width, height);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, width, height);

  rCtx.fillStyle = '#B0B0B0';
  rCtx.fillRect(0, 0, width, height);

  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const plankCount = 7;
  const plankH = height / plankCount;
  const plankTones = [
    [96, 68, 48],
    [84, 59, 41],
    [104, 74, 52],
    [80, 56, 39],
    [98, 70, 49],
    [88, 62, 43],
    [102, 72, 51],
  ];

  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const [r, g, b] = plankTones[p % plankTones.length];
    cCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    cCtx.fillRect(0, y0, width, plankH);

    const knotX = rand() * width;
    const knotY = y0 + (0.25 + rand() * 0.5) * plankH;
    const knotStrength = 8 + rand() * 14;

    for (let i = 0; i < 68; i++) {
      const baseY = y0 + (i / 68) * plankH;
      const dark = rand() > 0.45;
      const alpha = 0.08 + rand() * 0.14;
      cCtx.strokeStyle = dark
        ? `rgba(34, 21, 12, ${alpha})`
        : `rgba(148, 112, 82, ${alpha * 0.7})`;
      cCtx.lineWidth = 0.8 + rand() * 2.2;

      bCtx.strokeStyle = dark
        ? `rgba(42, 42, 42, ${alpha * 1.4})`
        : `rgba(190, 190, 190, ${alpha * 0.9})`;
      bCtx.lineWidth = cCtx.lineWidth;

      rCtx.strokeStyle = dark
        ? `rgba(210, 210, 210, ${alpha})`
        : `rgba(140, 140, 140, ${alpha})`;
      rCtx.lineWidth = cCtx.lineWidth;

      const phase = rand() * Math.PI * 2;
      const freq = 0.004 + rand() * 0.006;

      cCtx.beginPath();
      bCtx.beginPath();
      rCtx.beginPath();

      for (let x = 0; x <= width; x += 16) {
        const dx = x - knotX;
        const dy = baseY - knotY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const knotWarp = Math.exp(-(dist * dist) / 7500) * knotStrength * Math.sign(dy || 1);
        const wave = Math.sin(x * freq + phase) * 3.5 + knotWarp;
        const py = Math.max(y0 + 1, Math.min(y0 + plankH - 1, baseY + wave));

        if (x === 0) {
          cCtx.moveTo(x, py);
          bCtx.moveTo(x, py);
          rCtx.moveTo(x, py);
        } else {
          cCtx.lineTo(x, py);
          bCtx.lineTo(x, py);
          rCtx.lineTo(x, py);
        }
      }
      cCtx.stroke();
      bCtx.stroke();
      rCtx.stroke();
    }

    for (let s = 0; s < 220; s++) {
      const px = rand() * width;
      const py = y0 + rand() * plankH;
      const len = 6 + rand() * 22;
      cCtx.fillStyle = 'rgba(28, 16, 9, 0.16)';
      cCtx.fillRect(px, py, len, 1);
      bCtx.fillStyle = 'rgba(55, 55, 55, 0.24)';
      bCtx.fillRect(px, py, len, 1);
    }

    // Vinco sutil entre tábuas
    cCtx.fillStyle = 'rgba(24, 14, 8, 0.65)';
    cCtx.fillRect(0, y0, width, 2);
    bCtx.fillStyle = 'rgba(18, 18, 18, 0.85)';
    bCtx.fillRect(0, y0, width, 2.5);
    rCtx.fillStyle = 'rgba(235, 235, 235, 0.75)';
    rCtx.fillRect(0, y0, width, 2.5);
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(colorCanvas, true),
    bumpMap: configure(bumpCanvas, false),
    roughnessMap: configure(roughCanvas, false),
  };
}

interface WoodTableProps {
  tableSize: TableSize;
}

function WoodTable({ tableSize }: WoodTableProps) {
  const textures = useMemo(() => createWalnutWoodTextures(), []);

  // Ajusta o tiling da textura conforme o tamanho dinâmico da mesa (para futuras imagens)
  useEffect(() => {
    const repeatX = Math.max(1, tableSize.width / 11.4);
    const repeatY = Math.max(1, tableSize.depth / 7.2);
    textures.map.repeat.set(repeatX, repeatY);
    textures.bumpMap.repeat.set(repeatX, repeatY);
    textures.roughnessMap.repeat.set(repeatX, repeatY);
  }, [textures, tableSize.width, tableSize.depth]);

  useEffect(() => {
    return () => {
      textures.map.dispose();
      textures.bumpMap.dispose();
      textures.roughnessMap.dispose();
    };
  }, [textures]);

  const tableW = tableSize.width;
  const tableD = tableSize.depth;
  const topThickness = 0.32;
  const legH = 4.2;
  const legOffsetX = Math.max(0.8, tableW / 2 - 0.65);
  const legOffsetZ = Math.max(0.8, tableD / 2 - 0.55);

  const areaW = Math.max(2, tableW - 2.2);
  const areaD = Math.max(2, tableD - 1.8);
  const areaEdges = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(areaW, 0.001, areaD)),
    [areaW, areaD]
  );

  useEffect(() => {
    return () => areaEdges.dispose();
  }, [areaEdges]);

  return (
    <group position={[0, -0.35, 0]}>
      {/* Tampo principal de madeira */}
      <mesh position={[0, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[tableW, topThickness, tableD]} />
        <meshStandardMaterial
          map={textures.map}
          bumpMap={textures.bumpMap}
          bumpScale={0.025}
          roughnessMap={textures.roughnessMap}
          roughness={0.62}
          metalness={0.04}
        />
      </mesh>

      {/* Estrutura metálica fosca sob o tampo */}
      <mesh position={[0, -topThickness / 2 - 0.04, 0]} castShadow>
        <boxGeometry args={[tableW - 0.24, 0.08, tableD - 0.24]} />
        <meshStandardMaterial color="#18181b" roughness={0.5} metalness={0.55} />
      </mesh>

      {/* 4 pés metálicos preto fosco */}
      {(
        [
          [-legOffsetX, -legOffsetZ],
          [legOffsetX, -legOffsetZ],
          [-legOffsetX, legOffsetZ],
          [legOffsetX, legOffsetZ],
        ] as [number, number][]
      ).map(([x, z], idx) => (
        <mesh
          key={idx}
          position={[x, -topThickness / 2 - legH / 2, z]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[0.22, legH, 0.22]} />
          <meshStandardMaterial color="#16161a" roughness={0.48} metalness={0.6} />
        </mesh>
      ))}

      {/* Moldura discreta da área útil do quebra-cabeça */}
      <lineSegments position={[0, topThickness / 2 + 0.004, 0]} geometry={areaEdges}>
        <lineBasicMaterial color="#ffffff" transparent opacity={0.12} />
      </lineSegments>
    </group>
  );
}

interface CameraMoverProps {
  controlsRef: MutableRefObject<OrbitControlsImpl | null>;
  moveVectorRef: MutableRefObject<MoveVector>;
  tableSize: TableSize;
}

function CameraMover({ controlsRef, moveVectorRef, tableSize }: CameraMoverProps) {
  const { camera } = useThree();
  const keysRef = useRef<Set<string>>(new Set());
  const forwardRef = useRef(new THREE.Vector3());
  const rightRef = useRef(new THREE.Vector3());
  const deltaMoveRef = useRef(new THREE.Vector3());

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const code = e.code;
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        keysRef.current.add(code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const keys = keysRef.current;
    let inputX = moveVectorRef.current.x;
    let inputY = moveVectorRef.current.y;

    if (keys.has('KeyD') || keys.has('ArrowRight')) inputX += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) inputX -= 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) inputY += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) inputY -= 1;

    if (Math.abs(inputX) < 0.01 && Math.abs(inputY) < 0.01) return;

    const len = Math.hypot(inputX, inputY);
    if (len > 1) {
      inputX /= len;
      inputY /= len;
    }

    // Vetores no plano horizontal relativos à direção atual da câmera
    camera.getWorldDirection(forwardRef.current);
    forwardRef.current.y = 0;
    if (forwardRef.current.lengthSq() < 0.0001) {
      forwardRef.current.set(0, 0, -1);
    } else {
      forwardRef.current.normalize();
    }

    rightRef.current.crossVectors(forwardRef.current, camera.up).normalize();

    const speed = 7.2 * Math.min(delta, 0.05);
    deltaMoveRef.current
      .set(0, 0, 0)
      .addScaledVector(rightRef.current, inputX * speed)
      .addScaledVector(forwardRef.current, inputY * speed);

    // Limita o passeio ao redor da mesa para não se perder no vazio
    const maxX = tableSize.width * 0.85;
    const maxZ = tableSize.depth * 0.85;
    const nextTargetX = THREE.MathUtils.clamp(controls.target.x + deltaMoveRef.current.x, -maxX, maxX);
    const nextTargetZ = THREE.MathUtils.clamp(controls.target.z + deltaMoveRef.current.z, -maxZ, maxZ);

    const appliedX = nextTargetX - controls.target.x;
    const appliedZ = nextTargetZ - controls.target.z;

    controls.target.x += appliedX;
    controls.target.z += appliedZ;
    camera.position.x += appliedX;
    camera.position.z += appliedZ;
    controls.update();
  });

  return null;
}

interface SceneContentProps {
  tableSize: TableSize;
  moveVectorRef: MutableRefObject<MoveVector>;
}

function SceneContent({ tableSize, moveVectorRef }: SceneContentProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  return (
    <>
      <color attach="background" args={['#151519']} />
      <fog attach="fog" args={['#151519', 18, 38]} />

      {/* Iluminação clara e equilibrada para destacar bem a madeira */}
      <hemisphereLight args={['#ffffff', '#27272a', 0.95]} />
      <ambientLight intensity={0.45} color="#ffffff" />

      <directionalLight
        position={[5, 12, 6]}
        intensity={1.75}
        color="#fff8f0"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-bias={-0.0004}
      />

      <directionalLight position={[-7, 8, -6]} intensity={0.65} color="#e4e4e7" />

      <WoodTable tableSize={tableSize} />

      <ContactShadows
        position={[0, -4.7, 0]}
        opacity={0.48}
        scale={Math.max(24, tableSize.width * 2)}
        blur={2.4}
        far={8}
        color="#000000"
      />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -4.72, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color="#111115" roughness={0.94} metalness={0.04} />
      </mesh>

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.07}
        enablePan={true}
        enableZoom={true}
        enableRotate={true}
        minDistance={3.8}
        maxDistance={22}
        maxPolarAngle={Math.PI / 2.12}
        minPolarAngle={0.14}
      />

      <CameraMover
        controlsRef={controlsRef}
        moveVectorRef={moveVectorRef}
        tableSize={tableSize}
      />
    </>
  );
}

export interface Scene3DProps {
  tableSize?: TableSize;
  moveVectorRef: MutableRefObject<MoveVector>;
}

const DEFAULT_TABLE_SIZE: TableSize = { width: 11.4, depth: 7.2 };

export function Scene3D({ tableSize = DEFAULT_TABLE_SIZE, moveVectorRef }: Scene3DProps) {
  return (
    <div className="scene-layer" aria-hidden="true">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 6.2, 9.2], fov: 42, near: 0.1, far: 70 }}
      >
        <SceneContent tableSize={tableSize} moveVectorRef={moveVectorRef} />
      </Canvas>
    </div>
  );
}
