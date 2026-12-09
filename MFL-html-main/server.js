const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const zlib = require('zlib');
const { kingPower, starPower } = require('./config/bomb-rules');
const {
  BASE_SCORE,
  createRoundScore,
  applyPlayScore,
  computeSettlement,
} = require('./game/scoring');
const {
  FINISH_TRICK_POLICY,
  canBeatFinishedPlay,
  requiredPasses,
  leaderAfterPass,
} = require('./game/finish-trick');
const seats = require('./room/seats');

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');

const rooms = new Map();
const INITIAL_SCORE = 100;
const CHAT_VISIBLE_MS = 10000;
const MAX_CHAT_MESSAGES = 24;
const MAX_CHAT_LENGTH = 80;
const BOT_ACTION_DELAY_MS = 0;
const AUTO_PLAY_DELAY_MS = 3000;
const AUTO_RESTART_DELAY_MS = 5000;
const BROADCAST_INTERVAL_MS = 50;
// 小响应不值得压（gzip 头本身约 20 字节），只有超过这个长度才压缩。
const GZIP_MIN_BYTES = 1024;
const AUTO_PLAY_PHASES = new Set(['landlordAssignment', 'landlordCardSelection', 'firstPlayerSelection', 'playing']);

// 礼物价格由服务端校验，客户端只负责展示；分数在投掷者/接收者之间转账。
const GIFT_ITEMS = {
  egg: { id: 'egg', name: '臭鸡蛋', price: 1 },
  tomato: { id: 'tomato', name: '烂番茄', price: 10 },
  flower: { id: 'flower', name: '鲜花', price: 100 },
  silver: { id: 'silver', name: '白银', price: 1000 },
  gold: { id: 'gold', name: '黄金', price: 1000000 },
  diamond: { id: 'diamond', name: '钻石', price: 1000000000 },
};

const GAME_MODES = {
  classic3: {
    id: 'classic3',
    name: '经典 3 人',
    playerCount: 3,
    deckCount: 1,
    landlordSlots: 1,
    farmerHandCount: 17,
    landlordGroupSize: 3,
    markerFlow: false,
  },
  five2: {
    id: 'five2',
    name: '5 人 · 2 副牌',
    playerCount: 5,
    deckCount: 2,
    landlordSlots: 2,
    farmerHandCount: 20,
    landlordGroupSize: 4,
    markerFlow: true,
  },
  six3: {
    id: 'six3',
    name: '6 人 · 3 副牌',
    playerCount: 6,
    deckCount: 3,
    landlordSlots: 2,
    // 正式标准局面：农民 26 张、2 组地主牌各 3 张（地主 29 张）。
    farmerHandCount: 26,
    landlordGroupSize: 3,
    markerFlow: true,
  },
  twelve6: {
    id: 'twelve6',
    name: '12 人 · 6 副牌 · 4 地主',
    playerCount: 12,
    deckCount: 6,
    landlordSlots: 4,
    // 平衡性调整：农民 25→26 张，4 组地主牌 6→3 张（地主 29 张）。
    // 324 张 = 12×26 + 4×3；地主/农民胜利条件保持默认 2 个名额 / 4 人。
    farmerHandCount: 26,
    landlordGroupSize: 3,
    markerFlow: true,
  },
  six2: {
    id: 'six2',
    name: '6 人 · 2 副牌',
    playerCount: 6,
    deckCount: 2,
    landlordSlots: 2,
    farmerHandCount: 17,
    landlordGroupSize: 3,
    markerFlow: true,
  },
  six3test: {
    id: 'six3test',
    name: '6人·3副·2地主（测试模式）',
    playerCount: 6,
    deckCount: 3,
    landlordSlots: 2,
    farmerHandCount: 25,
    landlordGroupSize: 6,
    markerFlow: true,
    testMode: true,
  },
};

// 测试模式可调项：农民手牌（必须能整除地主牌池）、地主胜场所需名额、农民胜场所需人数、地主牌是否可见。
const TEST_FARMER_HANDS = [23, 24, 25, 26];
const TEST_LANDLORD_WIN_NEEDS = [1, 2];
const TEST_FARMER_WIN_NEEDS = ['auto', 2, 3];
const DEFAULT_TEST_CONFIG = {
  farmerHandCount: 25,
  landlordWinNeed: 1,
  farmerWinNeed: 'auto',
  landlordCardsVisible: true,
};

function getModeConfig(modeId) {
  return GAME_MODES[modeId] || GAME_MODES.classic3;
}

const SUITS = [
  { key: 'S', symbol: '♠', order: 0 },
  { key: 'H', symbol: '♥', order: 1 },
  { key: 'C', symbol: '♣', order: 2 },
  { key: 'D', symbol: '♦', order: 3 },
];

const SUIT_BY_KEY = new Map(SUITS.map((s) => [s.key, s]));
const SUIT_ORDER = new Map(SUITS.map((s) => [s.key, s.order]));

function rankLabel(rank) {
  const labels = {
    3: '3',
    4: '4',
    5: '5',
    6: '6',
    7: '7',
    8: '8',
    9: '9',
    10: '10',
    11: 'J',
    12: 'Q',
    13: 'K',
    14: 'A',
    15: '2',
    16: '小王',
    17: '大王',
  };
  return labels[rank] || String(rank);
}

function rankText(rank) {
  const text = {
    3: '3',
    4: '4',
    5: '5',
    6: '6',
    7: '7',
    8: '8',
    9: '9',
    10: '10',
    11: 'J',
    12: 'Q',
    13: 'K',
    14: 'A',
    15: '2',
    16: '小王',
    17: '大王',
  };
  return text[rank] || String(rank);
}

function createDeck(deckCount = 1) {
  const deck = [];
  let index = 0;
  for (let deckIndex = 0; deckIndex < deckCount; deckIndex += 1) {
    for (let rank = 3; rank <= 15; rank += 1) {
      for (const suit of SUITS) {
        deck.push({
          id: `${deckIndex}-${rank}-${suit.key}-${index += 1}`,
          rank,
          suit: suit.key,
          label: rankLabel(rank),
          display: `${rankLabel(rank)}${suit.symbol}`,
        });
      }
    }
    deck.push({
      id: `${deckIndex}-16-SJ-${index += 1}`,
      rank: 16,
      suit: 'SJ',
      label: '小王',
      display: '小王',
    });
    deck.push({
      id: `${deckIndex}-17-BJ-${index += 1}`,
      rank: 17,
      suit: 'BJ',
      label: '大王',
      display: '大王',
    });
  }
  return deck;
}

function shuffle(cards) {
  const arr = cards.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function sortCards(cards) {
  return cards.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return (SUIT_ORDER.get(a.suit) ?? 99) - (SUIT_ORDER.get(b.suit) ?? 99);
  });
}

function cloneCard(card) {
  return {
    id: card.id,
    rank: card.rank,
    suit: card.suit,
    label: card.label,
    display: card.display,
    isLandlordMarker: Boolean(card.isLandlordMarker),
  };
}

function formatCard(card) {
  return card.display;
}

function formatCards(cards) {
  return cards.map(formatCard).join(' ');
}

function generateRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[crypto.randomInt(alphabet.length)];
  }
  return code;
}

