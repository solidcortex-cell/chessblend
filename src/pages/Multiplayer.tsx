import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Bot,
  Check,
  Copy,
  Flag,
  Handshake,
  Link2,
  LoaderCircle,
  RefreshCw,
  Share2,
  Swords,
  Trophy,
  User,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { NavOptions, PageId } from '../nav';
import type { BlendConfig, Color } from '../types';
import { Board } from '../components/Board';
import { PieceIcon } from '../components/Pieces';
import { Avatar, Badge, Button, Card, CardHeader, Modal, Notice } from '../components/ui';
import { chooseBotMove } from '../lib/bot';
import { blendEntryCount, buildBlendData, summarizeBlendElo } from '../lib/blend';
import { loadBuilderConfig } from '../lib/blendStorage';
import { moveToUci, uciToMove } from '../lib/chess';
import { isNativeMobileApp } from '../lib/pwa';
import {
  MAX_MOVES,
  ROOM_ID_PATTERN,
  buildInviteLink,
  createRoomId,
  inviteBaseFrom,
  mergeMoveList,
  normalizeMoves,
  opposite,
  parseInviteHash,
  resultTitle,
  sideLabel,
  viewForMoves,
  type MatchMode,
  type OutgoingRoomMessage,
  type RoomMessage,
} from '../lib/multiplayer';
import { RoomRelay, createClientId, type RelayStatus } from '../lib/roomRelay';
import { buildMultiplayerHistoryGame } from '../lib/multiplayerHistory';

type Role = 'host' | 'guest';
type SetupTab = 'friend' | 'bot';
type PromotionPiece = 'q' | 'r' | 'b' | 'n';
type PendingLabel =
  | 'move'
  | 'bot'
  | 'resign'
  | 'draw-offer'
  | 'draw-accept'
  | 'draw-decline'
  | 'rematch'
  | 'rematch-state';

interface PendingSend {
  message: OutgoingRoomMessage;
  label: PendingLabel;
}

function unsentErrorText(pending: PendingSend, botName: string): { title: string; body: string } {
  switch (pending.label) {
    case 'bot':
      return {
        title: `The move from ${botName || 'the bot'} was not sent.`,
        body: 'The relay did not accept it, so your friend cannot see it yet.',
      };
    case 'resign':
      return {
        title: 'Your resignation was not sent.',
        body: 'The relay did not accept it, so your friend does not know the game ended yet.',
      };
    case 'draw-offer':
      return {
        title: 'Your draw offer was not sent.',
        body: 'The relay did not accept it, so your friend has not seen the offer.',
      };
    case 'draw-accept':
      return {
        title: 'Your draw answer was not sent.',
        body: 'The relay did not accept it, so your friend does not know you accepted the draw.',
      };
    case 'draw-decline':
      return {
        title: 'Your draw answer was not sent.',
        body: 'The relay did not accept it, so your friend does not know you declined the draw.',
      };
    case 'rematch':
      return {
        title: 'Your rematch request was not sent.',
        body: 'The relay did not accept it, so your friend does not know you are ready.',
      };
    case 'rematch-state':
      return {
        title: 'The rematch could not be sent.',
        body: 'The relay did not accept the new game. Your friend still sees the old game.',
      };
    default:
      return {
        title: 'Your move was not sent.',
        body: 'The relay did not accept it, so your friend cannot see it yet.',
      };
  }
}

interface StoredHostSession {
  roomId: string;
  sessionId: string;
  mode: MatchMode;
  hostSide: Color;
  moves: string[];
  resignedBy: Color | null;
  botName?: string;
  botConfig?: BlendConfig | null;
  gameNo?: number;
  drawAgreed?: boolean;
}

interface BotOption {
  id: string;
  name: string;
  config: BlendConfig;
}

const HOST_SESSION_KEY = 'chessblend.multiplayer.host';
const SIDE_NAMES: { value: 'w' | 'b' | 'random'; label: string }[] = [
  { value: 'w', label: 'White' },
  { value: 'b', label: 'Black' },
  { value: 'random', label: 'Random' },
];

function statusText(status: RelayStatus): string {
  if (status === 'online') return 'Connected';
  if (status === 'connecting') return 'Connecting…';
  if (status === 'reconnecting') return 'Reconnecting…';
  return 'Offline';
}

