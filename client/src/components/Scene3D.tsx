import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import type { PlayerPosition, PublicPuzzle, User } from '../lib/api';
import { PuzzlePieces3D } from './PuzzlePieces3D';

export interface TableSize {
  width: number;
  depth: number;
}

export interface MoveVector {
  x: number;
  y: number;
}

export interface SpeechBubbleState {
  text: string;
  id: string;
}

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

    cCtx.fillStyle = 'rgba(24, 14, 8, 0.65)';
    cCtx.fillRect(0, y0, width, 2);
    bCtx.fillStyle = 'rgba(18, 18, 18, 0.85)';
    bCtx.fillRect(0, y0, width, 2.5);
    rCtx.fillStyle = 'rgba(235, 235, 235, 0.75)';
    rCtx.fillRect(0, y0, width, 2.5);
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.MirroredRepeatWrapping;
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

/**
 * Gera uma textura limpa e minimalista com "▲ TOPO" para marcar o lado superior da imagem na mesa.
 */
function createTopIndicatorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Setinha minimalista apontando para o topo
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.beginPath();
  ctx.moveTo(256, 14);
  ctx.lineTo(276, 44);
  ctx.lineTo(236, 44);
  ctx.closePath();
  ctx.fill();

  // Texto "TOPO" bem legível
  ctx.font = '700 40px "Space Grotesk", Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fillText('TOPO', 256, 90);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

interface WoodTableProps {
  tableSize: TableSize;
  boardSize: { width: number; depth: number };
  hasPuzzle: boolean;
}

function WoodTable({ tableSize, boardSize, hasPuzzle }: WoodTableProps) {
  const textures = useMemo(() => createWalnutWoodTextures(), []);
  const topLabelTex = useMemo(() => createTopIndicatorTexture(), []);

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
      topLabelTex.dispose();
    };
  }, [textures, topLabelTex]);

  const tableW = tableSize.width;
  const tableD = tableSize.depth;
  const topThickness = 0.32;
  const legH = 4.2;
  const legOffsetX = Math.max(0.8, tableW / 2 - 0.65);
  const legOffsetZ = Math.max(0.8, tableD / 2 - 0.55);

  const areaEdges = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(boardSize.width, 0.001, boardSize.depth)),
    [boardSize.width, boardSize.depth]
  );

  useEffect(() => {
    return () => areaEdges.dispose();
  }, [areaEdges]);

  return (
    <group position={[0, -0.35, 0]}>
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

      <mesh position={[0, -topThickness / 2 - 0.04, 0]} castShadow>
        <boxGeometry args={[tableW - 0.24, 0.08, tableD - 0.24]} />
        <meshStandardMaterial color="#18181b" roughness={0.5} metalness={0.55} />
      </mesh>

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

      {/* Guia discreta do tabuleiro adaptada à proporção da imagem (sem revelar a imagem) */}
      <lineSegments position={[0, topThickness / 2 + 0.004, 0]} geometry={areaEdges}>
        <lineBasicMaterial color="#ffffff" transparent opacity={hasPuzzle ? 0.22 : 0.12} />
      </lineSegments>

      {/* Indicador de TOPO na superfície da mesa (gira junto com a mesa ao orbitar) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, topThickness / 2 + 0.006, -boardSize.depth / 2 - 0.42]}
      >
        <planeGeometry args={[2.2, 0.55]} />
        <meshBasicMaterial map={topLabelTex} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

interface PlayerOrbProps {
  member: User;
  targetPos: PlayerPosition;
  orbWorldPositionsRef: MutableRefObject<Map<string, THREE.Vector3>>;
}

function PlayerOrb({ member, targetPos, orbWorldPositionsRef }: PlayerOrbProps) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Group>(null);
  const currentPos = useRef(new THREE.Vector3(targetPos.x, 0.48, targetPos.z));
  const currentYaw = useRef(0);
  const targetYaw = useRef(0);
  const [avatarTex, setAvatarTex] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    if (!member.avatarTexture) {
      setAvatarTex((prev) => {
        prev?.dispose();
        return null;
      });
      return;
    }
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.load(member.avatarTexture, (loaded) => {
      if (!active) {
        loaded.dispose();
        return;
      }
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.needsUpdate = true;
      setAvatarTex((prev) => {
        prev?.dispose();
        return loaded;
      });
    });
    return () => {
      active = false;
    };
  }, [member.avatarTexture]);

  useEffect(() => {
    const map = orbWorldPositionsRef.current;
    map.set(member.id, new THREE.Vector3(targetPos.x, 0.86, targetPos.z));
    return () => {
      map.delete(member.id);
    };
  }, [member.id, orbWorldPositionsRef]);

  useFrame((state, delta) => {
    if (!groupRef.current) return;
    const dt = Math.min(delta, 0.05);
    const lerpFactor = 1 - Math.exp(-10 * dt);

    const prevX = currentPos.current.x;
    const prevZ = currentPos.current.z;
    currentPos.current.x = THREE.MathUtils.lerp(prevX, targetPos.x, lerpFactor);
    currentPos.current.z = THREE.MathUtils.lerp(prevZ, targetPos.z, lerpFactor);

    // Faz a bolinha virar a face FRENTE (+Z) na direção em que está andando
    const moveDx = currentPos.current.x - prevX;
    const moveDz = currentPos.current.z - prevZ;
    if (Math.hypot(moveDx, moveDz) > 0.0025) {
      targetYaw.current = Math.atan2(moveDx, moveDz);
    }

    if (meshRef.current) {
      const diff = Math.atan2(
        Math.sin(targetYaw.current - currentYaw.current),
        Math.cos(targetYaw.current - currentYaw.current)
      );
      currentYaw.current += diff * (1 - Math.exp(-12 * dt));
      meshRef.current.rotation.y = currentYaw.current;
    }

    const bob = Math.sin(state.clock.elapsedTime * 2.4 + member.username.length) * 0.05;
    const y = 0.48 + bob;
    groupRef.current.position.set(currentPos.current.x, y, currentPos.current.z);

    let worldPos = orbWorldPositionsRef.current.get(member.id);
    if (!worldPos) {
      worldPos = new THREE.Vector3();
      orbWorldPositionsRef.current.set(member.id, worldPos);
    }
    worldPos.set(currentPos.current.x, y + 0.38, currentPos.current.z);
  });

  return (
    <group ref={groupRef}>
      {/* Bolinha 3D com a cor fixa + camada transparente de pintura (se existir), virando na direção do movimento */}
      <group ref={meshRef}>
        <mesh castShadow>
          <sphereGeometry args={[0.22, 32, 32]} />
          <meshStandardMaterial
            color={member.color}
            roughness={0.32}
            metalness={0.12}
          />
        </mesh>
        {avatarTex && (
          <mesh>
            <sphereGeometry args={[0.222, 32, 32]} />
            <meshStandardMaterial
              map={avatarTex}
              transparent
              alphaTest={0.01}
              roughness={0.36}
              metalness={0.05}
            />
          </mesh>
        )}
      </group>
    </group>
  );
}

