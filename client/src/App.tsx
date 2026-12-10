import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchMe,
  getStoredToken,
  joinRoomApi,
  setStoredToken,
  type ChatMessage,
  type PlayerPosition,
  type PublicPuzzle,
  type PuzzlePieceState,
  type PuzzleProposal,
  type Room,
  type User,
} from './lib/api';
import { connectSocket, disconnectSocket, getSocket } from './lib/socket';
import { playCompleteSound, playSnapSound } from './lib/sound';
import {
  Scene3D,
  type BoopEvent,
  type MoveVector,
  type SpeechBubbleState,
} from './components/Scene3D';
import { StudioBackdrop } from './components/StudioBackdrop';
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
  const [puzzle, setPuzzle] = useState<PublicPuzzle | null>(null);
  const [proposal, setProposal] = useState<PuzzleProposal | null>(null);
  const [pieceHolds, setPieceHolds] = useState<Record<number, string>>({});
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [playerPositions, setPlayerPositions] = useState<Record<string, PlayerPosition>>({});
  const [speechBubbles, setSpeechBubbles] = useState<Record<string, SpeechBubbleState>>({});
  const [typingUsers, setTypingUsers] = useState<Record<string, boolean>>({});
  const [incomingBoop, setIncomingBoop] = useState<BoopEvent | null>(null);
  const [pendingInvite, setPendingInvite] = useState<string | null>(() =>
    parseInviteFromLocation()
  );

  const activeRoomRef = useRef<Room | null>(null);
  activeRoomRef.current = activeRoom;

  const moveVectorRef = useRef<MoveVector>({ x: 0, y: 0 });
  const speechTimersRef = useRef<Map<string, number>>(new Map());
  const typingTimersRef = useRef<Map<string, number>>(new Map());
  const noticeTimerRef = useRef<number | null>(null);

  const flashNotice = useCallback((text: string) => {
    setStatusNotice(text);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setStatusNotice(null), 4000);
  }, []);

  const showSpeechBubble = useCallback((userId: string, msgId: string, text: string) => {
    setSpeechBubbles((prev) => ({
      ...prev,
      [userId]: { id: msgId, text },
    }));
    const existing = speechTimersRef.current.get(userId);
    if (existing) window.clearTimeout(existing);
    const timer = window.setTimeout(() => {
      setSpeechBubbles((prev) => {
        if (prev[userId]?.id !== msgId) return prev;
        const copy = { ...prev };
        delete copy[userId];
        return copy;
      });
      speechTimersRef.current.delete(userId);
    }, 10_000);
    speechTimersRef.current.set(userId, timer);
  }, []);

  const setUserTyping = useCallback((userId: string, typing: boolean) => {
    const existing = typingTimersRef.current.get(userId);
    if (existing) {
      window.clearTimeout(existing);
      typingTimersRef.current.delete(userId);
    }

    if (!typing) {
      setTypingUsers((prev) => {
        if (!prev[userId]) return prev;
        const copy = { ...prev };
        delete copy[userId];
        return copy;
      });
      return;
    }

    setTypingUsers((prev) => (prev[userId] ? prev : { ...prev, [userId]: true }));
    const timer = window.setTimeout(() => {
      setTypingUsers((prev) => {
        if (!prev[userId]) return prev;
        const copy = { ...prev };
        delete copy[userId];
        return copy;
      });
      typingTimersRef.current.delete(userId);
    }, 5000);
    typingTimersRef.current.set(userId, timer);
  }, []);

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
        setUserTyping(payload.message.user.id, false);
        showSpeechBubble(payload.message.user.id, payload.message.id, payload.message.text);
      }
    };

    const handleChatTyping = (payload: { code: string; userId: string; typing: boolean }) => {
      if (activeRoomRef.current?.code === payload.code) {
        setUserTyping(payload.userId, payload.typing);
      }
    };

    const handlePlayerBoop = (payload: {
      code: string;
      fromUserId: string;
      targetUserId: string;
      dirX: number;
      dirZ: number;
    }) => {
      if (activeRoomRef.current?.code === payload.code) {
        setIncomingBoop({
          id: Date.now() + Math.random(),
          fromUserId: payload.fromUserId,
          targetUserId: payload.targetUserId,
          dirX: payload.dirX,
          dirZ: payload.dirZ,
        });
      }
    };

    const handlePlayerMoved = (payload: { code: string; userId: string; x: number; z: number }) => {
      if (activeRoomRef.current?.code === payload.code) {
        setPlayerPositions((prev) => ({
          ...prev,
          [payload.userId]: { x: payload.x, z: payload.z },
        }));
      }
    };

    const handleProposal = (payload: { code: string; proposal: PuzzleProposal }) => {
      if (activeRoomRef.current?.code === payload.code) {
        setProposal(payload.proposal);
      }
    };

    const handleApproved = (payload: { code: string; puzzle: PublicPuzzle }) => {
      if (activeRoomRef.current?.code === payload.code) {
        setProposal(null);
        setPuzzle(payload.puzzle);
        setPieceHolds({});
        flashNotice(`Imagem aprovada (${payload.puzzle.pieceCount} peças) e sala salva.`);
      }
    };

    const handlePieceHeld = (payload: { code: string; pieceIds: number[]; userId: string }) => {
      if (activeRoomRef.current?.code !== payload.code) return;
      setPieceHolds((prev) => {
        const next = { ...prev };
        for (const pid of payload.pieceIds) {
          next[pid] = payload.userId;
        }
        return next;
      });
    };

    const handlePieceReleased = (payload: { code: string; pieceId: number }) => {
      if (activeRoomRef.current?.code !== payload.code) return;
      setPieceHolds((prev) => {
        const copy = { ...prev };
        delete copy[payload.pieceId];
        return copy;
      });
    };

    const handlePieceMoved = (payload: {
      code: string;
      updates: Array<{ id: number; x: number; z: number }>;
      userId: string;
    }) => {
      if (activeRoomRef.current?.code !== payload.code) return;
      const map = new Map(payload.updates.map((u) => [u.id, u]));
      setPuzzle((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pieces: prev.pieces.map((p) => {
            const u = map.get(p.id);
            return u ? { ...p, x: u.x, z: u.z } : p;
          }),
        };
      });
    };

    const handlePieceDropped = (payload: {
      code: string;
      pieces: PuzzlePieceState[];
      releasedIds: number[];
      snapped: boolean;
      progress: number;
      completed: boolean;
      completedAt: number | null;
      userId: string;
    }) => {
      if (activeRoomRef.current?.code !== payload.code) return;
      setPieceHolds((prev) => {
        const copy = { ...prev };
        for (const pid of payload.releasedIds) {
          delete copy[pid];
        }
        return copy;
      });
      const updatedMap = new Map(payload.pieces.map((p) => [p.id, p]));
      setPuzzle((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          progress: payload.progress,
          completedAt: payload.completedAt ?? prev.completedAt,
          pieces: prev.pieces.map((p) => updatedMap.get(p.id) ?? p),
        };
      });
      if (payload.completed) {
        playCompleteSound();
        flashNotice('Quebra-cabeça completo! 100% montado.');
      } else if (payload.snapped) {
        playSnapSound();
      }
    };

    const handleRejected = (payload: { code: string; by: User }) => {
      if (activeRoomRef.current?.code === payload.code) {
        setProposal(null);
        flashNotice(`${payload.by.username} recusou a imagem proposta.`);
      }
    };

    const handleRoomClosed = (payload: { code: string; reason?: string }) => {
      if (activeRoomRef.current?.code === payload.code) {
        moveVectorRef.current = { x: 0, y: 0 };
        setActiveRoom(null);
        setJustCreated(false);
        setMembers([]);
        setMessages([]);
        setPuzzle(null);
        setProposal(null);
        setPlayerPositions({});
        setSpeechBubbles({});
        setTypingUsers({});
        setPendingInvite(null);
        window.history.replaceState(null, '', '/');
        flashNotice(payload.reason || 'O líder saiu da sala.');
      }
    };

    const handleConnect = () => {
      const currentRoom = activeRoomRef.current;
      if (currentRoom) {
        socket.emit(
          'room:join',
          { code: currentRoom.code },
          (res: {
            ok: boolean;
            members?: User[];
            messages?: ChatMessage[];
            puzzle?: PublicPuzzle | null;
            proposal?: PuzzleProposal | null;
            positions?: Record<string, PlayerPosition>;
            holds?: Record<number, string>;
          }) => {
            if (res?.ok) {
              if (res.members) setMembers(res.members);
              if (res.messages) setMessages(res.messages);
              setPuzzle(res.puzzle ?? null);
              setProposal(res.proposal ?? null);
              if (res.positions) setPlayerPositions(res.positions);
              setPieceHolds(res.holds ?? {});
            }
          }
        );
      }
    };

    socket.on('room:members', handleMembers);
    socket.on('chat:message', handleChatMessage);
    socket.on('chat:typing', handleChatTyping);
    socket.on('player:boop', handlePlayerBoop);
    socket.on('player:moved', handlePlayerMoved);
    socket.on('puzzle:proposal', handleProposal);
    socket.on('puzzle:approved', handleApproved);
    socket.on('puzzle:rejected', handleRejected);
    socket.on('piece:held', handlePieceHeld);
    socket.on('piece:released', handlePieceReleased);
    socket.on('piece:moved', handlePieceMoved);
    socket.on('piece:dropped', handlePieceDropped);
    socket.on('room:closed', handleRoomClosed);
    socket.on('connect', handleConnect);

    return () => {
      socket.off('room:members', handleMembers);
      socket.off('chat:message', handleChatMessage);
      socket.off('chat:typing', handleChatTyping);
      socket.off('player:boop', handlePlayerBoop);
      socket.off('player:moved', handlePlayerMoved);
      socket.off('puzzle:proposal', handleProposal);
      socket.off('puzzle:approved', handleApproved);
      socket.off('puzzle:rejected', handleRejected);
      socket.off('piece:held', handlePieceHeld);
      socket.off('piece:released', handlePieceReleased);
      socket.off('piece:moved', handlePieceMoved);
      socket.off('piece:dropped', handlePieceDropped);
      socket.off('room:closed', handleRoomClosed);
      socket.off('connect', handleConnect);
      disconnectSocket();
    };
  }, [token, user, showSpeechBubble, setUserTyping, flashNotice]);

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
    setPuzzle(null);
    setProposal(null);
    setPieceHolds({});
    setPlayerPositions({});
    setSpeechBubbles({});
    setTypingUsers({});
    window.history.replaceState(null, '', `/sala/${room.code}`);

    const socket = getSocket();
    if (socket?.connected) {
      socket.emit(
        'room:join',
        { code: room.code },
        (res: {
          ok: boolean;
          members?: User[];
          messages?: ChatMessage[];
          puzzle?: PublicPuzzle | null;
          proposal?: PuzzleProposal | null;
          positions?: Record<string, PlayerPosition>;
        }) => {
          if (res?.ok) {
            if (res.members) setMembers(res.members);
            if (res.messages) setMessages(res.messages);
            setPuzzle(res.puzzle ?? null);
            setProposal(res.proposal ?? null);
            if (res.positions) setPlayerPositions(res.positions);
          }
        }
      );
    }
  };

  const handleSelfMove = useCallback(
    (pos: PlayerPosition) => {
      if (user) {
        setPlayerPositions((prev) => ({ ...prev, [user.id]: pos }));
      }
      const socket = getSocket();
      if (socket?.connected) {
        socket.emit('player:move', pos);
      }
    },
    [user]
  );

  const handleGrabPiece = useCallback(
    (pieceId: number) => {
      if (user) {
        setPuzzle((current) => {
          if (current) {
            const anchor = current.pieces.find((p) => p.id === pieceId);
            if (anchor) {
              const ids = current.pieces
                .filter((p) => p.groupId === anchor.groupId && !p.locked)
                .map((p) => p.id);
              setPieceHolds((prev) => {
                const next = { ...prev };
                for (const id of ids) next[id] = user.id;
                return next;
              });
            }
          }
          return current;
        });
      }
      const socket = getSocket();
      socket?.emit('piece:grab', { pieceId });
    },
    [user]
  );

  const handleMovePiece = useCallback((pieceId: number, x: number, z: number) => {
    const socket = getSocket();
    socket?.emit('piece:move', { pieceId, x, z });
  }, []);

  const handleDropPiece = useCallback((pieceId: number, x: number, z: number) => {
    setPuzzle((prev) => {
      if (!prev) return prev;
      const anchor = prev.pieces.find((p) => p.id === pieceId);
      if (!anchor) return prev;
      const dx = x - anchor.x;
      const dz = z - anchor.z;
      return {
        ...prev,
        pieces: prev.pieces.map((p) =>
          p.groupId === anchor.groupId && !p.locked
            ? { ...p, x: p.x + dx, z: p.z + dz }
            : p
        ),
      };
    });
    const socket = getSocket();
    socket?.emit('piece:drop', { pieceId, x, z });
  }, []);

  const handleProposePuzzle = (payload: {
    imageUrl: string;
    imageWidth: number;
    imageHeight: number;
    cols: number;
    rows: number;
  }) => {
    const socket = getSocket();
    if (!socket?.connected) return;
    socket.emit('puzzle:propose', payload);
  };

  const handleVoteProposal = (proposalId: string, approve: boolean) => {
    const socket = getSocket();
    if (!socket?.connected) return;
    socket.emit('puzzle:vote', { proposalId, approve });
  };

  const handleSendMessage = (text: string) => {
    const socket = getSocket();
    if (!socket?.connected) return;
    socket.emit('chat:send', { text });
  };

  const handleTypingChange = useCallback((typing: boolean) => {
    const socket = getSocket();
    if (!socket?.connected) return;
    socket.emit('chat:typing', { typing });
  }, []);

  const handleBoopPlayer = useCallback((targetUserId: string, dirX: number, dirZ: number) => {
    const socket = getSocket();
    if (!socket?.connected) return;
    socket.emit('player:boop', { targetUserId, dirX, dirZ });
  }, []);

  const handleLeaveRoom = () => {
    const socket = getSocket();
    socket?.emit('room:leave');
    moveVectorRef.current = { x: 0, y: 0 };
    setActiveRoom(null);
    setJustCreated(false);
    setMembers([]);
    setMessages([]);
    setPuzzle(null);
    setProposal(null);
    setPieceHolds({});
    setPlayerPositions({});
    setSpeechBubbles({});
    setTypingUsers({});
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
    setPuzzle(null);
    setProposal(null);
    setPieceHolds({});
    setPlayerPositions({});
    setSpeechBubbles({});
    setTypingUsers({});
    setPendingInvite(null);
    window.history.replaceState(null, '', '/');
  };

  const isInRoom = Boolean(user && activeRoom);

  return (
    <>
      {isInRoom && user ? (
        <Scene3D
          puzzle={puzzle}
          members={members.length > 0 ? members : [user]}
          currentUserId={user.id}
          holds={pieceHolds}
          playerPositions={playerPositions}
          speechBubbles={speechBubbles}
          typingUsers={typingUsers}
          moveVectorRef={moveVectorRef}
          onSelfMove={handleSelfMove}
          onGrabPiece={handleGrabPiece}
          onMovePiece={handleMovePiece}
          onDropPiece={handleDropPiece}
          incomingBoop={incomingBoop}
          onBoopPlayer={handleBoopPlayer}
        />
      ) : (
        <StudioBackdrop />
      )}

      <div className="ui-layer">
        {!isInRoom && statusNotice && (
          <div className="status-notice" role="status">
            {statusNotice}
          </div>
        )}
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
            puzzle={puzzle}
            proposal={proposal}
            statusNotice={statusNotice}
            justCreated={justCreated}
            moveVectorRef={moveVectorRef}
            onProposePuzzle={handleProposePuzzle}
            onVoteProposal={handleVoteProposal}
            onSendMessage={handleSendMessage}
            onTypingChange={handleTypingChange}
            onLeaveRoom={handleLeaveRoom}
          />
        ) : (
          <LobbyView
            user={user}
            prefillCode={pendingInvite}
            onEnterRoom={enterRoom}
            onUserUpdated={setUser}
            onLogout={handleLogout}
          />
        )}
      </div>
    </>
  );
}

export default App;
