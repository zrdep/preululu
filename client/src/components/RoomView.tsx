import { useState, type MutableRefObject } from 'react';
import { Check, Copy, Link2, LogOut, X } from 'lucide-react';
import { buildInviteUrl, type ChatMessage, type Room, type User } from '../lib/api';
import { AvatarStack } from './AvatarStack';
import { MobileJoystick } from './MobileJoystick';
import { RoomChat } from './RoomChat';
import type { MoveVector } from './Scene3D';

interface RoomViewProps {
  room: Room;
  currentUser: User;
  members: User[];
  messages: ChatMessage[];
  justCreated: boolean;
  moveVectorRef: MutableRefObject<MoveVector>;
  onSendMessage: (text: string) => void;
  onLeaveRoom: () => void;
}

export function RoomView({
  room,
  currentUser,
  members,
  messages,
  justCreated,
  moveVectorRef,
  onSendMessage,
  onLeaveRoom,
}: RoomViewProps) {
  const [copied, setCopied] = useState(false);
  const [showCreatedBanner, setShowCreatedBanner] = useState(justCreated);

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
      {/* Topo: código da sala à esquerda; copiar convite + avatares à direita */}
      <div className="room-hud-top">
        <div className="hud-pill">
          <img src="/icone-pl.svg" alt="Preu Lulu" style={{ width: 26, height: 26 }} />
          <span className="room-code-label">Sala</span>
          <span className="room-code-badge" title="Código de 5 dígitos da sala">
            {room.code}
          </span>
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
            title="Copiar link de convite para entrar direto na sala"
          >
            {copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
            {copied ? 'Link copiado!' : 'Copiar convite'}
          </button>

          <div className="hud-divider" />

          <AvatarStack members={displayMembers} currentUserId={currentUser.id} />
        </div>
      </div>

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
          />
        </div>
      </div>
    </div>
  );
}