function normalizeRoomCode(input) {
  const text = String(input || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return text.slice(0, 8);
}

function normalizeName(input) {
  const text = String(input || '').trim().replace(/\s+/g, ' ');
  if (!text) return '玩家';
  return text.slice(0, 16);
}

function normalizeChatText(input) {
  const text = String(input || '').trim().replace(/\s+/g, ' ');
  return text.slice(0, MAX_CHAT_LENGTH);
}

function normalizePlayerId(input) {
  const text = String(input || '').trim();
  return text || crypto.randomUUID();
}

function createRoom(code, modeId = 'classic3') {
  const mode = getModeConfig(modeId);
  return {
    code,
    modeId: mode.id,
    testMode: Boolean(mode.testMode),
    testConfig: mode.testMode ? { ...DEFAULT_TEST_CONFIG } : null,
    roundMode: null,
    phase: 'waiting',
    round: 0,
    seats: Array(mode.playerCount).fill(null),
    players: new Map(),
    sse: new Map(),
    hands: Array.from({ length: mode.playerCount }, () => []),
    bottomCards: [],
    landlordGroups: [],
    landlordGroupPlan: null,
    landlordGroupPreferences: null,
    landlordSeat: null,
    landlordSeats: [],
    landlordEntitlements: Array(mode.playerCount).fill(0),
    markerCounts: Array(mode.playerCount).fill(0),
    pendingAssignmentSeat: null,
    firstPlayerCandidates: [],
    finishedSeats: [],
    finishedOrder: [],
    turnSeat: null,
    bidTurnSeat: null,
    bids: Array(mode.playerCount).fill(null),
    currentCombo: null,
    currentCards: [],
    playedCards: [],
    lastPlaySeat: null,
    passCount: 0,
    winnerSeat: null,
    baseScore: BASE_SCORE,
    scoreState: createRoundScore(BASE_SCORE),
    roundScore: BASE_SCORE,
    roundStartScores: Array(mode.playerCount).fill(INITIAL_SCORE),
    cardsPlayed: Array(mode.playerCount).fill(0),
    bombsPlayed: Array(mode.playerCount).fill(0),
    multiplier: 1,
    bombCount: 0,
    giftSeq: 0,
    giftEvents: [],
    landlordMarkerTotal: 0,
    landlordWinNeed: 0,
    farmerWinNeed: 0,
    landlordFinishedMarkers: 0,
    farmerFinishedCount: 0,
    settlement: null,
    chatMessages: [],
    history: [],
    historySeq: 0,
    historyCursors: new Map(),
    roundArchives: [],
    roundArchived: 0,
    hostId: null,
    kickedIds: new Set(),
    botSerial: 0,
    botTimer: null,
    autoPlaySeats: new Set(),
    keepAutoPlaySeats: new Set(),
    autoPlayTimer: null,
    autoPlayPreview: null,
    autoRestartTimer: null,
    autoRestartAt: 0,
    broadcastTimer: null,
    broadcastPending: false,
    setupLoggedRound: 0,
    lowCardCounts: Array(mode.playerCount).fill(null),
    createdAt: Date.now(),
  };
}

function getOrCreateRoom(code, modeId = 'classic3') {
  if (!rooms.has(code)) {
    rooms.set(code, createRoom(code, modeId));
  }
  return rooms.get(code);
}

function seatOf(room, playerId) {
  const player = room.players.get(playerId);
  return player ? player.seat : -1;
}

function playerCount(room) {
  return room.seats.filter(Boolean).length;
}

function connectedCount(room) {
  let total = 0;
  for (const player of room.players.values()) {
    if (player.connected) total += 1;
  }
  return total;
}

function seatPlayerName(room, seat) {
  const playerId = room.seats[seat];
  if (!playerId) return '空位';
  const player = room.players.get(playerId);
  return player ? player.name : '空位';
}

function modeOf(room) {
  // 测试模式每局会生成一个带覆盖值的 roundMode；其它模式直接读静态配置。
  return room.roundMode || getModeConfig(room.modeId);
}

function landlordGroupSizeFor(mode, farmerHandCount) {
  const pool = 54 * mode.deckCount - mode.playerCount * farmerHandCount;
  if (pool <= 0 || pool % mode.landlordSlots !== 0) return null;
  const size = pool / mode.landlordSlots;
  return size >= 1 ? size : null;
}

function normalizeTestConfig(input = {}, mode = GAME_MODES.six3test) {
  const farmerHandCount = Number(input.farmerHandCount);
  if (!TEST_FARMER_HANDS.includes(farmerHandCount)) {
    throw new Error(`农民手牌数只能是 ${TEST_FARMER_HANDS.join('/')} 张`);
  }
  const landlordGroupSize = landlordGroupSizeFor(mode, farmerHandCount);
  if (!landlordGroupSize) {
    throw new Error(`农民手牌 ${farmerHandCount} 张无法均匀分配地主牌`);
  }
  const landlordWinNeed = Number(input.landlordWinNeed);
  if (!TEST_LANDLORD_WIN_NEEDS.includes(landlordWinNeed)) {
    throw new Error('地主胜利条件只能是 1 或 2 个名额');
  }
  const farmerWinNeed = input.farmerWinNeed === 'auto' || input.farmerWinNeed === undefined
    ? 'auto'
    : Number(input.farmerWinNeed);
  if (farmerWinNeed !== 'auto' && !TEST_FARMER_WIN_NEEDS.includes(farmerWinNeed)) {
    throw new Error('农民胜利条件只能是自动、2 人或 3 人');
  }
  return {
    farmerHandCount,
    landlordWinNeed,
    farmerWinNeed,
    landlordCardsVisible: input.landlordCardsVisible !== false,
  };
}

function resolveRoundMode(room) {
  const base = getModeConfig(room.modeId);
  if (!base.testMode) return base;
  const config = normalizeTestConfig(room.testConfig || DEFAULT_TEST_CONFIG, base);
  return {
    ...base,
    farmerHandCount: config.farmerHandCount,
    landlordGroupSize: landlordGroupSizeFor(base, config.farmerHandCount),
    landlordWinNeed: config.landlordWinNeed,
    farmerWinNeed: config.farmerWinNeed === 'auto' ? null : config.farmerWinNeed,
    landlordCardsVisible: config.landlordCardsVisible,
    testConfig: config,
  };
}

function testConfigSummary(config) {
  const farmerWin = config.farmerWinNeed === 'auto' ? '自动（普通 2 / 独龙 3）' : `${config.farmerWinNeed} 人`;
  return `农民 ${config.farmerHandCount} 张；地主需 ${config.landlordWinNeed} 个名额；农民需 ${farmerWin}；地主牌${config.landlordCardsVisible ? '可见' : '隐藏'}`;
}

function isLandlordSeat(room, seat) {
  return room.landlordSeats.includes(seat);
}

function farmerSeats(room) {
  return room.seats.map((_, seat) => seat).filter((seat) => !isLandlordSeat(room, seat));
}

function unfinishedSeats(room) {
  return room.seats.map((_, seat) => seat).filter((seat) => room.hands[seat].length > 0);
}

function nextUnfinishedSeat(room, fromSeat) {
  const count = room.seats.length;
  for (let offset = 1; offset <= count; offset += 1) {
    const seat = (fromSeat + offset) % count;
    if (room.hands[seat].length > 0) return seat;
  }
  return null;
}

function setLandlordSeats(room, seats) {
  room.landlordSeats = [...new Set(seats)].sort((a, b) => a - b);
  room.landlordSeat = room.landlordSeats[0] ?? null;
}

function formatScore(value) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

function pushHistory(room, text, event = null) {
  room.historySeq += 1;
  const entry = {
    seq: room.historySeq,
    ts: Date.now(),
    round: room.round,
    text,
  };
  if (event) entry.event = event;
  room.history.push(entry);
  if (room.history.length > 300) {
    room.history.splice(0, room.history.length - 300);
  }
}

function addSimulatedUsers(room) {
  let added = 0;

  for (let seat = 0; seat < room.seats.length && playerCount(room) < modeOf(room).playerCount; seat += 1) {
    if (room.seats[seat]) continue;
    room.botSerial = (room.botSerial || 0) + 1;
    // 统一为“模拟用户 1/2/...”，两位数（如 11）也能正常显示；序列只增不减，避免同名。
    const name = `模拟用户 ${room.botSerial}`;
    const id = `bot-${room.code}-${room.botSerial}`;
    room.seats[seat] = id;
    room.players.set(id, {
      id,
      name,
      seat,
      connected: true,
      isBot: true,
      score: INITIAL_SCORE,
      joinedAt: Date.now(),
    });
    pushHistory(room, `${name} 加入了房间`);
    added += 1;
  }

  return added;
}

function pruneChatMessages(room) {
  const now = Date.now();
  if (!Array.isArray(room.chatMessages)) room.chatMessages = [];
  room.chatMessages = room.chatMessages.filter((message) => message.expiresAt > now);
}

function pushChatMessage(room, player, text) {
  const now = Date.now();
  pruneChatMessages(room);
  room.chatMessages.push({
    id: crypto.randomUUID(),
    ts: now,
    expiresAt: now + CHAT_VISIBLE_MS,
    seat: player.seat,
    playerId: player.id,
    name: player.name,
    text,
  });
  if (room.chatMessages.length > MAX_CHAT_MESSAGES) {
    room.chatMessages.splice(0, room.chatMessages.length - MAX_CHAT_MESSAGES);
  }
}

function resetRoundScoring(room) {
  room.baseScore = BASE_SCORE;
  room.scoreState = createRoundScore(BASE_SCORE);
  room.roundScore = BASE_SCORE;
  room.multiplier = 1;
  room.bombCount = 0;
  room.landlordMarkerTotal = 0;
  room.landlordWinNeed = 0;
  room.farmerWinNeed = 0;
  room.landlordFinishedMarkers = 0;
  room.farmerFinishedCount = 0;
  room.settlement = null;
}

function applySettlement(room, winnerSeat) {
  if (!room.landlordSeats.length) return null;
  const landlordWon = isLandlordSeat(room, winnerSeat);
  const landlords = room.landlordSeats.slice();
  const farmers = farmerSeats(room);
  const winnerSeats = landlordWon ? landlords : farmers;
  const loserSeats = landlordWon ? farmers : landlords;
  const remainingCards = room.seats.map((_, seat) => (room.hands[seat] || []).length);
  const result = computeSettlement({
    poolScore: room.scoreState.total,
    seatCount: room.seats.length,
    winnerSeats,
    loserSeats,
    finishedOrder: room.finishedOrder,
    cardsPlayed: room.cardsPlayed,
    remainingCards,
  });
  const deltas = result.deltas;
  const startScores = room.roundStartScores.slice();
  const playerIds = room.seats.slice();
  const endScores = room.seats.map((_, seat) => {
    const playerId = room.seats[seat];
    const player = playerId ? room.players.get(playerId) : null;
    return player ? player.score : INITIAL_SCORE;
  });
  for (let seat = 0; seat < room.seats.length; seat += 1) {
    const playerId = room.seats[seat];
    const player = playerId ? room.players.get(playerId) : null;
    if (player) {
      player.score = (Number.isFinite(player.score) ? player.score : INITIAL_SCORE) + deltas[seat];
      endScores[seat] = player.score;
    }
  }

  room.settlement = {
    winnerSeat,
    landlordWon,
    baseScore: room.baseScore,
    multiplier: room.multiplier,
    bombCount: room.bombCount,
    unitScore: result.poolScore,
    poolScore: result.poolScore,
    deltas,
    winnerWeights: result.winnerWeights,
    loserWeights: result.loserWeights,
    finishBonus: result.finishBonus,
    cardsPlayed: room.cardsPlayed.slice(),
    finishedOrder: room.finishedOrder.slice(),
    playerIds,
    startScores,
    endScores,
  };

  const summary = deltas
    .map((delta, seat) => `${seatPlayerName(room, seat)} ${delta >= 0 ? '+' : ''}${formatScore(delta)}`)
    .join('，');
  pushHistory(
    room,
    `本局结算：本局总分 ${formatScore(result.poolScore)}，倍率 x${formatScore(room.multiplier)}，`
      + `${landlordWon ? '地主阵营获胜' : '农民阵营获胜'}，${summary}`,
    {
      type: 'victory',
      camp: landlordWon ? '地主' : '农民',
      winnerSeat,
      name: seatPlayerName(room, winnerSeat),
      unitScore: result.poolScore,
    },
  );
  return room.settlement;
}

function remainingHandsSnapshot(room) {
  return room.seats.map((playerId, seat) => {
    if (!playerId || !(room.hands[seat] || []).length) return null;
    const player = room.players.get(playerId);
    return {
      seat,
      name: player ? player.name : seatPlayerName(room, seat),
      role: isLandlordSeat(room, seat) ? '地主' : '农民',
      isBot: Boolean(player && player.isBot),
      cards: room.hands[seat].map(cloneCard),
    };
  }).filter(Boolean);
}

// 每局结束时保存一份完整快照，供“历史对局”逐页查看。
// 只保存已结束的对局，避免把进行中的历史提前归档。
function archiveRound(room) {
  if (!room || room.phase !== 'ended' || !room.round) return null;
  if (room.roundArchived === room.round) return null;
  const events = room.history
    .filter((entry) => entry.round === room.round)
    .slice(-300)
    .map((entry) => ({
      ts: entry.ts,
      round: entry.round,
      text: entry.text,
      event: entry.event || null,
    }));
  const archive = {
    round: room.round,
    archivedAt: Date.now(),
    mode: {
      id: modeOf(room).id,
      name: modeOf(room).name,
      playerCount: modeOf(room).playerCount,
      deckCount: modeOf(room).deckCount,
      landlordSlots: modeOf(room).landlordSlots,
      farmerHandCount: modeOf(room).farmerHandCount,
      landlordGroupSize: modeOf(room).landlordGroupSize,
    },
    winnerSeat: room.winnerSeat,
    winnerCamp: room.settlement ? (room.settlement.landlordWon ? 'landlord' : 'farmer') : null,
    settlement: room.settlement ? JSON.parse(JSON.stringify(room.settlement)) : null,
    players: room.players.size
      ? room.seats.map((playerId, seat) => {
        if (!playerId) return null;
        const player = room.players.get(playerId);
        const settlement = room.settlement;
        const participated = Boolean(settlement && settlement.playerIds
          && settlement.playerIds[seat] === playerId);
        return {
          id: playerId,
          seat,
          name: player ? player.name : seatPlayerName(room, seat),
          role: isLandlordSeat(room, seat) ? '地主' : '农民',
          entitlement: room.landlordEntitlements[seat] || 0,
          isBot: Boolean(player && player.isBot),
          score: player && Number.isFinite(player.score) ? player.score : INITIAL_SCORE,
          roundStartScore: participated ? settlement.startScores[seat] : (player ? player.score : INITIAL_SCORE),
          roundDelta: participated ? settlement.deltas[seat] : null,
          cardsPlayed: participated ? settlement.cardsPlayed[seat] : (room.cardsPlayed[seat] || 0),
          bombsPlayed: room.bombsPlayed[seat] || 0,
          finishBonus: participated ? settlement.finishBonus[seat] : 0,
          remainingCards: (room.hands[seat] || []).length,
          finishedPosition: room.finishedOrder.includes(seat)
            ? room.finishedOrder.indexOf(seat) + 1
            : null,
        };
      }).filter(Boolean)
      : [],
    events,
    remainingHands: remainingHandsSnapshot(room),
    historyText: events.map((entry) => entry.text),
  };
  room.roundArchives.push(archive);
  room.roundArchived = room.round;
  return archive;
}

function sortCardsDesc(cards) {
  return sortCards(cards).slice().reverse();
}

function isConsecutiveRanks(ranks) {
  for (let i = 1; i < ranks.length; i += 1) {
    if (ranks[i] !== ranks[i - 1] + 1) return false;
  }
  return true;
}

function makeComboLabel(combo) {
  switch (combo.type) {
    case 'single':
      return '单张';
    case 'pair':
      return '对子';
    case 'straight':
      return '顺子';
    case 'pairStraight':
      return '连对';
    case 'bomb':
      if (combo.bombKind === 'king') return `${combo.m}王炸`;
      return `${combo.n}星炸`;
    case 'plane':
      if (combo.attachType === 'pair') return '飞机带对';
      if (combo.attachType === 'single') return '飞机带单';
      return '飞机';
    case 'attachment': {
      const n = combo.n;
      if (n === 3) {
        if (combo.attachType === 'pair') return '三带二';
        if (combo.attachType === 'single') return '三带一';
        return '三张';
      }
      if (n === 4) {
        if (combo.attachType === 'pair') return '四带二对';
        if (combo.attachType === 'single') return '四带二单';
        return '四带零';
      }
      if (combo.attachType === 'pair') return `${n}带${combo.m}对`;
      if (combo.attachType === 'single') return `${n}带${combo.m}单`;
      return `${n}带零`;
    }
    default:
      return combo.type;
  }
}

function makeComboKey(combo) {
  if (combo.type === 'bomb') {
    if (combo.bombKind === 'king') return `king:${combo.m}:${combo.bigCount}`;
    return `star:${combo.n}:${combo.mainRank}`;
  }
  if (combo.type === 'attachment') {
    return `attach:${combo.n}:${combo.attachType}:${combo.mainRank}`;
  }
  if (combo.type === 'plane') {
    return `plane:${combo.a}:${combo.attachType}:${combo.b}`;
  }
  return `${combo.type}:${combo.mainRank}:${combo.cardCount}`;
}

function createCombo(fields) {
  const combo = { ...fields };
  combo.key = makeComboKey(combo);
  combo.label = makeComboLabel(combo);
  return combo;
}

function publicCombo(combo) {
  if (!combo) return null;
  return {
    key: combo.key || null,
    type: combo.type,
    bombKind: combo.bombKind || null,
    label: combo.label,
    mainRank: combo.mainRank ?? null,
    mainRankText: combo.mainRank === null || combo.mainRank === undefined ? null : rankText(combo.mainRank),
    cardCount: combo.cardCount,
    groupCount: combo.type === 'plane'
      ? combo.a
      : (combo.type === 'bomb' && combo.bombKind === 'king' ? combo.m : null),
    n: combo.n ?? null,
    m: combo.m ?? null,
    attachType: combo.attachType ?? null,
    a: combo.a ?? null,
    b: combo.b ?? null,
    bigCount: combo.bigCount ?? null,
    smallCount: combo.smallCount ?? null,
  };
}

function publicLandlordGroups(room, viewerSeat = -1) {
  if (room.phase === 'waiting' || !room.landlordGroups.length) return [];
  const cardsVisible = !room.roundMode || room.roundMode.landlordCardsVisible !== false;
  const selectionPhase = ['landlordCardSelection', 'firstPlayerSelection'].includes(room.phase);
  const afterClaim = ['playing', 'ended'].includes(room.phase);
  return room.landlordGroups.map((group) => {
    // 可见模式下，选组前就公开两组牌；隐藏模式下，只有认领者在本局开始后能看到自己那组。
    const revealed = cardsVisible
      ? (selectionPhase || afterClaim)
      : (afterClaim && group.claimedBy !== null && group.claimedBy === viewerSeat);
    return {
      id: group.id,
      claimedBy: group.claimedBy,
      cards: revealed
        ? group.cards.map(cloneCard)
        : group.cards.map((_, index) => ({ id: `hidden-${group.id}-${index}`, hidden: true })),
    };
  });
}

function publicBottomCards(room, viewerSeat = -1) {
  return publicLandlordGroups(room, viewerSeat).flatMap((group) => group.cards);
}

function listCombos(cards) {
  const sorted = sortCards(cards.slice());
  const total = sorted.length;
  if (!total) return [];

  const counts = new Map();
  for (const card of sorted) {
    counts.set(card.rank, (counts.get(card.rank) || 0) + 1);
  }
  const ranks = [...counts.keys()].sort((a, b) => a - b);
  const combos = [];
  const add = (combo) => {
    if (!combo) return;
    if (!combos.some((item) => item.key === combo.key)) combos.push(combo);
  };

  // 经典牌型：单张、对子、顺子、连对
  if (total === 1) {
    add(createCombo({ type: 'single', mainRank: sorted[0].rank, cardCount: 1 }));
  }
  if (total === 2 && ranks.length === 1 && ranks[0] <= 15) {
    add(createCombo({ type: 'pair', mainRank: ranks[0], cardCount: 2 }));
  }
  if (total >= 5 && ranks.length === total
    && ranks.every((rank) => rank >= 3 && rank <= 14)
    && isConsecutiveRanks(ranks)) {
    add(createCombo({
      type: 'straight',
      mainRank: ranks[0],
      cardCount: total,
    }));
  }
  if (total >= 6 && total % 2 === 0 && ranks.length === total / 2
    && ranks.every((rank) => rank >= 3 && rank <= 14 && counts.get(rank) === 2)
    && isConsecutiveRanks(ranks)) {
    add(createCombo({
      type: 'pairStraight',
      mainRank: ranks[0],
      cardCount: total,
      groupCount: total / 2,
    }));
  }

  // 炸弹：星炸（非王同点 n>=4）与王炸（任意王 m>=2）
  const allJokers = ranks.length > 0 && ranks.every((rank) => rank >= 16);
  if (allJokers && total >= 2) {
    const bigCount = counts.get(17) || 0;
    const smallCount = counts.get(16) || 0;
    add(createCombo({
      type: 'bomb',
      bombKind: 'king',
      m: total,
      bigCount,
      smallCount,
      mainRank: 17,
      cardCount: total,
    }));
  } else if (ranks.length === 1 && ranks[0] <= 15 && total >= 4) {
    add(createCombo({
      type: 'bomb',
      bombKind: 'star',
      n: total,
      mainRank: ranks[0],
      cardCount: total,
    }));
  }

  // N 带 M：M=floor(N/2) 组；带单 M 张 / 带对 M 个对子 / 不带
  for (let n = 3; n <= total; n += 1) {
    const m = Math.floor(n / 2);
    for (const mainRank of ranks) {
      if (mainRank >= 16) continue;
      const mainCount = counts.get(mainRank) || 0;
      if (mainCount < n) continue;

      const remaining = new Map(counts);
      const left = mainCount - n;
      if (left > 0) remaining.set(mainRank, left);
      else remaining.delete(mainRank);
      const remainingTotal = total - n;

      if (remainingTotal === 0) {
        add(createCombo({
          type: 'attachment',
          n,
          m,
          attachType: 'none',
          mainRank,
          cardCount: total,
        }));
      }
      if (remainingTotal === m) {
        add(createCombo({
          type: 'attachment',
          n,
          m,
          attachType: 'single',
          mainRank,
          cardCount: total,
        }));
      }
      if (remainingTotal === m * 2 && [...remaining.values()].every((count) => count % 2 === 0)) {
        add(createCombo({
          type: 'attachment',
          n,
          m,
          attachType: 'pair',
          mainRank,
          cardCount: total,
        }));
      }
    }
  }

  // 飞机：a 组连续三张；带牌必须全带单、全带对或全不带
  for (let a = 2; a <= 12; a += 1) {
    for (let start = 3; start + a - 1 <= 14; start += 1) {
      const sequence = Array.from({ length: a }, (_, index) => start + index);
      if (!sequence.every((rank) => (counts.get(rank) || 0) >= 3)) continue;

      const remaining = new Map(counts);
      for (const rank of sequence) {
        const left = (remaining.get(rank) || 0) - 3;
        if (left > 0) remaining.set(rank, left);
        else remaining.delete(rank);
      }
      const remainingTotal = total - a * 3;
      const b = start + a - 1;

      if (remainingTotal === 0) {
        add(createCombo({
          type: 'plane',
          a,
          b,
          mainRank: b,
          attachType: 'none',
          cardCount: total,
        }));
      }
      if (remainingTotal === a) {
        add(createCombo({
          type: 'plane',
          a,
          b,
          mainRank: b,
          attachType: 'single',
          cardCount: total,
        }));
      }
      if (remainingTotal === a * 2 && [...remaining.values()].every((count) => count % 2 === 0)) {
        add(createCombo({
          type: 'plane',
          a,
          b,
          mainRank: b,
          attachType: 'pair',
          cardCount: total,
        }));
      }
    }
  }

  const order = {
    bomb: 0,
    plane: 1,
    attachment: 2,
    straight: 3,
    pairStraight: 3,
    pair: 4,
    single: 5,
  };
  combos.sort((first, second) => {
    const firstOrder = order[first.type] ?? 9;
    const secondOrder = order[second.type] ?? 9;
    if (firstOrder !== secondOrder) return firstOrder - secondOrder;
    if (first.type === 'bomb' && first.bombKind !== second.bombKind) {
      return first.bombKind === 'star' ? -1 : 1;
    }
    if (first.type === 'attachment' && first.n !== second.n) return second.n - first.n;
    if (first.type === 'plane' && first.a !== second.a) return second.a - first.a;
    if (first.cardCount !== second.cardCount) return second.cardCount - first.cardCount;
    return (first.mainRank ?? 0) - (second.mainRank ?? 0);
  });
  return combos;
}

function analyzeCombo(cards) {
  const combos = listCombos(cards);
  if (!combos.length) return null;
  if (combos.length === 1) return combos[0];
  return combos.find((combo) => combo.type === 'bomb') || combos[0];
}

function bombBeats(candidate, current) {
  if (candidate.bombKind === current.bombKind) {
    if (candidate.bombKind === 'star') {
      if (candidate.n !== current.n) return candidate.n > current.n;
      return candidate.mainRank > current.mainRank;
    }
    if (candidate.m !== current.m) return candidate.m > current.m;
    return candidate.bigCount > current.bigCount;
  }
  // 跨序列：1 王 ≈ 2 星；具体门槛集中在 config/bomb-rules.js
  if (candidate.bombKind === 'king') {
    return kingPower(candidate.m, candidate.bigCount) > starPower(current.n);
  }
  return starPower(candidate.n) > kingPower(current.m, current.bigCount);
}

function canBeat(candidate, current) {
  if (!candidate) return false;
  if (!current) return true;

  const candidateIsBomb = candidate.type === 'bomb';
  const currentIsBomb = current.type === 'bomb';
  if (candidateIsBomb || currentIsBomb) {
    if (candidateIsBomb && currentIsBomb) return bombBeats(candidate, current);
    return candidateIsBomb;
  }

  if (candidate.type !== current.type) return false;

  if (candidate.type === 'attachment') {
    return candidate.n === current.n
      && candidate.attachType === current.attachType
      && candidate.mainRank > current.mainRank;
  }
  if (candidate.type === 'plane') {
    return candidate.a === current.a
      && candidate.attachType === current.attachType
      && candidate.b > current.b;
  }
  if (candidate.type === 'straight' || candidate.type === 'pairStraight') {
    return candidate.cardCount === current.cardCount
      && candidate.mainRank > current.mainRank;
  }
  if (candidate.type === 'single' || candidate.type === 'pair') {
    return candidate.mainRank > current.mainRank;
  }
  return false;
}

function pendingGroupPicks(room, seat) {
  const claimed = room.landlordGroups.filter((group) => group.claimedBy === seat).length;
  return Math.max(0, (room.landlordEntitlements[seat] || 0) - claimed);
}

function beginLandlordCardSelection(room) {
  room.phase = 'landlordCardSelection';
  room.pendingAssignmentSeat = null;
  room.landlordGroupPlan = buildAiLandlordGroupPlan(room);
  const names = room.landlordSeats.map((seat) => seatPlayerName(room, seat)).join('、');
  const visible = !room.roundMode || room.roundMode.landlordCardsVisible !== false;
  pushHistory(
    room,
    visible
      ? `地主确定为 ${names}，全部地主牌已翻开，请地主按标记数量选牌`
      : `地主确定为 ${names}，地主牌保持隐藏，请地主盲选一组`,
  );
}

// 开局结束（进入 playing 前）记录所有玩家身份与地主选组牌面，用于完整复盘。
function logRoundSetup(room) {
  if (room.setupLoggedRound === room.round) return;
  room.setupLoggedRound = room.round;
  const players = room.seats.map((playerId, seat) => {
    if (!playerId) return null;
    const player = room.players.get(playerId);
    return {
      seat,
      name: player ? player.name : seatPlayerName(room, seat),
      role: isLandlordSeat(room, seat) ? '地主' : '农民',
      entitlement: room.landlordEntitlements[seat] || 0,
    };
  }).filter(Boolean);
  const landlordGroups = room.landlordGroups.map((group, index) => {
    const seat = group.claimedBy;
    const cardsVisible = !room.roundMode || room.roundMode.landlordCardsVisible !== false;
    return {
      groupId: group.id,
      index: index + 1,
      seat: seat === null ? null : seat,
      name: seat === null ? null : seatPlayerName(room, seat),
      role: seat === null ? null : (isLandlordSeat(room, seat) ? '地主' : '农民'),
      cards: cardsVisible ? group.cards.map(cloneCard) : [],
    };
  });
  const playerText = players.map((item) => (
    `${item.name}（${item.role}${item.entitlement > 1 ? `×${item.entitlement}` : ''}）`
  )).join('、');
  const cardsVisible = !room.roundMode || room.roundMode.landlordCardsVisible !== false;
  const groupText = landlordGroups.map((item) => (
    `${item.name || '未选择'} 第${item.index}组：${cardsVisible ? formatCards(item.cards) : '已隐藏'}`
  )).join('；');
  pushHistory(room, `开局身份：${playerText}；地主牌：${groupText}`, {
    type: 'setup',
    players,
    landlordGroups,
  });
}

// 玩家剩余牌首次进入/变化到 1~2 张时记录一次，避免每次过牌重复刷屏。
function recordLowCardChanges(room) {
  if (!Array.isArray(room.lowCardCounts)) {
    room.lowCardCounts = Array(room.seats.length).fill(null);
  }
  for (let seat = 0; seat < room.seats.length; seat += 1) {
    const playerId = room.seats[seat];
    if (!playerId) continue;
    const count = (room.hands[seat] || []).length;
    if (count > 0 && count <= 2) {
      if (room.lowCardCounts[seat] !== count) {
        room.lowCardCounts[seat] = count;
        const player = room.players.get(playerId);
        const name = player ? player.name : seatPlayerName(room, seat);
        const role = isLandlordSeat(room, seat) ? '地主' : '农民';
        pushHistory(room, `${name}（${role}）剩余 ${count} 张牌`, {
          type: 'lowCards',
          seat,
          name,
          role,
          count,
        });
      }
    } else if (count > 2) {
      room.lowCardCounts[seat] = null;
    }
  }
}

// 4 地主 / 4 组（以及未来 7~11 人不等组）的通用 AI 选组：
// 每个 AI 只看自己的手牌评估每组，再用小规模全局分配避免互相抢组。
function buildMultiAiLandlordGroupPlan(room) {
  const groups = room.landlordGroups || [];
  const seats = room.landlordSeats || [];
  if (!groups.length || !seats.length) return null;
  if (room.roundMode && room.roundMode.landlordCardsVisible === false) return null;
  const players = seats.map((seat) => {
    const id = room.seats[seat];
    return id ? room.players.get(id) : null;
  });
  if (players.some((player) => !player || !player.isBot)) return null;

  const slots = [];
  for (const seat of seats) {
    const count = Math.max(0, room.landlordEntitlements[seat] || 0);
    for (let index = 0; index < count; index += 1) slots.push(seat);
  }
  if (slots.length !== groups.length) return null;

  const { handFeatures } = require('./ai/evaluate.js');
  const movesBySeatGroup = new Map();
  for (const seat of seats) {
    const hand = room.hands[seat] || [];
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
      const moves = handFeatures(hand.concat(groups[groupIndex].cards)).moves;
      movesBySeatGroup.set(`${seat}:${groupIndex}`, moves);
    }
  }

  let best = null;
  let bestScore = -Infinity;
  const used = new Array(groups.length).fill(false);
  const assignment = new Array(slots.length).fill(-1);
  const search = (position, score) => {
    if (position === slots.length) {
      if (score > bestScore) {
        bestScore = score;
        best = assignment.slice();
      }
      return;
    }
    const seat = slots[position];
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
      if (used[groupIndex]) continue;
      used[groupIndex] = true;
      assignment[position] = groupIndex;
      search(position + 1, score - (movesBySeatGroup.get(`${seat}:${groupIndex}`) || 0));
      assignment[position] = -1;
      used[groupIndex] = false;
    }
  };
  search(0, 0);
  if (!best) return null;

  const preferences = seats.map((seat) => {
    const hand = room.hands[seat] || [];
    const scored = groups.map((group, index) => {
      const moves = movesBySeatGroup.get(`${seat}:${index}`) || 0;
      return {
        groupId: group.id,
        index: index + 1,
        score: Math.round((100 / (1 + moves)) * 10) / 10,
      };
    });
    const preferred = scored.reduce((bestItem, item) => (
      !bestItem || item.score > bestItem.score ? item : bestItem
    ), null);
    return {
      seat,
      name: seatPlayerName(room, seat),
      groups: scored,
      preferredGroupId: preferred ? preferred.groupId : null,
      preferredGroupIndex: preferred ? preferred.index : null,
      preferredScore: preferred ? preferred.score : 0,
    };
  });

  const plan = {};
  best.forEach((groupIndex, slotIndex) => {
    plan[groups[groupIndex].id] = slots[slotIndex];
  });
  const assignmentList = groups.map((group, index) => ({
    groupId: group.id,
    index: index + 1,
    seat: plan[group.id],
    name: seatPlayerName(room, plan[group.id]),
  }));
  room.landlordGroupPreferences = preferences;
  recordAiLandlordPreferences(room, preferences, assignmentList, '多地主按各自手牌偏好全局分配');
  return plan;
}

