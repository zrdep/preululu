import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, UPLOADS_DIR, type PuzzleRow, type RoomRow } from './db.js';
import { type PublicUser } from './auth.js';

export interface PublicRoom {
  code: string;
  name: string;
  inviteToken: string;
  creatorId: string;
}

export interface SavedRoomSummary {
  code: string;
  name: string;
  creatorId: string;
  updatedAt: number;
  imageUrl: string | null;
  cols: number | null;
  rows: number | null;
  progress: number;
}

export interface PuzzlePieceState {
  id: number;
  row: number;
  col: number;
  x: number;
  z: number;
  locked: boolean;
  groupId: number;
  top: number;    // 0 = borda reta, 1 = saliência, -1 = encaixe
  right: number;
  bottom: number;
  left: number;
}

export interface PublicPuzzle {
  roomCode: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  cols: number;
  rows: number;
  pieceCount: number;
  pieceWidth: number;
  pieceDepth: number;
  boardWidth: number;
  boardDepth: number;
  tableWidth: number;
  tableDepth: number;
  pieces: PuzzlePieceState[];
  progress: number;
  updatedAt: number;
}

export interface PuzzleProposal {
  id: string;
  roomCode: string;
  proposedBy: PublicUser;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  cols: number;
  rows: number;
  pieceCount: number;
  approvals: string[];
  createdAt: number;
}

export function toPublicRoom(row: RoomRow): PublicRoom {
  return {
    code: row.code,
    name: row.name || '',
    inviteToken: row.invite_token,
    creatorId: row.creator_id,
  };
}

export function computePuzzleLayout(
  imageWidth: number,
  imageHeight: number,
  cols: number,
  rows: number
): {
  pieceWidth: number;
  pieceDepth: number;
  boardWidth: number;
  boardDepth: number;
  tableWidth: number;
  tableDepth: number;
} {
  const total = cols * rows;
  // Peças maiores e mais confortáveis para enxergar bem os detalhes da imagem
  const baseUnit = total <= 36 ? 1.28 : total <= 80 ? 1.12 : 0.96;
  const imgAspect = Math.max(0.45, Math.min(2.2, imageWidth / Math.max(1, imageHeight)));
  const gridAspect = cols / rows;

  const pieceWidth = baseUnit;
  const pieceDepth = baseUnit * (gridAspect / imgAspect);

  const boardWidth = pieceWidth * cols;
  const boardDepth = pieceDepth * rows;

  // Calcula margem suficiente ao redor do tabuleiro para TODAS as peças caberem sem se sobrepor
  const cellW = pieceWidth * 1.32;
  const cellD = pieceDepth * 1.32;
  let marginX = Math.max(3.6, cellW * 2.2);
  let marginZ = Math.max(2.8, cellD * 2.0);

  // Garante área livre suficiente para puzzles grandes (50-240 peças)
  const requiredArea = total * cellW * cellD * 1.35;
  for (let i = 0; i < 12; i++) {
    const tw = Math.max(10.8, boardWidth + marginX * 2);
    const td = Math.max(7.4, boardDepth + marginZ * 2);
    const freeArea = tw * td - (boardWidth + cellW) * (boardDepth + cellD);
    if (freeArea >= requiredArea) break;
    marginX += cellW * 0.65;
    marginZ += cellD * 0.55;
  }

  return {
    pieceWidth,
    pieceDepth,
    boardWidth,
    boardDepth,
    tableWidth: Math.max(10.8, boardWidth + marginX * 2),
    tableDepth: Math.max(7.4, boardDepth + marginZ * 2),
  };
}

export function getPieceTargetPosition(
  row: number,
  col: number,
  cols: number,
  rows: number,
  pieceWidth: number,
  pieceDepth: number
): { x: number; z: number } {
  const boardWidth = cols * pieceWidth;
  const boardDepth = rows * pieceDepth;
  return {
    x: -boardWidth / 2 + (col + 0.5) * pieceWidth,
    z: -boardDepth / 2 + (row + 0.5) * pieceDepth,
  };
}

