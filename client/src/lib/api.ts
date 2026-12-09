export interface User {
  id: string;
  username: string;
  initial: string;
  color: string;
}

export interface Room {
  code: string;
  inviteToken: string;
  creatorId: string;
}

export interface ChatMessage {
  id: string;
  user: User;
  text: string;
  createdAt: number;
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

export async function createRoomApi(): Promise<{ room: Room }> {
  return request('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({}),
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

export function buildInviteUrl(code: string): string {
  return new URL(`/sala/${code}`, window.location.origin).toString();
}
