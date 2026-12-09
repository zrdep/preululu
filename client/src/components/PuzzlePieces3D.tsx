import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { PublicPuzzle, PuzzlePieceState, User } from '../lib/api';
import { createPuzzlePieceGeometry } from '../lib/puzzleGeometry';
import { playPickupSound } from '../lib/sound';

const TABLE_SURFACE_Y = -0.19; // -0.35 (centro da mesa) + 0.16 (metade da espessura)

interface ActiveGroupDrag {
  anchorPieceId: number;
  groupId: number;
  anchorStartX: number;
  anchorStartZ: number;
  offsetX: number;
  offsetZ: number;
  dx: number;
  dz: number;
}

interface PuzzlePieces3DProps {
  puzzle: PublicPuzzle;
  currentUserId: string;
  members: User[];
  holds: Record<number, string>;
  onDragStateChange: (dragging: boolean) => void;
  onGrabPiece: (pieceId: number) => void;
  onMovePiece: (pieceId: number, x: number, z: number) => void;
  onDropPiece: (pieceId: number, x: number, z: number) => void;
}

interface PieceItemProps {
  piece: PuzzlePieceState;
  puzzle: PublicPuzzle;
  materials: THREE.MeshStandardMaterial[];
  holderColor: string | null;
  isHeld: boolean;
  isHeldByMe: boolean;
  onPointerDown: (piece: PuzzlePieceState, e: ThreeEvent<PointerEvent>) => void;
  activeDragRef: React.MutableRefObject<ActiveGroupDrag | null>;
}

function PieceItem({
  piece,
  puzzle,
  materials,
  holderColor,
  isHeld,
  isHeldByMe,
  onPointerDown,
  activeDragRef,
}: PieceItemProps) {
  const groupRef = useRef<THREE.Group>(null);

  const { meshGeometry, outlineGeometry } = useMemo(
    () =>
      createPuzzlePieceGeometry(
        piece.row,
        piece.col,
        puzzle.cols,
        puzzle.rows,
        {
          top: piece.top,
          right: piece.right,
          bottom: piece.bottom,
          left: piece.left,
        },
        puzzle.pieceWidth,
        puzzle.pieceDepth
      ),
    [
      piece.row,
      piece.col,
      piece.top,
      piece.right,
      piece.bottom,
      piece.left,
      puzzle.cols,
      puzzle.rows,
      puzzle.pieceWidth,
      puzzle.pieceDepth,
    ]
  );

  useEffect(() => {
    return () => {
      meshGeometry.dispose();
      outlineGeometry.dispose();
    };
  }, [meshGeometry, outlineGeometry]);

  // Peças do mesmo grupo compartilham a mesma micro-elevação para ficarem perfeitamente niveladas
  const microY = ((piece.groupId ?? piece.id) % 120) * 0.0007;

  const currentPos = useRef(
    new THREE.Vector3(piece.x, TABLE_SURFACE_Y + (piece.locked ? 0.006 : 0.024 + microY), piece.z)
  );

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const drag = activeDragRef.current;
    const draggingThisGroup = Boolean(isHeldByMe && drag && drag.groupId === piece.groupId);
    const targetX = draggingThisGroup ? piece.x + drag!.dx : piece.x;
    const targetZ = draggingThisGroup ? piece.z + drag!.dz : piece.z;
    const targetY =
      TABLE_SURFACE_Y + (isHeld ? 0.24 : piece.locked ? 0.006 : 0.024 + microY);

    const speed = draggingThisGroup ? 28 : 14;
    const t = 1 - Math.exp(-speed * Math.min(delta, 0.05));
    currentPos.current.x = THREE.MathUtils.lerp(currentPos.current.x, targetX, t);
    currentPos.current.y = THREE.MathUtils.lerp(currentPos.current.y, targetY, t);
    currentPos.current.z = THREE.MathUtils.lerp(currentPos.current.z, targetZ, t);

    groupRef.current.position.copy(currentPos.current);
  });

  // Linha fina escura permanente (~1px visual) para distinguir discretamente a divisão entre peças encaixadas
  const seamLine = useMemo(() => {
    const mat = new THREE.LineBasicMaterial({
      color: '#0d0d10',
      transparent: true,
      opacity: 0.28,
    });
    return new THREE.LineLoop(outlineGeometry, mat);
  }, [outlineGeometry]);

  // Linha de destaque colorida quando alguém está segurando a peça/bloco
  const heldOutlineLine = useMemo(() => {
    const mat = new THREE.LineBasicMaterial({
      color: holderColor || '#ffffff',
      transparent: true,
      opacity: 0.96,
    });
    return new THREE.LineLoop(outlineGeometry, mat);
  }, [outlineGeometry, holderColor]);

  useEffect(() => {
    return () => {
      (seamLine.material as THREE.Material).dispose();
      (heldOutlineLine.material as THREE.Material).dispose();
    };
  }, [seamLine, heldOutlineLine]);

  return (
    <group ref={groupRef}>
      <mesh
        geometry={meshGeometry}
        material={materials}
        castShadow={!piece.locked}
        receiveShadow
        onPointerDown={(e) => onPointerDown(piece, e)}
      />

      {/* Divisão sutil entre peças quando soltas ou encaixadas; contorno colorido quando seguradas */}
      <primitive object={isHeld ? heldOutlineLine : seamLine} />
    </group>
  );
}

