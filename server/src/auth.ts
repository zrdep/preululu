import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, UPLOADS_DIR, db, type UserRow } from './db.js';

const AVATAR_PALETTE = [
  '#27272A', // Grafite
  '#3F3F46', // Chumbo
  '#52525B', // Aço escuro
  '#44403C', // Pedra escura
  '#334155', // Ardósia
  '#292524', // Carvão quente
];

function getOrCreateSecret(): string {
  if (process.env.SESSION_SECRET) {
    return process.env.SESSION_SECRET;
  }
  const secretPath = path.join(DATA_DIR, 'session.secret');
  if (fs.existsSync(secretPath)) {
    return fs.readFileSync(secretPath, 'utf8').trim();
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

const SESSION_SECRET = getOrCreateSecret();
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export interface PublicUser {
  id: string;
  username: string;
  initial: string;
  color: string;
  avatarTexture: string | null;
}

export function getInitial(username: string): string {
  const trimmed = username.trim();
  const firstChar = Array.from(trimmed)[0];
  return firstChar ? firstChar.toLocaleUpperCase('pt-BR') : '?';
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    initial: getInitial(row.username),
    color: row.avatar_color,
    avatarTexture: row.avatar_texture ?? null,
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + TOKEN_TTL_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed.uid;
  } catch {
    return null;
  }
}

export function pickAvatarColor(username: string): string {
  let hash = 0;
  for (const ch of username) {
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function findUserById(id: string): UserRow | undefined {
  const stmt = db.prepare('SELECT * FROM users WHERE id = ?');
  return stmt.get(id) as UserRow | undefined;
}

export function findUserByUsername(username: string): UserRow | undefined {
  const stmt = db.prepare('SELECT * FROM users WHERE username_lower = ?');
  return stmt.get(username.trim().toLowerCase()) as UserRow | undefined;
}

export function createUser(username: string, password: string): PublicUser {
  const cleanName = username.trim();
  const id = crypto.randomUUID();
  const color = pickAvatarColor(cleanName);
  const passwordHash = hashPassword(password);
  const createdAt = Date.now();

  const stmt = db.prepare(
    'INSERT INTO users (id, username, username_lower, password_hash, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  stmt.run(id, cleanName, cleanName.toLowerCase(), passwordHash, color, createdAt);

  return {
    id,
    username: cleanName,
    initial: getInitial(cleanName),
    color,
    avatarTexture: null,
  };
}

export function updateUserAvatar(
  userId: string,
  params: { color?: string; textureDataUrl?: string | null }
): PublicUser {
  const existing = findUserById(userId);
  if (!existing) {
    throw new Error('Usuário não encontrado.');
  }

  let nextColor = existing.avatar_color;
  if (typeof params.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(params.color.trim())) {
    nextColor = params.color.trim();
  }

  let nextTexture = existing.avatar_texture ?? null;
  if (params.textureDataUrl === null) {
    nextTexture = null;
  } else if (typeof params.textureDataUrl === 'string' && params.textureDataUrl.length > 0) {
    const match = params.textureDataUrl.match(/^data:image\/(png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      throw new Error('Textura de avatar inválida.');
    }
    const ext = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength > 2 * 1024 * 1024) {
      throw new Error('Textura muito grande.');
    }
    const filename = `avatar-${userId}-${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
    nextTexture = `/api/uploads/${filename}`;
  }

  db.prepare('UPDATE users SET avatar_color = ?, avatar_texture = ? WHERE id = ?').run(
    nextColor,
    nextTexture,
    userId
  );

  return {
    id: existing.id,
    username: existing.username,
    initial: getInitial(existing.username),
    color: nextColor,
    avatarTexture: nextTexture,
  };
}
