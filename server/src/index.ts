import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { UPLOADS_DIR } from './db.js';
import {
  createUser,
  findUserById,
  findUserByUsername,
  signSessionToken,
  toPublicUser,
  updateUserAvatar,
  verifyPassword,
  verifySessionToken,
  type PublicUser,
} from './auth.js';
import {
  addRoomMessage,
  addSocketToRoom,
  clearRoomProposal,
  createRoom,
  deleteRoomByCreator,
  dropPiece,
  findRoomByCode,
  getLivePuzzle,
  getRoomMessages,
  getRoomPieceHolds,
  getRoomPositions,
  getRoomProposal,
  grabPiece,
  isProposalFullyApproved,
  listSavedRoomsForUser,
  movePiece,
  releaseAllHoldsForUser,
  removePlayerPositionIfOffline,
  removeSocketFromRoom,
  savePuzzleForRoom,
  saveUploadedImageDataUrl,
  setRoomProposal,
  toPublicRoom,
  updatePlayerPosition,
  verifyRoomAccess,
  type ChatMessage,
  type PlayerPosition,
  type PublicPuzzle,
  type PuzzleProposal,
} from './rooms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '12mb' }));

// Servir imagens enviadas para os quebra-cabeças
app.use('/api/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));

interface AuthRequest extends Request {
  user?: PublicUser;
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sessão não encontrada. Faça login novamente.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const userId = verifySessionToken(token);
  if (!userId) {
    res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
    return;
  }
  const userRow = findUserById(userId);
  if (!userRow) {
    res.status(401).json({ error: 'Usuário não encontrado.' });
    return;
  }
  req.user = toPublicUser(userRow);
  next();
}

// --- Auth routes ---

app.post('/api/auth/register', (req: Request, res: Response) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Informe um nome de usuário e uma senha.' });
    return;
  }
  const cleanName = username.trim();
  if (cleanName.length < 2 || cleanName.length > 24) {
    res.status(400).json({ error: 'O nome de usuário deve ter entre 2 e 24 caracteres.' });
    return;
  }
  if (password.length < 4 || password.length > 72) {
    res.status(400).json({ error: 'A senha deve ter pelo menos 4 caracteres.' });
    return;
  }
  if (findUserByUsername(cleanName)) {
    res.status(409).json({ error: 'Esse nome de usuário já está em uso.' });
    return;
  }

  const user = createUser(cleanName, password);
  const token = signSessionToken(user.id);
  res.status(201).json({ token, user });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Informe usuário e senha.' });
    return;
  }
  const userRow = findUserByUsername(username);
  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Usuário ou senha incorretos.' });
    return;
  }
  const user = toPublicUser(userRow);
  const token = signSessionToken(user.id);
  res.json({ token, user });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ user: req.user });
});

app.put('/api/auth/avatar', requireAuth, (req: AuthRequest, res: Response) => {
  const { color, textureDataUrl } = req.body ?? {};
  try {
    const user = updateUserAvatar(req.user!.id, {
      color: typeof color === 'string' ? color : undefined,
      textureDataUrl:
        textureDataUrl === null || typeof textureDataUrl === 'string'
          ? textureDataUrl
          : undefined,
    });
    res.json({ user });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao salvar avatar.' });
  }
});

// --- Room routes ---

app.get('/api/rooms/mine', requireAuth, (req: AuthRequest, res: Response) => {
  const rooms = listSavedRoomsForUser(req.user!.id);
  res.json({ rooms });
});

app.post('/api/rooms', requireAuth, (req: AuthRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name : '';
  const room = createRoom(req.user!.id, name);
  res.status(201).json({ room });
});

app.delete('/api/rooms/:code', requireAuth, (req: AuthRequest, res: Response) => {
  const code = String(req.params.code ?? '').trim();
  const deleted = deleteRoomByCreator(code, req.user!.id);
  if (!deleted) {
    res.status(404).json({ error: 'Sala não encontrada ou sem permissão.' });
    return;
  }
  res.json({ ok: true });
});

app.get('/api/rooms/:code/info', (req: Request, res: Response) => {
  const code = String(req.params.code ?? '').trim();
  const room = findRoomByCode(code);
  res.json({ exists: Boolean(room), code });
});

app.post('/api/rooms/join', requireAuth, (req: AuthRequest, res: Response) => {
  const { code } = req.body ?? {};
  if (typeof code !== 'string' || !/^\d{5}$/.test(code.trim())) {
    res.status(400).json({ error: 'Digite um código de convite válido.' });
    return;
  }
  const room = findRoomByCode(code);
  if (!room) {
    res.status(404).json({ error: 'Sala não encontrada. Confira o código de convite.' });
    return;
  }
  res.json({ room: toPublicRoom(room) });
});