export function PuzzlePieces3D({
  puzzle,
  currentUserId,
  members,
  holds,
  onDragStateChange,
  onGrabPiece,
  onMovePiece,
  onDropPiece,
}: PuzzlePieces3DProps) {
  const { camera, gl } = useThree();
  const [texture, setTexture] = useState<THREE.Texture | null>(null);

  const activeDragRef = useRef<ActiveGroupDrag | null>(null);
  const puzzleRef = useRef(puzzle);
  puzzleRef.current = puzzle;
  const lastMoveEmitRef = useRef(0);

  useEffect(() => {
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.load(puzzle.imageUrl, (loaded) => {
      if (!active) {
        loaded.dispose();
        return;
      }
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.anisotropy = 8;
      loaded.minFilter = THREE.LinearMipmapLinearFilter;
      loaded.magFilter = THREE.LinearFilter;
      setTexture(loaded);
    });
    return () => {
      active = false;
      setTexture((prev) => {
        prev?.dispose();
        return null;
      });
    };
  }, [puzzle.imageUrl]);

  const materials = useMemo(() => {
    if (!texture) return null;
    const faceMat = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.42,
      metalness: 0.04,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: '#1b1b20',
      roughness: 0.72,
      metalness: 0.06,
    });
    return [faceMat, edgeMat];
  }, [texture]);

  useEffect(() => {
    return () => {
      materials?.forEach((m) => m.dispose());
    };
  }, [materials]);

  // Raycast no plano horizontal da mesa durante o arraste do bloco inteiro
  useEffect(() => {
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TABLE_SURFACE_Y);
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();

    const projectPointerToTable = (clientX: number, clientY: number): THREE.Vector3 | null => {
      const rect = gl.domElement.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray.intersectPlane(dragPlane, hitPoint);
    };

    const clampDeltaToTable = (groupId: number, rawDx: number, rawDz: number) => {
      const puz = puzzleRef.current;
      const maxX = puz.tableWidth / 2 - puz.pieceWidth * 0.45;
      const maxZ = puz.tableDepth / 2 - puz.pieceDepth * 0.45;
      let minDx = -Infinity;
      let maxDx = Infinity;
      let minDz = -Infinity;
      let maxDz = Infinity;

      for (const p of puz.pieces) {
        if (p.groupId !== groupId || p.locked) continue;
        minDx = Math.max(minDx, -maxX - p.x);
        maxDx = Math.min(maxDx, maxX - p.x);
        minDz = Math.max(minDz, -maxZ - p.z);
        maxDz = Math.min(maxDz, maxZ - p.z);
      }
      return {
        dx: Math.max(minDx, Math.min(maxDx, rawDx)),
        dz: Math.max(minDz, Math.min(maxDz, rawDz)),
      };
    };

    const onPointerMove = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag) return;
      const hit = projectPointerToTable(e.clientX, e.clientY);
      if (!hit) return;

      const desiredAnchorX = hit.x + drag.offsetX;
      const desiredAnchorZ = hit.z + drag.offsetZ;
      const clamped = clampDeltaToTable(
        drag.groupId,
        desiredAnchorX - drag.anchorStartX,
        desiredAnchorZ - drag.anchorStartZ
      );
      drag.dx = clamped.dx;
      drag.dz = clamped.dz;

      const now = performance.now();
      if (now - lastMoveEmitRef.current > 40) {
        lastMoveEmitRef.current = now;
        onMovePiece(drag.anchorPieceId, drag.anchorStartX + drag.dx, drag.anchorStartZ + drag.dz);
      }
    };

    const finishDrag = () => {
      const drag = activeDragRef.current;
      if (!drag) return;
      activeDragRef.current = null;
      onDragStateChange(false);
      gl.domElement.style.cursor = 'auto';
      onDropPiece(drag.anchorPieceId, drag.anchorStartX + drag.dx, drag.anchorStartZ + drag.dz);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [camera, gl, onDragStateChange, onMovePiece, onDropPiece]);

  const memberColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.id, m.color);
    }
    return map;
  }, [members]);

  const handlePiecePointerDown = (piece: PuzzlePieceState, e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (piece.locked) return;

    const heldBy = holds[piece.id];
    if (heldBy && heldBy !== currentUserId) return;

    e.stopPropagation();
    playPickupSound();

    activeDragRef.current = {
      anchorPieceId: piece.id,
      groupId: piece.groupId,
      anchorStartX: piece.x,
      anchorStartZ: piece.z,
      offsetX: piece.x - e.point.x,
      offsetZ: piece.z - e.point.z,
      dx: 0,
      dz: 0,
    };
    onDragStateChange(true);
    gl.domElement.style.cursor = 'grabbing';
    onGrabPiece(piece.id);
  };

  const isCompleted = puzzle.progress >= 100;

  if (!materials || !texture) return null;

  // Quando 100% montado, funde tudo na imagem inteira limpa sem divisões
  if (isCompleted) {
    return (
      <group position={[0, TABLE_SURFACE_Y + 0.036, 0]}>
        {/* Base 3D fina da foto completa */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[puzzle.boardWidth, 0.06, puzzle.boardDepth]} />
          <meshStandardMaterial color="#1b1b20" roughness={0.65} metalness={0.08} />
        </mesh>
        {/* Face superior com a imagem inteira nítida e sem cortes */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]} receiveShadow>
          <planeGeometry args={[puzzle.boardWidth, puzzle.boardDepth]} />
          <meshStandardMaterial map={texture} roughness={0.38} metalness={0.02} />
        </mesh>
      </group>
    );
  }

  return (
    <group>
      {puzzle.pieces.map((piece) => {
        const localDraggingGroup =
          activeDragRef.current?.groupId === piece.groupId ? currentUserId : undefined;
        const holderId = holds[piece.id] ?? localDraggingGroup;
        const isHeld = Boolean(holderId);
        const isHeldByMe = holderId === currentUserId;
        const holderColor = holderId ? memberColorMap.get(holderId) ?? '#fafafa' : null;

        return (
          <PieceItem
            key={piece.id}
            piece={piece}
            puzzle={puzzle}
            materials={materials}
            holderColor={holderColor}
            isHeld={isHeld}
            isHeldByMe={isHeldByMe}
            onPointerDown={handlePiecePointerDown}
            activeDragRef={activeDragRef}
          />
        );
      })}
    </group>
  );
}