function generateInitialPieces(
  cols: number,
  rows: number,
  layout: ReturnType<typeof computePuzzleLayout>
): PuzzlePieceState[] {
  // Gera bordas horizontais e verticais compatíveis entre peças vizinhas
  const hEdges: number[][] = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: cols }, () => (r === 0 || r === rows ? 0 : Math.random() < 0.5 ? 1 : -1))
  );
  const vEdges: number[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols + 1 }, (_, c) => (c === 0 || c === cols ? 0 : Math.random() < 0.5 ? 1 : -1))
  );

  const { boardWidth, boardDepth, tableWidth, tableDepth, pieceWidth, pieceDepth } = layout;
  const stepX = pieceWidth * 1.34;
  const stepZ = pieceDepth * 1.34;
  const padX = pieceWidth * 0.78;
  const padZ = pieceDepth * 0.78;

  const halfTW = tableWidth / 2 - padX;
  const halfTD = tableDepth / 2 - padZ;
  const exclHalfW = boardWidth / 2 + pieceWidth * 0.82;
  const exclHalfD = boardDepth / 2 + pieceDepth * 0.85;

  // Monta uma grade de posições candidatas fora do tabuleiro (e fora do texto ▲ TOPO)
  const candidateSlots: Array<{ x: number; z: number }> = [];
  for (let x = -halfTW; x <= halfTW; x += stepX) {
    for (let z = -halfTD; z <= halfTD; z += stepZ) {
      const insideBoard = Math.abs(x) < exclHalfW && Math.abs(z) < exclHalfD;
      const onTopLabel = Math.abs(x) < 1.3 && z < -boardDepth / 2 && z > -boardDepth / 2 - 1.05;
      if (!insideBoard && !onTopLabel) {
        candidateSlots.push({ x, z });
      }
    }
  }

  // Embaralha os slots candidatos para espalhamento aleatório sem sobreposição
  for (let i = candidateSlots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidateSlots[i], candidateSlots[j]] = [candidateSlots[j], candidateSlots[i]];
  }

  const placed: Array<{ x: number; z: number }> = [];
  const minDistX = pieceWidth * 1.24;
  const minDistZ = pieceDepth * 1.24;

  const overlapsAny = (x: number, z: number): boolean =>
    placed.some((p) => Math.abs(p.x - x) < minDistX && Math.abs(p.z - z) < minDistZ);

  const pickNonOverlappingPos = (slotIndex: number): { x: number; z: number } => {
    const slot = candidateSlots[slotIndex];
    if (slot) {
      // Leve variação orgânica mantendo sem colisão
      for (let attempt = 0; attempt < 6; attempt++) {
        const jx = (Math.random() - 0.5) * pieceWidth * 0.22;
        const jz = (Math.random() - 0.5) * pieceDepth * 0.22;
        const cx = Math.max(-halfTW, Math.min(halfTW, slot.x + jx));
        const cz = Math.max(-halfTD, Math.min(halfTD, slot.z + jz));
        const insideBoard = Math.abs(cx) < exclHalfW && Math.abs(cz) < exclHalfD;
        if (!insideBoard && !overlapsAny(cx, cz)) {
          placed.push({ x: cx, z: cz });
          return { x: cx, z: cz };
        }
      }
      placed.push(slot);
      return slot;
    }

    // Fallback se por algum motivo faltarem slots: busca aleatória livre
    for (let attempt = 0; attempt < 80; attempt++) {
      const cx = -halfTW + Math.random() * (halfTW * 2);
      const cz = -halfTD + Math.random() * (halfTD * 2);
      const insideBoard = Math.abs(cx) < exclHalfW && Math.abs(cz) < exclHalfD;
      if (!insideBoard && !overlapsAny(cx, cz)) {
        placed.push({ x: cx, z: cz });
        return { x: cx, z: cz };
      }
    }
    const fallback = { x: -halfTW, z: -halfTD };
    placed.push(fallback);
    return fallback;
  };

  const pieces: PuzzlePieceState[] = [];
  let id = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const pos = pickNonOverlappingPos(id);
      pieces.push({
        id,
        row,
        col,
        x: Number(pos.x.toFixed(3)),
        z: Number(pos.z.toFixed(3)),
        locked: false,
        groupId: id,
        top: -hEdges[row][col],
        right: vEdges[row][col + 1],
        bottom: hEdges[row + 1][col],
        left: -vEdges[row][col],
      });
      id++;
    }
  }
  return pieces;
}