// 两个地主都是 AI 时，各自只用自己的手牌评估两组牌，形成偏好；再按偏好分配。
// 不再同时用两个地主的手牌算“总手数”，避免AI地主互相共享私有手牌信息。
function buildAiLandlordGroupPlan(room) {
  if (room.landlordSeats.length !== 2 || room.landlordGroups.length !== 2) {
    return buildMultiAiLandlordGroupPlan(room);
  }
  // 测试模式隐藏地主牌时，AI 也不应评估牌面，直接走随机选组。
  if (room.roundMode && room.roundMode.landlordCardsVisible === false) return null;
  const players = room.landlordSeats.map((seat) => {
    const id = room.seats[seat];
    return id ? room.players.get(id) : null;
  });
  if (players.some((player) => !player || !player.isBot)) return null;
  const { handFeatures } = require('./ai/evaluate.js');
  const groups = room.landlordGroups.map((group, index) => ({ group, index: index + 1 }));
  const preferences = room.landlordSeats.map((seat) => {
    const player = room.players.get(room.seats[seat]);
    const hand = room.hands[seat] || [];
    // 只使用“自己的手牌 + 这一组地主牌”，不触碰另一个 AI 的手牌。
    const moves = groups.map((item) => handFeatures(hand.concat(item.group.cards)).moves);
    const total = moves[0] + moves[1];
    const score0 = total > 0 ? Math.round((100 * moves[1] / total) * 10) / 10 : 50;
    const score1 = Math.round((100 - score0) * 10) / 10;
    const preferFirst = score0 > score1;
    const preferSecond = score1 > score0;
    const preferredGroup = preferFirst ? groups[0] : (preferSecond ? groups[1] : null);
    return {
      seat,
      name: player ? player.name : seatPlayerName(room, seat),
      groups: groups.map((item, index) => ({
        groupId: item.group.id,
        index: item.index,
        score: index === 0 ? score0 : score1,
      })),
      preferredGroupId: preferredGroup ? preferredGroup.group.id : null,
      preferredGroupIndex: preferredGroup ? preferredGroup.index : null,
      preferredScore: preferredGroup ? Math.max(score0, score1) : 50,
      moves,
    };
  });

  const [firstPreference, secondPreference] = preferences;
  const firstGroup = groups[0];
  const secondGroup = groups[1];
  const assignmentBySeat = new Map();
  let reason = '';

  const groupById = (groupId) => (groupId === firstGroup.group.id ? firstGroup : secondGroup);
  const otherGroup = (group) => (group === firstGroup ? secondGroup : firstGroup);
  const assign = (seat, group) => assignmentBySeat.set(seat, group);

  if (firstPreference.preferredGroupId && secondPreference.preferredGroupId) {
    if (firstPreference.preferredGroupId !== secondPreference.preferredGroupId) {
      // 偏好不同：各拿自己的偏好组。
      assign(firstPreference.seat, groupById(firstPreference.preferredGroupId));
      assign(secondPreference.seat, groupById(secondPreference.preferredGroupId));
      reason = '偏好组不同';
    } else {
      // 偏好相同：偏好分高者拿；同分按“先出牌地主”规则。
      const preferred = groupById(firstPreference.preferredGroupId);
      let winner;
      if (firstPreference.preferredScore !== secondPreference.preferredScore) {
        winner = firstPreference.preferredScore > secondPreference.preferredScore
          ? firstPreference.seat
          : secondPreference.seat;
        reason = '偏好组相同，偏好分高者优先';
      } else {
        winner = chooseByFirstPlayerPriority(room, firstPreference.seat, secondPreference.seat);
        reason = '偏好组相同且同分，按先出牌地主优先';
      }
      const loser = winner === firstPreference.seat ? secondPreference.seat : firstPreference.seat;
      assign(winner, preferred);
      assign(loser, otherGroup(preferred));
    }
  } else if (firstPreference.preferredGroupId || secondPreference.preferredGroupId) {
    // 一方无明确偏好：有偏好的拿偏好组，另一方拿剩余组。
    const decided = firstPreference.preferredGroupId ? firstPreference : secondPreference;
    const flexible = decided === firstPreference ? secondPreference : firstPreference;
    const preferred = groupById(decided.preferredGroupId);
    assign(decided.seat, preferred);
    assign(flexible.seat, otherGroup(preferred));
    reason = '一方无明确偏好';
  } else {
    // 双方都 50/50：先出牌地主拿第 1 组，另一方第 2 组。
    const winner = chooseByFirstPlayerPriority(room, firstPreference.seat, secondPreference.seat);
    const loser = winner === firstPreference.seat ? secondPreference.seat : firstPreference.seat;
    assign(winner, firstGroup);
    assign(loser, secondGroup);
    reason = '双方均无明确偏好，按先出牌地主优先';
  }

  const plan = {};
  for (const [seat, group] of assignmentBySeat.entries()) {
    plan[group.group.id] = seat;
  }
  const assignment = groups.map((item) => ({
    groupId: item.group.id,
    index: item.index,
    seat: plan[item.group.id],
    name: seatPlayerName(room, plan[item.group.id]),
  }));
  room.landlordGroupPreferences = preferences;
  recordAiLandlordPreferences(room, preferences, assignment, reason);
  return plan;
}

