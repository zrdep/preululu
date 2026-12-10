import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import type { ChatMessage, User } from '../lib/api';

interface RoomChatProps {
  messages: ChatMessage[];
  currentUser: User;
  onSendMessage: (text: string) => void;
  onTypingChange: (typing: boolean) => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function RoomChat({ messages, currentUser, onSendMessage, onTypingChange }: RoomChatProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [toastMsg, setToastMsg] = useState<ChatMessage | null>(null);

  const listEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seenCountRef = useRef(messages.length);
  const toastTimerRef = useRef<number | null>(null);
  const typingStopTimerRef = useRef<number | null>(null);
  const isTypingRef = useRef(false);
  const lastTypingPingRef = useRef(0);
  const openedByHotkeyRef = useRef(false);

  const stopTyping = useCallback(() => {
    if (typingStopTimerRef.current) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange(false);
    }
  }, [onTypingChange]);

  const notifyTypingActivity = useCallback(() => {
    const now = Date.now();
    if (!isTypingRef.current || now - lastTypingPingRef.current > 2400) {
      isTypingRef.current = true;
      lastTypingPingRef.current = now;
      onTypingChange(true);
    }
    if (typingStopTimerRef.current) {
      window.clearTimeout(typingStopTimerRef.current);
    }
    typingStopTimerRef.current = window.setTimeout(() => {
      isTypingRef.current = false;
      typingStopTimerRef.current = null;
      onTypingChange(false);
    }, 2600);
  }, [onTypingChange]);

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
      const shouldFocus =
        openedByHotkeyRef.current || !window.matchMedia('(pointer: coarse)').matches;
      window.setTimeout(() => {
        listEndRef.current?.scrollIntoView({ behavior: 'auto' });
        if (shouldFocus) {
          inputRef.current?.focus();
        }
      }, 30);
    } else {
      openedByHotkeyRef.current = false;
      stopTyping();
    }
  }, [open, stopTyping]);

  // Atalho no PC: Enter abre o chat e foca o campo; Escape fecha
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
        return;
      }

      if (
        e.key !== 'Enter' ||
        e.repeat ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        target &&
        (tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          tag === 'BUTTON' ||
          target.isContentEditable)
      ) {
        return;
      }

      e.preventDefault();
      if (!open) {
        openedByHotkeyRef.current = true;
        setOpen(true);
      } else {
        inputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      stopTyping();
    };
  }, [stopTyping]);

  const handleTextChange = (next: string) => {
    const clipped = next.slice(0, 200);
    setText(clipped);
    if (clipped.trim().length > 0) {
      notifyTypingActivity();
    } else {
      stopTyping();
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) {
      if (openedByHotkeyRef.current) {
        setOpen(false);
      }
      return;
    }
    stopTyping();
    onSendMessage(clean);
    setText('');
    if (openedByHotkeyRef.current) {
      setOpen(false);
    }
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
                ref={inputRef}
                type="text"
                className="input chat-input"
                placeholder="Escreva uma mensagem..."
                value={text}
                onChange={(e) => handleTextChange(e.target.value)}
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
