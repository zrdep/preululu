import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import type { PlayerPosition, PublicPuzzle, User } from '../lib/api';
import { playBoopSound } from '../lib/sound';
import { PuzzlePieces3D } from './PuzzlePieces3D';

export interface BoopEvent {
  id: number;
  fromUserId: string;
  targetUserId: string;
  dirX: number;
  dirZ: number;
}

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

  // Base nogueira quente acetinada (mais harmônica, sem listras agressivas)
  cCtx.fillStyle = '#4B3425';
  cCtx.fillRect(0, 0, width, height);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, width, height);

  rCtx.fillStyle = '#9E9E9E';
  rCtx.fillRect(0, 0, width, height);

  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const plankCount = 6;
  const plankH = height / plankCount;
  const plankTones = [
    [79, 55, 39],
    [73, 50, 35],
    [83, 58, 42],
    [75, 52, 37],
    [81, 57, 40],
    [72, 49, 35],
  ];

  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const [r, g, b] = plankTones[p % plankTones.length];
    const grad = cCtx.createLinearGradient(0, y0, width, y0 + plankH);
    grad.addColorStop(0, `rgb(${r}, ${g}, ${b})`);
    grad.addColorStop(0.5, `rgb(${r + 5}, ${g + 4}, ${b + 3})`);
    grad.addColorStop(1, `rgb(${r - 3}, ${g - 2}, ${b - 2})`);
    cCtx.fillStyle = grad;
    cCtx.fillRect(0, y0, width, plankH);

    const knotX = (0.15 + rand() * 0.7) * width;
    const knotY = y0 + (0.28 + rand() * 0.44) * plankH;
    const knotStrength = 6 + rand() * 10;

    for (let i = 0; i < 82; i++) {
      const baseY = y0 + (i / 82) * plankH;
      const dark = rand() > 0.42;
      const alpha = 0.05 + rand() * 0.1;
      cCtx.strokeStyle = dark
        ? `rgba(26, 15, 9, ${alpha})`
        : `rgba(146, 108, 76, ${alpha * 0.65})`;
      cCtx.lineWidth = 0.7 + rand() * 1.9;

      bCtx.strokeStyle = dark
        ? `rgba(48, 48, 48, ${alpha * 1.25})`
        : `rgba(182, 182, 182, ${alpha * 0.8})`;
      bCtx.lineWidth = cCtx.lineWidth;

      rCtx.strokeStyle = dark
        ? `rgba(198, 198, 198, ${alpha})`
        : `rgba(130, 130, 130, ${alpha})`;
      rCtx.lineWidth = cCtx.lineWidth;

      const phase = rand() * Math.PI * 2;
      const freq = 0.003 + rand() * 0.005;

      cCtx.beginPath();
      bCtx.beginPath();
      rCtx.beginPath();

      for (let x = 0; x <= width; x += 16) {
        const dx = x - knotX;
        const dy = baseY - knotY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const knotWarp = Math.exp(-(dist * dist) / 9000) * knotStrength * Math.sign(dy || 1);
        const wave = Math.sin(x * freq + phase) * 2.8 + Math.sin(x * freq * 2.3 + phase) * 1.1 + knotWarp;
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

    // Poros sutis da madeira
    for (let s = 0; s < 260; s++) {
      const px = rand() * width;
      const py = y0 + rand() * plankH;
      const len = 8 + rand() * 24;
      cCtx.fillStyle = 'rgba(22, 12, 7, 0.11)';
      cCtx.fillRect(px, py, len, 1);
      bCtx.fillStyle = 'rgba(60, 60, 60, 0.2)';
      bCtx.fillRect(px, py, len, 1);
    }

    // Junção fina e discreta entre tábuas
    cCtx.fillStyle = 'rgba(22, 13, 8, 0.34)';
    cCtx.fillRect(0, y0, width, 1.5);
    bCtx.fillStyle = 'rgba(32, 32, 32, 0.6)';
    bCtx.fillRect(0, y0, width, 1.8);
    rCtx.fillStyle = 'rgba(220, 220, 220, 0.55)';
    rCtx.fillRect(0, y0, width, 1.8);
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
 * Cria um tampo retangular com cantos arredondados e borda chanfrada (bevel),
 * com UVs mapeados de forma limpa no plano XZ para a textura de madeira não distorcer.
 */
function createRoundedSlabGeometry(
  width: number,
  height: number,
  depth: number,
  cornerRadius: number,
  bevel: number
): THREE.ExtrudeGeometry {
  const safeBevel = Math.min(bevel, height * 0.42, width * 0.1, depth * 0.1);
  const innerW = Math.max(0.1, width - safeBevel * 2);
  const innerD = Math.max(0.1, depth - safeBevel * 2);
  const r = Math.min(cornerRadius, innerW * 0.45, innerD * 0.45);
  const hw = innerW / 2;
  const hd = innerD / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, height - safeBevel * 2),
    bevelEnabled: true,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 4,
    curveSegments: 14,
  });

  geom.center();
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();

  const pos = geom.attributes.position;
  const norm = geom.attributes.normal;
  const uv = geom.attributes.uv;
  const invW = 1 / Math.max(0.01, width);
  const invD = 1 / Math.max(0.01, depth);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = norm.getY(i);

    if (Math.abs(ny) > 0.55) {
      uv.setXY(i, x * invW + 0.5, z * invD + 0.5);
    } else {
      const along = Math.abs(norm.getX(i)) > Math.abs(norm.getZ(i)) ? z * invD : x * invW;
      uv.setXY(i, along + 0.5, y / Math.max(0.01, height) + 0.5);
    }
  }
  uv.needsUpdate = true;

  return geom;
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
  const legOffsetX = Math.max(0.9, tableW / 2 - 0.85);
  const legOffsetZ = Math.max(0.9, tableD / 2 - 0.75);
  const splayAngle = 0.075; // leve inclinação mid-century nos pés

  const topGeom = useMemo(
    () => createRoundedSlabGeometry(tableW, topThickness, tableD, 0.34, 0.045),
    [tableW, tableD]
  );

  const brassTrimGeom = useMemo(
    () => createRoundedSlabGeometry(tableW - 0.22, 0.036, tableD - 0.22, 0.26, 0.012),
    [tableW, tableD]
  );

  const apronGeom = useMemo(
    () => createRoundedSlabGeometry(tableW - 0.56, 0.2, tableD - 0.56, 0.2, 0.025),
    [tableW, tableD]
  );

  const areaEdges = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(boardSize.width, 0.001, boardSize.depth)),
    [boardSize.width, boardSize.depth]
  );

  useEffect(() => {
    return () => {
      topGeom.dispose();
      brassTrimGeom.dispose();
      apronGeom.dispose();
      areaEdges.dispose();
    };
  }, [topGeom, brassTrimGeom, apronGeom, areaEdges]);

  const legs: Array<[number, number, number, number]> = [
    [-legOffsetX, -legOffsetZ, -1, -1],
    [legOffsetX, -legOffsetZ, 1, -1],
    [-legOffsetX, legOffsetZ, -1, 1],
    [legOffsetX, legOffsetZ, 1, 1],
  ];

  const railWidth = Math.max(0.4, legOffsetX * 2 - 0.2);
  const railDepth = Math.max(0.4, legOffsetZ * 2 - 0.2);

  return (
    <group position={[0, -0.35, 0]}>
      {/* Tampo principal de madeira nogueira com cantos arredondados e chanfro suave */}
      <mesh geometry={topGeom} position={[0, 0, 0]} castShadow receiveShadow>
        <meshPhysicalMaterial
          map={textures.map}
          bumpMap={textures.bumpMap}
          bumpScale={0.018}
          roughnessMap={textures.roughnessMap}
          roughness={0.5}
          metalness={0.03}
          clearcoat={0.22}
          clearcoatRoughness={0.38}
        />
      </mesh>

      {/* Friso fino de latão fosco recuado logo abaixo do tampo */}
      <mesh geometry={brassTrimGeom} position={[0, -topThickness / 2 - 0.012, 0]}>
        <meshStandardMaterial color="#b99762" roughness={0.34} metalness={0.82} />
      </mesh>

      {/* Saia estrutural recuada em grafite escovado */}
      <mesh geometry={apronGeom} position={[0, -topThickness / 2 - 0.12, 0]} castShadow>
        <meshStandardMaterial color="#1b1b20" roughness={0.44} metalness={0.62} />
      </mesh>

      {/* Travessas estruturais embaixo unindo os pés */}
      <mesh position={[0, -topThickness / 2 - 0.24, -legOffsetZ + 0.06]} castShadow>
        <boxGeometry args={[railWidth, 0.075, 0.075]} />
        <meshStandardMaterial color="#18181d" roughness={0.46} metalness={0.68} />
      </mesh>
      <mesh position={[0, -topThickness / 2 - 0.24, legOffsetZ - 0.06]} castShadow>
        <boxGeometry args={[railWidth, 0.075, 0.075]} />
        <meshStandardMaterial color="#18181d" roughness={0.46} metalness={0.68} />
      </mesh>
      <mesh position={[-legOffsetX + 0.06, -topThickness / 2 - 0.24, 0]} castShadow>
        <boxGeometry args={[0.075, 0.075, railDepth]} />
        <meshStandardMaterial color="#18181d" roughness={0.46} metalness={0.68} />
      </mesh>
      <mesh position={[legOffsetX - 0.06, -topThickness / 2 - 0.24, 0]} castShadow>
        <boxGeometry args={[0.075, 0.075, railDepth]} />
        <meshStandardMaterial color="#18181d" roughness={0.46} metalness={0.68} />
      </mesh>

      {/* 4 pés cônicos torneados com leve inclinação e ponteira de latão fosco */}
      {legs.map(([x, z, sx, sz], idx) => (
        <group
          key={idx}
          position={[x, -topThickness / 2 - 0.08, z]}
          rotation={[sz * splayAngle, 0, -sx * splayAngle]}
        >
          {/* Colarinho metálico superior */}
          <mesh position={[0, -0.14, 0]} castShadow>
            <cylinderGeometry args={[0.175, 0.16, 0.26, 24]} />
            <meshStandardMaterial color="#1a1a20" roughness={0.42} metalness={0.7} />
          </mesh>

          {/* Corpo do pé em madeira nogueira escura */}
          <mesh position={[0, -legH / 2 + 0.04, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.155, 0.095, legH - 0.45, 24]} />
            <meshPhysicalMaterial
              color="#3a271c"
              roughness={0.46}
              metalness={0.04}
              clearcoat={0.18}
              clearcoatRoughness={0.42}
            />
          </mesh>

          {/* Ponteira/sapata de latão fosco na base */}
          <mesh position={[0, -legH + 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.102, 0.088, 0.36, 24]} />
            <meshStandardMaterial color="#b99762" roughness={0.3} metalness={0.85} />
          </mesh>
        </group>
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
  boopPulseRef: MutableRefObject<Map<string, number>>;
}

function PlayerOrb({ member, targetPos, orbWorldPositionsRef, boopPulseRef }: PlayerOrbProps) {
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

      // Efeito elástico (squash & stretch) quando leva/dá um boop
      const pulseStart = boopPulseRef.current.get(member.id);
      if (pulseStart !== undefined) {
        const elapsed = (performance.now() - pulseStart) / 300;
        if (elapsed >= 0 && elapsed < 1) {
          const wave = Math.sin(elapsed * Math.PI * 2.5) * (1 - elapsed);
          const sy = 1 - wave * 0.28;
          const sxz = 1 / Math.sqrt(Math.max(0.55, sy));
          meshRef.current.scale.set(sxz, sy, sxz);
        } else {
          meshRef.current.scale.set(1, 1, 1);
          boopPulseRef.current.delete(member.id);
        }
      }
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
  currentUserId: string;
  orbWorldPositionsRef: MutableRefObject<Map<string, THREE.Vector3>>;
  boopPulseRef: MutableRefObject<Map<string, number>>;
  incomingBoop: BoopEvent | null;
  onSelfMove: (pos: PlayerPosition) => void;
  onBoopPlayer: (targetUserId: string, dirX: number, dirZ: number) => void;
}

function CameraMover({
  controlsRef,
  moveVectorRef,
  tableSize,
  currentUserId,
  orbWorldPositionsRef,
  boopPulseRef,
  incomingBoop,
  onSelfMove,
  onBoopPlayer,
}: CameraMoverProps) {
  const { camera } = useThree();
  const keysRef = useRef<Set<string>>(new Set());
  const forwardRef = useRef(new THREE.Vector3());
  const rightRef = useRef(new THREE.Vector3());
  const deltaMoveRef = useRef(new THREE.Vector3());
  const lastEmitRef = useRef<{ t: number; x: number; z: number }>({ t: 0, x: 999, z: 999 });
  const bounceVelRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
  const boopCooldownRef = useRef<Map<string, number>>(new Map());
  const lastIncomingBoopIdRef = useRef<number>(0);

  useEffect(() => {
    if (!incomingBoop || incomingBoop.id === lastIncomingBoopIdRef.current) return;
    lastIncomingBoopIdRef.current = incomingBoop.id;
    const nowMs = performance.now();
    boopPulseRef.current.set(incomingBoop.fromUserId, nowMs);
    boopPulseRef.current.set(incomingBoop.targetUserId, nowMs);
    if (incomingBoop.targetUserId === currentUserId) {
      bounceVelRef.current.x += incomingBoop.dirX * 6.8;
      bounceVelRef.current.z += incomingBoop.dirZ * 6.8;
      boopCooldownRef.current.set(incomingBoop.fromUserId, nowMs);
      playBoopSound();
    }
  }, [incomingBoop, currentUserId, boopPulseRef]);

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

    const dt = Math.min(delta, 0.05);
    let moveX = 0;
    let moveZ = 0;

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

      const speed = 7.4 * dt;
      deltaMoveRef.current
        .set(0, 0, 0)
        .addScaledVector(rightRef.current, inputX * speed)
        .addScaledVector(forwardRef.current, inputY * speed);

      moveX += deltaMoveRef.current.x;
      moveZ += deltaMoveRef.current.z;
    }

    // Detecta colisão amigável ("boop") com outras bolinhas na mesa
    const nowMs = performance.now();
    const myX = controls.target.x;
    const myZ = controls.target.z;
    orbWorldPositionsRef.current.forEach((otherPos, otherId) => {
      if (otherId === currentUserId) return;
      const dx = myX - otherPos.x;
      const dz = myZ - otherPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.46) {
        const lastBoop = boopCooldownRef.current.get(otherId) ?? 0;
        if (nowMs - lastBoop > 380) {
          boopCooldownRef.current.set(otherId, nowMs);
          const nx = dist > 0.001 ? dx / dist : Math.cos(nowMs * 0.01);
          const nz = dist > 0.001 ? dz / dist : Math.sin(nowMs * 0.01);
          bounceVelRef.current.x += nx * 5.8;
          bounceVelRef.current.z += nz * 5.8;
          boopPulseRef.current.set(currentUserId, nowMs);
          boopPulseRef.current.set(otherId, nowMs);
          playBoopSound();
          onBoopPlayer(otherId, -nx, -nz);
        }
      }
    });

    // Aplica velocidade elástica do boop com amortecimento suave
    if (Math.hypot(bounceVelRef.current.x, bounceVelRef.current.z) > 0.05) {
      moveX += bounceVelRef.current.x * dt;
      moveZ += bounceVelRef.current.z * dt;
      const decay = Math.exp(-9.5 * dt);
      bounceVelRef.current.x *= decay;
      bounceVelRef.current.z *= decay;
    } else {
      bounceVelRef.current.x = 0;
      bounceVelRef.current.z = 0;
    }

    if (Math.abs(moveX) > 0.0001 || Math.abs(moveZ) > 0.0001) {
      const maxX = tableSize.width * 0.85;
      const maxZ = tableSize.depth * 0.85;
      const nextTargetX = THREE.MathUtils.clamp(controls.target.x + moveX, -maxX, maxX);
      const nextTargetZ = THREE.MathUtils.clamp(controls.target.z + moveZ, -maxZ, maxZ);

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
  incomingBoop: BoopEvent | null;
  onBoopPlayer: (targetUserId: string, dirX: number, dirZ: number) => void;
  orbWorldPositionsRef: MutableRefObject<Map<string, THREE.Vector3>>;
  boopPulseRef: MutableRefObject<Map<string, number>>;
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
  incomingBoop,
  onBoopPlayer,
  orbWorldPositionsRef,
  boopPulseRef,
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
            boopPulseRef={boopPulseRef}
          />
        );
      })}

      <LabelProjector
        orbWorldPositionsRef={orbWorldPositionsRef}
        labelDomRefs={labelDomRefs}
      />

      <ContactShadows
        position={[0, -4.7, 0]}
        opacity={0.55}
        scale={Math.max(26, tableSize.width * 2.2)}
        blur={2.8}
        far={9}
        resolution={512}
        color="#050508"
      />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -4.72, 0]}>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color="#121216" roughness={0.92} metalness={0.06} />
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
        currentUserId={currentUserId}
        orbWorldPositionsRef={orbWorldPositionsRef}
        boopPulseRef={boopPulseRef}
        incomingBoop={incomingBoop}
        onSelfMove={onSelfMove}
        onBoopPlayer={onBoopPlayer}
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
  incomingBoop: BoopEvent | null;
  onBoopPlayer: (targetUserId: string, dirX: number, dirZ: number) => void;
}

export function Scene3D(props: Scene3DProps) {
  const orbWorldPositionsRef = useRef<Map<string, THREE.Vector3>>(new Map());
  const boopPulseRef = useRef<Map<string, number>>(new Map());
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
            incomingBoop={props.incomingBoop}
            onBoopPlayer={props.onBoopPlayer}
            orbWorldPositionsRef={orbWorldPositionsRef}
            boopPulseRef={boopPulseRef}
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
