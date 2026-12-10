import { useEffect, useState, type MutableRefObject } from 'react';
import { Camera, Check, Clock, Copy, Eye, EyeOff, Link2, LogOut, Trophy, X } from 'lucide-react';
import {
  buildInviteUrl,
  type ChatMessage,
  type PublicPuzzle,
  type PuzzleProposal,
  type Room,
  type User,
} from '../lib/api';
import { AvatarStack } from './AvatarStack';
import { MobileJoystick } from './MobileJoystick';
import { PolaroidModal } from './PolaroidModal';
import { PuzzleSetupOverlay } from './PuzzleSetupOverlay';
import { RoomChat } from './RoomChat';
import type { MoveVector } from './Scene3D';

interface RoomViewProps {
  room: Room;
  currentUser: User;
  members: User[];
  messages: ChatMessage[];
  puzzle: PublicPuzzle | null;
  proposal: PuzzleProposal | null;
  statusNotice: string | null;
  justCreated: boolean;
  moveVectorRef: MutableRefObject<MoveVector>;
  onProposePuzzle: (payload: {
    imageUrl: string;
    imageWidth: number;
    imageHeight: number;
    cols: number;
    rows: number;
  }) => void;
  onVoteProposal: (proposalId: string, approve: boolean) => void;
  onSendMessage: (text: string) => void;
  onTypingChange: (typing: boolean) => void;
  onLeaveRoom: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function RoomView({
  room,
  currentUser,
  members,
  messages,
  puzzle,
  proposal,
  statusNotice,
  justCreated,
  moveVectorRef,
  onProposePuzzle,
  onVoteProposal,
  onSendMessage,
  onTypingChange,
  onLeaveRoom,
}: RoomViewProps) {
  const [copied, setCopied] = useState(false);
  const [showCreatedBanner, setShowCreatedBanner] = useState(justCreated);
  const [showPreview, setShowPreview] = useState(false);
  const [showPolaroid, setShowPolaroid] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!puzzle || puzzle.completedAt) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [puzzle?.startedAt, puzzle?.completedAt]);

  const elapsedMs = puzzle
    ? (puzzle.completedAt ?? nowTick) - puzzle.startedAt
    : 0;
  const isCompleted = Boolean(puzzle && (puzzle.progress >= 100 || puzzle.completedAt));

  const inviteUrl = buildInviteUrl(room.code);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      const input = document.createElement('input');
      input.value = inviteUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }
    setCopied(true);
    setShowCreatedBanner(false);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const displayMembers = members.length > 0 ? members : [currentUser];

  return (
    <div className="room-hud" role="region" aria-label={`Sala ${room.code}`}>
      {/* Topo: código da sala à esquerda; copiar convite + avatares à direita; botão de imagem no centro/abaixo */}
      <div className="room-hud-header">
        <div className="room-hud-top">
          <div className="hud-pill">
            <img src="/icone-pl.svg" alt="PreuLulu" style={{ width: 26, height: 26 }} />
            <span className="room-code-label">{room.name ? room.name : 'Sala'}</span>
            <span className="room-code-badge" title="Código de convite da sala">
              {room.code}
            </span>
            {puzzle && (
              <>
                <div className="hud-divider" />
                <span className="room-code-label">
                  {puzzle.pieces.filter((p) => p.locked).length}/{puzzle.pieceCount} · {puzzle.progress}%
                </span>
                {puzzle.progress < 100 && (
                  <>
                    <div className="hud-divider" />
                    <button
                      type="button"
                      className={`btn-hud btn-hud-invite ${showPreview ? 'preview-active' : ''}`}
                      onClick={() => setShowPreview((prev) => !prev)}
                      aria-pressed={showPreview}
                      title={showPreview ? 'Ocultar prévia da imagem' : 'Mostrar prévia da imagem'}
                    >
                      {showPreview ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                      Prévia
                    </button>
                  </>
                )}
              </>
            )}
            <div className="hud-divider" />
            <button
              type="button"
              className="btn-hud btn-hud-leave"
              onClick={onLeaveRoom}
              title="Voltar ao lobby"
            >
              <LogOut size={16} aria-hidden="true" />
              Sair
            </button>
          </div>

          <div className="hud-right-group">
            <button
              type="button"
              className={`btn-hud btn-hud-invite ${copied ? 'copied' : ''}`}
              onClick={handleCopyInvite}
              title="Copiar link de convite"
            >
              {copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
              {copied ? 'Link copiado!' : 'Copiar convite'}
            </button>

            <div className="hud-divider" />

            <AvatarStack members={displayMembers} currentUserId={currentUser.id} />
          </div>
        </div>

        {/* Centro do topo: timer (ativo ou final) + botão de escolher/nova imagem */}
        <div className="top-center-dock">
          {puzzle && (
            <div
              className={`hud-pill timer-pill ${isCompleted ? 'completed' : ''}`}
              aria-label={isCompleted ? 'Tempo final do quebra-cabeça' : 'Tempo decorrido'}
            >
              {isCompleted ? (
                <Trophy size={15} aria-hidden="true" />
              ) : (
                <Clock size={15} aria-hidden="true" />
              )}
              <span className="timer-value">{formatDuration(elapsedMs)}</span>
            </div>
          )}

          {puzzle && isCompleted && (
            <button
              type="button"
              className="hud-pill polaroid-trigger-btn"
              onClick={() => setShowPolaroid(true)}
              title="Gerar e baixar foto lembrança (Polaroid)"
            >
              <Camera size={15} aria-hidden="true" />
              <span>Foto lembrança</span>
            </button>
          )}

          <PuzzleSetupOverlay
            roomCode={room.code}
            isHost={currentUser.id === room.creatorId}
            currentUser={currentUser}
            members={displayMembers}
            puzzle={puzzle}
            proposal={proposal}
            onProposePuzzle={onProposePuzzle}
            onVoteProposal={onVoteProposal}
          />
        </div>
      </div>

      {/* Card flutuante de prévia da imagem (quando ativado no botão Prévia) */}
      {puzzle && showPreview && puzzle.progress < 100 && (
        <aside className="panel preview-float-card ui-interactive" aria-label="Prévia da imagem">
          <div className="preview-float-head">
            <span>Prévia da imagem</span>
            <button
              type="button"
              className="btn-hud btn-hud-leave"
              onClick={() => setShowPreview(false)}
              aria-label="Fechar prévia"
              style={{ padding: 4 }}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <img src={puzzle.imageUrl} alt="Prévia da imagem do quebra-cabeça" className="preview-float-img" />
        </aside>
      )}

      {statusNotice && (
        <div className="status-notice" role="status">
          {statusNotice}
        </div>
      )}

      {/* Rodapé: analógico no celular à esquerda + chat retrátil e notificação à direita */}
      <div className="room-hud-bottom">
        <div className="hud-bottom-left">
          <MobileJoystick moveVectorRef={moveVectorRef} />
        </div>

        <div className="hud-bottom-right">
          {showCreatedBanner && (
            <div className="created-toast" role="status">
              <div className="created-toast-text">
                Sala <strong>{room.code}</strong> criada!
              </div>
              <button
                type="button"
                className="btn-hud btn-hud-invite"
                onClick={handleCopyInvite}
                style={{ flexShrink: 0 }}
              >
                <Copy size={14} aria-hidden="true" />
                Copiar link
              </button>
              <button
                type="button"
                className="btn-hud btn-hud-leave"
                onClick={() => setShowCreatedBanner(false)}
                aria-label="Fechar aviso"
                style={{ padding: 6 }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          )}

          <RoomChat
            messages={messages}
            currentUser={currentUser}
            onSendMessage={onSendMessage}
            onTypingChange={onTypingChange}
          />
        </div>
      </div>

      {puzzle && isCompleted && showPolaroid && (
        <PolaroidModal
          room={room}
          puzzle={puzzle}
          members={displayMembers}
          elapsedLabel={formatDuration(elapsedMs)}
          onClose={() => setShowPolaroid(false)}
        />
      )}
    </div>
  );
}