interface LabelProjectorProps {
  orbWorldPositionsRef: MutableRefObject<Map<string, THREE.Vector3>>;
  labelDomRefs: MutableRefObject<Map<string, HTMLDivElement>>;
}

function LabelProjector({ orbWorldPositionsRef, labelDomRefs }: LabelProjectorProps) {
  const { camera, size } = useThree();
  const projectedRef = useRef(new THREE.Vector3());

  useFrame(() => {
    const projected = projectedRef.current;
    orbWorldPositionsRef.current.forEach((worldPos, userId) => {
      const el = labelDomRefs.current.get(userId);
      if (!el) return;
      projected.copy(worldPos).project(camera);
      if (projected.z > 1 || projected.z < -1) {
        el.style.opacity = '0';
        return;
      }
      const x = (projected.x * 0.5 + 0.5) * size.width;
      const y = (-projected.y * 0.5 + 0.5) * size.height;
      el.style.opacity = '1';
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    });
  });

  return null;
}

interface CameraMoverProps {
  controlsRef: MutableRefObject<OrbitControlsImpl | null>;
  moveVectorRef: MutableRefObject<MoveVector>;
  tableSize: TableSize;
  onSelfMove: (pos: PlayerPosition) => void;
}

function CameraMover({ controlsRef, moveVectorRef, tableSize, onSelfMove }: CameraMoverProps) {
  const { camera } = useThree();
  const keysRef = useRef<Set<string>>(new Set());
  const forwardRef = useRef(new THREE.Vector3());
  const rightRef = useRef(new THREE.Vector3());
  const deltaMoveRef = useRef(new THREE.Vector3());
  const lastEmitRef = useRef<{ t: number; x: number; z: number }>({ t: 0, x: 999, z: 999 });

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

  useFrame((state, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const keys = keysRef.current;
    let inputX = moveVectorRef.current.x;
    let inputY = moveVectorRef.current.y;

    if (keys.has('KeyD') || keys.has('ArrowRight')) inputX += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) inputX -= 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) inputY += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) inputY -= 1;

    if (Math.abs(inputX) >= 0.01 || Math.abs(inputY) >= 0.01) {
      const len = Math.hypot(inputX, inputY);
      if (len > 1) {
        inputX /= len;
        inputY /= len;
      }

      camera.getWorldDirection(forwardRef.current);
      forwardRef.current.y = 0;
      if (forwardRef.current.lengthSq() < 0.0001) {
        forwardRef.current.set(0, 0, -1);
      } else {
        forwardRef.current.normalize();
      }

      rightRef.current.crossVectors(forwardRef.current, camera.up).normalize();

      const speed = 7.4 * Math.min(delta, 0.05);
      deltaMoveRef.current
        .set(0, 0, 0)
        .addScaledVector(rightRef.current, inputX * speed)
        .addScaledVector(forwardRef.current, inputY * speed);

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
    }

    // Emite posição do jogador (throttled ~12Hz) quando ela muda
    const now = state.clock.elapsedTime;
    const tx = controls.target.x;
    const tz = controls.target.z;
    const movedEnough = Math.hypot(tx - lastEmitRef.current.x, tz - lastEmitRef.current.z) > 0.04;
    if (movedEnough && now - lastEmitRef.current.t > 0.08) {
      lastEmitRef.current = { t: now, x: tx, z: tz };
      onSelfMove({ x: tx, z: tz });
    }
  });

  return null;
}

