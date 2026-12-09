import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import {
  createUser,
  findUserById,
  findUserByUsername,
  signSessionToken,
  toPublicUser,
  verifyPassword,
  verifySessionToken,
  type PublicUser,
} from './auth.js';
import {
  addRoomMessage,
  addSocketToRoom,
  createRoom,
  findRoomByCode,
  getRoomMessages,
  removeSocketFromRoom,
  toPublicRoom,
  verifyRoomAccess,
  type ChatMessage,
} from './rooms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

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

// --- Room routes ---

app.post('/api/rooms', requireAuth, (req: AuthRequest, res: Response) => {
  const room = createRoom(req.user!.id);
  res.status(201).json({ room });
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

// Serve built client in production if present
const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('/{*splat}', (_req, res) => {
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

io.on('connection', (socket) => {
  const user = socket.data.user as PublicUser;
  let currentRoomCode: string | null = null;

  const leaveCurrentRoom = () => {
    if (!currentRoomCode) return;
    const code = currentRoomCode;
    currentRoomCode = null;
    socket.leave(`room:${code}`);
    const members = removeSocketFromRoom(code, socket.id);
    io.to(`room:${code}`).emit('room:members', { code, members });
  };

  socket.on(
    'room:join',
    (
      payload: { code?: string; password?: string; inviteToken?: string },
      callback?: (response: {
        ok: boolean;
        error?: string;
        members?: PublicUser[];
        messages?: ChatMessage[];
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
      io.to(`room:${code}`).emit('room:members', { code, members });
      callback?.({ ok: true, members, messages });
    }
  );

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
      const cleanText = raw.slice(0, 400);
      const message = addRoomMessage(currentRoomCode, user, cleanText);
      io.to(`room:${currentRoomCode}`).emit('chat:message', {
        code: currentRoomCode,
        message,
      });
      callback?.({ ok: true });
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
  console.log(`Preu Lulu API + Socket.IO rodando em http://localhost:${PORT}`);
});
