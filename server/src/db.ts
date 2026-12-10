import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.DATA_DIR || path.resolve(__dirname, '..', 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const dbPath = path.join(DATA_DIR, 'preu-lulu.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    username_lower TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    avatar_color TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS rooms (
    code TEXT PRIMARY KEY,
    password_hash TEXT NOT NULL,
    invite_token TEXT NOT NULL,
    creator_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (creator_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS puzzles (
    room_code TEXT PRIMARY KEY,
    image_url TEXT NOT NULL,
    image_width INTEGER NOT NULL,
    image_height INTEGER NOT NULL,
    cols INTEGER NOT NULL,
    rows INTEGER NOT NULL,
    pieces_json TEXT NOT NULL DEFAULT '[]',
    progress INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (room_code) REFERENCES rooms(code) ON DELETE CASCADE
  );
`);

// Migração segura caso as tabelas já existam sem as novas colunas
const roomCols = db.prepare('PRAGMA table_info(rooms)').all() as Array<{ name: string }>;
if (!roomCols.some((c) => c.name === 'updated_at')) {
  db.exec('ALTER TABLE rooms ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0');
  db.exec('UPDATE rooms SET updated_at = created_at WHERE updated_at = 0');
}
if (!roomCols.some((c) => c.name === 'name')) {
  db.exec("ALTER TABLE rooms ADD COLUMN name TEXT NOT NULL DEFAULT ''");
}

const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userCols.some((c) => c.name === 'avatar_texture')) {
  db.exec('ALTER TABLE users ADD COLUMN avatar_texture TEXT');
}

export interface UserRow {
  id: string;
  username: string;
  username_lower: string;
  password_hash: string;
  avatar_color: string;
  avatar_texture: string | null;
  created_at: number;
}

export interface RoomRow {
  code: string;
  name: string;
  password_hash: string;
  invite_token: string;
  creator_id: string;
  created_at: number;
  updated_at: number;
}

const puzzleCols = db.prepare('PRAGMA table_info(puzzles)').all() as Array<{ name: string }>;
if (!puzzleCols.some((c) => c.name === 'started_at')) {
  db.exec('ALTER TABLE puzzles ADD COLUMN started_at INTEGER NOT NULL DEFAULT 0');
  db.exec('UPDATE puzzles SET started_at = created_at WHERE started_at = 0');
}
if (!puzzleCols.some((c) => c.name === 'completed_at')) {
  db.exec('ALTER TABLE puzzles ADD COLUMN completed_at INTEGER');
}

export interface PuzzleRow {
  room_code: string;
  image_url: string;
  image_width: number;
  image_height: number;
  cols: number;
  rows: number;
  pieces_json: string;
  progress: number;
  created_at: number;
  updated_at: number;
  started_at: number;
  completed_at: number | null;
}