app.post('/api/rooms/:code/upload', requireAuth, (req: AuthRequest, res: Response) => {
  const code = String(req.params.code ?? '').trim();
  const room = findRoomByCode(code);
  if (!room) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }
  if (room.creator_id !== req.user!.id) {
    res.status(403).json({ error: 'Apenas o líder da sala pode escolher a imagem.' });
    return;
  }
  const { dataUrl } = req.body ?? {};
  if (typeof dataUrl !== 'string') {
    res.status(400).json({ error: 'Imagem inválida.' });
    return;
  }
  try {
    const imageUrl = saveUploadedImageDataUrl(code, dataUrl);
    res.status(201).json({ imageUrl });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao salvar imagem.' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Serve built client in production if present
const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'Rota não encontrada.' });
      return;
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// --- HTTP + Socket.IO ---

const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: { origin: true, credentials: true },
});

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (typeof token !== 'string') {
    next(new Error('UNAUTHORIZED'));
    return;
  }
  const userId = verifySessionToken(token);
  if (!userId) {
    next(new Error('UNAUTHORIZED'));
    return;
  }
  const userRow = findUserById(userId);
  if (!userRow) {
    next(new Error('UNAUTHORIZED'));
    return;
  }
  socket.data.user = toPublicUser(userRow);
  next();
});

function finalizeApprovedProposal(code: string, proposal: PuzzleProposal): PublicPuzzle {
  const puzzle = savePuzzleForRoom({
    roomCode: code,
    imageUrl: proposal.imageUrl,
    imageWidth: proposal.imageWidth,
    imageHeight: proposal.imageHeight,
    cols: proposal.cols,
    rows: proposal.rows,
  });
  clearRoomProposal(code);
  io.to(`room:${code}`).emit('puzzle:approved', { code, puzzle });
  return puzzle;
}

