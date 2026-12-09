import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, DoorOpen, FolderOpen, LogOut, Plus, Trash2 } from 'lucide-react';
import {
  createRoomApi,
  deleteSavedRoom,
  fetchMySavedRooms,
  joinRoomApi,
  type Room,
  type SavedRoomSummary,
  type User,
} from '../lib/api';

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

  const [savedRooms, setSavedRooms] = useState<SavedRoomSummary[]>([]);
  const [openingCode, setOpeningCode] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMySavedRooms()
      .then(({ rooms }) => {
        if (!cancelled) setSavedRooms(rooms);
      })
      .catch(() => {
        // Silencioso se ainda não houver salas
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

  const handleResumeRoom = async (code: string) => {
    setOpeningCode(code);
    try {
      const { room } = await joinRoomApi({ code });
      onEnterRoom(room, false);
    } catch {
      setOpeningCode(null);
    }
  };

  const handleDeleteRoom = async (code: string) => {
    try {
      await deleteSavedRoom(code);
      setSavedRooms((prev) => prev.filter((r) => r.code !== code));
    } catch {
      // ignora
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

        {/* Salas salvas do líder */}
        {savedRooms.length > 0 && (
          <section className="panel saved-rooms-panel" aria-labelledby="saved-rooms-title">
            <div className="saved-rooms-head">
              <FolderOpen size={18} aria-hidden="true" />
              <h3 id="saved-rooms-title">Suas salas salvas</h3>
            </div>

            <div className="saved-rooms-list">
              {savedRooms.map((item) => (
                <div key={item.code} className="saved-room-row">
                  <div className="saved-room-left">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={`Sala ${item.code}`} className="saved-room-thumb" />
                    ) : (
                      <div className="saved-room-thumb placeholder">PL</div>
                    )}
                    <div className="saved-room-info">
                      <span className="saved-room-code">Sala {item.code}</span>
                      <span className="saved-room-meta">
                        {item.cols && item.rows
                          ? `${item.cols * item.rows} peças · ${item.progress}% montado`
                          : 'Sem imagem ainda'}
                      </span>
                    </div>
                  </div>

                  <div className="saved-room-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '8px 14px', fontSize: '0.88rem' }}
                      disabled={openingCode === item.code}
                      onClick={() => handleResumeRoom(item.code)}
                    >
                      {openingCode === item.code ? 'Abrindo...' : 'Continuar'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '8px 10px' }}
                      onClick={() => handleDeleteRoom(item.code)}
                      title="Excluir sala salva"
                      aria-label={`Excluir sala ${item.code}`}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