// 与 prepareFirstPlayer 共用“地主到下一地主之间农民数最多”的判定。
function landlordGapInfo(room) {
  const landlords = room.landlordSeats;
  const seatCount = room.seats.length;
  const gaps = landlords.map((fromSeat) => {
    let farmersPassed = 0;
    for (let offset = 1; offset <= seatCount; offset += 1) {
      const seat = (fromSeat + offset) % seatCount;
      if (isLandlordSeat(room, seat)) break;
      farmersPassed += 1;
    }
    return { seat: fromSeat, farmersPassed };
  });
  const maxGap = gaps.length ? Math.max(...gaps.map((item) => item.farmersPassed)) : 0;
  return {
    gaps,
    maxGap,
    candidates: gaps.filter((item) => item.farmersPassed === maxGap).map((item) => item.seat),
  };
}

function chooseByFirstPlayerPriority(room, firstCandidate, secondCandidate) {
  const info = landlordGapInfo(room);
  const gapOf = (seat) => info.gaps.find((item) => item.seat === seat)?.farmersPassed ?? -1;
  const firstGap = gapOf(firstCandidate);
  const secondGap = gapOf(secondCandidate);
  if (firstGap !== secondGap) return firstGap > secondGap ? firstCandidate : secondCandidate;
  return Math.min(firstCandidate, secondCandidate);
}

function recordAiLandlordPreferences(room, preferences, assignment, reason) {
  const preferenceText = preferences.map((item) => {
    const scores = item.groups.map((group) => `第${group.index}组 ${group.score}`).join(' / ');
    const preferred = item.preferredGroupId
      ? `，偏好第${item.preferredGroupIndex}组`
      : '，无明确偏好';
    return `${item.name}：${scores}${preferred}`;
  }).join('；');
  const assignmentText = assignment.map((item) => `${item.name} 第${item.index}组`).join('；');
  pushHistory(room, `AI地主偏好：${preferenceText}；分配：${assignmentText}（${reason}）`, {
    type: 'aiPreference',
    preferences: preferences.map((item) => ({
      seat: item.seat,
      name: item.name,
      groups: item.groups,
      preferredGroupId: item.preferredGroupId,
      preferredGroupIndex: item.preferredGroupIndex,
      preferredScore: item.preferredScore,
    })),
    assignment,
    reason,
  });
}


function startPlaying(room, firstSeat) {
  room.phase = 'playing';
  room.turnSeat = firstSeat;
  room.firstPlayerCandidates = [];
  room.currentCombo = null;
  room.currentCards = [];
  room.playedCards = [];
  room.lastPlaySeat = null;
  room.passCount = 0;
  logRoundSetup(room);
  pushHistory(room, `由 ${seatPlayerName(room, firstSeat)} 首次出牌`);
}

function landlordFirstPlayerAdvantage(room, seat) {
  const { handFeatures } = require('./ai/evaluate.js');
  const features = handFeatures(room.hands[seat] || []);
  // 只看自己的牌：手数越少、炸弹/高牌越多，先手优势越大。
  return {
    seat,
    moves: features.moves,
    bombs: features.bombs,
    highCards: features.highCards,
    jokers: features.jokers,
    score: features.bombs * 120 + features.highCards * 9 + features.jokers * 18
      + features.twos * 4 - features.moves * 100,
  };
}

function prepareFirstPlayer(room) {
  setupVictoryConditions(room);
  const { candidates } = landlordGapInfo(room);
  room.firstPlayerCandidates = candidates;

  if (room.firstPlayerCandidates.length === 1) {
    startPlaying(room, room.firstPlayerCandidates[0]);
    return;
  }

  // 全部地主都是 AI：各自按自己手牌计算先手优势，优势大的一方先出。
  if (room.landlordSeats.length > 1
    && room.landlordSeats.every((seat) => {
      const playerId = room.seats[seat];
      const player = playerId ? room.players.get(playerId) : null;
      return Boolean(player && player.isBot);
    })) {
    const advantages = room.landlordSeats.map((seat) => landlordFirstPlayerAdvantage(room, seat));
    const ordered = advantages.slice().sort((a, b) => (
      b.score - a.score || b.bombs - a.bombs || b.highCards - a.highCards || a.seat - b.seat
    ));
    const first = ordered[0].seat;
    const detail = ordered.map((item) => (
      `${seatPlayerName(room, item.seat)} 优势 ${Math.round(item.score)}（${item.moves} 手，${item.bombs} 炸，高牌 ${item.highCards}）`
    )).join('；');
    pushHistory(room, `地主到下一地主的农民数相同，${room.landlordSeats.length} 名 AI 地主按各自手牌计算先手优势：${detail}；由 ${seatPlayerName(room, first)} 先出`);
    startPlaying(room, first);
    return;
  }

  room.phase = 'firstPlayerSelection';
  room.turnSeat = null;
  const names = room.firstPlayerCandidates.map((seat) => seatPlayerName(room, seat)).join('、');
  pushHistory(room, `地主到下一地主之间的农民数相同，请地主决定由 ${names} 中的哪一位先出`);
}

function makeRound(room) {
  if (room.phase === 'ended') archiveRound(room);
  clearAutoRestart(room);
  clearAllAutoPlay(room);
  const baseMode = getModeConfig(room.modeId);
  const mode = resolveRoundMode(room);
  room.roundMode = baseMode.testMode ? mode : null;
  const seatCount = mode.playerCount;
  // “保持 AI 托管”跨局保留：新一局重新挂回托管名单（仅在线真人）。
  for (const seat of [...room.keepAutoPlaySeats]) {
    const playerId = room.seats[seat];
    const player = playerId ? room.players.get(playerId) : null;
    if (player && player.connected && !player.isBot) {
      room.autoPlaySeats.add(seat);
    } else {
      room.keepAutoPlaySeats.delete(seat);
    }
  }
  room.winnerSeat = null;
  setLandlordSeats(room, []);
  resetRoundScoring(room);
  room.roundStartScores = room.seats.map((playerId) => {
    const player = playerId ? room.players.get(playerId) : null;
    return player && Number.isFinite(player.score) ? player.score : INITIAL_SCORE;
  });
  room.cardsPlayed = Array(seatCount).fill(0);
  room.bombsPlayed = Array(seatCount).fill(0);
  room.currentCombo = null;
  room.currentCards = [];
  room.playedCards = [];
  room.lastPlaySeat = null;
  room.passCount = 0;
  room.bids = Array(seatCount).fill(null);
  room.bottomCards = [];
  room.landlordGroups = [];
  room.landlordGroupPlan = null;
  room.landlordGroupPreferences = null;
  room.landlordEntitlements = Array(seatCount).fill(0);
  room.markerCounts = Array(seatCount).fill(0);
  room.pendingAssignmentSeat = null;
  room.firstPlayerCandidates = [];
  room.finishedSeats = [];
  room.finishedOrder = [];
  room.setupLoggedRound = 0;
  room.lowCardCounts = Array(seatCount).fill(null);
  room.round += 1;
  room.roundArchived = 0;

  if (!mode.markerFlow) {
    const deck = shuffle(createDeck(mode.deckCount));
    room.phase = 'bidding';
    room.bottomCards = deck.slice(51);
    room.landlordGroups = [{ id: 'group-1', cards: room.bottomCards, claimedBy: null }];
    room.hands = [
      sortCards(deck.slice(0, 17)),
      sortCards(deck.slice(17, 34)),
      sortCards(deck.slice(34, 51)),
    ];
    room.bidTurnSeat = crypto.randomInt(seatCount);
    room.turnSeat = room.bidTurnSeat;
    pushHistory(room, `第 ${room.round} 局开始，${seatPlayerName(room, room.bidTurnSeat)} 先叫分`);
    return;
  }

  const deck = shuffle(createDeck(mode.deckCount));
  const landlordCardCount = mode.landlordSlots * mode.landlordGroupSize;
  const landlordCards = deck.slice(0, landlordCardCount);
  const remaining = deck.slice(landlordCardCount);
  room.landlordGroups = Array.from({ length: mode.landlordSlots }, (_, index) => ({
    id: `group-${index + 1}`,
    cards: sortCardsDesc(landlordCards.slice(index * mode.landlordGroupSize, (index + 1) * mode.landlordGroupSize)),
    claimedBy: null,
  }));
  room.bottomCards = room.landlordGroups.flatMap((group) => group.cards);

  const markerIds = new Set(shuffle(remaining).slice(0, mode.landlordSlots).map((card) => card.id));
  for (const card of remaining) {
    if (markerIds.has(card.id)) card.isLandlordMarker = true;
  }
  const dealt = shuffle(remaining);
  room.hands = Array.from({ length: seatCount }, (_, seat) => sortCards(
    dealt.slice(seat * mode.farmerHandCount, (seat + 1) * mode.farmerHandCount),
  ));
  room.markerCounts = room.hands.map((hand) => hand.filter((card) => card.isLandlordMarker).length);
  room.landlordEntitlements = room.markerCounts.slice();
  const markedSeats = room.markerCounts
    .map((count, seat) => ({ count, seat }))
    .filter((item) => item.count > 0)
    .map((item) => item.seat);
  setLandlordSeats(room, markedSeats);
  room.bidTurnSeat = null;
  room.turnSeat = null;
  pushHistory(room, `第 ${room.round} 局开始，${mode.name}，每人先发 ${mode.farmerHandCount} 张，地主标记牌已亮明`);

  if (markedSeats.length === 1 && room.markerCounts[markedSeats[0]] > 1) {
    room.pendingAssignmentSeat = markedSeats[0];
    room.phase = 'landlordAssignment';
    pushHistory(room, `${seatPlayerName(room, markedSeats[0])} 获得 ${room.markerCounts[markedSeats[0]]} 张地主标记牌，可指定无标记玩家成为地主，或自己保留全部地主名额`);
  } else {
    beginLandlordCardSelection(room);
  }
}

function resetToWaiting(room) {
  clearAllAutoPlay(room);
  clearAutoRestart(room);
  room.roundMode = null;
  const seatCount = modeOf(room).playerCount;
  room.phase = 'waiting';
  room.hands = Array.from({ length: seatCount }, () => []);
  room.bottomCards = [];
  room.landlordGroups = [];
  room.roundMode = null;
  room.landlordGroupPlan = null;
  room.landlordGroupPreferences = null;
  setLandlordSeats(room, []);
  room.landlordEntitlements = Array(seatCount).fill(0);
  room.markerCounts = Array(seatCount).fill(0);
  room.pendingAssignmentSeat = null;
  room.firstPlayerCandidates = [];
  room.finishedSeats = [];
  room.finishedOrder = [];
  room.setupLoggedRound = 0;
  room.lowCardCounts = Array(seatCount).fill(null);
  resetRoundScoring(room);
  room.turnSeat = null;
  room.bidTurnSeat = null;
  room.bids = Array(seatCount).fill(null);
  room.currentCombo = null;
  room.currentCards = [];
  room.playedCards = [];
  room.cardsPlayed = Array(seatCount).fill(0);
  room.bombsPlayed = Array(seatCount).fill(0);
  room.roundStartScores = room.seats.map((playerId) => {
    const player = playerId ? room.players.get(playerId) : null;
    return player && Number.isFinite(player.score) ? player.score : INITIAL_SCORE;
  });
  room.lastPlaySeat = null;
  room.passCount = 0;
  room.winnerSeat = null;
}

function resolveBidding(room) {
  const bids = room.bids.map((bid) => (bid === null ? 0 : bid));
  const maxBid = Math.max(...bids);
  if (maxBid === 0) {
    pushHistory(room, '无人叫分，重新发牌');
    makeRound(room);
    return;
  }

  const landlordSeat = bids.findIndex((bid) => bid === maxBid);
  setLandlordSeats(room, [landlordSeat]);
  room.landlordEntitlements[landlordSeat] = 1;
  room.landlordGroups[0].claimedBy = landlordSeat;
  room.hands[landlordSeat].push(...room.bottomCards);
  sortCards(room.hands[landlordSeat]);
  setupVictoryConditions(room);
  room.phase = 'playing';
  room.turnSeat = landlordSeat;
  room.currentCombo = null;
  room.currentCards = [];
  room.lastPlaySeat = null;
  room.passCount = 0;
  pushHistory(
    room,
    `${seatPlayerName(room, landlordSeat)} 叫到 ${maxBid} 分，成为地主，拿到底牌`,
  );
  logRoundSetup(room);
}

function victoryNeeds(mode, totalMarkers, farmerCount) {
  const landlordWinNeed = Number.isFinite(mode.landlordWinNeed) && mode.landlordWinNeed > 0
    ? mode.landlordWinNeed
    : Math.ceil(totalMarkers / 2);
  const farmerWinNeed = Number.isFinite(mode.farmerWinNeed) && mode.farmerWinNeed > 0
    ? mode.farmerWinNeed
    : Math.ceil(farmerCount / 2);
  return { landlordWinNeed, farmerWinNeed };
}

function setupVictoryConditions(room) {
  let totalMarkers = 0;
  for (const seat of room.landlordSeats) {
    totalMarkers += room.landlordEntitlements[seat] || 0;
  }
  const farmerCount = room.seats.length - room.landlordSeats.length;
  const mode = modeOf(room);
  const needs = victoryNeeds(mode, totalMarkers, farmerCount);
  room.landlordMarkerTotal = totalMarkers;
  room.landlordWinNeed = needs.landlordWinNeed;
  room.farmerWinNeed = needs.farmerWinNeed;
  room.landlordFinishedMarkers = 0;
  room.farmerFinishedCount = 0;
  pushHistory(
    room,
    `胜利条件：地主需 ${room.landlordWinNeed} 个名额，农民需 ${room.farmerWinNeed} 人出完${mode.testMode ? '（测试模式）' : ''}`,
  );
}