io.on('connection', (socket) => {
  const user = socket.data.user as PublicUser;
  let currentRoomCode: string | null = null;

  const leaveCurrentRoom = () => {
    if (!currentRoomCode) return;
    const code = currentRoomCode;
    currentRoomCode = null;
    socket.leave(`room:${code}`);

    const room = findRoomByCode(code);
    const releasedPieces = releaseAllHoldsForUser(code, user.id);
    for (const pieceId of releasedPieces) {
      io.to(`room:${code}`).emit('piece:released', { code, pieceId });
    }
    const members = removeSocketFromRoom(code, socket.id);
    removePlayerPositionIfOffline(code, user.id);

    // Se o host (criador) saiu de vez da sala, desconecta todos os convidados da sessão
    const hostStillInRoom = room ? members.some((m) => m.id === room.creator_id) : false;
    if (room && room.creator_id === user.id && !hostStillInRoom) {
      clearRoomProposal(code);
      io.to(`room:${code}`).emit('room:closed', {
        code,
        reason: 'O líder saiu da sala.',
      });
      io.in(`room:${code}`).socketsLeave(`room:${code}`);
      return;
    }

    io.to(`room:${code}`).emit('room:members', { code, members });
    io.to(`room:${code}`).emit('chat:typing', { code, userId: user.id, typing: false });

    // Se alguém saiu e os restantes já tinham aprovado a proposta, aprova automaticamente
    const pending = getRoomProposal(code);
    if (pending && isProposalFullyApproved(code)) {
      finalizeApprovedProposal(code, pending);
    }
  };

  socket.on(
    'room:join',
    (
      payload: { code?: string },
      callback?: (response: {
        ok: boolean;
        error?: string;
        members?: PublicUser[];
        messages?: ChatMessage[];
        puzzle?: PublicPuzzle | null;
        proposal?: PuzzleProposal | null;
        positions?: Record<string, PlayerPosition>;
        holds?: Record<number, string>;
      }) => void
    ) => {
      const code = typeof payload?.code === 'string' ? payload.code.trim() : '';
      const room = findRoomByCode(code);
      if (!room) {
        callback?.({ ok: false, error: 'Sala não encontrada.' });
        return;
      }
      if (!verifyRoomAccess(room)) {
        callback?.({ ok: false, error: 'Acesso negado à sala.' });
        return;
      }

      if (currentRoomCode && currentRoomCode !== code) {
        leaveCurrentRoom();
      }
      currentRoomCode = code;
      socket.join(`room:${code}`);
      const members = addSocketToRoom(code, socket.id, user);
      const messages = getRoomMessages(code);
      const puzzle = getLivePuzzle(code);
      const proposal = getRoomProposal(code);
      const positions = getRoomPositions(code);
      const holds = getRoomPieceHolds(code);

      io.to(`room:${code}`).emit('room:members', { code, members });
    io.to(`room:${code}`).emit('chat:typing', { code, userId: user.id, typing: false });
      callback?.({ ok: true, members, messages, puzzle, proposal, positions, holds });
    }
  );

  // Movimento do avatar 3D na mesa
  socket.on('player:move', (payload: { x?: number; z?: number }) => {
    if (!currentRoomCode) return;
    const x = typeof payload?.x === 'number' && Number.isFinite(payload.x) ? payload.x : 0;
    const z = typeof payload?.z === 'number' && Number.isFinite(payload.z) ? payload.z : 0;
    const clampedX = Math.max(-25, Math.min(25, x));
    const clampedZ = Math.max(-25, Math.min(25, z));
    updatePlayerPosition(currentRoomCode, user.id, { x: clampedX, z: clampedZ });
    socket.to(`room:${currentRoomCode}`).emit('player:moved', {
      code: currentRoomCode,
      userId: user.id,
      x: clampedX,
      z: clampedZ,
    });
  });

  // Propor imagem + quantidade de peças para aprovação da sala
  socket.on(
    'puzzle:propose',
    (
      payload: {
        imageUrl?: string;
        imageWidth?: number;
        imageHeight?: number;
        cols?: number;
        rows?: number;
      },
      callback?: (res: { ok: boolean; error?: string }) => void
    ) => {
      if (!currentRoomCode) {
        callback?.({ ok: false, error: 'Você não está em uma sala.' });
        return;
      }
      const room = findRoomByCode(currentRoomCode);
      if (!room || room.creator_id !== user.id) {
        callback?.({ ok: false, error: 'Apenas o líder da sala pode escolher a imagem.' });
        return;
      }
      const { imageUrl, imageWidth, imageHeight, cols, rows } = payload ?? {};
      if (
        typeof imageUrl !== 'string' ||
        !imageUrl.startsWith('/api/uploads/') ||
        typeof imageWidth !== 'number' ||
        typeof imageHeight !== 'number' ||
        typeof cols !== 'number' ||
        typeof rows !== 'number' ||
        cols < 2 ||
        rows < 2 ||
        cols * rows > 400
      ) {
        callback?.({ ok: false, error: 'Dados do quebra-cabeça inválidos.' });
        return;
      }

      const proposal: PuzzleProposal = {
        id: crypto.randomUUID(),
        roomCode: currentRoomCode,
        proposedBy: user,
        imageUrl,
        imageWidth: Math.round(imageWidth),
        imageHeight: Math.round(imageHeight),
        cols: Math.round(cols),
        rows: Math.round(rows),
        pieceCount: Math.round(cols) * Math.round(rows),
        approvals: [user.id],
        createdAt: Date.now(),
      };

      setRoomProposal(proposal);

      if (isProposalFullyApproved(currentRoomCode)) {
        finalizeApprovedProposal(currentRoomCode, proposal);
      } else {
        io.to(`room:${currentRoomCode}`).emit('puzzle:proposal', {
          code: currentRoomCode,
          proposal,
        });
      }
      callback?.({ ok: true });
    }
  );

  // Votar (aprovar ou recusar) a imagem proposta
  socket.on(
    'puzzle:vote',
    (
      payload: { proposalId?: string; approve?: boolean },
      callback?: (res: { ok: boolean; error?: string }) => void
    ) => {
      if (!currentRoomCode) {
        callback?.({ ok: false, error: 'Você não está em uma sala.' });
        return;
      }
      const proposal = getRoomProposal(currentRoomCode);
      if (!proposal || proposal.id !== payload?.proposalId) {
        callback?.({ ok: false, error: 'Proposta não está mais ativa.' });
        return;
      }

      if (!payload.approve) {
        clearRoomProposal(currentRoomCode);
        io.to(`room:${currentRoomCode}`).emit('puzzle:rejected', {
          code: currentRoomCode,
          by: user,
        });
        callback?.({ ok: true });
        return;
      }

      if (!proposal.approvals.includes(user.id)) {
        proposal.approvals.push(user.id);
      }

      if (isProposalFullyApproved(currentRoomCode)) {
        finalizeApprovedProposal(currentRoomCode, proposal);
      } else {
        io.to(`room:${currentRoomCode}`).emit('puzzle:proposal', {
          code: currentRoomCode,
          proposal,
        });
      }
      callback?.({ ok: true });
    }
  );

  // Pegar, mover e soltar peças/blocos do quebra-cabeça em tempo real
  socket.on(
    'piece:grab',
    (
      payload: { pieceId?: number },
      callback?: (res: { ok: boolean; pieceIds?: number[] }) => void
    ) => {
      if (!currentRoomCode || typeof payload?.pieceId !== 'number') {
        callback?.({ ok: false });
        return;
      }
      const pieceIds = grabPiece(currentRoomCode, payload.pieceId, user.id);
      if (pieceIds) {
        io.to(`room:${currentRoomCode}`).emit('piece:held', {
          code: currentRoomCode,
          pieceIds,
          userId: user.id,
        });
        callback?.({ ok: true, pieceIds });
      } else {
        callback?.({ ok: false });
      }
    }
  );

  socket.on('piece:move', (payload: { pieceId?: number; x?: number; z?: number }) => {
    if (
      !currentRoomCode ||
      typeof payload?.pieceId !== 'number' ||
      typeof payload?.x !== 'number' ||
      typeof payload?.z !== 'number'
    ) {
      return;
    }
    const updates = movePiece(currentRoomCode, payload.pieceId, user.id, payload.x, payload.z);
    if (!updates) return;
    socket.to(`room:${currentRoomCode}`).emit('piece:moved', {
      code: currentRoomCode,
      updates,
      userId: user.id,
    });
  });

  socket.on(
    'piece:drop',
    (
      payload: { pieceId?: number; x?: number; z?: number },
      callback?: (res: { ok: boolean; snapped?: boolean }) => void
    ) => {
      if (
        !currentRoomCode ||
        typeof payload?.pieceId !== 'number' ||
        typeof payload?.x !== 'number' ||
        typeof payload?.z !== 'number'
      ) {
        callback?.({ ok: false });
        return;
      }
      const result = dropPiece(currentRoomCode, payload.pieceId, user.id, payload.x, payload.z);
      if (!result) {
        callback?.({ ok: false });
        return;
      }
      io.to(`room:${currentRoomCode}`).emit('piece:dropped', {
        code: currentRoomCode,
        pieces: result.pieces,
        releasedIds: result.releasedIds,
        snapped: result.snapped,
        progress: result.progress,
        completed: result.completed,
        completedAt: result.completedAt,
        userId: user.id,
      });
      callback?.({ ok: true, snapped: result.snapped });
    }
  );

  // Chat em tempo real (máximo 200 caracteres)
  socket.on(
    'chat:send',
    (
      payload: { text?: string },
      callback?: (response: { ok: boolean; error?: string }) => void
    ) => {
      if (!currentRoomCode) {
        callback?.({ ok: false, error: 'Você não está em uma sala.' });
        return;
      }
      const raw = typeof payload?.text === 'string' ? payload.text.trim() : '';
      if (!raw) {
        callback?.({ ok: false, error: 'Mensagem vazia.' });
        return;
      }
      const cleanText = raw.slice(0, 200);
      const message = addRoomMessage(currentRoomCode, user, cleanText);
      io.to(`room:${currentRoomCode}`).emit('chat:typing', {
        code: currentRoomCode,
        userId: user.id,
        typing: false,
      });
      io.to(`room:${currentRoomCode}`).emit('chat:message', {
        code: currentRoomCode,
        message,
      });
      callback?.({ ok: true });
    }
  );

  // Indicador de "digitando..." em tempo real
  socket.on('chat:typing', (payload: { typing?: boolean }) => {
    if (!currentRoomCode) return;
    io.to(`room:${currentRoomCode}`).emit('chat:typing', {
      code: currentRoomCode,
      userId: user.id,
      typing: Boolean(payload?.typing),
    });
  });

  // Colisão divertida ("boop") entre bolinhas
  socket.on(
    'player:boop',
    (payload: { targetUserId?: string; dirX?: number; dirZ?: number }) => {
      if (!currentRoomCode) return;
      if (
        typeof payload?.targetUserId !== 'string' ||
        typeof payload?.dirX !== 'number' ||
        typeof payload?.dirZ !== 'number'
      ) {
        return;
      }
      const len = Math.hypot(payload.dirX, payload.dirZ) || 1;
      socket.to(`room:${currentRoomCode}`).emit('player:boop', {
        code: currentRoomCode,
        fromUserId: user.id,
        targetUserId: payload.targetUserId,
        dirX: payload.dirX / len,
        dirZ: payload.dirZ / len,
      });
    }
  );

  socket.on('room:leave', () => {
    leaveCurrentRoom();
  });

  socket.on('disconnect', () => {
    leaveCurrentRoom();
  });
});

server.listen(PORT, () => {
  console.log(`PreuLulu API + Socket.IO rodando em http://localhost:${PORT}`);
});
