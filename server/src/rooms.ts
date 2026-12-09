import crypto from 'node:crypto';
import { db, type RoomRow } from './db.js';
import { type PublicUser } from './auth.js';

export interface PublicRoom {
  code: string;
  inviteToken: string;
  creatorId: string;
}

export function toPublicRoom(row: RoomRow): PublicRoom {
  return {
    code: row.code,
    inviteToken: row.invite_token,
    creatorId: row.creator_id,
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

export function createRoom(creatorId: string): PublicRoom {
  const code = generateUniqueRoomCode();
  const inviteToken = crypto.randomBytes(12).toString('base64url');
  const createdAt = Date.now();

  const stmt = db.prepare(
    'INSERT INTO rooms (code, password_hash, invite_token, creator_id, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  stmt.run(code, '', inviteToken, creatorId, createdAt);

  return { code, inviteToken, creatorId };
}

export function verifyRoomAccess(
  room: RoomRow,
  opts: { password?: string; inviteToken?: string } = {}
): boolean {
  // Salas agora entram apenas pelo código ou link de convite
  void room;
  void opts;
  return true;
}

// Live presence: roomCode -> (socketId -> PublicUser)
const roomSockets = new Map<string, Map<string, PublicUser>>();

export function addSocketToRoom(code: string, socketId: string, user: PublicUser): PublicUser[] {
  let members = roomSockets.get(code);
  if (!members) {
    members = new Map<string, PublicUser>();
    roomSockets.set(code, members);
  }
  members.set(socketId, user);
  return getRoomMembers(code);
}

export function removeSocketFromRoom(code: string, socketId: string): PublicUser[] {
  const members = roomSockets.get(code);
  if (!members) return [];
  members.delete(socketId);
  if (members.size === 0) {
    roomSockets.delete(code);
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