interface SceneContentProps {
  puzzle: PublicPuzzle | null;
  members: User[];
  currentUserId: string;
  holds: Record<number, string>;
  playerPositions: Record<string, PlayerPosition>;
  moveVectorRef: MutableRefObject<MoveVector>;
  onSelfMove: (pos: PlayerPosition) => void;
  onGrabPiece: (pieceId: number) => void;
  onMovePiece: (pieceId: number, x: number, z: number) => void;
  onDropPiece: (pieceId: number, x: number, z: number) => void;
  orbWorldPositionsRef: MutableRefObject<Map<string, THREE.Vector3>>;
  labelDomRefs: MutableRefObject<Map<string, HTMLDivElement>>;
}

function SceneContent({
  puzzle,
  members,
  currentUserId,
  holds,
  playerPositions,
  moveVectorRef,
  onSelfMove,
  onGrabPiece,
  onMovePiece,
  onDropPiece,
  orbWorldPositionsRef,
  labelDomRefs,
}: SceneContentProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [draggingPiece, setDraggingPiece] = useState(false);

  const { boardSize, tableSize } = useMemo(() => {
    if (puzzle) {
      return {
        boardSize: { width: puzzle.boardWidth, depth: puzzle.boardDepth },
        tableSize: { width: puzzle.tableWidth, depth: puzzle.tableDepth },
      };
    }
    return {
      boardSize: { width: 8.2, depth: 4.9 },
      tableSize: { width: 11.4, depth: 7.2 },
    };
  }, [puzzle]);

  const maxZoom = Math.max(22, Math.max(tableSize.width, tableSize.depth) * 1.9);

  return (
    <>
      <color attach="background" args={['#151519']} />
      <fog attach="fog" args={['#151519', maxZoom * 0.9, maxZoom * 2.1]} />

      <hemisphereLight args={['#ffffff', '#27272a', 0.95]} />
      <ambientLight intensity={0.45} color="#ffffff" />

      <directionalLight
        position={[5, 14, 6]}
        intensity={1.75}
        color="#fff8f0"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-camera-left={-tableSize.width * 0.75}
        shadow-camera-right={tableSize.width * 0.75}
        shadow-camera-top={tableSize.depth * 0.85}
        shadow-camera-bottom={-tableSize.depth * 0.85}
        shadow-bias={-0.0004}
      />

      <directionalLight position={[-7, 8, -6]} intensity={0.65} color="#e4e4e7" />

      <WoodTable tableSize={tableSize} boardSize={boardSize} hasPuzzle={Boolean(puzzle)} />

      {/* Peças 3D interativas do quebra-cabeça */}
      {puzzle && (
        <PuzzlePieces3D
          puzzle={puzzle}
          currentUserId={currentUserId}
          members={members}
          holds={holds}
          onDragStateChange={setDraggingPiece}
          onGrabPiece={onGrabPiece}
          onMovePiece={onMovePiece}
          onDropPiece={onDropPiece}
        />
      )}

      {/* Avatares 3D das pessoas na sala */}
      {members.map((member, idx) => {
        const defaultOffset = (idx - (members.length - 1) / 2) * 1.4;
        const pos = playerPositions[member.id] ?? { x: defaultOffset, z: tableSize.depth / 2 - 0.9 };
        return (
          <PlayerOrb
            key={member.id}
            member={member}
            targetPos={pos}
            orbWorldPositionsRef={orbWorldPositionsRef}
          />
        );
      })}

      <LabelProjector
        orbWorldPositionsRef={orbWorldPositionsRef}
        labelDomRefs={labelDomRefs}
      />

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
        enabled={!draggingPiece}
        enableDamping
        dampingFactor={0.07}
        enablePan={true}
        enableZoom={true}
        enableRotate={true}
        minDistance={3.2}
        maxDistance={maxZoom}
        maxPolarAngle={Math.PI / 2.12}
        minPolarAngle={0.12}
      />

      <CameraMover
        controlsRef={controlsRef}
        moveVectorRef={moveVectorRef}
        tableSize={tableSize}
        onSelfMove={onSelfMove}
      />
    </>
  );
}

