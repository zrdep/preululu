import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, FolderOpen, Hash, LogOut, Paintbrush, Plus, Trash2 } from 'lucide-react';
import {
  createRoomApi,
  deleteSavedRoom,
  fetchMySavedRooms,
  joinRoomApi,
  type Room,
  type SavedRoomSummary,
  type User,
} from '../lib/api';
import { OrbCustomizerModal } from './OrbCustomizerModal';
import { BrandLogo } from './BrandLogo';
import { PIECE_PATH } from './PuzzlePieceShape';

interface LobbyViewProps {
  user: User;
  prefillCode?: string | null;
  onEnterRoom: (room: Room, justCreated: boolean) => void;
  onUserUpdated: (user: User) => void;
  onLogout: () => void;
}

/**
 * Ilustração do card "Criar sala": 4 peças idênticas que se encaixam;
 * a do canto fica solta e encaixa no lugar quando o card recebe hover/foco.
 */
const TILE_SLOTS = [
  { x: 0, y: 0, c: 'var(--pl-tone-1)' },
  { x: 0, y: 60, c: 'var(--pl-tone-2)' },
  { x: 60, y: 60, c: 'var(--pl-tone-3)' },
];

function PuzzleSnapArt() {
  return (
    <svg className="snap-art" viewBox="12 2 150 146" aria-hidden="true">
      <path d={PIECE_PATH} transform="translate(60 0)" className="snap-art-slot" />
      {TILE_SLOTS.map((p) => (
        <path
          key={`${p.x}-${p.y}`}
          d={PIECE_PATH}
          transform={`translate(${p.x} ${p.y})`}
          fill={p.c}
          className="snap-art-piece"
        />
      ))}
      <g transform="translate(60 0)">
        <path d={PIECE_PATH} fill="var(--pl-tone-4)" className="snap-art-piece snap-art-loose" />
      </g>
    </svg>
  );
}