export function Multiplayer({ onNavigate }: { onNavigate: (page: PageId, opts?: NavOptions) => void }) {
  const { ready, accounts, bots, settings, recordHistoryGame, pushToast } = useApp();

  /* ------------------------------ room state ------------------------------ */
  const [role, setRole] = useState<Role | null>(null);
  const [mode, setMode] = useState<MatchMode>('friend');
  /** Friend match: the host's color. Bot match: the bot's color. */
  const [hostSide, setHostSide] = useState<Color>('w');
  const [botName, setBotName] = useState('');
  const [roomId, setRoomId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [moves, setMoves] = useState<string[]>([]);
  const [resignedBy, setResignedBy] = useState<Color | null>(null);
  const [status, setStatus] = useState<RelayStatus>('closed');
  const [guestJoined, setGuestJoined] = useState(false);
  const [hostSeen, setHostSeen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [botThinking, setBotThinking] = useState(false);
  const [botError, setBotError] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(null);
  const [resignOpen, setResignOpen] = useState(false);
  const [gameNo, setGameNo] = useState(1);
  const [drawAgreed, setDrawAgreed] = useState(false);
  const [myDrawOffer, setMyDrawOffer] = useState(false);
  const [theirDrawOffer, setTheirDrawOffer] = useState(false);
  const [drawNotice, setDrawNotice] = useState<string | null>(null);
  const [rematchSent, setRematchSent] = useState(false);
  const [opponentRematch, setOpponentRematch] = useState(false);
  const [unsentSend, setUnsentSend] = useState<PendingSend | null>(null);
  const [sendRetrying, setSendRetrying] = useState(false);

  /* ------------------------------ setup form ------------------------------ */
  const [tab, setTab] = useState<SetupTab>('friend');
  const [friendColor, setFriendColor] = useState<'w' | 'b' | 'random'>('w');
  const [botSideChoice, setBotSideChoice] = useState<Color>('b');
  const [botChoice, setBotChoice] = useState('');

  /* --------------------------------- refs --------------------------------- */
  const relayRef = useRef<RoomRelay | null>(null);
  const roleRef = useRef<Role | null>(null);
  const modeRef = useRef<MatchMode>('friend');
  const hostSideRef = useRef<Color>('w');
  const sessionIdRef = useRef('');
  const movesRef = useRef<string[]>([]);
  const resignedRef = useRef<Color | null>(null);
  const botNameRef = useRef('');
  const botConfigRef = useRef<BlendConfig | null>(null);
  const hostIdRef = useRef<string | null>(null);
  const roomIdRef = useRef('');
  const copiedTimerRef = useRef<number | null>(null);
  const botAbortRef = useRef<AbortController | null>(null);
  const savedGameRef = useRef('');
  const gameNoRef = useRef(1);
  const drawAgreedRef = useRef(false);
  const myDrawOfferRef = useRef(false);
  const theirDrawOfferRef = useRef(false);
  const rematchSentRef = useRef(false);
  const opponentRematchRef = useRef(false);
  const unsentSendRef = useRef<PendingSend | null>(null);
  const accountsRef = useRef(accounts);
  const settingsRef = useRef(settings);
  const mountedRef = useRef(true);
  accountsRef.current = accounts;
  settingsRef.current = settings;

  const view = useMemo(() => {
    try {
      return viewForMoves(moves, resignedBy, drawAgreed);
    } catch {
      return viewForMoves([], resignedBy, drawAgreed);
    }
  }, [moves, resignedBy, drawAgreed]);

  const myColor: Color | null =
    role === 'guest' ? opposite(hostSide) : role === 'host' && mode === 'friend' ? hostSide : null;
  const boardOrientation: Color = role === 'host' && mode === 'friend' ? hostSide : opposite(hostSide);
  const online = status === 'online';
  // A guest waits for the host's first state. A friend host waits for the guest.
  const live = role === 'host' ? guestJoined : hostSeen;
  const movableColor: Color | null =
    role !== null && !view.over && live && myColor !== null && view.turn === myColor ? myColor : null;
  const inviteLink = roomId ? buildInviteLink(inviteBaseFrom(window.location, isNativeMobileApp()), roomId) : '';

  /* ----------------------------- setup options ----------------------------- */
  const botOptions = useMemo<BotOption[]>(() => {
    const list: BotOption[] = [];
    const builder = loadBuilderConfig(accounts);
    if (blendEntryCount(builder) > 0) {
      list.push({ id: 'current', name: builder.name?.trim() || 'Your current blend', config: builder });
    }
    for (const bot of bots) list.push({ id: bot.id, name: bot.name, config: bot.config });
    return list;
  }, [accounts, bots]);
  const effectiveBotChoice = botOptions.some((option) => option.id === botChoice)
    ? botChoice
    : (botOptions[0]?.id ?? '');
  const chosenBot = botOptions.find((option) => option.id === effectiveBotChoice) ?? null;

  /* ------------------------------ room helpers ------------------------------ */
  const applyHostMoves = useCallback((next: string[]) => {
    movesRef.current = next;
    setMoves(next);
  }, []);

  const clearDrawOffers = useCallback(() => {
    myDrawOfferRef.current = false;
    theirDrawOfferRef.current = false;
    setMyDrawOffer(false);
    setTheirDrawOffer(false);
  }, []);

  const clearUnsentSend = useCallback(() => {
    unsentSendRef.current = null;
    setUnsentSend(null);
    setSendRetrying(false);
  }, []);

  // Send a room message. If the relays do not accept it, remember the message
  // and show an error with a Retry button until it is delivered.
  const sendReliably = useCallback(async (message: OutgoingRoomMessage, label: PendingLabel): Promise<boolean> => {
    const relay = relayRef.current;
    const ok = relay ? await relay.send(message) : false;
    const messageGameNo = 'gameNo' in message ? message.gameNo : undefined;
    if (ok) {
      const pending = unsentSendRef.current;
      if (
        pending &&
        pending.label === label &&
        (pending.message === message || JSON.stringify(pending.message) === JSON.stringify(message))
      ) {
        unsentSendRef.current = null;
        setUnsentSend(null);
      }
      return true;
    }
    // Do not keep a message for a game that is no longer on the board.
    if (messageGameNo !== undefined && messageGameNo !== gameNoRef.current) return false;
    if (label === 'move' || label === 'bot') {
      if (message.kind !== 'move') return false;
      const lastMove = message.moves[message.moves.length - 1] ?? '';
      const stillCurrent =
        movesRef.current.length === message.moves.length &&
        (movesRef.current[movesRef.current.length - 1] ?? '') === lastMove;
      if (!stillCurrent) return false;
    }
    unsentSendRef.current = { message, label };
    setUnsentSend({ message, label });
    return false;
  }, []);

  const publishHostState = useCallback(
    async (relay: RoomRelay, reliable = false) => {
      const message: OutgoingRoomMessage = {
        kind: 'state',
        session: sessionIdRef.current,
        mode: modeRef.current,
        hostSide: hostSideRef.current,
        ...(modeRef.current === 'bot' && botNameRef.current ? { botName: botNameRef.current } : {}),
        moves: movesRef.current,
        resignedBy: resignedRef.current,
        gameNo: gameNoRef.current,
        ...(drawAgreedRef.current ? { drawAgreed: true } : {}),
      };
      const sent = reliable ? await sendReliably(message, 'rematch-state') : await relay.send(message);
      // A full state also carries a move that failed to send earlier.
      const pending = unsentSendRef.current;
      if (sent && pending) {
        const pendingNo = 'gameNo' in pending.message ? pending.message.gameNo : undefined;
        if (pendingNo === gameNoRef.current) {
          if (pending.label === 'rematch-state' || pending.label === 'move' || pending.label === 'bot') {
            clearUnsentSend();
          }
        }
      }
      return sent;
    },
    [clearUnsentSend, sendReliably],
  );

  // The host starts a rematch when both players are ready. Colors swap sides.
  const startHostRematch = useCallback(
    async (relay: RoomRelay) => {
      const nextSide = opposite(hostSideRef.current);
      hostSideRef.current = nextSide;
      setHostSide(nextSide);
      const nextNo = gameNoRef.current + 1;
      gameNoRef.current = nextNo;
      setGameNo(nextNo);
      movesRef.current = [];
      setMoves([]);
      resignedRef.current = null;
      setResignedBy(null);
      drawAgreedRef.current = false;
      setDrawAgreed(false);
      clearDrawOffers();
      rematchSentRef.current = false;
      setRematchSent(false);
      opponentRematchRef.current = false;
      setOpponentRematch(false);
      setDrawNotice(null);
      setPendingPromotion(null);
      setResignOpen(false);
      botAbortRef.current?.abort();
      botAbortRef.current = null;
      setBotThinking(false);
      setBotError(null);
      clearUnsentSend();
      savedGameRef.current = '';
      await publishHostState(relay, true);
    },
    [clearDrawOffers, clearUnsentSend, publishHostState],
  );

  const handleHostMessage = useCallback(
    async (relay: RoomRelay, message: RoomMessage) => {
      if (message.kind === 'hello') {
        setGuestJoined(true);
        // An ack hello only confirms the guest is still here. It needs no answer.
        if (!message.ack) {
          clearDrawOffers();
          setDrawNotice(null);
          // Keep any rematch vote from the guest. A reconnect must not erase it.
          await publishHostState(relay);
        }
        return;
      }
      if (message.kind === 'move') {
        if (message.gameNo !== undefined && message.gameNo !== gameNoRef.current) return;
        setGuestJoined(true);
        const next = mergeMoveList(movesRef.current, message.moves);
        if (next) {
          applyHostMoves(next);
          clearDrawOffers();
          setDrawNotice(null);
        } else {
          // The guest is behind or out of sync. Send the host snapshot.
          await publishHostState(relay);
        }
        return;
      }
      if (message.kind === 'resign') {
        if (message.gameNo !== undefined && message.gameNo !== gameNoRef.current) return;
        if (viewForMoves(movesRef.current, resignedRef.current, drawAgreedRef.current).over) return;
        setGuestJoined(true);
        resignedRef.current = message.color;
        setResignedBy(message.color);
        clearDrawOffers();
        setDrawNotice(null);
        botAbortRef.current?.abort();
        botAbortRef.current = null;
        setBotThinking(false);
        return;
      }
      if (message.gameNo !== undefined && message.gameNo !== gameNoRef.current) return;
      // Draw offers are for friend matches only. Rematches work in both modes.
      if (message.kind === 'draw-offer' || message.kind === 'draw-decline' || message.kind === 'draw-accept') {
        if (modeRef.current !== 'friend') return;
      }
      if (message.kind === 'draw-offer') {
        if (viewForMoves(movesRef.current, resignedRef.current, drawAgreedRef.current).over) return;
        if (myDrawOfferRef.current) {
          // Both players offered a draw at the same time. The draw is agreed.
          drawAgreedRef.current = true;
          setDrawAgreed(true);
          clearDrawOffers();
          setDrawNotice(null);
          await relay.send({ kind: 'draw-accept', gameNo: gameNoRef.current });
          return;
        }
        theirDrawOfferRef.current = true;
        setTheirDrawOffer(true);
        setDrawNotice(null);
        return;
      }
      if (message.kind === 'draw-decline') {
        if (!myDrawOfferRef.current) return;
        clearDrawOffers();
        setDrawNotice('Your draw offer was declined.');
        return;
      }
      if (message.kind === 'draw-accept') {
        if (viewForMoves(movesRef.current, resignedRef.current, drawAgreedRef.current).over) return;
        drawAgreedRef.current = true;
        setDrawAgreed(true);
        clearDrawOffers();
        setDrawNotice(null);
        return;
      }
      if (message.kind === 'rematch') {
        if (!viewForMoves(movesRef.current, resignedRef.current, drawAgreedRef.current).over) return;
        opponentRematchRef.current = true;
        setOpponentRematch(true);
        if (rematchSentRef.current) await startHostRematch(relay);
      }
    },
    [applyHostMoves, clearDrawOffers, publishHostState, startHostRematch],
  );

  const handleGuestMessage = useCallback(
    (relay: RoomRelay, message: RoomMessage) => {
      // A state message can start a new game (rematch), so it is checked below.
      if (message.kind !== 'hello' && message.kind !== 'state' && message.gameNo !== undefined && message.gameNo !== gameNoRef.current) {
        return;
      }
      if (message.kind === 'state') {
        const movesOk = normalizeMoves(message.moves);
        if (!movesOk) return;
        if (hostIdRef.current && message.from !== hostIdRef.current && movesOk.length < movesRef.current.length) {
          return;
        }
        // Ignore a delayed state from an older game in the same room.
        if ((message.gameNo ?? 1) < gameNoRef.current) return;
        hostIdRef.current = message.from;
        if (modeRef.current !== message.mode) {
          modeRef.current = message.mode;
          setMode(message.mode);
        }
        if (hostSideRef.current !== message.hostSide) {
          hostSideRef.current = message.hostSide;
          setHostSide(message.hostSide);
        }
        if (sessionIdRef.current !== message.session) {
          sessionIdRef.current = message.session;
          setSessionId(message.session);
        }
        const nextBotName = message.botName ?? '';
        if (botNameRef.current !== nextBotName) {
          botNameRef.current = nextBotName;
          setBotName(nextBotName);
        }
        const nextGameNo = message.gameNo ?? 1;
        if (gameNoRef.current !== nextGameNo) {
          // A new game (rematch) starts with empty moves and swapped colors.
          gameNoRef.current = nextGameNo;
          setGameNo(nextGameNo);
          clearDrawOffers();
          rematchSentRef.current = false;
          setRematchSent(false);
          opponentRematchRef.current = false;
          setOpponentRematch(false);
          setDrawNotice(null);
          setPendingPromotion(null);
          setResignOpen(false);
          savedGameRef.current = '';
        }
        const nextDrawAgreed = message.drawAgreed === true;
        if (drawAgreedRef.current !== nextDrawAgreed) {
          drawAgreedRef.current = nextDrawAgreed;
          setDrawAgreed(nextDrawAgreed);
        }
        movesRef.current = movesOk;
        setMoves(movesOk);
        resignedRef.current = message.resignedBy ?? null;
        setResignedBy(message.resignedBy ?? null);
        // The host state is the source of truth, so a pending retry is no longer needed.
        clearUnsentSend();
        const stateOver = viewForMoves(movesOk, message.resignedBy ?? null, nextDrawAgreed).over;
        if (stateOver && rematchSentRef.current) {
          // Ask again after a reconnect, so the host still knows this player is ready.
          void relay.send({ kind: 'rematch', gameNo: gameNoRef.current });
        }
        setHostSeen(true);
        // Tell the host this guest is still in the room, without asking for another state.
        void relay.send({ kind: 'hello', role: 'guest', ack: true });
        return;
      }
      if (message.kind === 'move') {
        const next = mergeMoveList(movesRef.current, message.moves);
        if (next) {
          movesRef.current = next;
          setMoves(next);
          clearDrawOffers();
          setDrawNotice(null);
        } else if (normalizeMoves(message.moves)?.length) {
          // Out of sync: ask the host for a full snapshot.
          void relay.send({ kind: 'hello', role: 'guest' });
        }
        return;
      }
      if (message.kind === 'resign') {
        if (viewForMoves(movesRef.current, resignedRef.current, drawAgreedRef.current).over) return;
        resignedRef.current = message.color;
        setResignedBy(message.color);
        clearDrawOffers();
        setDrawNotice(null);
        return;
      }
      // Draw offers are for friend matches only. Rematches work in both modes.
      if (message.kind === 'draw-offer' || message.kind === 'draw-decline' || message.kind === 'draw-accept') {
        if (modeRef.current !== 'friend') return;
      }
      if (message.kind === 'draw-offer') {
        if (viewForMoves(movesRef.current, resignedRef.current, drawAgreedRef.current).over) return;
        if (myDrawOfferRef.current) {
          drawAgreedRef.current = true;
          setDrawAgreed(true);
          clearDrawOffers();
          setDrawNotice(null);
          void relay.send({ kind: 'draw-accept', gameNo: gameNoRef.current });
          return;
        }
        theirDrawOfferRef.current = true;
        setTheirDrawOffer(true);
        setDrawNotice(null);
        return;
      }
      if (message.kind === 'draw-decline') {
        if (!myDrawOfferRef.current) return;
        clearDrawOffers();
        setDrawNotice('Your draw offer was declined.');
        return;
      }
      if (message.kind === 'draw-accept') {
        if (viewForMoves(movesRef.current, resignedRef.current, drawAgreedRef.current).over) return;
        drawAgreedRef.current = true;
        setDrawAgreed(true);
        clearDrawOffers();
        setDrawNotice(null);
        return;
      }
      if (message.kind === 'rematch') {
        if (!viewForMoves(movesRef.current, resignedRef.current, drawAgreedRef.current).over) return;
        opponentRematchRef.current = true;
        setOpponentRematch(true);
      }
    },
    [clearDrawOffers, clearUnsentSend],
  );

  const attachRelay = useCallback(
    (room: string, asRole: Role) => {
      const relay = new RoomRelay(room);
      const previous = relayRef.current;
      relayRef.current = relay;
      previous?.close();
      relay.onMessage = (message) => {
        if (relayRef.current !== relay || roleRef.current !== asRole) return;
        if (asRole === 'host') void handleHostMessage(relay, message);
        else handleGuestMessage(relay, message);
      };
      relay.onStatus = (next) => {
        if (relayRef.current !== relay) return;
        setStatus(next);
        if (next !== 'online') return;
        if (asRole === 'guest') void relay.send({ kind: 'hello', role: 'guest' });
        else void publishHostState(relay);
      };
      relay.connect();
    },
    [handleGuestMessage, handleHostMessage, publishHostState],
  );

  /* ---------------------------- start / stop rooms --------------------------- */
  const clearRoomState = useCallback(() => {
    relayRef.current?.close();
    relayRef.current = null;
    botAbortRef.current?.abort();
    botAbortRef.current = null;
    roleRef.current = null;
    setRole(null);
    setRoomId('');
    roomIdRef.current = '';
    setSessionId('');
    sessionIdRef.current = '';
    setMoves([]);
    movesRef.current = [];
    setResignedBy(null);
    resignedRef.current = null;
    setGuestJoined(false);
    setHostSeen(false);
    setBotThinking(false);
    setBotError(null);
    setPendingPromotion(null);
    setResignOpen(false);
    setNotice(null);
    setCopied(false);
    setGameNo(1);
    gameNoRef.current = 1;
    setDrawAgreed(false);
    drawAgreedRef.current = false;
    myDrawOfferRef.current = false;
    theirDrawOfferRef.current = false;
    setMyDrawOffer(false);
    setTheirDrawOffer(false);
    setDrawNotice(null);
    rematchSentRef.current = false;
    setRematchSent(false);
    opponentRematchRef.current = false;
    setOpponentRematch(false);
    unsentSendRef.current = null;
    setUnsentSend(null);
    setSendRetrying(false);
    savedGameRef.current = '';
    setMode('friend');
    modeRef.current = 'friend';
    hostIdRef.current = null;
    botNameRef.current = '';
    botConfigRef.current = null;
    try {
      sessionStorage.removeItem(HOST_SESSION_KEY);
    } catch {
      // Storage may be blocked. The room still closes.
    }
  }, []);

  const leaveRoom = useCallback(() => {
    clearRoomState();
    if (parseInviteHash(window.location.hash)) {
      try {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#multiplayer`);
      } catch {
        // The room still closes if the address cannot change.
      }
    }
  }, [clearRoomState]);

  const openHostRoom = useCallback(
    (saved: StoredHostSession) => {
      roleRef.current = 'host';
      setRole('host');
      modeRef.current = saved.mode;
      setMode(saved.mode);
      hostSideRef.current = saved.hostSide;
      setHostSide(saved.hostSide);
      sessionIdRef.current = saved.sessionId;
      setSessionId(saved.sessionId);
      movesRef.current = saved.moves;
      setMoves(saved.moves);
      resignedRef.current = saved.resignedBy;
      setResignedBy(saved.resignedBy);
      const savedGameNo = saved.gameNo ?? 1;
      gameNoRef.current = savedGameNo;
      setGameNo(savedGameNo);
      const savedDrawAgreed = saved.drawAgreed === true;
      drawAgreedRef.current = savedDrawAgreed;
      setDrawAgreed(savedDrawAgreed);
      myDrawOfferRef.current = false;
      theirDrawOfferRef.current = false;
      setMyDrawOffer(false);
      setTheirDrawOffer(false);
      setDrawNotice(null);
      rematchSentRef.current = false;
      setRematchSent(false);
      opponentRematchRef.current = false;
      setOpponentRematch(false);
      unsentSendRef.current = null;
      setUnsentSend(null);
      setSendRetrying(false);
      botNameRef.current = saved.botName ?? '';
      setBotName(saved.botName ?? '');
      botConfigRef.current = saved.botConfig ?? null;
      roomIdRef.current = saved.roomId;
      setRoomId(saved.roomId);
      setGuestJoined(false);
      setHostSeen(false);
      setBotError(null);
      setBotThinking(false);
      setPendingPromotion(null);
      setNotice(null);
      setCopied(false);
      savedGameRef.current = '';
      attachRelay(saved.roomId, 'host');
    },
    [attachRelay],
  );

  const startHostRoom = (hostMode: MatchMode, side: Color, bot?: BotOption) => {
    const room = createRoomId();
    openHostRoom({
      roomId: room,
      sessionId: createClientId(),
      mode: hostMode,
      hostSide: side,
      moves: [],
      resignedBy: null,
      ...(bot ? { botName: bot.name, botConfig: bot.config } : {}),
    });
  };

  const startGuestRoom = useCallback(
    (room: string) => {
      if (!ROOM_ID_PATTERN.test(room)) return;
      roleRef.current = 'guest';
      setRole('guest');
      modeRef.current = 'friend';
      setMode('friend');
      hostSideRef.current = 'w';
      setHostSide('w');
      sessionIdRef.current = '';
      setSessionId('');
      movesRef.current = [];
      setMoves([]);
      resignedRef.current = null;
      setResignedBy(null);
      gameNoRef.current = 1;
      setGameNo(1);
      drawAgreedRef.current = false;
      setDrawAgreed(false);
      myDrawOfferRef.current = false;
      theirDrawOfferRef.current = false;
      setMyDrawOffer(false);
      setTheirDrawOffer(false);
      setDrawNotice(null);
      rematchSentRef.current = false;
      setRematchSent(false);
      opponentRematchRef.current = false;
      setOpponentRematch(false);
      unsentSendRef.current = null;
      setUnsentSend(null);
      setSendRetrying(false);
      botNameRef.current = '';
      setBotName('');
      botConfigRef.current = null;
      hostIdRef.current = null;
      roomIdRef.current = room;
      setRoomId(room);
      setHostSeen(false);
      setGuestJoined(false);
      setBotError(null);
      setBotThinking(false);
      setPendingPromotion(null);
      setResignOpen(false);
      setNotice(null);
      setCopied(false);
      savedGameRef.current = '';
      attachRelay(room, 'guest');
    },
    [attachRelay],
  );

  /* ------------------------------ page lifecycle ----------------------------- */
  // First load: open an invite link as a guest, or restore a host room after a refresh.
  useEffect(() => {
    const invite = parseInviteHash(window.location.hash);
    if (invite) {
      startGuestRoom(invite);
      return;
    }
    try {
      const raw = sessionStorage.getItem(HOST_SESSION_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<StoredHostSession>;
      if (
        saved &&
        typeof saved.roomId === 'string' &&
        ROOM_ID_PATTERN.test(saved.roomId) &&
        typeof saved.sessionId === 'string' &&
        saved.sessionId &&
        (saved.mode === 'friend' || saved.mode === 'bot') &&
        (saved.hostSide === 'w' || saved.hostSide === 'b') &&
        Array.isArray(saved.moves) &&
        normalizeMoves(saved.moves)
      ) {
        openHostRoom({
          roomId: saved.roomId,
          sessionId: saved.sessionId,
          mode: saved.mode,
          hostSide: saved.hostSide,
          moves: normalizeMoves(saved.moves) ?? [],
          resignedBy: saved.resignedBy === 'w' || saved.resignedBy === 'b' ? saved.resignedBy : null,
          botName: typeof saved.botName === 'string' ? saved.botName : undefined,
          botConfig: saved.botConfig ?? null,
          gameNo:
            typeof saved.gameNo === 'number' && Number.isInteger(saved.gameNo) && saved.gameNo >= 1 && saved.gameNo <= 9999
              ? saved.gameNo
              : 1,
          drawAgreed: saved.drawAgreed === true,
        });
      }
    } catch {
      // No stored room, or storage is blocked.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onHash = () => {
      const invite = parseInviteHash(window.location.hash);
      if (invite && invite !== roomIdRef.current) {
        clearRoomState();
        startGuestRoom(invite);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [clearRoomState, startGuestRoom]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      try {
        sessionStorage.removeItem(HOST_SESSION_KEY);
      } catch {
        // Storage may be blocked.
      }
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      relayRef.current?.close();
      relayRef.current = null;
      botAbortRef.current?.abort();
      botAbortRef.current = null;
    };
  }, []);

  // Keep the host room in session storage so a page refresh resumes the match.
  useEffect(() => {
    if (role !== 'host' || !roomId) return;
    try {
      const saved: StoredHostSession = {
        roomId,
        sessionId,
        mode,
        hostSide,
        moves,
        resignedBy,
        gameNo,
        drawAgreed,
        ...(mode === 'bot' ? { botName, botConfig: botConfigRef.current } : {}),
      };
      sessionStorage.setItem(HOST_SESSION_KEY, JSON.stringify(saved));
    } catch {
      // The room still works without storage.
    }
  }, [role, roomId, sessionId, mode, hostSide, moves, resignedBy, botName, gameNo, drawAgreed]);

  /* ------------------------------ player moves ------------------------------ */
  // A move stays on the board when its send fails, with an error and Retry button.
  const sendLocalMove = useCallback((from: string, to: string, promotion?: PromotionPiece) => {
    const chess = new Chess(viewForMoves(movesRef.current).fen);
    const allowedColor: Color | null =
      roleRef.current === 'guest'
        ? opposite(hostSideRef.current)
        : roleRef.current === 'host' && modeRef.current === 'friend'
          ? hostSideRef.current
          : null;
    if (!allowedColor) return;
    let move;
    try {
      move = chess.move({ from, to, promotion } as any);
    } catch {
      return;
    }
    if (move.color !== allowedColor) return;
    const uci = moveToUci(move);
    const next = [...movesRef.current, uci];
    if (next.length > MAX_MOVES) return;
    movesRef.current = next;
    setMoves(next);
    setPendingPromotion(null);
    // A move cancels any open draw offer.
    clearDrawOffers();
    setDrawNotice(null);
    clearUnsentSend();
    void sendReliably({ kind: 'move', moves: next, gameNo: gameNoRef.current }, 'move');
  }, [clearDrawOffers, clearUnsentSend, sendReliably]);

  const handleBoardMove = (from: string, to: string) => {
    if (!movableColor) return;
    const chess = new Chess(view.fen);
    const candidates = chess.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
    if (!candidates.length) return;
    if (candidates.some((m) => m.promotion)) {
      setPendingPromotion({ from, to });
      return;
    }
    sendLocalMove(from, to);
  };

  const choosePromotion = (piece: PromotionPiece) => {
    const pending = pendingPromotion;
    setPendingPromotion(null);
    if (pending) sendLocalMove(pending.from, pending.to, piece);
  };

  const confirmResign = () => {
    setResignOpen(false);
    if (role === null || view.over || myColor === null) return;
    resignedRef.current = myColor;
    setResignedBy(myColor);
    clearDrawOffers();
    setDrawNotice(null);
    clearUnsentSend();
    void sendReliably({ kind: 'resign', color: myColor, gameNo: gameNoRef.current }, 'resign');
  };

  /* ----------------------------- draw and rematch ---------------------------- */
  const offerDraw = () => {
    if (role === null || modeRef.current !== 'friend' || view.over || !live || myDrawOffer || theirDrawOffer) return;
    myDrawOfferRef.current = true;
    setMyDrawOffer(true);
    setDrawNotice(null);
    clearUnsentSend();
    void sendReliably({ kind: 'draw-offer', gameNo: gameNoRef.current }, 'draw-offer');
  };

  const acceptDraw = () => {
    if (role === null || modeRef.current !== 'friend' || view.over || !theirDrawOfferRef.current) return;
    drawAgreedRef.current = true;
    setDrawAgreed(true);
    clearDrawOffers();
    setDrawNotice(null);
    clearUnsentSend();
    void sendReliably({ kind: 'draw-accept', gameNo: gameNoRef.current }, 'draw-accept');
  };

  const declineDraw = () => {
    if (role === null || modeRef.current !== 'friend' || !theirDrawOfferRef.current) return;
    theirDrawOfferRef.current = false;
    setTheirDrawOffer(false);
    setDrawNotice(null);
    clearUnsentSend();
    void sendReliably({ kind: 'draw-decline', gameNo: gameNoRef.current }, 'draw-decline');
  };

  // Both players must ask for a rematch. Then the host starts a new game with swapped colors.
  // In a bot challenge, hostSide is the bot's color, so the bot and the human swap sides.
  const requestRematch = () => {
    if (role === null || !view.over || !live) return;
    if (rematchSentRef.current) return;
    rematchSentRef.current = true;
    setRematchSent(true);
    setDrawNotice(null);
    clearUnsentSend();
    const relay = relayRef.current;
    if (roleRef.current === 'host' && opponentRematchRef.current && relay) {
      // The guest is already ready, so the host starts the rematch and sends the new state.
      void startHostRematch(relay);
      return;
    }
    void sendReliably({ kind: 'rematch', gameNo: gameNoRef.current }, 'rematch');
  };

  const retryUnsentSend = async () => {
    const pending = unsentSendRef.current;
    if (!pending || sendRetrying) return;
    setSendRetrying(true);
    const ok = await sendReliably(pending.message, pending.label);
    if (!mountedRef.current) return;
    setSendRetrying(false);
    if (ok) {
      pushToast(pending.label === 'move' || pending.label === 'bot' ? 'Move sent.' : 'Message sent.', 'success');
    }
  };

  /* --------------------------------- bot turn -------------------------------- */
  const runHostBotMove = async () => {
    const config = botConfigRef.current;
    if (!config) {
      setBotError('This link has no bot data. Create a new bot challenge link.');
      return;
    }
    const botColor = hostSideRef.current;
    const ucis = movesRef.current;
    let chess: Chess;
    try {
      const current = viewForMoves(ucis, resignedRef.current);
      if (current.over || current.turn !== botColor) return;
      chess = new Chess(current.fen);
    } catch {
      return;
    }
    const controller = new AbortController();
    botAbortRef.current = controller;
    setBotThinking(true);
    setBotError(null);
    try {
      const blend = buildBlendData(accountsRef.current, config, { botColor });
      const summary = summarizeBlendElo(blend);
      const result = await chooseBotMove({
        chess,
        book: blend.book,
        baseElo: summary?.elo ?? 1500,
        historyUcis: ucis,
        remainingSec: null,
        thinkMode: settingsRef.current.botThink === 'quick' ? 'quick' : 'realistic',
        signal: controller.signal,
      });
      if (controller.signal.aborted || !mountedRef.current) return;
      if (roleRef.current !== 'host' || modeRef.current !== 'bot') return;
      if (resignedRef.current || movesRef.current.length !== ucis.length) return;
      const liveChess = new Chess(viewForMoves(movesRef.current).fen);
      if (liveChess.turn() !== botColor || liveChess.isGameOver()) return;
      const move = liveChess.move(uciToMove(result.uci));
      const next = [...movesRef.current, moveToUci(move)];
      movesRef.current = next;
      setMoves(next);
      await sendReliably({ kind: 'move', moves: next, gameNo: gameNoRef.current }, 'bot');
    } catch (err) {
      if (controller.signal.aborted || !mountedRef.current) return;
      setBotError((err as Error).message || 'The bot could not move.');
    } finally {
      if (botAbortRef.current === controller) botAbortRef.current = null;
      if (mountedRef.current) setBotThinking(false);
    }
  };

  // The host's browser runs the custom bot for the friend.
  useEffect(() => {
    if (role !== 'host' || mode !== 'bot' || !guestJoined) return;
    if (botThinking || botError || view.over) return;
    if (view.turn !== hostSide) return;
    void runHostBotMove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, mode, guestJoined, botThinking, botError, view.over, view.turn, hostSide, moves, resignedBy]);

  // Save each finished link game to History once, so players can review it later.
  useEffect(() => {
    if (role === null || !view.over || !view.result || !roomId) return;
    // A room with no other player never started a game.
    if (role === 'guest' ? !hostSeen : !guestJoined) return;
    const key = `${roomId}|${gameNo}|${moves.length}|${resignedBy ?? ''}|${view.result.reason}`;
    if (savedGameRef.current === key) return;
    savedGameRef.current = key;
    const record = buildMultiplayerHistoryGame({
      roomId,
      role,
      mode,
      hostSide,
      moves,
      result: view.result,
      gameNo,
      ...(mode === 'bot' ? { botName, botConfig: botConfigRef.current } : {}),
    });
    if (!record) return;
    recordHistoryGame(record);
    pushToast('Finished game saved to History.', 'success');
  }, [role, mode, roomId, hostSide, botName, moves, resignedBy, hostSeen, guestJoined, gameNo, view.over, view.result, recordHistoryGame, pushToast]);

  /* --------------------------------- helpers -------------------------------- */
  const copyInvite = async () => {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setNotice(null);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setNotice('Could not copy the link. Select the link and copy it.');
    }
  };

  const retryJoin = () => {
    setNotice(null);
    void relayRef.current?.send({ kind: 'hello', role: 'guest' });
  };

  const nameForColor = (color: Color): string => {
    if (mode === 'friend') {
      if (color === hostSide) return role === 'host' ? 'You' : 'The host';
      return role === 'guest' ? 'You' : 'Your friend';
    }
    if (color === hostSide) return botName || 'Custom bot';
    return role === 'guest' ? 'You' : 'Your friend';
  };

  const createFriendRoom = () => {
    const side: Color = friendColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : friendColor;
    startHostRoom('friend', side);
  };

  const createBotRoom = () => {
    if (!chosenBot) return;
    startHostRoom('bot', botSideChoice, chosenBot);
  };

  /* ---------------------------------- views --------------------------------- */
  const playerBar = (color: Color, position: 'top' | 'bottom') => {
    const active = !view.over && view.turn === color;
    const isMe = myColor === color;
    const name = nameForColor(color);
    const isBot = mode === 'bot' && color === hostSide;
    return (
      <div className={`mp-player-bar is-${position} ${active ? 'is-turn' : ''}`} data-mp-player={color}>
        <Avatar name={name} size={34} tone={isBot ? 'linear-gradient(140deg, #1f4a3b, #10231c)' : undefined} />
        <div className="mp-player-id">
          <strong>{name}</strong>
          <small>
            {sideLabel(color)}
            {isMe ? ' · You' : ''}
            {isBot ? ' · Custom bot' : ''}
          </small>
        </div>
        {active && (
          <span className="mp-turn-badge">
            {isBot
              ? botThinking
                ? 'Thinking…'
                : 'To move'
              : isMe
                ? 'Your move'
                : 'To move'}
          </span>
        )}
      </div>
    );
  };

  const statusBadge = (
    <Badge tone={online ? 'green' : 'amber'}>
      {online ? <Check size={13} /> : status === 'reconnecting' || status === 'connecting' ? <LoaderCircle size={13} className="spin" /> : <WifiOff size={13} />}
      {statusText(status)}
    </Badge>
  );

  const promotionModal = (
    <Modal
      open={!!pendingPromotion}
      onClose={() => setPendingPromotion(null)}
      title="Promote your pawn"
      subtitle="Choose the piece. The move is not played until you pick one."
      size="sm"
    >
      <div className="promotion-grid">
        {(['q', 'r', 'b', 'n'] as const).map((piece) => (
          <button type="button" key={piece} className="promotion-choice" onClick={() => choosePromotion(piece)}>
            <PieceIcon type={piece} color={movableColor ?? 'w'} size={64} />
            <span>{piece === 'q' ? 'Queen' : piece === 'r' ? 'Rook' : piece === 'b' ? 'Bishop' : 'Knight'}</span>
          </button>
        ))}
      </div>
    </Modal>
  );

  /* ------------------------------ setup screen ------------------------------- */
  if (role === null) {
    return (
      <div className="page page-multiplayer">
        <div className="page-header">
          <div>
            <div className="eyebrow">Multiplayer</div>
            <h1 className="page-title">Play by link</h1>
            <p className="page-subtitle">
              Create a link and send it to a friend. For a live match, you both open the link and the game starts when
              your friend joins. You can also send a link so your friend plays against your custom bot.
            </p>
          </div>
          <div className="page-actions">
            <Badge tone="neutral">No account needed</Badge>
            <Badge tone="green"><Share2 size={13} /> Link rooms</Badge>
          </div>
        </div>

        <div className="mp-setup-layout">
          <Card>
            <CardHeader
              icon={<Users size={18} />}
              title="Choose a match type"
              subtitle="Pick one, then create and share the link. Nothing starts until the other person opens it."
            />
            <div className="newgame-type-grid mp-mode-grid" role="tablist" aria-label="Multiplayer type">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'friend'}
                className={`newgame-type ${tab === 'friend' ? 'is-active' : ''}`}
                data-mp-tab="friend"
                onClick={() => setTab('friend')}
              >
                <span className="newgame-type-icon"><Swords size={18} /></span>
                <span><strong>Play a friend</strong><small>Two people, one board</small></span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'bot'}
                className={`newgame-type ${tab === 'bot' ? 'is-active' : ''}`}
                data-mp-tab="bot"
                onClick={() => setTab('bot')}
              >
                <span className="newgame-type-icon"><Bot size={18} /></span>
                <span><strong>Challenge my custom bot</strong><small>A friend plays your bot</small></span>
              </button>
            </div>

            {tab === 'friend' ? (
              <div className="mp-tab-body">
                <div className="field">
                  <span>Your side</span>
                  <div className="segmented" role="group" aria-label="Your side">
                    {SIDE_NAMES.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={friendColor === option.value ? 'is-active' : ''}
                        onClick={() => setFriendColor(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mp-hint">
                  Your friend gets the other side. When your friend opens the link and joins, the match begins with
                  White to move. You both see every move as it happens.
                </p>
                <Button variant="primary" size="lg" className="mp-create-btn" onClick={createFriendRoom} data-mp-create="friend">
                  <Share2 size={17} /> Create game link
                </Button>
              </div>
            ) : (
              <div className="mp-tab-body">
                {!ready ? (
                  <div className="mp-loading"><LoaderCircle size={18} className="spin" /> Reading your custom opponents…</div>
                ) : botOptions.length === 0 ? (
                  <div className="newgame-empty">
                    <strong>No custom opponent yet</strong>
                    <p>Build a custom opponent from imported accounts and historical players, then save it.</p>
                    <Button variant="primary" onClick={() => onNavigate('players')}>
                      <Users size={15} /> Create custom opponent
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="field">
                      <span>Choose your custom bot</span>
                      <ul className="newgame-list is-single mp-bot-list">
                        {botOptions.map((option) => (
                          <li key={option.id}>
                            <button
                              type="button"
                              className={`newgame-option ${effectiveBotChoice === option.id ? 'is-selected' : ''}`}
                              data-mp-bot={option.id}
                              aria-pressed={effectiveBotChoice === option.id}
                              onClick={() => setBotChoice(option.id)}
                            >
                              <Avatar name={option.name} size={34} />
                              <span className="newgame-option-main">
                                <strong>{option.name}</strong>
                                <small>{option.id === 'current' ? 'Current blend from Create custom opponent' : 'Saved custom blend'}</small>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="field">
                      <span>Your bot plays</span>
                      <div className="segmented" role="group" aria-label="Your bot side">
                        {(['w', 'b'] as const).map((side) => (
                          <button
                            key={side}
                            type="button"
                            className={botSideChoice === side ? 'is-active' : ''}
                            onClick={() => setBotSideChoice(side)}
                          >
                            {sideLabel(side)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="mp-hint">
                      Your friend plays {sideLabel(opposite(botSideChoice))} against{' '}
                      <strong>{chosenBot?.name ?? 'your bot'}</strong>. Your browser runs the bot, so keep this tab
                      open while your friend plays.
                    </p>
                    <Button
                      variant="primary"
                      size="lg"
                      className="mp-create-btn"
                      onClick={createBotRoom}
                      disabled={!chosenBot}
                      data-mp-create="bot"
                    >
                      <Share2 size={17} /> Create bot challenge link
                    </Button>
                  </>
                )}
              </div>
            )}
          </Card>

          <Card className="mp-info-card">
            <CardHeader icon={<Link2 size={18} />} title="How link rooms work" />
            <ol className="mp-steps">
              <li>
                <span>1</span>
                <div><strong>Create the link</strong><small>You get a private room link with a random code.</small></div>
              </li>
              <li>
                <span>2</span>
                <div><strong>Send it to your friend</strong><small>Any chat app works. Your friend opens the link in a browser.</small></div>
              </li>
              <li>
                <span>3</span>
                <div><strong>Play together</strong><small>The match starts when your friend joins. For a bot challenge, your friend plays your bot.</small></div>
              </li>
            </ol>
            <Notice tone="info" icon={<User size={15} />}>
              <strong>No account needed.</strong> The link is the key to the room. Keep the host tab open during the
              game: it syncs the moves, and it runs your custom bot in bot matches. Room messages go through public
              ntfy relay services (ntfy.envs.net, with ntfy.adminforge.de as a fallback).
            </Notice>
          </Card>
        </div>
      </div>
    );
  }

  /* --------------------------- guest waiting for host ------------------------- */
  if (role === 'guest' && !hostSeen) {
    return (
      <div className="page page-multiplayer">
        <div className="page-header">
          <div>
            <div className="eyebrow">Multiplayer</div>
            <h1 className="page-title">Joining the game…</h1>
            <p className="page-subtitle">You opened an invite link. The match starts as soon as the host answers.</p>
          </div>
          <div className="page-actions">{statusBadge}</div>
        </div>
        <Card className="mp-waiting-card">
          <div className="mp-waiting-icon"><LoaderCircle size={26} className="spin" /></div>
          <h2>Waiting for the host</h2>
          <p>
            Ask the host to keep their ChessBlend tab open. If they closed it, the game cannot start. This page joins
            again when the host is back.
          </p>
          {!online && (
            <Notice tone="warn" icon={<WifiOff size={15} />}>
              Connection lost. Trying to reconnect…
            </Notice>
          )}
          {notice && <Notice tone="warn" icon={<WifiOff size={15} />}>{notice}</Notice>}
          <div className="mp-waiting-actions">
            <Button variant="primary" onClick={retryJoin}>
              <RefreshCw size={15} /> Try again
            </Button>
            <Button variant="ghost" onClick={leaveRoom}>Cancel</Button>
          </div>
        </Card>
        {promotionModal}
      </div>
    );
  }

  /* ----------------------------- host waiting room ---------------------------- */
  if (role === 'host' && !guestJoined) {
    return (
      <div className="page page-multiplayer">
        <div className="page-header">
          <div>
            <div className="eyebrow">Multiplayer</div>
            <h1 className="page-title">{mode === 'friend' ? 'Waiting for your friend…' : 'Waiting for your friend to challenge your bot…'}</h1>
            <p className="page-subtitle">
              {mode === 'friend'
                ? 'Send the link below. The match starts as soon as your friend opens it.'
                : 'Send the link below. Your friend plays your bot as soon as they open it.'}
            </p>
          </div>
          <div className="page-actions">{statusBadge}</div>
        </div>

        <div className="mp-setup-layout">
          <Card className="mp-waiting-card">
            <div className="mp-waiting-icon"><Share2 size={26} /></div>
            <h2>{mode === 'friend' ? 'Share this game link' : 'Share this bot challenge link'}</h2>
            <p>
              {mode === 'friend'
                ? `You play ${sideLabel(hostSide)}. Your friend plays ${sideLabel(opposite(hostSide))}.`
                : `Your friend plays ${sideLabel(opposite(hostSide))} against ${botName}.`}{' '}
              The match starts when they join. Keep this tab open.
            </p>
            <div className="mp-link-box">
              <input
                className="mp-link-input"
                type="text"
                readOnly
                value={inviteLink}
                aria-label="Invite link"
                data-mp-invite-link
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button variant="primary" onClick={() => void copyInvite()} data-mp-copy>
                {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy link'}
              </Button>
            </div>
            {notice && <Notice tone="warn">{notice}</Notice>}
            <div className="mp-waiting-actions">
              <Button variant="secondary" onClick={() => void copyInvite()}>
                <Copy size={15} /> Copy again
              </Button>
              <Button variant="ghost" onClick={leaveRoom}>Cancel link</Button>
            </div>
            {mode === 'bot' && (
              <Notice tone="info" icon={<Bot size={15} />}>
                <strong>Your browser runs {botName}.</strong> Keep this tab open while your friend plays. If you close
                it, the bot cannot move.
              </Notice>
            )}
          </Card>

          <Card className="mp-info-card">
            <CardHeader icon={<Link2 size={18} />} title="Your room" />
            <div className="mp-room-meta">
              <div><span>Room code</span><strong translate="no">{roomId}</strong></div>
              <div><span>Mode</span><strong>{mode === 'friend' ? 'Friend match' : 'Custom bot challenge'}</strong></div>
              <div><span>Status</span><strong>{statusText(status)}</strong></div>
            </div>
            <Notice tone="info" icon={<User size={15} />}>
              Links work in any modern browser, including phones. A friend can join from another network.
            </Notice>
          </Card>
        </div>
        {promotionModal}
      </div>
    );
  }

  /* -------------------------------- live room -------------------------------- */
  const topColor = opposite(boardOrientation);
  const bottomColor = boardOrientation;
  const isBotHost = role === 'host' && mode === 'bot';
  const turnLine = view.over
    ? ''
    : isBotHost
      ? view.turn === hostSide
        ? botThinking
          ? `${botName} is thinking…`
          : `${botName} is getting ready to move.`
        : view.turn === opposite(hostSide)
          ? "Waiting for your friend's move."
          : ''
      : view.turn === myColor
        ? 'Your move.'
        : role === 'host'
          ? "Your friend's move."
          : "Waiting for the opponent's move.";

  return (
    <div className="page page-multiplayer">
      <div className="page-header">
        <div>
          <div className="eyebrow">Multiplayer</div>
          <h1 className="page-title">
            {mode === 'friend' ? 'Friend match' : `${botName || 'Custom bot'} challenge`}
          </h1>
          <p className="page-subtitle">
            {mode === 'friend'
              ? `You play ${sideLabel(myColor ?? hostSide)}. Every move syncs to the other player.`
              : role === 'guest'
                ? `You play ${sideLabel(myColor ?? 'w')} against ${botName}.`
                : `Your friend plays ${sideLabel(opposite(hostSide))} against ${botName}. Your browser runs the bot.`}
          </p>
        </div>
        <div className="page-actions">
          {statusBadge}
          {!online && <Badge tone="amber"><WifiOff size={13} /> Reconnecting keeps your place</Badge>}
        </div>
      </div>

      {!online && (
        <Notice tone="warn" icon={<WifiOff size={15} />}>
          Connection lost. Trying to reconnect. Your moves sync again when the connection returns.
        </Notice>
      )}

      <div className="mp-layout">
        <div className="mp-main">
          <div className="mp-board-card">
            {playerBar(topColor, 'top')}
            <div className="mp-board-holder">
              <div className="mp-board-canvas">
                <Board
                  fen={view.fen}
                  orientation={boardOrientation}
                  lastMove={view.lastMove}
                  movableColor={movableColor}
                  onMove={handleBoardMove}
                  coordinates={settings.coordinates}
                  animations={settings.animations}
                  interactive={!view.over}
                  size="play"
                  resetKey={`${roomId}-${role}-${gameNo}`}
                />
              </div>
            </div>
            {playerBar(bottomColor, 'bottom')}

            {view.over && view.result ? (
              <div className="result-banner mp-result" role="status" data-mp-result>
                <div>
                  <strong><Trophy size={14} /> {resultTitle(view.result, myColor)}</strong>
                  <span>{view.result.reason} · {view.moves.length} {view.moves.length === 1 ? 'move' : 'moves'}</span>
                </div>
                <div className="result-banner-actions">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={requestRematch}
                    disabled={rematchSent}
                    data-mp-rematch
                  >
                    <Handshake size={14} />{' '}
                    {rematchSent
                      ? role === 'host'
                        ? 'Waiting for your friend…'
                        : 'Waiting for the host…'
                      : opponentRematch
                        ? 'Start rematch (colors swapped)'
                        : 'Rematch (colors swapped)'}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={leaveRoom}>
                    <RefreshCw size={14} /> New link
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mp-turn-line" role="status" data-mp-status>
                {(botThinking || (isBotHost && view.turn === hostSide && !botError)) && (
                  <LoaderCircle size={14} className="spin" />
                )}
                {unsentSend?.label === 'move' || unsentSend?.label === 'bot'
                  ? 'Move not sent yet. Retry below.'
                  : turnLine || (view.check ? 'Check!' : 'Game in progress.')}
                {unsentSend?.label !== 'move' && unsentSend?.label !== 'bot' && view.check && turnLine ? ' Check!' : ''}
              </div>
            )}

            {mode === 'friend' && theirDrawOffer && !view.over && (
              <div className="mp-draw-banner" role="status" data-mp-draw-offer>
                <Handshake size={16} />
                <span><strong>Your friend offers a draw.</strong> If you accept, the game ends as a draw.</span>
                <div className="mp-draw-banner-actions">
                  <Button variant="primary" size="sm" onClick={acceptDraw} data-mp-draw-accept>
                    <Check size={14} /> Accept draw
                  </Button>
                  <Button variant="ghost" size="sm" onClick={declineDraw} data-mp-draw-decline>
                    <X size={14} /> Decline
                  </Button>
                </div>
              </div>
            )}
            {mode === 'friend' && (myDrawOffer || drawNotice) && !view.over && !theirDrawOffer && (
              <div className="mp-draw-status" role="status">
                {myDrawOffer ? 'Draw offer sent. Waiting for your friend.' : drawNotice}
              </div>
            )}

            {unsentSend && (
              <Notice tone="error" icon={<WifiOff size={15} />}>
                <div className="mp-send-error" role="alert" data-mp-send-error>
                  <span>
                    <strong>{unsentErrorText(unsentSend, botName).title}</strong>{' '}
                    {unsentErrorText(unsentSend, botName).body}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void retryUnsentSend()}
                    disabled={sendRetrying}
                    data-mp-retry-send
                  >
                    {sendRetrying ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
                    {sendRetrying ? 'Sending…' : 'Retry send'}
                  </Button>
                </div>
              </Notice>
            )}

            {botError && isBotHost && (
              <Notice tone="error" icon={<WifiOff size={15} />}>
                <strong>The bot could not move.</strong> {botError}{' '}
                <button type="button" className="link-btn" onClick={() => setBotError(null)}>Retry bot move</button>
              </Notice>
            )}

            <div className="mp-actions">
              {mode === 'friend' && !view.over && myColor !== null && live && !theirDrawOffer && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="draw-offer-btn"
                  onClick={offerDraw}
                  disabled={myDrawOffer}
                  data-mp-offer-draw
                >
                  <Handshake size={15} /> {myDrawOffer ? 'Draw offered' : 'Offer draw'}
                </Button>
              )}
              {!view.over && myColor !== null && (
                <Button variant="danger" size="sm" className="resign-btn" onClick={() => setResignOpen(true)}>
                  <Flag size={15} /> Resign
                </Button>
              )}
              {role === 'guest' && (
                <Button variant="ghost" size="sm" onClick={leaveRoom}>Leave game</Button>
              )}
              {isBotHost && !view.over && (
                <span className="mp-host-note"><Bot size={14} /> Keep this tab open to run {botName}.</span>
              )}
            </div>
          </div>
        </div>

        <aside className="mp-side">
          {role === 'host' ? (
            <Card>
              <CardHeader
                icon={<Link2 size={18} />}
                title="Invite link"
                subtitle={mode === 'friend' ? 'Share it again to let your friend rejoin.' : 'Share it again to let another friend join.'}
              />
              <div className="mp-link-box">
                <input
                  className="mp-link-input"
                  type="text"
                  readOnly
                  value={inviteLink}
                  aria-label="Invite link"
                  data-mp-invite-link
                  onFocus={(event) => event.currentTarget.select()}
                />
                <Button variant="primary" onClick={() => void copyInvite()} data-mp-copy>
                  {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
              {notice && <Notice tone="warn">{notice}</Notice>}
              {mode === 'bot' && (
                <Notice tone="info" icon={<Bot size={15} />}>
                  <strong>Your friend plays {sideLabel(opposite(hostSide))}.</strong> Your browser runs {botName}. Keep
                  this tab open while your friend plays.
                </Notice>
              )}
              {view.over && (
                <div className="mp-side-actions">
                  <Button variant="ghost" size="sm" onClick={leaveRoom}>
                    <RefreshCw size={14} /> New link
                  </Button>
                </div>
              )}
            </Card>
          ) : (
            <Card>
              <CardHeader
                icon={<User size={18} />}
                title={myColor !== null ? `You play ${sideLabel(myColor)}` : 'Your side'}
                subtitle={mode === 'friend' ? 'Friend match' : 'Custom bot challenge'}
              />
              <div className="mp-room-meta">
                <div><span>Room code</span><strong translate="no">{roomId}</strong></div>
                <div><span>Status</span><strong>{statusText(status)}</strong></div>
              </div>
              {mode === 'bot' && (
                <Notice tone="info" icon={<Bot size={15} />}>
                  <strong>{botName} runs in the host&apos;s browser.</strong> If the bot stops moving, ask the host to
                  keep their ChessBlend tab open.
                </Notice>
              )}
              <div className="mp-side-actions">
                <Button variant="ghost" size="sm" onClick={leaveRoom}>Leave game</Button>
              </div>
            </Card>
          )}
          <Card className="mp-info-card">
            <CardHeader icon={<Swords size={18} />} title="Match notes" />
            <p className="mp-hint">
              Moves sync through the room link. If your connection drops, the page reconnects and catches up on the
              next move. A game with no clocks can wait as long as both players keep the page open.
            </p>
            {mode === 'friend' && (
              <p className="mp-hint">
                Either player can offer a draw. After the game ends, both players can start a rematch with colors
                swapped.
              </p>
            )}
            {mode === 'bot' && (
              <p className="mp-hint">
                After the game ends, both players can start a rematch. Your friend and the bot swap colors.
              </p>
            )}
          </Card>
        </aside>
      </div>

      <Modal
        open={resignOpen}
        onClose={() => setResignOpen(false)}
        title="Resign this game?"
        subtitle="This ends the game as a loss for you."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResignOpen(false)}>Keep playing</Button>
            <Button variant="danger" onClick={confirmResign}>
              <Flag size={15} /> Resign game
            </Button>
          </>
        }
      >
        <p className="resign-modal-text">
          Your friend sees the result at once. You can then start a rematch with colors swapped or create a new link.
        </p>
      </Modal>
      {promotionModal}
    </div>
  );
}