export function toPublicPuzzle(row: PuzzleRow): PublicPuzzle {
  const layout = computePuzzleLayout(row.image_width, row.image_height, row.cols, row.rows);
  let pieces: PuzzlePieceState[] = [];
  try {
    const parsed = JSON.parse(row.pieces_json);
    if (Array.isArray(parsed)) {
      pieces = parsed as PuzzlePieceState[];
    }
  } catch {
    pieces = [];
  }

  // Migração automática para salas criadas antes de gerar as peças ou sem groupId
  let needsSave = false;
  if (pieces.length !== row.cols * row.rows) {
    pieces = generateInitialPieces(row.cols, row.rows, layout);
    needsSave = true;
  } else {
    for (const p of pieces) {
      if (typeof p.groupId !== 'number') {
        p.groupId = p.id;
        needsSave = true;
      }
    }
  }
  if (needsSave) {
    db.prepare('UPDATE puzzles SET pieces_json = ?, updated_at = ? WHERE room_code = ?').run(
      JSON.stringify(pieces),
      Date.now(),
      row.room_code
    );
  }

  const lockedCount = pieces.filter((p) => p.locked).length;
  const progress = pieces.length > 0 ? Math.round((lockedCount / pieces.length) * 100) : 0;

  return {
    roomCode: row.room_code,
    imageUrl: row.image_url,
    imageWidth: row.image_width,
    imageHeight: row.image_height,
    cols: row.cols,
    rows: row.rows,
    pieceCount: row.cols * row.rows,
    ...layout,
    pieces,
    progress,
    updatedAt: row.updated_at,
  };
}

function generateUniqueRoomCode(): string {
  const checkStmt = db.prepare('SELECT 1 FROM rooms WHERE code = ?');
  for (let attempt = 0; attempt < 50; attempt++) {
    const code = String(crypto.randomInt(10000, 100000));
    const exists = checkStmt.get(code);
    if (!exists) return code;
  }
  throw new Error('Não foi possível gerar um código de sala único.');
}

export function findRoomByCode(code: string): RoomRow | undefined {
  const cleanCode = code.trim();
  const stmt = db.prepare('SELECT * FROM rooms WHERE code = ?');
  return stmt.get(cleanCode) as RoomRow | undefined;
}