function finishPlayer(room, seat) {
  if (!room.finishedSeats.includes(seat)) {
    room.finishedSeats.push(seat);
    room.finishedOrder.push(seat);
  }
  const name = seatPlayerName(room, seat);
  const role = isLandlordSeat(room, seat) ? '地主' : '农民';
  pushHistory(room, `${name} 已出完手牌，成为第 ${room.finishedOrder.length} 名出完玩家`, {
    type: 'finish',
    seat,
    name,
    role,
    position: room.finishedOrder.length,
  });

  // 胜利阈值应在④/⑤之间算好；这里只做兜底，不重置已累计的进度。
  if (!room.landlordWinNeed || !room.farmerWinNeed) {
    let totalMarkers = 0;
    for (const landlordSeat of room.landlordSeats) {
      totalMarkers += room.landlordEntitlements[landlordSeat] || 0;
    }
    const needs = victoryNeeds(
      modeOf(room),
      totalMarkers,
      room.seats.length - room.landlordSeats.length,
    );
    room.landlordMarkerTotal = totalMarkers;
    if (!room.landlordWinNeed) room.landlordWinNeed = needs.landlordWinNeed;
    if (!room.farmerWinNeed) room.farmerWinNeed = needs.farmerWinNeed;
  }

  let landlordWon = false;
  let farmerWon = false;
  if (isLandlordSeat(room, seat)) {
    room.landlordFinishedMarkers += room.landlordEntitlements[seat] || 0;
    landlordWon = room.landlordFinishedMarkers >= room.landlordWinNeed;
  } else {
    room.farmerFinishedCount += 1;
    farmerWon = room.farmerFinishedCount >= room.farmerWinNeed;
  }

  if (landlordWon || farmerWon) {
    room.phase = 'ended';
    room.winnerSeat = seat;
    room.turnSeat = null;
    pushHistory(room, `${landlordWon ? '地主阵营' : '农民阵营'} 达到胜利条件，${name} 本局获胜`);
    applySettlement(room, seat);
    archiveRound(room);
    scheduleAutoRestart(room);
    return;
  }

  const nextSeat = nextUnfinishedSeat(room, seat);
  if (!FINISH_TRICK_POLICY.keepLastPlay) {
    room.currentCombo = null;
    room.currentCards = [];
    room.lastPlaySeat = null;
    room.passCount = 0;
    room.turnSeat = nextSeat;
    pushHistory(room, `对局尚未结束，由 ${seatPlayerName(room, nextSeat)} 重新领出任意合法牌型`);
    return;
  }
  // 保留最后一手：其他玩家仍可按正常规则接牌；一圈都不要时由下家领出。
  room.passCount = 0;
  room.turnSeat = nextSeat;
  pushHistory(
    room,
    `${name} 已出完，最后一手保留在桌面；其余玩家可继续接牌，全部不要时由 ${seatPlayerName(room, nextSeat)} 领出`,
  );
}

function commitPlay(room, player, cards, combo) {
  const seat = player.seat;
  const chosen = new Set(cards.map((card) => card.id));
  room.hands[seat] = room.hands[seat].filter((card) => !chosen.has(card.id));
  room.currentCombo = combo;
  room.currentCards = cards.map(cloneCard);
  room.playedCards.push(...cards.map(cloneCard));
  room.cardsPlayed[seat] = (room.cardsPlayed[seat] || 0) + cards.length;
  room.lastPlaySeat = seat;
  room.passCount = 0;
  const scoreEffect = applyPlayScore(room.scoreState, combo);
  room.roundScore = room.scoreState.total;
  room.multiplier = room.scoreState.multiplier;
  pushHistory(room, `${player.name} 出了 ${combo.label}：${formatCards(cards)}`, {
    type: 'play',
    seat,
    name: player.name,
    role: isLandlordSeat(room, seat) ? '地主' : '农民',
    comboLabel: combo.label,
    cardText: formatCards(cards),
  });
  if (combo.type === 'bomb') {
    room.bombCount += 1;
    room.bombsPlayed[seat] = (room.bombsPlayed[seat] || 0) + 1;
    pushHistory(
      room,
      `${combo.label} 触发 ×${formatScore(scoreEffect.factor)}，当前倍率 x${formatScore(room.multiplier)}，本局总分 ${formatScore(room.roundScore)}`,
    );
  } else if (scoreEffect.added) {
    pushHistory(
      room,
      `${combo.label} +${scoreEffect.added} 分，本局总分 ${formatScore(room.roundScore)}`,
    );
  }
  recordLowCardChanges(room);

  if (room.hands[seat].length === 0) {
    finishPlayer(room, seat);
  } else {
    room.turnSeat = nextUnfinishedSeat(room, seat);
  }
}

function commitPass(room, player) {
  room.passCount += 1;
  pushHistory(room, `${player.name} 选择不要`);
  const activeSeats = unfinishedSeats(room);
  const required = requiredPasses(activeSeats, room.lastPlaySeat);
  if (room.passCount >= required) {
    const leader = leaderAfterPass(
      activeSeats,
      room.lastPlaySeat,
      (seat) => nextUnfinishedSeat(room, seat),
    );
    room.currentCombo = null;
    room.currentCards = [];
    room.passCount = 0;
    room.turnSeat = leader;
    pushHistory(room, `其余 ${required} 家都不要，轮到 ${seatPlayerName(room, leader)} 重新出牌`);
  } else {
    room.turnSeat = nextUnfinishedSeat(room, player.seat);
  }
}

function claimLandlordGroup(room, seat, group) {
  group.claimedBy = seat;
  room.hands[seat].push(...group.cards);
  sortCards(room.hands[seat]);
  pushHistory(room, `${seatPlayerName(room, seat)} 选择了第 ${Number(group.id.split('-')[1])} 组地主牌`);
  if (room.landlordGroups.every((item) => item.claimedBy !== null)) {
    prepareFirstPlayer(room);
  }
}

function cardWeight(card) {
  return card.rank * 10 + (SUIT_ORDER.get(card.suit) ?? 9);
}

let botAgentModule = null;

function getBotAgent() {
  if (!botAgentModule) {
    // 延迟加载，避免 server.js 与 ai/agent.js 的循环依赖
    botAgentModule = require('./ai/agent');
  }
  return botAgentModule;
}

function lowestSingleAbove(cards, minRank = -Infinity) {
  return cards
    .filter((card) => card.rank > minRank)
    .slice()
    .sort((a, b) => cardWeight(a) - cardWeight(b))[0] || null;
}

function chooseBotCard(room, seat) {
  const hand = room.hands[seat] || [];
  if (!room.currentCombo) return lowestSingleAbove(hand);
  if (room.currentCombo.type !== 'single') return null;
  return lowestSingleAbove(hand, room.currentCombo.mainRank);
}

// 只计算“建议”，不落子；供真人玩家参考。
function recommendationFor(room, seat) {
  if (room.phase === 'landlordCardSelection') {
    if (pendingGroupPicks(room, seat) <= 0) return null;
    const group = getBotAgent().chooseBotGroup(room, seat);
    if (!group) return null;
    const groupIndex = Number(group.id.split('-')[1]);
    return {
      action: 'claimGroup',
      groupId: group.id,
      groupIndex,
      cards: group.cards.map(cloneCard),
      label: `第 ${groupIndex} 组地主牌`,
    };
  }
  if (room.phase === 'firstPlayerSelection') {
    if (!isLandlordSeat(room, seat)) return null;
    const candidates = room.firstPlayerCandidates || [];
    const firstSeat = candidates.includes(seat) ? seat : candidates[0];
    if (firstSeat === undefined || firstSeat === null) return null;
    return {
      action: 'firstPlayer',
      firstSeat,
      cards: [],
      label: `由 ${seatPlayerName(room, firstSeat)} 先出`,
    };
  }
  if (room.phase !== 'playing' || room.turnSeat !== seat) return null;
  let action = null;
  try {
    action = getBotAgent().chooseBotAction(room, seat);
  } catch (error) {
    action = null;
  }
  if (action && action.action === 'play' && action.move) {
    return {
      action: 'play',
      cards: action.move.cards.map(cloneCard),
      combo: publicCombo(action.move.combo),
      label: action.move.combo?.label || '',
    };
  }
  if (room.currentCombo) {
    return { action: 'pass', cards: [], combo: null, label: '不要' };
  }
  const card = chooseBotCard(room, seat);
  if (!card) return null;
  const combo = analyzeCombo([card]);
  return {
    action: 'play',
    cards: [cloneCard(card)],
    combo: publicCombo(combo),
    label: combo?.label || '单张',
  };
}

function applyBotBid(room, player) {
  const hasPositiveBid = room.bids.some((bid) => bid > 0);
  const score = hasPositiveBid ? 0 : 1;
  room.bids[player.seat] = score;
  pushHistory(room, `${player.name} 选择了 ${score === 0 ? '不叫' : `${score} 分`}`);
  room.bidTurnSeat = (player.seat + 1) % room.seats.length;

  if (room.bids.every((bid) => bid !== null)) {
    resolveBidding(room);
  }
}

function applyBotPlay(room, player, card) {
  commitPlay(room, player, [card], analyzeCombo([card]));
}

function applyBotPass(room, player) {
  commitPass(room, player);
}

function currentBotTurnPlayer(room) {
  let candidateSeats = [];
  if (room.phase === 'landlordAssignment') {
    candidateSeats = [room.pendingAssignmentSeat];
  } else if (room.phase === 'landlordCardSelection') {
    // 1 真人 + 1 AI：真人优先，AI 必须等所有真人地主选完。
    const humanPending = room.landlordSeats.some((seat) => {
      if (pendingGroupPicks(room, seat) <= 0) return false;
      const playerId = room.seats[seat];
      const player = playerId ? room.players.get(playerId) : null;
      return Boolean(player && !player.isBot);
    });
    if (humanPending) return null;
    candidateSeats = room.landlordSeats.filter((seat) => pendingGroupPicks(room, seat) > 0);
  } else if (room.phase === 'firstPlayerSelection') {
    // 只要地主里有真人，就由真人决定首家；AI 不抢答。
    const humanLandlord = room.landlordSeats.some((seat) => {
      const playerId = room.seats[seat];
      const player = playerId ? room.players.get(playerId) : null;
      return Boolean(player && !player.isBot);
    });
    if (humanLandlord) return null;
    candidateSeats = room.landlordSeats;
  } else if (room.phase === 'bidding') {
    candidateSeats = [room.bidTurnSeat];
  } else if (room.phase === 'playing') {
    candidateSeats = [room.turnSeat];
  }

  for (const seat of candidateSeats) {
    if (seat === null || seat === undefined || seat < 0) continue;
    const playerId = room.seats[seat];
    const player = playerId ? room.players.get(playerId) : null;
    if (player && player.isBot) return player;
  }
  return null;
}

function scheduleBotTurn(room) {
  const botPhases = ['bidding', 'playing', 'landlordAssignment', 'landlordCardSelection', 'firstPlayerSelection'];
  if (room.botTimer || !botPhases.includes(room.phase)) return;
  const player = currentBotTurnPlayer(room);
  if (!player) return;

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    const current = currentBotTurnPlayer(room);
    if (!current || current.id !== player.id) return;

    if (room.phase === 'landlordAssignment') {
      pushHistory(room, `${current.name} 自己保留全部地主名额`);
      beginLandlordCardSelection(room);
    } else if (room.phase === 'landlordCardSelection') {
      let group = null;
      const plannedGroupId = room.landlordGroupPlan
        ? Object.keys(room.landlordGroupPlan).find((groupId) => (
          room.landlordGroupPlan[groupId] === current.seat
          && room.landlordGroups.some((item) => item.id === groupId && item.claimedBy === null)
        ))
        : null;
      if (plannedGroupId) {
        group = room.landlordGroups.find((item) => item.id === plannedGroupId);
      } else {
        try {
          group = getBotAgent().chooseBotGroup(room, current.seat);
        } catch (error) {
          group = null;
        }
      }
      if (!group) group = room.landlordGroups.find((item) => item.claimedBy === null);
      if (group) claimLandlordGroup(room, current.seat, group);
    } else if (room.phase === 'firstPlayerSelection') {
      const firstSeat = room.firstPlayerCandidates.includes(current.seat)
        ? current.seat
        : room.firstPlayerCandidates[0];
      startPlaying(room, firstSeat);
    } else if (room.phase === 'bidding') {
      applyBotBid(room, current);
    } else if (room.phase === 'playing') {
      let action = null;
      try {
        action = getBotAgent().chooseBotAction(room, current.seat);
      } catch (error) {
        action = null;
      }
      if (action && action.action === 'play' && action.move) {
        commitPlay(room, current, action.move.cards, action.move.combo);
      } else if (room.currentCombo) {
        applyBotPass(room, current);
      } else {
        const card = chooseBotCard(room, current.seat);
        if (card) applyBotPlay(room, current, card);
      }
    }

    broadcast(room);
    scheduleBotTurn(room);
  }, BOT_ACTION_DELAY_MS);
}

function autoPlayPhaseAllowed(room, player) {
  return Boolean(player && !player.isBot && AUTO_PLAY_PHASES.has(room.phase));
}

function clearAutoRestart(room) {
  if (room.autoRestartTimer) {
    clearTimeout(room.autoRestartTimer);
    room.autoRestartTimer = null;
  }
  room.autoRestartAt = 0;
}

function clearAllAutoPlay(room) {
  if (room.autoPlayTimer) {
    clearTimeout(room.autoPlayTimer);
    room.autoPlayTimer = null;
  }
  room.autoPlayPreview = null;
  if (room.autoPlaySeats) room.autoPlaySeats.clear();
}

function disableAutoPlay(room, seat) {
  if (room.autoPlaySeats) room.autoPlaySeats.delete(seat);
  if (room.keepAutoPlaySeats) room.keepAutoPlaySeats.delete(seat);
  const hostSeat = room.hostId ? seatOf(room, room.hostId) : -1;
  if (seat === hostSeat) clearAutoRestart(room);
  if (room.autoPlayPreview && room.autoPlayPreview.seat === seat) {
    if (room.autoPlayTimer) {
      clearTimeout(room.autoPlayTimer);
      room.autoPlayTimer = null;
    }
    room.autoPlayPreview = null;
  }
}

// 主机勾选“保持 AI 托管”后，本局结束 5 秒自动开下一局；取消勾选或有人退出则取消。
function scheduleAutoRestart(room) {
  clearAutoRestart(room);
  if (room.phase !== 'ended') return;
  const hostSeat = room.hostId ? seatOf(room, room.hostId) : -1;
  if (hostSeat < 0 || !room.keepAutoPlaySeats || !room.keepAutoPlaySeats.has(hostSeat)) return;
  const requiredPlayers = modeOf(room).playerCount;
  if (playerCount(room) !== requiredPlayers || connectedCount(room) !== requiredPlayers) return;

  room.autoRestartAt = Date.now() + AUTO_RESTART_DELAY_MS;
  room.autoRestartTimer = setTimeout(() => {
    room.autoRestartTimer = null;
    room.autoRestartAt = 0;
    if (room.phase !== 'ended') return;
    if (!room.keepAutoPlaySeats || !room.keepAutoPlaySeats.has(hostSeat)) return;
    if (playerCount(room) !== requiredPlayers || connectedCount(room) !== requiredPlayers) return;
    makeRound(room);
    pushHistory(room, '保持 AI 托管：自动开始下一局');
    broadcast(room);
    scheduleBotTurn(room);
  }, AUTO_RESTART_DELAY_MS);
}

// 人类玩家开启托管后，轮到自己时先给出 3 秒预览，再自动确认。
// 支持：地主指定（双标记直接独龙）、地主选牌、选择首家、正常出牌。
function autoPlaySeatForPhase(room) {
  if (room.phase === 'playing') return room.turnSeat;
  if (room.phase === 'landlordAssignment') {
    // 两张地主标记牌落在同一名真人身上时，由托管直接选择“保留全部名额（独龙）”。
    const seat = room.pendingAssignmentSeat;
    return seat !== null && seat !== undefined && room.autoPlaySeats.has(seat) ? seat : null;
  }
  if (room.phase === 'landlordCardSelection') {
    return room.landlordSeats.find((seat) => (
      pendingGroupPicks(room, seat) > 0
      && room.autoPlaySeats.has(seat)
    ));
  }
  if (room.phase === 'firstPlayerSelection') {
    return room.landlordSeats.find((seat) => room.autoPlaySeats.has(seat));
  }
  return null;
}

