export interface User {
  id: string;
  username: string;
  initial: string;
  color: string;
  avatarTexture: string | null;
}

export interface Room {
  code: string;
  name: string;
  inviteToken: string;
  creatorId: string;
}

export interface ChatMessage {
  id: string;
  user: User;
  text: string;
  createdAt: number;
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
  top: number;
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
  startedAt: number;
  completedAt: number | null;
  updatedAt: number;
}

export interface PuzzleProposal {
  id: string;
  roomCode: string;
  proposedBy: User;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  cols: number;
  rows: number;
  pieceCount: number;
  approvals: string[];
  createdAt: number;
}

export interface PlayerPosition {
  x: number;
  z: number;
}

const TOKEN_STORAGE_KEY = 'preu_lulu_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Erro ao comunicar com o servidor.');
  }
  return data;
}

export async function registerUser(username: string, password: string): Promise<{ token: string; user: User }> {
  return request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function loginUser(username: string, password: string): Promise<{ token: string; user: User }> {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function fetchMe(): Promise<{ user: User }> {
  return request('/api/auth/me');
}

export async function updateMyAvatar(payload: {
  color: string;
  textureDataUrl: string | null;
}): Promise<{ user: User }> {
  return request('/api/auth/avatar', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function createRoomApi(name = ''): Promise<{ room: Room }> {
  return request('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export async function joinRoomApi(payload: { code: string }): Promise<{ room: Room }> {
  return request('/api/rooms/join', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getRoomInfo(code: string): Promise<{ exists: boolean; code: string }> {
  return request(`/api/rooms/${encodeURIComponent(code)}/info`);
}

export async function fetchMySavedRooms(): Promise<{ rooms: SavedRoomSummary[] }> {
  return request('/api/rooms/mine');
}

export async function deleteSavedRoom(code: string): Promise<{ ok: boolean }> {
  return request(`/api/rooms/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
}

export async function uploadRoomImage(code: string, dataUrl: string): Promise<{ imageUrl: string }> {
  return request(`/api/rooms/${encodeURIComponent(code)}/upload`, {
    method: 'POST',
    body: JSON.stringify({ dataUrl }),
  });
}

export function buildInviteUrl(code: string): string {
  return new URL(`/sala/${code}`, window.location.origin).toString();
}