export function createRoom(creatorId: string, name = ''): PublicRoom {
  const code = generateUniqueRoomCode();
  const cleanName = name.trim().slice(0, 32);
  const inviteToken = crypto.randomBytes(12).toString('base64url');
  const now = Date.now();

  const stmt = db.prepare(
    'INSERT INTO rooms (code, name, password_hash, invite_token, creator_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  stmt.run(code, cleanName, '', inviteToken, creatorId, now, now);

  return { code, name: cleanName, inviteToken, creatorId };
}

export function touchRoom(code: string): void {
  db.prepare('UPDATE rooms SET updated_at = ? WHERE code = ?').run(Date.now(), code);
}

export function listSavedRoomsForUser(userId: string): SavedRoomSummary[] {
  const stmt = db.prepare(`
    SELECT
      r.code,
      r.name,
      r.creator_id,
      r.updated_at,
      p.image_url,
      p.cols,
      p.rows,
      COALESCE(p.progress, 0) AS progress
    FROM rooms r
    LEFT JOIN puzzles p ON p.room_code = r.code
    WHERE r.creator_id = ?
    ORDER BY r.updated_at DESC
    LIMIT 20
  `);
  const rows = stmt.all(userId) as Array<{
    code: string;
    name: string;
    creator_id: string;
    updated_at: number;
    image_url: string | null;
    cols: number | null;
    rows: number | null;
    progress: number;
  }>;

  return rows.map((r) => ({
    code: r.code,
    name: r.name || '',
    creatorId: r.creator_id,
    updatedAt: r.updated_at,
    imageUrl: r.image_url,
    cols: r.cols,
    rows: r.rows,
    progress: r.progress,
  }));
}

export function deleteRoomByCreator(code: string, userId: string): boolean {
  const result = db
    .prepare('DELETE FROM rooms WHERE code = ? AND creator_id = ?')
    .run(code.trim(), userId);
  return Number(result.changes) > 0;
}

export function verifyRoomAccess(
  room: RoomRow,
  opts: { password?: string; inviteToken?: string } = {}
): boolean {
  void room;
  void opts;
  return true;
}

// --- Persistência do quebra-cabeça ---

export function getPuzzleForRoom(code: string): PublicPuzzle | null {
  const row = db
    .prepare('SELECT * FROM puzzles WHERE room_code = ?')
    .get(code.trim()) as PuzzleRow | undefined;
  return row ? toPublicPuzzle(row) : null;
}

export function savePuzzleForRoom(params: {
  roomCode: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  cols: number;
  rows: number;
}): PublicPuzzle {
  const now = Date.now();
  const layout = computePuzzleLayout(params.imageWidth, params.imageHeight, params.cols, params.rows);
  const pieces = generateInitialPieces(params.cols, params.rows, layout);
  const piecesJson = JSON.stringify(pieces);

  db.prepare(`
    INSERT INTO puzzles (room_code, image_url, image_width, image_height, cols, rows, pieces_json, progress, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    ON CONFLICT(room_code) DO UPDATE SET
      image_url = excluded.image_url,
      image_width = excluded.image_width,
      image_height = excluded.image_height,
      cols = excluded.cols,
      rows = excluded.rows,
      pieces_json = excluded.pieces_json,
      progress = 0,
      updated_at = excluded.updated_at
  `).run(
    params.roomCode,
    params.imageUrl,
    params.imageWidth,
    params.imageHeight,
    params.cols,
    params.rows,
    piecesJson,
    now,
    now
  );
  touchRoom(params.roomCode);

  const puzzle: PublicPuzzle = {
    roomCode: params.roomCode,
    imageUrl: params.imageUrl,
    imageWidth: params.imageWidth,
    imageHeight: params.imageHeight,
    cols: params.cols,
    rows: params.rows,
    pieceCount: params.cols * params.rows,
    ...layout,
    pieces,
    progress: 0,
    updatedAt: now,
  };
  livePuzzles.set(params.roomCode, puzzle);
  roomPieceHolds.delete(params.roomCode);
  return puzzle;
}

// Cache em memória dos quebra-cabeças ativos + locks de peças sendo seguradas
const livePuzzles = new Map<string, PublicPuzzle>();
// roomCode -> (pieceId -> userId)
const roomPieceHolds = new Map<string, Map<number, string>>();

export function getLivePuzzle(code: string): PublicPuzzle | null {
  const cached = livePuzzles.get(code);
  if (cached) return cached;
  const loaded = getPuzzleForRoom(code);
  if (loaded) {
    livePuzzles.set(code, loaded);
  }
  return loaded;
}

export function getRoomPieceHolds(code: string): Record<number, string> {
  const map = roomPieceHolds.get(code);
  if (!map) return {};
  return Object.fromEntries(map.entries());
}

export function grabPiece(code: string, pieceId: number, userId: string): number[] | null {
  const puzzle = getLivePuzzle(code);
  if (!puzzle) return null;
  const anchor = puzzle.pieces.find((p) => p.id === pieceId);
  if (!anchor || anchor.locked) return null;

  const groupPieces = puzzle.pieces.filter((p) => p.groupId === anchor.groupId && !p.locked);
  if (groupPieces.length === 0) return null;

  let holds = roomPieceHolds.get(code);
  if (!holds) {
    holds = new Map<number, string>();
    roomPieceHolds.set(code, holds);
  }

  // Verifica se nenhuma peça do grupo está sendo segurada por outro jogador
  for (const gp of groupPieces) {
    const holder = holds.get(gp.id);
    if (holder && holder !== userId) {
      return null;
    }
  }

  // Solta qualquer outra peça que esse usuário estivesse segurando
  for (const [pid, uid] of holds.entries()) {
    if (uid === userId) {
      holds.delete(pid);
    }
  }

  const heldIds: number[] = [];
  for (const gp of groupPieces) {
    holds.set(gp.id, userId);
    heldIds.push(gp.id);
  }
  return heldIds;
}

function clampGroupDelta(
  puzzle: PublicPuzzle,
  groupPieces: PuzzlePieceState[],
  dx: number,
  dz: number
): { dx: number; dz: number } {
  const maxX = puzzle.tableWidth / 2 - puzzle.pieceWidth * 0.45;
  const maxZ = puzzle.tableDepth / 2 - puzzle.pieceDepth * 0.45;

  let minDx = -Infinity;
  let maxDx = Infinity;
  let minDz = -Infinity;
  let maxDz = Infinity;

  for (const p of groupPieces) {
    minDx = Math.max(minDx, -maxX - p.x);
    maxDx = Math.min(maxDx, maxX - p.x);
    minDz = Math.max(minDz, -maxZ - p.z);
    maxDz = Math.min(maxDz, maxZ - p.z);
  }

  return {
    dx: Math.max(minDx, Math.min(maxDx, dx)),
    dz: Math.max(minDz, Math.min(maxDz, dz)),
  };
}

export function movePiece(
  code: string,
  pieceId: number,
  userId: string,
  x: number,
  z: number
): Array<{ id: number; x: number; z: number }> | null {
  const puzzle = getLivePuzzle(code);
  if (!puzzle) return null;
  const holds = roomPieceHolds.get(code);
  if (holds?.get(pieceId) !== userId) return null;
  const anchor = puzzle.pieces.find((p) => p.id === pieceId);
  if (!anchor || anchor.locked) return null;

  const groupPieces = puzzle.pieces.filter((p) => p.groupId === anchor.groupId && !p.locked);
  const clamped = clampGroupDelta(puzzle, groupPieces, x - anchor.x, z - anchor.z);

  const updates: Array<{ id: number; x: number; z: number }> = [];
  for (const p of groupPieces) {
    p.x = Number((p.x + clamped.dx).toFixed(3));
    p.z = Number((p.z + clamped.dz).toFixed(3));
    updates.push({ id: p.id, x: p.x, z: p.z });
  }
  return updates;
}

export function dropPiece(
  code: string,
  pieceId: number,
  userId: string,
  x: number,
  z: number
): {
  pieces: PuzzlePieceState[];
  releasedIds: number[];
  snapped: boolean;
  progress: number;
  completed: boolean;
} | null {
  const puzzle = getLivePuzzle(code);
  if (!puzzle) return null;
  const holds = roomPieceHolds.get(code);
  if (holds?.get(pieceId) !== userId) return null;

  const anchor = puzzle.pieces.find((p) => p.id === pieceId);
  if (!anchor) return null;

  let currentGroupId = anchor.groupId;
  let groupPieces = puzzle.pieces.filter((p) => p.groupId === currentGroupId && !p.locked);

  const releasedIds: number[] = [];
  for (const p of groupPieces) {
    holds.delete(p.id);
    releasedIds.push(p.id);
  }

  // Move o bloco inteiro até a posição solta (limitado à mesa)
  const clamped = clampGroupDelta(puzzle, groupPieces, x - anchor.x, z - anchor.z);
  for (const p of groupPieces) {
    p.x = Number((p.x + clamped.dx).toFixed(3));
    p.z = Number((p.z + clamped.dz).toFixed(3));
  }

  const snapThreshold = Math.min(puzzle.pieceWidth, puzzle.pieceDepth) * 0.28;
  let snapped = false;

  // 1. Verifica encaixe no tabuleiro (se a peça âncora estiver no lugar certo, trava o bloco inteiro)
  const anchorTarget = getPieceTargetPosition(
    anchor.row,
    anchor.col,
    puzzle.cols,
    puzzle.rows,
    puzzle.pieceWidth,
    puzzle.pieceDepth
  );
  const boardDist = Math.hypot(anchor.x - anchorTarget.x, anchor.z - anchorTarget.z);

  if (!anchor.locked && boardDist <= snapThreshold) {
    for (const p of groupPieces) {
      const t = getPieceTargetPosition(
        p.row,
        p.col,
        puzzle.cols,
        puzzle.rows,
        puzzle.pieceWidth,
        puzzle.pieceDepth
      );
      p.x = Number(t.x.toFixed(3));
      p.z = Number(t.z.toFixed(3));
      p.locked = true;
    }
    snapped = true;
  } else {
    // 2. Verifica encaixe com peças vizinhas FORA do tabuleiro (junta blocos!)
    let mergedAny = false;
    let keepChecking = true;

    while (keepChecking) {
      keepChecking = false;
      groupPieces = puzzle.pieces.filter((p) => p.groupId === currentGroupId && !p.locked);

      for (const p of groupPieces) {
        for (const other of puzzle.pieces) {
          if (other.groupId === currentGroupId || other.locked) continue;
          // Só encaixa se for vizinha ortogonal real na grade
          const dr = p.row - other.row;
          const dc = p.col - other.col;
          if (Math.abs(dr) + Math.abs(dc) !== 1) continue;
          // Não junta se a outra peça estiver sendo segurada por outro jogador
          const otherHolder = holds.get(other.id);
          if (otherHolder && otherHolder !== userId) continue;

          const expectedX = other.x + dc * puzzle.pieceWidth;
          const expectedZ = other.z + dr * puzzle.pieceDepth;
          const dist = Math.hypot(p.x - expectedX, p.z - expectedZ);

          if (dist <= snapThreshold) {
            const alignDx = expectedX - p.x;
            const alignDz = expectedZ - p.z;
            // Alinha o bloco solto exatamente com o vizinho e une os groupIds
            const targetGroupId = other.groupId;
            for (const gp of groupPieces) {
              gp.x = Number((gp.x + alignDx).toFixed(3));
              gp.z = Number((gp.z + alignDz).toFixed(3));
              gp.groupId = targetGroupId;
            }
            currentGroupId = targetGroupId;
            mergedAny = true;
            snapped = true;
            keepChecking = true;
            break;
          }
        }
        if (keepChecking) break;
      }
    }

    // Se uniu blocos, garante que o novo bloco unido não ficou fora da mesa
    if (mergedAny) {
      const mergedGroup = puzzle.pieces.filter((p) => p.groupId === currentGroupId && !p.locked);
      const fix = clampGroupDelta(puzzle, mergedGroup, 0, 0);
      if (Math.abs(fix.dx) > 0.001 || Math.abs(fix.dz) > 0.001) {
        for (const p of mergedGroup) {
          p.x = Number((p.x + fix.dx).toFixed(3));
          p.z = Number((p.z + fix.dz).toFixed(3));
        }
      }
    } else {
      // 3. Sem encaixe: empurra suavemente o bloco se cair em cima de outra peça de outro grupo
      const minSepX = puzzle.pieceWidth * 1.08;
      const minSepZ = puzzle.pieceDepth * 1.08;

      for (let iter = 0; iter < 4; iter++) {
        let pushX = 0;
        let pushZ = 0;
        for (const p of groupPieces) {
          for (const other of puzzle.pieces) {
            if (other.groupId === currentGroupId || other.locked) continue;
            const dx = p.x - other.x;
            const dz = p.z - other.z;
            const overlapX = minSepX - Math.abs(dx);
            const overlapZ = minSepZ - Math.abs(dz);
            if (overlapX > 0 && overlapZ > 0) {
              if (overlapX < overlapZ) {
                pushX += (dx >= 0 ? 1 : -1) * (overlapX + 0.04);
              } else {
                pushZ += (dz >= 0 ? 1 : -1) * (overlapZ + 0.04);
              }
            }
          }
        }
        if (Math.abs(pushX) < 0.001 && Math.abs(pushZ) < 0.001) break;
        const safe = clampGroupDelta(puzzle, groupPieces, pushX, pushZ);
        for (const p of groupPieces) {
          p.x = Number((p.x + safe.dx).toFixed(3));
          p.z = Number((p.z + safe.dz).toFixed(3));
        }
      }
    }
  }

  const updatedGroupPieces = puzzle.pieces.filter((p) => p.groupId === currentGroupId);
  const lockedCount = puzzle.pieces.filter((p) => p.locked).length;
  const progress = Math.round((lockedCount / puzzle.pieces.length) * 100);
  puzzle.progress = progress;
  puzzle.updatedAt = Date.now();

  db.prepare('UPDATE puzzles SET pieces_json = ?, progress = ?, updated_at = ? WHERE room_code = ?').run(
    JSON.stringify(puzzle.pieces),
    progress,
    puzzle.updatedAt,
    code
  );
  touchRoom(code);

  return {
    pieces: updatedGroupPieces,
    releasedIds,
    snapped,
    progress,
    completed: lockedCount === puzzle.pieces.length,
  };
}

export function releaseAllHoldsForUser(code: string, userId: string): number[] {
  const holds = roomPieceHolds.get(code);
  if (!holds) return [];
  const released: number[] = [];
  for (const [pieceId, holder] of holds.entries()) {
    if (holder === userId) {
      holds.delete(pieceId);
      released.push(pieceId);
    }
  }
  return released;
}

export function saveUploadedImageDataUrl(roomCode: string, dataUrl: string): string {
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Formato de imagem inválido. Use PNG, JPG ou WebP.');
  }
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength > 8 * 1024 * 1024) {
    throw new Error('A imagem ultrapassa o limite de 8 MB.');
  }

  const filename = `${roomCode}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, buffer);
  return `/api/uploads/${filename}`;
}

// --- Presença em tempo real ---

const roomSockets = new Map<string, Map<string, PublicUser>>();

export function addSocketToRoom(code: string, socketId: string, user: PublicUser): PublicUser[] {
  let members = roomSockets.get(code);
  if (!members) {
    members = new Map<string, PublicUser>();
    roomSockets.set(code, members);
  }
  members.set(socketId, user);
  touchRoom(code);
  return getRoomMembers(code);
}

export function removeSocketFromRoom(code: string, socketId: string): PublicUser[] {
  const members = roomSockets.get(code);
  if (!members) return [];
  members.delete(socketId);
  if (members.size === 0) {
    roomSockets.delete(code);
    roomProposals.delete(code);
    roomPositions.delete(code);
    return [];
  }
  return getRoomMembers(code);
}

export function getRoomMembers(code: string): PublicUser[] {
  const members = roomSockets.get(code);
  if (!members) return [];
  const uniqueByUserId = new Map<string, PublicUser>();
  for (const user of members.values()) {
    uniqueByUserId.set(user.id, user);
  }
  return Array.from(uniqueByUserId.values());
}

// --- Propostas e aprovação da sala ---

const roomProposals = new Map<string, PuzzleProposal>();

export function getRoomProposal(code: string): PuzzleProposal | null {
  return roomProposals.get(code) ?? null;
}

export function setRoomProposal(proposal: PuzzleProposal): void {
  roomProposals.set(proposal.roomCode, proposal);
}

export function clearRoomProposal(code: string): void {
  roomProposals.delete(code);
}

export function isProposalFullyApproved(code: string): boolean {
  const proposal = roomProposals.get(code);
  if (!proposal) return false;
  const members = getRoomMembers(code);
  if (members.length === 0) return false;
  return members.every((m) => proposal.approvals.includes(m.id));
}

// --- Posição 3D dos avatares na mesa ---

export interface PlayerPosition {
  x: number;
  z: number;
}

const roomPositions = new Map<string, Map<string, PlayerPosition>>();

export function updatePlayerPosition(code: string, userId: string, pos: PlayerPosition): void {
  let map = roomPositions.get(code);
  if (!map) {
    map = new Map<string, PlayerPosition>();
    roomPositions.set(code, map);
  }
  map.set(userId, pos);
}

export function removePlayerPositionIfOffline(code: string, userId: string): void {
  const stillOnline = getRoomMembers(code).some((m) => m.id === userId);
  if (!stillOnline) {
    roomPositions.get(code)?.delete(userId);
  }
}

export function getRoomPositions(code: string): Record<string, PlayerPosition> {
  const map = roomPositions.get(code);
  if (!map) return {};
  return Object.fromEntries(map.entries());
}

// --- Chat em tempo real (máx. 200 caracteres) ---

export interface ChatMessage {
  id: string;
  user: PublicUser;
  text: string;
  createdAt: number;
}

const MAX_ROOM_MESSAGES = 100;
const roomMessages = new Map<string, ChatMessage[]>();

export function addRoomMessage(code: string, user: PublicUser, text: string): ChatMessage {
  const msg: ChatMessage = {
    id: crypto.randomUUID(),
    user,
    text,
    createdAt: Date.now(),
  };
  let list = roomMessages.get(code);
  if (!list) {
    list = [];
    roomMessages.set(code, list);
  }
  list.push(msg);
  if (list.length > MAX_ROOM_MESSAGES) {
    list.splice(0, list.length - MAX_ROOM_MESSAGES);
  }
  return msg;
}

export function getRoomMessages(code: string): ChatMessage[] {
  return roomMessages.get(code) ?? [];
}