function scheduleAutoPlay(room) {
  if (room.autoPlayTimer || room.autoPlayPreview) return;
  if (!AUTO_PLAY_PHASES.has(room.phase)) return;
  const seat = autoPlaySeatForPhase(room);
  if (seat === null || seat === undefined) return;
  if (!room.autoPlaySeats || !room.autoPlaySeats.has(seat)) return;
  const playerId = room.seats[seat];
  const player = playerId ? room.players.get(playerId) : null;
  if (!autoPlayPhaseAllowed(room, player) || !player.connected) return;

  let preview = null;
  if (room.phase === 'landlordAssignment') {
    preview = {
      seat,
      action: 'keepLandlordAssignment',
      cards: [],
      label: '自己保留全部地主名额（独龙）',
    };
  } else if (room.phase === 'landlordCardSelection') {
    let group = null;
    const plannedGroupId = room.landlordGroupPlan
      ? Object.keys(room.landlordGroupPlan).find((groupId) => (
        room.landlordGroupPlan[groupId] === seat
        && room.landlordGroups.some((item) => item.id === groupId && item.claimedBy === null)
      ))
      : null;
    if (plannedGroupId) {
      group = room.landlordGroups.find((item) => item.id === plannedGroupId);
    } else {
      try {
        group = getBotAgent().chooseBotGroup(room, seat);
      } catch (error) {
        group = null;
      }
    }
    if (!group) group = room.landlordGroups.find((item) => item.claimedBy === null);
    if (!group) return;
    preview = {
      seat,
      action: 'claimGroup',
      groupId: group.id,
      groupIndex: Number(group.id.split('-')[1]),
      cards: group.cards.map(cloneCard),
      label: `第 ${Number(group.id.split('-')[1])} 组地主牌`,
    };
  } else if (room.phase === 'firstPlayerSelection') {
    let firstSeat = room.firstPlayerCandidates.includes(seat)
      ? seat
      : room.firstPlayerCandidates[0];
    if (firstSeat === undefined) return;
    preview = {
      seat,
      action: 'firstPlayer',
      firstSeat,
      label: `由 ${seatPlayerName(room, firstSeat)} 先出`,
      cards: [],
    };
  } else {
    let action = null;
    try {
      action = getBotAgent().chooseBotAction(room, seat);
    } catch (error) {
      action = null;
    }
    if (!action) return;
    if (action.action === 'play' && action.move) {
      preview = {
        seat,
        action: 'play',
        cards: action.move.cards.map(cloneCard),
        combo: action.move.combo,
      };
    } else if (room.currentCombo) {
      preview = { seat, action: 'pass', cards: [], combo: null };
    } else {
      const card = chooseBotCard(room, seat);
      if (!card) return;
      preview = {
        seat,
        action: 'play',
        cards: [cloneCard(card)],
        combo: analyzeCombo([card]),
      };
    }
  }

  preview.deadline = Date.now() + AUTO_PLAY_DELAY_MS;
  room.autoPlayPreview = preview;
  room.autoPlayTimer = setTimeout(() => {
    room.autoPlayTimer = null;
    const currentPreview = room.autoPlayPreview;
    room.autoPlayPreview = null;
    if (!currentPreview || !AUTO_PLAY_PHASES.has(room.phase)) {
      broadcast(room);
      return;
    }
    if (!room.autoPlaySeats || !room.autoPlaySeats.has(seat)) {
      broadcast(room);
      return;
    }

    if (currentPreview.action === 'keepLandlordAssignment') {
      if (room.phase !== 'landlordAssignment' || room.pendingAssignmentSeat !== seat) {
        broadcast(room);
        return;
      }
      pushHistory(room, `${seatPlayerName(room, seat)} 通过 AI 托管自己保留全部地主名额（独龙）`);
      beginLandlordCardSelection(room);
    } else if (currentPreview.action === 'claimGroup') {
      if (room.phase !== 'landlordCardSelection') {
        broadcast(room);
        return;
      }
      const group = room.landlordGroups.find((item) => item.id === currentPreview.groupId);
      if (!group || group.claimedBy !== null || pendingGroupPicks(room, seat) <= 0) {
        broadcast(room);
        return;
      }
      claimLandlordGroup(room, seat, group);
    } else if (currentPreview.action === 'firstPlayer') {
      if (room.phase !== 'firstPlayerSelection') {
        broadcast(room);
        return;
      }
      startPlaying(room, currentPreview.firstSeat);
    } else {
      if (room.phase !== 'playing' || room.turnSeat !== seat) {
        broadcast(room);
        return;
      }
      const currentPlayerId = room.seats[seat];
      const currentPlayer = currentPlayerId ? room.players.get(currentPlayerId) : null;
      if (!currentPlayer) {
        broadcast(room);
        return;
      }
      if (currentPreview.action === 'play' && currentPreview.cards.length) {
        commitPlay(room, currentPlayer, currentPreview.cards, currentPreview.combo);
      } else if (room.currentCombo) {
        commitPass(room, currentPlayer);
      }
    }
    broadcast(room);
    scheduleBotTurn(room);
  }, AUTO_PLAY_DELAY_MS);
}


// 历史事件按玩家游标下发增量：首帧、重连或游标落后于服务端保留窗口时全量，其余只发新增条目。
function historyDelta(room, viewerId) {
  const cursor = room.historyCursors.get(viewerId);
  const oldest = room.history.length ? room.history[0].seq : room.historySeq + 1;
  const reset = cursor === undefined || cursor < oldest - 1;
  room.historyCursors.set(viewerId, room.historySeq);
  const entries = reset
    ? room.history.filter((entry) => entry.round === room.round)
    : room.history.filter((entry) => entry.round === room.round && entry.seq > cursor);
  return { entries, reset };
}

function buildState(room, viewerId) {
  const viewerSeat = seatOf(room, viewerId);
  const mode = modeOf(room);
  const requiredPlayers = mode.playerCount;
  const players = room.seats.map((playerId, seat) => {
    if (!playerId) {
      return {
        seat,
        empty: true,
      };
    }
    const player = room.players.get(playerId);
    const settlement = room.settlement;
    const settlementSeat = settlement && Array.isArray(settlement.playerIds)
      ? settlement.playerIds.indexOf(playerId)
      : -1;
    const participated = settlementSeat >= 0;
    const score = player && Number.isFinite(player.score) ? player.score : INITIAL_SCORE;
    return {
      seat,
      id: playerId,
      name: player ? player.name : '未知玩家',
      connected: player ? player.connected : false,
      cardCount: room.hands[seat]?.length || 0,
      bid: room.bids[seat],
      isLandlord: isLandlordSeat(room, seat),
      landlordEntitlement: room.landlordEntitlements[seat] || 0,
      pendingGroupPicks: pendingGroupPicks(room, seat),
      markerCount: room.markerCounts[seat] || 0,
      finishedPosition: room.finishedOrder.includes(seat) ? room.finishedOrder.indexOf(seat) + 1 : null,
      isYou: playerId === viewerId,
      isBot: Boolean(player && player.isBot),
      isDebug: Boolean(player && player.isDebug),
      score,
      roundStartScore: participated ? settlement.startScores[settlementSeat] : score,
      roundDelta: participated ? settlement.deltas[settlementSeat] : null,
      cardsPlayed: participated ? settlement.cardsPlayed[settlementSeat] : (room.cardsPlayed[seat] || 0),
      bombsPlayed: room.bombsPlayed[seat] || 0,
      finishBonus: participated ? settlement.finishBonus[settlementSeat] : 0,
    };
  });
  pruneChatMessages(room);
  const playedCounts = {};
  for (const card of room.playedCards) {
    playedCounts[card.rank] = (playedCounts[card.rank] || 0) + 1;
  }
  const viewerPlayer = viewerId ? room.players.get(viewerId) : null;
  const isDebugViewer = Boolean(viewerPlayer && viewerPlayer.isDebug);
  const remainingHands = room.phase === 'ended'
    ? room.seats.map((playerId, seat) => {
      if (!playerId || !(room.hands[seat] || []).length) return null;
      const player = room.players.get(playerId);
      return {
        seat,
        name: player ? player.name : seatPlayerName(room, seat),
        role: isLandlordSeat(room, seat) ? '地主' : '农民',
        cards: room.hands[seat].map(cloneCard),
      };
    }).filter(Boolean)
    : [];
  const debugHands = isDebugViewer
    ? room.seats.map((playerId, seat) => {
      if (!playerId || seat === viewerSeat) return null;
      const player = room.players.get(playerId);
      if (!player || !player.isBot) return null;
      return {
        seat,
        name: player.name,
        role: isLandlordSeat(room, seat) ? '地主' : '农民',
        cards: (room.hands[seat] || []).map(cloneCard),
      };
    }).filter(Boolean)
    : [];
  const canAutoPlay = autoPlayPhaseAllowed(room, viewerPlayer);
  const yourAutoPlay = viewerSeat >= 0 && room.autoPlaySeats
    ? room.autoPlaySeats.has(viewerSeat)
    : false;
  const canKeepAutoPlay = Boolean(viewerPlayer && !viewerPlayer.isBot && (
    autoPlayPhaseAllowed(room, viewerPlayer) || room.phase === 'ended'
  ));
  const yourKeepAutoPlay = viewerSeat >= 0 && room.keepAutoPlaySeats
    ? room.keepAutoPlaySeats.has(viewerSeat)
    : false;
  const preview = room.autoPlayPreview && room.autoPlayPreview.seat === viewerSeat
    ? {
      seat: room.autoPlayPreview.seat,
      action: room.autoPlayPreview.action,
      groupId: room.autoPlayPreview.groupId,
      groupIndex: room.autoPlayPreview.groupIndex,
      firstSeat: room.autoPlayPreview.firstSeat,
      label: room.autoPlayPreview.label,
      cards: (room.autoPlayPreview.cards || []).map(cloneCard),
      combo: publicCombo(room.autoPlayPreview.combo),
      deadline: room.autoPlayPreview.deadline,
      remainingMs: Math.max(0, room.autoPlayPreview.deadline - Date.now()),
    }
    : null;

  const history = historyDelta(room, viewerId);

  return {
    roomCode: room.code,
    hostId: room.hostId,
    isHost: Boolean(viewerId && room.hostId === viewerId),
    mode: {
      id: mode.id,
      name: mode.name,
      playerCount: mode.playerCount,
      deckCount: mode.deckCount,
      landlordSlots: mode.landlordSlots,
      farmerHandCount: mode.farmerHandCount,
      landlordGroupSize: mode.landlordGroupSize,
      landlordWinNeed: mode.landlordWinNeed || null,
      balance: Boolean(mode.balance),
      testMode: Boolean(mode.testMode),
      markerFlow: mode.markerFlow,
    },
    testMode: Boolean(room.testMode),
    testConfig: room.testMode ? { ...room.testConfig } : null,
    canEditTestConfig: Boolean(room.testMode && viewerId && room.hostId === viewerId
      && (room.phase === 'waiting' || room.phase === 'ended')),
    roundSettings: room.testMode ? {
      farmerHandCount: mode.farmerHandCount,
      landlordGroupSize: mode.landlordGroupSize,
      landlordWinNeed: room.landlordWinNeed || mode.landlordWinNeed || null,
      farmerWinNeed: room.farmerWinNeed || mode.farmerWinNeed || null,
      landlordCardsVisible: mode.landlordCardsVisible !== false,
    } : null,
    phase: room.phase,
    round: room.round,
    viewerId,
    viewerSeat,
    canStart: (room.phase === 'waiting' || room.phase === 'ended')
      && playerCount(room) === requiredPlayers
      && connectedCount(room) === requiredPlayers
      && (!room.testMode || room.hostId === viewerId),
    canRestart: room.phase === 'ended'
      && playerCount(room) === requiredPlayers
      && connectedCount(room) === requiredPlayers
      && (!room.testMode || room.hostId === viewerId),
    canManageRoom: Boolean(viewerId && room.hostId === viewerId
      && (room.phase === 'waiting' || room.phase === 'ended')),
    canSwitchSeat: Boolean(viewerPlayer && !viewerPlayer.isBot
      && (room.phase === 'waiting' || room.phase === 'ended')
      && seats.findEmptySeat(room) >= 0),
    turnSeat: room.turnSeat,
    bidTurnSeat: room.bidTurnSeat,
    landlordSeat: room.landlordSeat,
    landlordSeats: room.landlordSeats.slice(),
    landlordEntitlements: room.landlordEntitlements.slice(),
    markerCounts: room.markerCounts.slice(),
    pendingAssignmentSeat: room.pendingAssignmentSeat,
    firstPlayerCandidates: room.firstPlayerCandidates.slice(),
    finishedSeats: room.finishedSeats.slice(),
    finishedOrder: room.finishedOrder.slice(),
    winnerSeat: room.winnerSeat,
    baseScore: room.baseScore,
    roundScore: room.roundScore,
    multiplier: room.multiplier,
    bombCount: room.bombCount,
    landlordMarkerTotal: room.landlordMarkerTotal,
    landlordWinNeed: room.landlordWinNeed,
    farmerWinNeed: room.farmerWinNeed,
    landlordFinishedMarkers: room.landlordFinishedMarkers,
    farmerFinishedCount: room.farmerFinishedCount,
    settlement: room.settlement,
    passCount: room.passCount,
    canAutoPlay,
    canKeepAutoPlay,
    yourAutoPlay,
    yourKeepAutoPlay,
    autoPlayPreview: preview,
    autoRestartAt: room.autoRestartAt || 0,
    bids: room.bids.slice(),
    players,
    yourHand: viewerSeat >= 0 ? room.hands[viewerSeat].map(cloneCard) : [],
    bottomCards: publicBottomCards(room, viewerSeat),
    landlordGroups: publicLandlordGroups(room, viewerSeat),
    currentCombo: publicCombo(room.currentCombo),
    currentCards: Array.isArray(room.currentCards) ? room.currentCards.map(cloneCard) : [],
    playedCounts,
    remainingHands,
    debugHands,
    lastPlaySeat: room.lastPlaySeat,
    chatMessages: room.chatMessages.slice(),
    history: history.entries,
    historyReset: history.reset,
    historySeq: room.historySeq,
    archiveCount: room.roundArchives.length,
    giftEvents: room.giftEvents.slice(-20),
  };
}

function acceptsGzip(res) {
  const header = res.req && res.req.headers['accept-encoding'];
  return typeof header === 'string' && header.includes('gzip');
}

function sendEvent(res, event, data) {
  const chunk = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  if (res.sseGzip) {
    res.sseGzip.write(chunk);
    // 必须逐帧 flush，否则 gzip 缓冲会把状态推送延后。
    res.sseGzip.flush(zlib.constants.Z_SYNC_FLUSH);
    return;
  }
  res.write(chunk);
}

// 首帧立即发送，窗口内的后续变化合并成一次尾帧，避免连续状态变化时逐次全量广播。
function broadcast(room) {
  if (room.broadcastTimer) {
    room.broadcastPending = true;
    return;
  }
  sendBroadcast(room);
  room.broadcastTimer = setTimeout(() => {
    room.broadcastTimer = null;
    if (!room.broadcastPending) return;
    room.broadcastPending = false;
    broadcast(room);
  }, BROADCAST_INTERVAL_MS);
}

function clearBroadcastTimer(room) {
  if (room.broadcastTimer) {
    clearTimeout(room.broadcastTimer);
    room.broadcastTimer = null;
  }
  room.broadcastPending = false;
}

