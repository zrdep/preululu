import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, DoorOpen, LogOut, Plus } from 'lucide-react';
import { createRoomApi, joinRoomApi, type Room, type User } from '../lib/api';

interface LobbyViewProps {
  user: User;
  prefillCode?: string | null;
  onEnterRoom: (room: Room, justCreated: boolean) => void;
  onLogout: () => void;
}

export function LobbyView({ user, prefillCode, onEnterRoom, onLogout }: LobbyViewProps) {
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [joinCode, setJoinCode] = useState(prefillCode ?? '');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const handleCreate = async () => {
    setCreateError(null);
    setCreating(true);
    try {
      const { room } = await createRoomApi();
      onEnterRoom(room, true);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Não foi possível criar a sala.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    setJoining(true);
    try {
      const { room } = await joinRoomApi({
        code: joinCode.replace(/\D/g, ''),
      });
      onEnterRoom(room, false);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Não foi possível entrar na sala.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <main className="center-stage">
      <div className="lobby-shell ui-interactive">
        <header className="panel lobby-topbar">
          <div className="lobby-brand">
            <img src="/logo-preu-lulu.svg" alt="PreuLulu" />
          </div>

          <div className="user-chip">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                className="avatar-bubble online"
                style={{ backgroundColor: user.color }}
                title={user.username}
              >
                {user.initial}
              </div>
              <span className="user-chip-name">{user.username}</span>
            </div>

            <button
              type="button"
              className="btn btn-ghost"
              onClick={onLogout}
              style={{ padding: '8px 13px', fontSize: '0.88rem' }}
            >
              <LogOut size={16} aria-hidden="true" />
              Sair
            </button>
          </div>
        </header>

        <div className="lobby-grid">
          {/* Card Criar Sala */}
          <section className="panel lobby-card" aria-labelledby="create-room-title">
            <div className="lobby-card-top">
              <div className="lobby-icon-badge">
                <Plus size={22} aria-hidden="true" />
              </div>
              <h2 id="create-room-title">Criar sala</h2>
              <p>Abra uma nova mesa e compartilhe o código ou link de convite.</p>
            </div>

            <div className="lobby-card-footer">
              {createError && (
                <div className="form-error" role="alert">
                  <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{createError}</span>
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary"
                onClick={handleCreate}
                disabled={creating}
                style={{ width: '100%' }}
              >
                {creating ? 'Criando sala...' : 'Criar sala'}
                {!creating && <ArrowRight size={17} aria-hidden="true" />}
              </button>
            </div>
          </section>

          {/* Card Entrar em Sala */}
          <section className="panel lobby-card" aria-labelledby="join-room-title">
            <div className="lobby-card-top">
              <div className="lobby-icon-badge">
                <DoorOpen size={22} aria-hidden="true" />
              </div>
              <h2 id="join-room-title">Entrar em uma sala</h2>
              <p>Digite o código que você recebeu para acessar a mesa.</p>
            </div>

            <form className="form-stack lobby-card-footer" onSubmit={handleJoin}>
              <div className="field">
                <label htmlFor="join-room-code">Código de convite</label>
                <input
                  id="join-room-code"
                  name="room-code"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{5}"
                  maxLength={5}
                  className="input input-code"
                  placeholder="00000"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  autoComplete="off"
                  enterKeyHint="done"
                  required
                />
              </div>

              {joinError && (
                <div className="form-error" role="alert">
                  <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{joinError}</span>
                </div>
              )}

              <button type="submit" className="btn btn-secondary" disabled={joining}>
                {joining ? 'Entrando...' : 'Entrar na sala'}
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
