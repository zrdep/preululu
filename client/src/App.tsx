import { useEffect, useRef, useState } from 'react';
import {
  fetchMe,
  getStoredToken,
  joinRoomApi,
  setStoredToken,
  type ChatMessage,
  type Room,
  type User,
} from './lib/api';
import { connectSocket, disconnectSocket, getSocket } from './lib/socket';
import { Scene3D, type MoveVector } from './components/Scene3D';
import { AuthView } from './components/AuthView';
import { LobbyView } from './components/LobbyView';
import { RoomView } from './components/RoomView';

function parseInviteFromLocation(): string | null {
  const match = window.location.pathname.match(/^\/sala\/(\d{5})\/?$/);
  return match ? match[1] : null;
}

export function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [justCreated, setJustCreated] = useState(false);
  const [members, setMembers] = useState<User[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingInvite, setPendingInvite] = useState<string | null>(() =>
    parseInviteFromLocation()
  );

  const activeRoomRef = useRef<Room | null>(null);
  activeRoomRef.current = activeRoom;

  const moveVectorRef = useRef<MoveVector>({ x: 0, y: 0 });

  // Restaura sessão salva ao abrir o site
  useEffect(() => {
    const saved = getStoredToken();
    if (!saved) {
      setBooting(false);
      return;
    }
    fetchMe()
      .then(({ user: me }) => {
        setUser(me);
        setToken(saved);
      })
      .catch(() => {
        setStoredToken(null);
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        setBooting(false);
      });
  }, []);

  // Gerencia conexão Socket.IO enquanto autenticado
  useEffect(() => {
    if (!token || !user) {
      disconnectSocket();
      return;
    }

    const socket = connectSocket(token);

    const handleMembers = (payload: { code: string; members: User[] }) => {
      if (activeRoomRef.current?.code === payload.code) {
        setMembers(payload.members);
      }
    };

    const handleChatMessage = (payload: { code: string; message: ChatMessage }) => {
      if (activeRoomRef.current?.code === payload.code) {
        setMessages((prev) => [...prev, payload.message]);
      }
    };

    const handleConnect = () => {
      const currentRoom = activeRoomRef.current;
      if (currentRoom) {
        socket.emit(
          'room:join',
          { code: currentRoom.code, inviteToken: currentRoom.inviteToken },
          (res: { ok: boolean; members?: User[]; messages?: ChatMessage[] }) => {
            if (res?.ok) {
              if (res.members) setMembers(res.members);
              if (res.messages) setMessages(res.messages);
            }
          }
        );
      }
    };

    socket.on('room:members', handleMembers);
    socket.on('chat:message', handleChatMessage);
    socket.on('connect', handleConnect);

    return () => {
      socket.off('room:members', handleMembers);
      socket.off('chat:message', handleChatMessage);
      socket.off('connect', handleConnect);
      disconnectSocket();
    };
  }, [token, user]);

  // Se o usuário já estiver logado (ou acabou de logar) e chegou por um link de convite, entra direto
  useEffect(() => {
    if (booting || !user || !pendingInvite || activeRoom) return;

    let cancelled = false;
    joinRoomApi({ code: pendingInvite })
      .then(({ room }) => {
        if (cancelled) return;
        setPendingInvite(null);
        enterRoom(room, false);
      })
      .catch(() => {
        if (cancelled) return;
        setPendingInvite(null);
      });

    return () => {
      cancelled = true;
    };
  }, [booting, user, pendingInvite, activeRoom]);

  const enterRoom = (room: Room, created: boolean) => {
    setActiveRoom(room);
    setJustCreated(created);
    setMembers(user ? [user] : []);
    setMessages([]);
    window.history.replaceState(null, '', `/sala/${room.code}`);

    const socket = getSocket();
    if (socket?.connected) {
      socket.emit(
        'room:join',
        { code: room.code, inviteToken: room.inviteToken },
        (res: { ok: boolean; members?: User[]; messages?: ChatMessage[] }) => {
          if (res?.ok) {
            if (res.members) setMembers(res.members);
            if (res.messages) setMessages(res.messages);
          }
        }
      );
    }
  };

  const handleSendMessage = (text: string) => {
    const socket = getSocket();
    if (!socket?.connected) return;
    socket.emit('chat:send', { text });
  };

  const handleLeaveRoom = () => {
    const socket = getSocket();
    socket?.emit('room:leave');
    moveVectorRef.current = { x: 0, y: 0 };
    setActiveRoom(null);
    setJustCreated(false);
    setMembers([]);
    setMessages([]);
    setPendingInvite(null);
    window.history.replaceState(null, '', '/');
  };

  const handleAuthenticated = (newToken: string, authedUser: User) => {
    setStoredToken(newToken);
    setToken(newToken);
    setUser(authedUser);
  };

  const handleLogout = () => {
    const socket = getSocket();
    socket?.emit('room:leave');
    disconnectSocket();
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setActiveRoom(null);
    setMembers([]);
    setMessages([]);
    setPendingInvite(null);
    window.history.replaceState(null, '', '/');
  };

  const isInRoom = Boolean(user && activeRoom);

  return (
    <>
      {/* A mesa 3D só aparece dentro da sala — login e lobby ficam limpos */}
      {isInRoom && <Scene3D moveVectorRef={moveVectorRef} />}

      <div className="ui-layer">
        {booting ? null : !user ? (
          <AuthView
            inviteCode={pendingInvite}
            onAuthenticated={handleAuthenticated}
          />
        ) : activeRoom ? (
          <RoomView
            room={activeRoom}
            currentUser={user}
            members={members}
            messages={messages}
            justCreated={justCreated}
            moveVectorRef={moveVectorRef}
            onSendMessage={handleSendMessage}
            onLeaveRoom={handleLeaveRoom}
          />
        ) : (
          <LobbyView
            user={user}
            prefillCode={pendingInvite}
            onEnterRoom={enterRoom}
            onLogout={handleLogout}
          />
        )}
      </div>
    </>
  );
}

export default App;