function sendBroadcast(room) {
  // 在发送状态前生成人类玩家的托管预览，让同一帧就能看到“AI 已选牌 + 3 秒倒计时”。
  if (!room.autoPlayTimer && !room.autoPlayPreview) scheduleAutoPlay(room);
  for (const [playerId, res] of room.sse.entries()) {
    if (res.writableEnded) {
      room.sse.delete(playerId);
      continue;
    }
    try {
      sendEvent(res, 'state', buildState(room, playerId));
    } catch (error) {
      room.sse.delete(playerId);
    }
  }
}

function broadcastRoomEvent(room, event, data = {}) {
  for (const [playerId, res] of room.sse.entries()) {
    if (res.writableEnded) {
      room.sse.delete(playerId);
      continue;
    }
    try {
      sendEvent(res, event, data);
    } catch (error) {
      room.sse.delete(playerId);
    }
  }
}

function replyJson(res, statusCode, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (body.length >= GZIP_MIN_BYTES && acceptsGzip(res)) {
    headers['Content-Encoding'] = 'gzip';
    headers.Vary = 'Accept-Encoding';
    res.writeHead(statusCode, headers);
    res.end(zlib.gzipSync(body));
    return;
  }
  res.writeHead(statusCode, headers);
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        reject(new Error('payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const types = {
      '.html': 'text/html; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
    };
    const headers = {
      'Content-Type': types[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    };
    if (data.length >= GZIP_MIN_BYTES && acceptsGzip(res)) {
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
      res.writeHead(200, headers);
      res.end(zlib.gzipSync(data));
      return;
    }
    res.writeHead(200, headers);
    res.end(data);
  });
}

function jsonError(message, statusCode = 400) {
  return { ok: false, error: message, statusCode };
}

async function handleJoin(req, res) {
  try {
    const body = await readJson(req);
    let roomCode = normalizeRoomCode(body.roomCode);
    if (!roomCode) {
      roomCode = generateRoomCode();
    }
    const name = normalizeName(body.name);
    const playerId = normalizePlayerId(body.playerId);
    const wantsTestMode = Boolean(body.testMode);
    const room = getOrCreateRoom(roomCode, wantsTestMode ? 'six3test' : body.mode);

    const existing = room.players.get(playerId);
    if (room.kickedIds && room.kickedIds.has(playerId)) {
      replyJson(res, 403, jsonError('你已被主机移出该房间，不能再次加入'));
      return;
    }
    if (!existing) {
      if (room.phase !== 'waiting' && room.phase !== 'ended') {
        replyJson(res, 409, jsonError('对局进行中，不能加入新玩家；请等待本局结束'));
        return;
      }

      let seat = room.seats.findIndex((id) => id === null);
      if (seat === -1) {
        seat = room.seats.findIndex((id) => {
          if (!id) return false;
          const player = room.players.get(id);
          return player && !player.connected;
        });
      }

      if (seat === -1) {
        replyJson(res, 409, jsonError('房间已满；请主机先在“房间管理”中删除一个 AI 或踢出一名玩家'));
        return;
      }

      const replacedId = room.seats[seat];
      if (replacedId) {
        room.players.delete(replacedId);
        room.sse.delete(replacedId);
      }
      room.seats[seat] = playerId;
      room.players.set(playerId, {
        id: playerId,
        name,
        seat,
        connected: true,
        isDebug: Boolean(body.debug),
        score: INITIAL_SCORE,
        joinedAt: Date.now(),
      });
      if (!room.hostId) room.hostId = playerId;
      if (room.phase === 'ended') clearAutoRestart(room);
      pushHistory(room, `${name} 加入了房间${room.phase === 'ended' ? '（下一局开始前）' : ''}`);
    } else {
      existing.name = name;
      existing.connected = true;
      if (body.debug !== undefined) existing.isDebug = Boolean(body.debug);
      if (!Number.isFinite(existing.score)) existing.score = INITIAL_SCORE;
      existing.joinedAt = existing.joinedAt || Date.now();
      if (!room.hostId) room.hostId = playerId;
      pushHistory(room, `${name} 回来了`);
    }

    // 每次加入都视为新的客户端会话，历史必须全量重发。
    room.historyCursors.delete(playerId);
    const state = buildState(room, playerId);
    replyJson(res, 200, {
      ok: true,
      roomCode,
      playerId,
      seat: seatOf(room, playerId),
      state,
    });
    broadcast(room);
  } catch (error) {
    replyJson(res, 400, jsonError(error.message || '加入失败'));
  }
}

async function handleLeave(req, res) {
  try {
    const body = await readJson(req);
    const info = ensureActionRoom(body);
    if (info.error) {
      replyJson(res, 200, { ok: true });
      return;
    }

    const { room, playerId } = info;
    const player = room.players.get(playerId);
    if (!player) {
      replyJson(res, 200, { ok: true });
      return;
    }

    const seat = player.seat;
    const wasWaiting = room.phase === 'waiting';
    const name = player.name;
    const stream = room.sse.get(playerId);
    disableAutoPlay(room, seat);

    // 主机退出：整个房间关闭，强制其它人类玩家回到创建房间页面。
    if (room.hostId === playerId) {
      clearAllAutoPlay(room);
      clearAutoRestart(room);
      if (room.botTimer) {
        clearTimeout(room.botTimer);
        room.botTimer = null;
      }
      pushHistory(room, `${name}（主机）退出，房间关闭`);
      broadcastRoomEvent(room, 'hostLeft', {
        message: `主机 ${name} 已退出，房间已关闭`,
        hostName: name,
      });
      for (const [, otherStream] of room.sse.entries()) {
        if (!otherStream.writableEnded) {
          try { otherStream.end(); } catch (error) { /* ignore */ }
        }
      }
      room.seats.fill(null);
      room.players.clear();
      room.sse.clear();
      clearBroadcastTimer(room);
      rooms.delete(room.code);
      replyJson(res, 200, { ok: true, hostLeft: true });
      return;
    }

    if (!wasWaiting) {
      resetToWaiting(room);
      pushHistory(room, `${name} 退出房间，本局结束，房间回到等待`);
    } else {
      pushHistory(room, `${name} 退出了房间`);
    }

    room.seats[seat] = null;
    room.players.delete(playerId);
    room.sse.delete(playerId);

    replyJson(res, 200, { ok: true });

    if (stream && !stream.writableEnded) {
      try {
        sendEvent(stream, 'left', { ok: true });
        stream.end();
      } catch (error) {
        // ignore closed stream
      }
    }

    if (playerCount(room) === 0) {
      clearBroadcastTimer(room);
      rooms.delete(room.code);
      return;
    }
    broadcast(room);
  } catch (error) {
    replyJson(res, 400, jsonError(error.message || '退出失败'));
  }
}

function ensureActionRoom(body) {
  const roomCode = normalizeRoomCode(body.roomCode);
  const playerId = normalizePlayerId(body.playerId);
  if (!roomCode) return { error: '缺少房间号' };
  const room = rooms.get(roomCode);
  if (!room) return { error: '房间不存在' };
  return { room, roomCode, playerId };
}

function cardsFromIds(room, seat, ids) {
  const hand = room.hands[seat] || [];
  const handMap = new Map(hand.map((card) => [card.id, card]));
  const cards = [];
  for (const id of ids) {
    const card = handMap.get(id);
    if (!card) return { error: '选牌不在你的手牌中' };
    cards.push(card);
  }
  return { cards };
}

function canBeatCurrent(room, combo) {
  // 一圈都不要后牌权已清空，此时任何合法牌型都可以自由领出。
  if (!room.currentCombo) return true;
  if (room.lastPlaySeat !== null && room.finishedSeats.includes(room.lastPlaySeat)) {
    return canBeatFinishedPlay(combo, room.currentCombo, canBeat);
  }
  return canBeat(combo, room.currentCombo);
}

function comboOptions(room, combos) {
  return combos.map((combo) => ({
    ...publicCombo(combo),
    beatsCurrent: canBeatCurrent(room, combo),
  }));
}