export interface Scene3DProps {
  puzzle: PublicPuzzle | null;
  members: User[];
  currentUserId: string;
  holds: Record<number, string>;
  playerPositions: Record<string, PlayerPosition>;
  speechBubbles: Record<string, SpeechBubbleState>;
  typingUsers: Record<string, boolean>;
  moveVectorRef: MutableRefObject<MoveVector>;
  onSelfMove: (pos: PlayerPosition) => void;
  onGrabPiece: (pieceId: number) => void;
  onMovePiece: (pieceId: number, x: number, z: number) => void;
  onDropPiece: (pieceId: number, x: number, z: number) => void;
}

export function Scene3D(props: Scene3DProps) {
  const orbWorldPositionsRef = useRef<Map<string, THREE.Vector3>>(new Map());
  const labelDomRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  return (
    <>
      <div className="scene-layer" aria-hidden="true">
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [0, 6.8, 10.2], fov: 42, near: 0.1, far: 95 }}
        >
          <SceneContent
            puzzle={props.puzzle}
            members={props.members}
            currentUserId={props.currentUserId}
            holds={props.holds}
            playerPositions={props.playerPositions}
            moveVectorRef={props.moveVectorRef}
            onSelfMove={props.onSelfMove}
            onGrabPiece={props.onGrabPiece}
            onMovePiece={props.onMovePiece}
            onDropPiece={props.onDropPiece}
            orbWorldPositionsRef={orbWorldPositionsRef}
            labelDomRefs={labelDomRefs}
          />
        </Canvas>
      </div>

      {/* Overlay 2D nativo projetado das posições 3D (100% confiável no React 19 para qualquer número de jogadores) */}
      <div className="player-labels-overlay" aria-hidden="true">
        {props.members.map((member) => {
          const isSelf = member.id === props.currentUserId;
          const speech = props.speechBubbles[member.id];
          const isTyping = Boolean(props.typingUsers[member.id]);
          return (
            <div
              key={member.id}
              className="player-label-anchor"
              ref={(el) => {
                if (el) {
                  labelDomRefs.current.set(member.id, el);
                } else {
                  labelDomRefs.current.delete(member.id);
                }
              }}
            >
              <div className="player-3d-stack">
                {speech && (
                  <div key={speech.id} className="speech-bubble-3d">
                    {speech.text}
                  </div>
                )}
                {isTyping && (
                  <div className="speech-bubble-3d typing-bubble-3d" aria-label="Digitando">
                    <span className="typing-dots">
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                    </span>
                  </div>
                )}
                <div className="player-tag-3d">
                  {isSelf ? `${member.username} (você)` : member.username}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
