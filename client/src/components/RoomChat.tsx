import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import type { ChatMessage, User } from '../lib/api';

interface RoomChatProps {
  messages: ChatMessage[];
  currentUser: User;
  onSendMessage: (text: string) => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function RoomChat({ messages, currentUser, onSendMessage }: RoomChatProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [toastMsg, setToastMsg] = useState<ChatMessage | null>(null);

  const listEndRef = useRef<HTMLDivElement>(null);
  const seenCountRef = useRef(messages.length);
  const toastTimerRef = useRef<number | null>(null);

  // Detecta novas mensagens chegando
  useEffect(() => {
    if (messages.length <= seenCountRef.current) {
      seenCountRef.current = messages.length;
      return;
    }

    const latest = messages[messages.length - 1];
    const added = messages.length - seenCountRef.current;
    seenCountRef.current = messages.length;

    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    if (latest && latest.user.id !== currentUser.id) {
      setUnreadCount((prev) => prev + added);
      setToastMsg(latest);
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToastMsg(null);
      }, 4500);
    }
  }, [messages, open, currentUser.id]);

  useEffect(() => {
    if (open) {
      setUnreadCount(0);
      setToastMsg(null);
      window.setTimeout(() => {
        listEndRef.current?.scrollIntoView({ behavior: 'auto' });
      }, 30);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    onSendMessage(clean);
    setText('');
  };

  return (
    <div className="chat-anchor">
      {/* Notificação lateral quando o chat está fechado */}
      {!open && toastMsg && (
        <button
          type="button"
          className="chat-toast"
          onClick={() => setOpen(true)}
          aria-label={`Nova mensagem de ${toastMsg.user.username}`}
        >
          <div
            className="avatar-bubble chat-avatar-sm"
            style={{ backgroundColor: toastMsg.user.color }}
          >
            {toastMsg.user.initial}
          </div>
          <div className="chat-toast-body">
            <span className="chat-toast-author">{toastMsg.user.username}</span>
            <span className="chat-toast-preview">{toastMsg.text}</span>
          </div>
        </button>
      )}

      {/* Painel do chat aberto */}
      {open && (
        <section className="panel chat-panel" aria-label="Chat da sala">
          <header className="chat-header">
            <div className="chat-header-title">
              <MessageSquare size={16} aria-hidden="true" />
              <span>Chat</span>
            </div>
            <button
              type="button"
              className="btn-hud btn-hud-leave"
              onClick={() => setOpen(false)}
              aria-label="Fechar chat"
              style={{ padding: 6 }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </header>

          <div className="chat-messages">
            {messages.length === 0 ? (
              <div className="chat-empty">Nenhuma mensagem ainda.</div>
            ) : (
              messages.map((msg) => {
                const isMe = msg.user.id === currentUser.id;
                return (
                  <div
                    key={msg.id}
                    className={`chat-msg ${isMe ? 'me' : 'other'}`}
                  >
                    {!isMe && (
                      <div
                        className="avatar-bubble chat-avatar-sm"
                        style={{ backgroundColor: msg.user.color }}
                        title={msg.user.username}
                      >
                        {msg.user.initial}
                      </div>
                    )}
                    <div className="chat-bubble-wrap">
                      <div className="chat-meta">
                        <span>{isMe ? 'Você' : msg.user.username}</span>
                        <span>{formatTime(msg.createdAt)}</span>
                      </div>
                      <div className="chat-bubble">{msg.text}</div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={listEndRef} />
          </div>

          <form className="chat-form" onSubmit={handleSubmit}>
            <div className="chat-input-wrap">
              <input
                type="text"
                className="input chat-input"
                placeholder="Escreva uma mensagem..."
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, 200))}
                maxLength={200}
                autoComplete="off"
                aria-label="Mensagem do chat"
              />
              {text.length >= 140 && (
                <span className="chat-char-count">{text.length}/200</span>
              )}
            </div>
            <button
              type="submit"
              className="btn btn-primary chat-send"
              disabled={!text.trim()}
              aria-label="Enviar mensagem"
            >
              <Send size={15} aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      {/* Botão abrir/fechar chat */}
      <button
        type="button"
        className={`chat-toggle-btn ${open ? 'open' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Fechar chat' : 'Abrir chat'}
      >
        {open ? <X size={20} aria-hidden="true" /> : <MessageSquare size={20} aria-hidden="true" />}
        <span>Chat</span>
        {!open && unreadCount > 0 && (
          <span className="chat-badge" aria-label={`${unreadCount} novas mensagens`}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    </div>
  );
}