async function handleAction(req, res) {
  try {
    const body = await readJson(req);
    const action = String(body.action || '').trim();
    const info = ensureActionRoom(body);
    if (info.error) {
      replyJson(res, 400, jsonError(info.error));
      return;
    }
    const { room, playerId } = info;
    const player = room.players.get(playerId);
    if (!player) {
      replyJson(res, 403, jsonError('玩家未在房间内'));
      return;
    }
    const seat = player.seat;

    if (action === 'escapeClose') {
      replyJson(res, 200, { ok: true });
      broadcastRoomEvent(room, 'escapeClose', { ts: Date.now() });
      return;
    }

    if (action === 'chat') {
      const text = normalizeChatText(body.text);
      if (!text) {
        replyJson(res, 400, jsonError('聊天内容不能为空'));
        return;
      }
      pushChatMessage(room, player, text);
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      return;
    }

    if (action === 'gift') {
      if (body.targetSeat === null || body.targetSeat === undefined || body.targetSeat === '') {
        replyJson(res, 400, jsonError('请选择礼物接收者'));
        return;
      }
      const targetSeat = Number(body.targetSeat);
      const itemId = String(body.itemId || '');
      const item = Object.prototype.hasOwnProperty.call(GIFT_ITEMS, itemId)
        ? GIFT_ITEMS[itemId]
        : null;
      if (!item || !Number.isFinite(item.price)) {
        replyJson(res, 400, jsonError('礼物不存在'));
        return;
      }
      if (!Number.isInteger(targetSeat) || targetSeat === seat) {
        replyJson(res, 400, jsonError('请选择其他玩家作为礼物接收者'));
        return;
      }
      const targetId = room.seats[targetSeat];
      const target = targetId ? room.players.get(targetId) : null;
      if (!target) {
        replyJson(res, 409, jsonError('接收者不在房间内'));
        return;
      }
      const senderScore = Number.isFinite(player.score) ? player.score : INITIAL_SCORE;
      if (senderScore < item.price) {
        replyJson(res, 409, jsonError(`分数不足，${item.name}需要 ${formatScore(item.price)} 分`));
        return;
      }
      player.score = senderScore - item.price;
      target.score = (Number.isFinite(target.score) ? target.score : INITIAL_SCORE) + item.price;
      room.giftSeq += 1;
      const gift = {
        id: `gift-${Date.now()}-${room.giftSeq}`,
        fromSeat: seat,
        fromName: player.name,
        toSeat: targetSeat,
        toName: target.name,
        itemId: item.id,
        itemName: item.name,
        price: item.price,
        ts: Date.now(),
      };
      room.giftEvents.push(gift);
      if (room.giftEvents.length > 20) room.giftEvents.shift();
      pushHistory(
        room,
        `${player.name} 向 ${target.name} 投掷了 ${item.name}（${formatScore(item.price)} 分）`,
        { type: 'gift', ...gift },
      );
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      broadcastRoomEvent(room, 'gift', gift);
      return;
    }

    if (action === 'toggleAutoPlay') {
      if (!autoPlayPhaseAllowed(room, player)) {
        replyJson(res, 409, jsonError('当前阶段不能开启 AI 托管'));
        return;
      }
      const enabled = Boolean(body.enabled);
      const keep = Boolean(body.keep);
      if (enabled) {
        room.autoPlaySeats.add(seat);
        if (keep) {
          room.keepAutoPlaySeats.add(seat);
        } else {
          room.keepAutoPlaySeats.delete(seat);
          const hostSeat = room.hostId ? seatOf(room, room.hostId) : -1;
          if (seat === hostSeat) clearAutoRestart(room);
        }
        scheduleAutoPlay(room);
      } else {
        disableAutoPlay(room, seat);
      }
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      return;
    }

    if (action === 'toggleKeepAutoPlay') {
      if (!autoPlayPhaseAllowed(room, player) && room.phase !== 'ended') {
        replyJson(res, 409, jsonError('当前阶段不能设置保持托管'));
        return;
      }
      const enabled = Boolean(body.enabled);
      if (enabled) {
        room.keepAutoPlaySeats.add(seat);
        if (autoPlayPhaseAllowed(room, player)) {
          room.autoPlaySeats.add(seat);
          scheduleAutoPlay(room);
        } else if (room.phase === 'ended') {
          scheduleAutoRestart(room);
        }
      } else {
        room.keepAutoPlaySeats.delete(seat);
        const hostSeat = room.hostId ? seatOf(room, room.hostId) : -1;
        if (seat === hostSeat) clearAutoRestart(room);
        if (room.phase === 'ended') disableAutoPlay(room, seat);
      }
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      return;
    }

    if (action === 'moveSeat') {
      if (room.phase !== 'waiting' && room.phase !== 'ended') {
        replyJson(res, 409, jsonError('只能在对局开始前或下一局发牌前换座'));
        return;
      }
      if (player.isBot) {
        replyJson(res, 403, jsonError('机器人不能自己换座'));
        return;
      }
      const targetSeat = Number(body.targetSeat);
      const error = seats.moveToEmpty(room, seat, targetSeat);
      if (error) {
        replyJson(res, 400, jsonError(error));
        return;
      }
      room.turnSeat = null;
      clearAutoRestart(room);
      pushHistory(room, `${player.name} 换到第 ${targetSeat + 1} 号座位`);
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      return;
    }

    if (action === 'adminMoveSeat') {
      if (room.hostId !== playerId) {
        replyJson(res, 403, jsonError('只有主机可以调整座位'));
        return;
      }
      if (room.phase !== 'waiting' && room.phase !== 'ended') {
        replyJson(res, 409, jsonError('只能在对局开始前或下一局发牌前调整座位'));
        return;
      }
      const fromSeat = Number(body.fromSeat);
      const targetSeat = Number(body.targetSeat);
      const error = body.swap
        ? seats.swapSeats(room, fromSeat, targetSeat)
        : seats.moveToEmpty(room, fromSeat, targetSeat);
      if (error) {
        replyJson(res, 400, jsonError(error));
        return;
      }
      room.turnSeat = null;
      clearAutoRestart(room);
      pushHistory(room, `主机调整座位：${fromSeat + 1} 号与 ${targetSeat + 1} 号${body.swap ? '交换' : '移动'}`);
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      return;
    }

    if (action === 'adminKick') {
      if (room.hostId !== playerId) {
        replyJson(res, 403, jsonError('只有主机可以移除玩家'));
        return;
      }
      if (room.phase !== 'waiting' && room.phase !== 'ended') {
        replyJson(res, 409, jsonError('只能在对局开始前或下一局发牌前移除玩家'));
        return;
      }
      const targetSeat = Number(body.seat);
      if (targetSeat === seat) {
        replyJson(res, 400, jsonError('不能移除自己；关闭房间请点“退出房间”'));
        return;
      }
      const targetId = room.seats[targetSeat];
      const targetPlayer = targetId ? room.players.get(targetId) : null;
      if (!targetPlayer) {
        replyJson(res, 404, jsonError('这个座位没有人'));
        return;
      }
      clearAutoRestart(room);
      disableAutoPlay(room, targetSeat);
      const targetStream = targetId ? room.sse.get(targetId) : null;
      const targetName = targetPlayer.name;
      const isBot = Boolean(targetPlayer.isBot);
      seats.clearSeat(room, targetSeat);
      if (!isBot && targetId) room.kickedIds.add(targetId);
      room.turnSeat = null;
      pushHistory(room, `主机移除了 ${targetName}${isBot ? '（AI）' : ''}`);
      if (targetStream && !targetStream.writableEnded) {
        try {
          sendEvent(targetStream, 'kicked', {
            message: `你已被主机移出房间`,
            name: targetName,
          });
          targetStream.end();
        } catch (error) {
          // ignore closed stream
        }
      }
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      return;
    }

    if (action === 'setTestConfig') {
      if (!room.testMode) {
        replyJson(res, 409, jsonError('当前房间不是测试模式'));
        return;
      }
      if (room.hostId !== playerId) {
        replyJson(res, 403, jsonError('只有主机可以修改测试配置'));
        return;
      }
      if (room.phase !== 'waiting' && room.phase !== 'ended') {
        replyJson(res, 409, jsonError('只能在对局开始前修改测试配置'));
        return;
      }
      try {
        room.testConfig = normalizeTestConfig(body.config || body, getModeConfig(room.modeId));
      } catch (error) {
        replyJson(res, 400, jsonError(error.message));
        return;
      }
      pushHistory(room, `主机设置测试模式：${testConfigSummary(room.testConfig)}`);
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      return;
    }

    if (action === 'addBots') {
      if (room.phase !== 'waiting' && room.phase !== 'ended') {
        replyJson(res, 409, jsonError('只有等待开局或下一局发牌前才能添加模拟用户'));
        return;
      }
      const added = addSimulatedUsers(room);
      if (!added) {
        replyJson(res, 409, jsonError('房间已经满了'));
        return;
      }
      clearAutoRestart(room);
      replyJson(res, 200, { ok: true, added, state: buildState(room, playerId) });
      broadcast(room);
      return;
    }

    if (action === 'start') {
      if (!(room.phase === 'waiting' || room.phase === 'ended')) {
        replyJson(res, 409, jsonError('当前不能开始新局'));
        return;
      }
      if (room.testMode && room.hostId !== playerId) {
        replyJson(res, 403, jsonError('测试模式只能由主机开始对局'));
        return;
      }
      const requiredPlayers = modeOf(room).playerCount;
      if (playerCount(room) !== requiredPlayers || connectedCount(room) !== requiredPlayers) {
        replyJson(res, 409, jsonError(`需要 ${requiredPlayers} 名在线玩家才能开始`));
        return;
      }
      makeRound(room);
      pushHistory(room, modeOf(room).markerFlow ? '地主标记开局流程开始' : '叫分开始');
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      scheduleBotTurn(room);
      return;
    }

    if (action === 'assignLandlord') {
      if (room.phase !== 'landlordAssignment' || room.pendingAssignmentSeat !== seat) {
        replyJson(res, 409, jsonError('当前不由你指定地主'));
        return;
      }
      const hasTarget = body.targetSeat !== null && body.targetSeat !== undefined && body.targetSeat !== '';
      const targetSeat = hasTarget ? Number(body.targetSeat) : null;
      if (hasTarget) {
        if (!Number.isInteger(targetSeat) || targetSeat < 0 || targetSeat >= room.seats.length) {
          replyJson(res, 400, jsonError('指定的座位不存在'));
          return;
        }
        if (targetSeat === seat || room.markerCounts[targetSeat] > 0 || isLandlordSeat(room, targetSeat)) {
          replyJson(res, 400, jsonError('只能指定没有地主标记牌的玩家'));
          return;
        }
        room.landlordEntitlements[seat] -= 1;
        room.landlordEntitlements[targetSeat] += 1;
        setLandlordSeats(room, [...room.landlordSeats, targetSeat]);
        pushHistory(room, `${player.name} 指定 ${seatPlayerName(room, targetSeat)} 成为地主`);
      } else {
        pushHistory(room, `${player.name} 自己保留全部地主名额`);
      }

      if (hasTarget && room.landlordEntitlements[seat] > 1) {
        pushHistory(room, `${player.name} 还可以继续指定地主`);
      } else {
        beginLandlordCardSelection(room);
      }
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      scheduleBotTurn(room);
      return;
    }

    if (action === 'claimLandlordGroup') {
      if (room.phase !== 'landlordCardSelection') {
        replyJson(res, 409, jsonError('当前不是选择地主牌阶段'));
        return;
      }
      if (!isLandlordSeat(room, seat) || pendingGroupPicks(room, seat) <= 0) {
        replyJson(res, 409, jsonError('你没有待选择的地主牌组'));
        return;
      }
      const group = room.landlordGroups.find((item) => item.id === String(body.groupId || ''));
      if (!group) {
        replyJson(res, 404, jsonError('地主牌组不存在'));
        return;
      }
      if (group.claimedBy !== null) {
        const groupNumber = Number(group.id.split('-')[1]);
        replyJson(res, 409, jsonError(`第 ${groupNumber} 组地主牌已被 ${seatPlayerName(room, group.claimedBy)} 选走，请选择另一组`));
        return;
      }
      claimLandlordGroup(room, seat, group);
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      scheduleBotTurn(room);
      return;
    }

    if (action === 'selectFirstPlayer') {
      if (room.phase !== 'firstPlayerSelection' || !isLandlordSeat(room, seat)) {
        replyJson(res, 409, jsonError('当前不由你决定首次出牌玩家'));
        return;
      }
      const firstSeat = Number(body.firstSeat);
      if (!Number.isInteger(firstSeat) || !room.firstPlayerCandidates.includes(firstSeat)) {
        replyJson(res, 400, jsonError('只能从并列候选地主中选择'));
        return;
      }
      pushHistory(room, `${player.name} 决定了首次出牌玩家`);
      startPlaying(room, firstSeat);
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      scheduleBotTurn(room);
      return;
    }

    if (action === 'bid') {
      if (room.phase !== 'bidding') {
        replyJson(res, 409, jsonError('当前不是叫分阶段'));
        return;
      }
      if (room.bidTurnSeat !== seat) {
        replyJson(res, 409, jsonError('还没轮到你叫分'));
        return;
      }
      const score = Number(body.score);
      if (!Number.isInteger(score) || score < 0 || score > 3) {
        replyJson(res, 400, jsonError('叫分必须是 0 到 3'));
        return;
      }
      if (room.bids[seat] !== null) {
        replyJson(res, 409, jsonError('你已经叫过分了'));
        return;
      }
      room.bids[seat] = score;
      pushHistory(room, `${player.name} 选择了 ${score === 0 ? '不叫' : `${score} 分`}`);
      room.bidTurnSeat = (seat + 1) % room.seats.length;

      if (room.bids.every((bid) => bid !== null)) {
        resolveBidding(room);
      }

      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      scheduleBotTurn(room);
      return;
    }

    if (action === 'preview') {
      const ids = Array.isArray(body.cardIds) ? body.cardIds.map(String) : [];
      if (!ids.length) {
        replyJson(res, 200, { ok: true, combos: [] });
        return;
      }
      const uniqueIds = new Set(ids);
      if (uniqueIds.size !== ids.length) {
        replyJson(res, 400, jsonError('不能重复选择同一张牌'));
        return;
      }
      const { cards, error } = cardsFromIds(room, seat, ids);
      if (error) {
        replyJson(res, 400, jsonError(error));
        return;
      }
      const combos = listCombos(cards);
      replyJson(res, 200, { ok: true, combos: comboOptions(room, combos) });
      return;
    }

    if (action === 'recommend') {
      const recommendation = recommendationFor(room, seat);
      replyJson(res, 200, { ok: true, recommendation });
      return;
    }

    if (action === 'play') {
      if (room.phase !== 'playing') {
        replyJson(res, 409, jsonError('当前不是出牌阶段'));
        return;
      }
      if (room.turnSeat !== seat) {
        replyJson(res, 409, jsonError('还没轮到你出牌'));
        return;
      }
      const ids = Array.isArray(body.cardIds) ? body.cardIds.map(String) : [];
      if (!ids.length) {
        replyJson(res, 400, jsonError('请选择要出的牌'));
        return;
      }
      const uniqueIds = new Set(ids);
      if (uniqueIds.size !== ids.length) {
        replyJson(res, 400, jsonError('不能重复选择同一张牌'));
        return;
      }
      const { cards, error } = cardsFromIds(room, seat, ids);
      if (error) {
        replyJson(res, 400, jsonError(error));
        return;
      }

      const combos = listCombos(cards);
      if (!combos.length) {
        replyJson(res, 400, jsonError('这组牌型不合法'));
        return;
      }

      const declaredKey = String(body.declaredKey || body.comboKey || '');
      let combo = null;
      if (declaredKey) {
        combo = combos.find((item) => item.key === declaredKey) || null;
        if (!combo) {
          replyJson(res, 400, {
            ok: false,
            statusCode: 400,
            error: '声明的牌型与选牌不符',
            combos: comboOptions(room, combos),
          });
          return;
        }
      } else if (combos.length === 1) {
        [combo] = combos;
      } else {
        replyJson(res, 400, {
          ok: false,
          statusCode: 400,
          error: '这组牌有多种解释，请先选择牌型声明',
          combos: comboOptions(room, combos),
        });
        return;
      }

      if (!canBeatCurrent(room, combo)) {
        replyJson(res, 400, jsonError('这手牌压不过上家'));
        return;
      }

      disableAutoPlay(room, seat);
      commitPlay(room, player, cards, combo);

      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      scheduleBotTurn(room);
      return;
    }

    if (action === 'pass') {
      if (room.phase !== 'playing') {
        replyJson(res, 409, jsonError('当前不是出牌阶段'));
        return;
      }
      if (room.turnSeat !== seat) {
        replyJson(res, 409, jsonError('还没轮到你不要'));
        return;
      }
      if (!room.currentCombo) {
        replyJson(res, 409, jsonError('这一轮必须先出牌，不能直接不要'));
        return;
      }
      disableAutoPlay(room, seat);
      commitPass(room, player);
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      scheduleBotTurn(room);
      return;
    }

    if (action === 'restart') {
      if (!(room.phase === 'ended' || room.phase === 'waiting')) {
        replyJson(res, 409, jsonError('当前不能重新开始'));
        return;
      }
      if (room.testMode && room.hostId !== playerId) {
        replyJson(res, 403, jsonError('测试模式只能由主机开始下一局'));
        return;
      }
      const requiredPlayers = modeOf(room).playerCount;
      if (playerCount(room) !== requiredPlayers || connectedCount(room) !== requiredPlayers) {
        replyJson(res, 409, jsonError(`需要 ${requiredPlayers} 名在线玩家才能重新开始`));
        return;
      }
      makeRound(room);
      pushHistory(room, modeOf(room).markerFlow ? '准备新一局地主标记流程' : '准备新一局叫分');
      replyJson(res, 200, { ok: true, state: buildState(room, playerId) });
      broadcast(room);
      scheduleBotTurn(room);
      return;
    }

    replyJson(res, 400, jsonError('未知操作'));
  } catch (error) {
    replyJson(res, 400, jsonError(error.message || '操作失败'));
  }
}

function handleEvents(req, res, query) {
  const roomCode = normalizeRoomCode(query.roomCode);
  const playerId = normalizePlayerId(query.playerId);
  const room = rooms.get(roomCode);
  if (!room || !room.players.has(playerId)) {
    replyJson(res, 404, jsonError('房间或玩家不存在'));
    return;
  }

  const prev = room.sse.get(playerId);
  if (prev && prev !== res) {
    try {
      if (prev.sseGzip) prev.sseGzip.end();
      prev.end();
    } catch (error) {
      // ignore
    }
  }

  const useGzip = acceptsGzip(res);
  const headers = {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  };
  if (useGzip) {
    headers['Content-Encoding'] = 'gzip';
    headers.Vary = 'Accept-Encoding';
  }
  res.writeHead(200, headers);
  if (useGzip) {
    const gzip = zlib.createGzip();
    gzip.pipe(res);
    res.sseGzip = gzip;
    gzip.write('retry: 2000\n\n');
    gzip.flush(zlib.constants.Z_SYNC_FLUSH);
  } else {
    res.write('retry: 2000\n\n');
  }
  room.sse.set(playerId, res);
  room.historyCursors.delete(playerId);
  const player = room.players.get(playerId);
  if (player) {
    player.connected = true;
  }
  sendEvent(res, 'state', buildState(room, playerId));

  const heartbeat = setInterval(() => {
    if (res.writableEnded) return;
    if (res.sseGzip) {
      res.sseGzip.write(': ping\n\n');
      res.sseGzip.flush(zlib.constants.Z_SYNC_FLUSH);
    } else {
      res.write(': ping\n\n');
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    if (res.sseGzip) {
      try {
        res.sseGzip.destroy();
      } catch (error) {
        // ignore
      }
    }
    if (room.sse.get(playerId) === res) {
      room.sse.delete(playerId);
    }
    const current = room.players.get(playerId);
    if (current) {
      current.connected = false;
      broadcast(room);
    }
  });
}

function localAddresses(port) {
  const results = [`http://localhost:${port}`];
  const nets = os.networkInterfaces();
  for (const net of Object.values(nets)) {
    for (const addr of net || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        results.push(`http://${addr.address}:${port}`);
      }
    }
  }
  return [...new Set(results)];
}

const server = http.createServer((req, res) => {
  const parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsed.pathname;

  if (req.method === 'GET' && pathname === '/') {
    serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
    return;
  }

  if (req.method === 'GET' && pathname === '/app.js') {
    serveFile(res, path.join(PUBLIC_DIR, 'app.js'));
    return;
  }

  if (req.method === 'GET' && pathname === '/rules-history.js') {
    serveFile(res, path.join(PUBLIC_DIR, 'rules-history.js'));
    return;
  }

  if (req.method === 'GET' && pathname === '/scoreboard.js') {
    serveFile(res, path.join(PUBLIC_DIR, 'scoreboard.js'));
    return;
  }

  if (req.method === 'GET' && pathname === '/room-admin.js') {
    serveFile(res, path.join(PUBLIC_DIR, 'room-admin.js'));
    return;
  }

  if (req.method === 'GET' && pathname === '/style.css') {
    serveFile(res, path.join(PUBLIC_DIR, 'style.css'));
    return;
  }

  if (req.method === 'POST' && pathname === '/api/join') {
    handleJoin(req, res);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/leave') {
    handleLeave(req, res);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/action') {
    handleAction(req, res);
    return;
  }

  if (req.method === 'GET' && pathname === '/api/events') {
    handleEvents(req, res, Object.fromEntries(parsed.searchParams.entries()));
    return;
  }

  if (req.method === 'GET' && pathname === '/api/archives') {
    const roomCode = normalizeRoomCode(parsed.searchParams.get('roomCode'));
    const playerId = normalizePlayerId(parsed.searchParams.get('playerId'));
    const room = rooms.get(roomCode);
    if (!room || !room.players.has(playerId)) {
      replyJson(res, 404, jsonError('房间或玩家不存在'));
      return;
    }
    replyJson(res, 200, { ok: true, archives: room.roundArchives });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`斗地主局域网服务已启动:`);
    for (const url of localAddresses(PORT)) {
      console.log(`  ${url}`);
    }
  });
}

module.exports = {
  GAME_MODES,
  AUTO_PLAY_PHASES,
  autoPlaySeatForPhase,
  createRoom,
  makeRound,
  getModeConfig,
  victoryNeeds,
  normalizeTestConfig,
  landlordGroupSizeFor,
  canBeatCurrent,
  FINISH_TRICK_POLICY,
  analyzeCombo,
  listCombos,
  canBeat,
  createCombo,
  createDeck,
  sortCards,
};