/** Ilustração do card "Entrar": bolinhas da turma esperando + uma vaga pra você. */
function FriendsArt({ color, initial }: { color: string; initial: string }) {
  return (
    <div className="friends-art" aria-hidden="true">
      <span className="friends-orb" style={{ background: 'var(--pl-tone-1)' }} />
      <span className="friends-orb" style={{ background: 'var(--pl-tone-2)' }} />
      <span className="friends-orb" style={{ background: 'var(--pl-tone-3)' }} />
      <span className="friends-orb friends-orb-you" style={{ ['--you' as string]: color }}>
        {initial}
      </span>
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'Bom dia';
  if (h >= 12 && h < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function LobbyView({ user, prefillCode, onEnterRoom, onUserUpdated, onLogout }: LobbyViewProps) {
  const [roomName, setRoomName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [joinCode, setJoinCode] = useState(prefillCode ?? '');
  const [codeFocused, setCodeFocused] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const [savedRooms, setSavedRooms] = useState<SavedRoomSummary[]>([]);
  const [openingCode, setOpeningCode] = useState<string | null>(null);
  const [showOrbEditor, setShowOrbEditor] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchMySavedRooms()
      .then(({ rooms }) => {
        if (!cancelled) setSavedRooms(rooms);
      })
      .catch(() => {
        // Silencioso
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const { room } = await createRoomApi(roomName);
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

  const digits = Array.from({ length: 5 }, (_, i) => joinCode[i] ?? '');

  return (
    <main className="center-stage studio-stage">
      <div className="lobby-shell ui-interactive">
        <header className="panel studio-card lobby-topbar">
          <div className="card-top-sheen" aria-hidden="true" />
          <div className="lobby-brand">
            <BrandLogo />
          </div>

          <div className="user-chip">
            <button
              type="button"
              className="user-customize-btn"
              onClick={() => setShowOrbEditor(true)}
              title="Personalizar sua bolinha 3D"
            >
              <div
                className="avatar-bubble online"
                style={{ backgroundColor: user.color }}
              >
                {user.initial}
              </div>
              <span className="user-chip-name">{user.username}</span>
              <span className="user-customize-pill">
                <Paintbrush size={13} aria-hidden="true" />
                Customizar
              </span>
            </button>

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

        <div className="lobby-hello">
          <h1>
            {greeting()}, {user.username}.
          </h1>
          <p>Comece uma mesa nova ou entre na de alguém.</p>
        </div>

        <div className="lobby-grid">
          {/* Card Criar Sala — nome da sala + emblema minimalista */}
          <section className="panel studio-card lobby-card lobby-card-create" aria-labelledby="create-room-title">
            <div className="card-top-sheen" aria-hidden="true" />

            <div className="lobby-card-top">
              <div className="lobby-card-title-row">
                <div className="lobby-icon-badge">
                  <Plus size={20} aria-hidden="true" />
                </div>
                <h2 id="create-room-title">Criar sala</h2>
              </div>

              <p>Dê um nome à mesa. A imagem e o tamanho do quebra-cabeça vocês combinam lá dentro.</p>

              <div className="lobby-art-stage">
                <PuzzleSnapArt />
              </div>
            </div>

            <form className="form-stack lobby-card-footer" onSubmit={handleCreate}>
              <div className="field">
                <label htmlFor="create-room-name">Nome da sala</label>
                <input
                  id="create-room-name"
                  name="room-name"
                  type="text"
                  className="input"
                  placeholder="Ex.: Mesa da noite"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  maxLength={32}
                  autoComplete="off"
                  enterKeyHint="done"
                />
              </div>

              {createError && (
                <div className="form-error" role="alert">
                  <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{createError}</span>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary btn-elevated"
                disabled={creating}
                style={{ width: '100%' }}
              >
                <span>{creating ? 'Criando...' : 'Criar sala'}</span>
                {!creating && <ArrowRight size={17} aria-hidden="true" />}
              </button>
            </form>
          </section>

          {/* Card Entrar em Sala — 5 caixinhas táteis de código */}
          <section className="panel studio-card lobby-card lobby-card-join" aria-labelledby="join-room-title">
            <div className="card-top-sheen" aria-hidden="true" />

            <div className="lobby-card-top">
              <div className="lobby-card-title-row">
                <div className="lobby-icon-badge">
                  <Hash size={19} aria-hidden="true" />
                </div>
                <h2 id="join-room-title">Entrar em uma sala</h2>
              </div>

              <p>Digite o código de 5 dígitos que quem criou a sala te mandou.</p>

              <div className="lobby-art-stage">
                <FriendsArt color={user.color} initial={user.initial} />
              </div>
            </div>

            <form className="form-stack lobby-card-footer" onSubmit={handleJoin}>
              <div className="field">
                <label htmlFor="join-room-code">Código de convite</label>
                <div className={`code-slots-wrap ${codeFocused ? 'focused' : ''}`}>
                  <input
                    id="join-room-code"
                    name="room-code"
                    type="text"
                    inputMode="numeric"
                    pattern="\d{5}"
                    maxLength={5}
                    className="code-slots-input"
                    value={joinCode}
                    onFocus={() => setCodeFocused(true)}
                    onBlur={() => setCodeFocused(false)}
                    onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                    autoComplete="off"
                    enterKeyHint="done"
                    required
                  />
                  <div className="code-slots-grid" aria-hidden="true">
                    {digits.map((d, i) => {
                      const isActive =
                        codeFocused &&
                        (i === joinCode.length || (joinCode.length === 5 && i === 4));
                      return (
                        <div
                          key={i}
                          className={`code-slot ${d ? 'filled' : ''} ${isActive ? 'active' : ''}`}
                        >
                          {d}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {joinError && (
                <div className="form-error" role="alert">
                  <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{joinError}</span>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-secondary"
                disabled={joining || joinCode.length < 5}
              >
                {joining ? 'Entrando...' : 'Entrar na sala'}
              </button>
            </form>
          </section>
        </div>

        {/* Salas salvas do líder */}
        {savedRooms.length > 0 && (
          <section className="panel studio-card saved-rooms-panel" aria-labelledby="saved-rooms-title">
            <div className="card-top-sheen" aria-hidden="true" />
            <div className="saved-rooms-head">
              <FolderOpen size={17} aria-hidden="true" />
              <h3 id="saved-rooms-title">Salas salvas</h3>
            </div>

            <div className="saved-rooms-grid">
              {savedRooms.map((item) => (
                <div key={item.code} className="saved-room-row">
                  <div className="saved-room-left">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={`Sala ${item.code}`} className="saved-room-thumb" />
                    ) : (
                      <div className="saved-room-thumb placeholder">PL</div>
                    )}
                    <div className="saved-room-info">
                      <span className="saved-room-code">
                        {item.name ? item.name : `Sala ${item.code}`}
                      </span>
                      {item.cols && item.rows ? (
                        <div className="saved-room-progress-wrap">
                          <div className="saved-room-bar">
                            <div
                              className="saved-room-bar-fill"
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                          <span className="saved-room-meta">
                            {item.name ? `#${item.code} · ` : ''}
                            {item.progress}%
                          </span>
                        </div>
                      ) : (
                        <span className="saved-room-meta">
                          {item.name ? `#${item.code} · ` : ''}Vazia
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="saved-room-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '7px 12px', fontSize: '0.84rem' }}
                      disabled={openingCode === item.code}
                      onClick={() => handleResumeRoom(item.code)}
                    >
                      {openingCode === item.code ? '...' : 'Abrir'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '7px 9px' }}
                      onClick={() => handleDeleteRoom(item.code)}
                      title="Excluir sala salva"
                      aria-label={`Excluir sala ${item.code}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {showOrbEditor && (
        <OrbCustomizerModal
          user={user}
          onUpdated={onUserUpdated}
          onClose={() => setShowOrbEditor(false)}
        />
      )}
    </main>
  );
}
