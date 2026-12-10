const $ = (id) => document.getElementById(id);

const state = {
  roomCode: '',
  playerId: '',
  name: '',
  room: null,
  archives: null,
  archivesCount: null,
  historyBuf: [],
  historyBufRound: null,
  historyRenderedRound: null,
  historyRenderedCount: 0,
  selectedIds: new Set(),
  previewCombos: [],
  declaredKey: '',
  previewTimer: null,
  previewSeq: 0,
  previewLoading: false,
  source: null,
  chatTimer: null,
  dealTimer: null,
  bombTimer: null,
  lastDealRound: 0,
  lastBombSignature: '',
  hasRenderedRoom: false,
  closingPage: false,
  lastTurnPromptKey: '',
  turnPromptTimer: null,
  historyScrollTop: 0,
  autoPlayTicker: null,
  autoRestartTicker: null,
  autoPlayDeadline: 0,
  autoPlaySignature: '',
  recommendEnabled: false,
  autoSelectRecommend: false,
  autoSelectKey: '',
  giftTargetSeat: null,
  giftItemId: null,
  recommendation: null,
  recommendLoading: false,
  recommendSeq: 0,
  recommendKey: '',
  handInspectEnabled: false,
  debugExpanded: false,
  sideLandlordCollapsed: false,
  historyPage: 0,
};

const API_BASE = (() => {
  const origin = location.origin;
  return origin && origin !== 'null' ? origin : 'http://localhost:3000';
})();

const GIFTS = [
  { id: 'egg', name: '臭鸡蛋', price: 1, icon: '🥚' },
  { id: 'tomato', name: '烂番茄', price: 10, icon: '🍅' },
  { id: 'flower', name: '鲜花', price: 100, icon: '🌹' },
  { id: 'silver', name: '白银', price: 1000, icon: '🥈' },
  { id: 'gold', name: '黄金', price: 1000000, icon: '🥇' },
  { id: 'diamond', name: '钻石', price: 1000000000, icon: '💎' },
];

const roomInput = $('roomInput');
const nameInput = $('nameInput');
const modeInput = $('modeInput');
const modeHint = $('modeHint');
const modeMeta = $('modeMeta');
const testModeInput = $('testModeInput');
const debugInput = $('debugInput');
const joinScreen = $('joinScreen');
const gameShell = $('gameShell');
const joinBtn = $('joinBtn');
const joinTip = $('joinTip');
const statusText = $('statusText');
const roomBadge = $('roomBadge');
const rulesBtn = $('rulesBtn');
const historyBtn = $('historyBtn');
const scoreboardBtn = $('scoreboardBtn');
const roomAdminBtn = $('roomAdminBtn');
const seatSwitchBtn = $('seatSwitchBtn');
const copyLinkBtn = $('copyLinkBtn');
const leaveBtn = $('leaveBtn');
const rulesModal = $('rulesModal');
const rulesClose = $('rulesClose');
const rulesConfig = $('rulesConfig');
const rulesDeal = $('rulesDeal');
const rulesPlay = $('rulesPlay');
const rulesVictory = $('rulesVictory');
const historyModal = $('historyModal');
const historyClose = $('historyClose');
const historyPageLabel = $('historyPageLabel');
const historyModalScroll = $('historyModalScroll');
const historyPrevBtn = $('historyPrevBtn');
const historyNextBtn = $('historyNextBtn');
const historyExportBtn = $('historyExportBtn');
const phaseLabel = $('phaseLabel');
const modeLabel = $('modeLabel');
const turnLabel = $('turnLabel');
const landlordLabel = $('landlordLabel');
const landlordProgressLabel = $('landlordProgressLabel');
const farmerProgressLabel = $('farmerProgressLabel');
const playedByName = $('playedByName');
const playedByRole = $('playedByRole');
const playedCards = $('playedCards');
const playedComboLabel = $('playedComboLabel');
const baseScoreLabel = $('baseScoreLabel');
const multiplierLabel = $('multiplierLabel');
const settlementLabel = $('settlementLabel');
const scoreBoard = $('scoreBoard');
const firstPlayerPanel = $('firstPlayerPanel');
const testConfigPanel = $('testConfigPanel');
const centerPanel = $('centerPanel');
const centerColumn = $('centerColumn');
const debugEntry = $('debugEntry');
const sideLandlordToggle = $('sideLandlordToggle');
const handArea = $('handArea');
const centerBottomCardsWrap = $('centerBottomCardsWrap');
const centerBottomCards = $('centerBottomCards');
const sideBottomCardsWrap = $('sideBottomCardsWrap');
const sideBottomCards = $('sideBottomCards');
const cardCounter = $('cardCounter');
const historyScroll = $('historyScroll');
const historyRoundLabel = $('historyRoundLabel');
const saveHistoryBtn = $('saveHistoryBtn');
const turnPrompt = $('turnPrompt');
const debugPanel = $('debugPanel');
const debugHands = $('debugHands');
const debugToggle = $('debugToggle');
const autoPlayToggle = $('autoPlayToggle');
const recommendToggle = $('recommendToggle');
const keepAutoPlayToggle = $('keepAutoPlayToggle');
const autoplayBar = $('autoplayBar');
const autoplayTitle = $('autoplayTitle');
const autoplayCards = $('autoplayCards');
const autoplayCountdown = $('autoplayCountdown');
const cancelAutoPlayBtn = $('cancelAutoPlayBtn');
const dealAnimationLayer = $('dealAnimationLayer');
const bombAnimationLayer = $('bombAnimationLayer');
const hand = $('hand');
const handHint = $('handHint');
const handRecommend = $('handRecommend');
const handRecommendBody = $('handRecommendBody');
const autoSelectRecommend = $('autoSelectRecommend');
const handInspect = $('handInspect');
const handInspectGrid = $('handInspectGrid');
const handInspectToggle = $('handInspectToggle');
const giftPanel = $('giftPanel');
const giftScore = $('giftScore');
const giftTargets = $('giftTargets');
const giftList = $('giftList');
const giftSelection = $('giftSelection');
const giftSendBtn = $('giftSendBtn');
const giftAnimationLayer = $('giftAnimationLayer');
const myChatBubble = $('myChatBubble');
const actionBar = $('actionBar');
const actionTip = $('actionTip');
const opponents = $('opponents');
const chatForm = $('chatForm');
const chatInput = $('chatInput');

function loadSaved() {
  const queryRoom = new URLSearchParams(location.search).get('room') || '';
  const savedName = localStorage.getItem('ddz_name') || '';
  const savedRoom = queryRoom || localStorage.getItem('ddz_room') || '';
  const savedPlayerId = localStorage.getItem('ddz_playerId') || '';
  let savedMode = localStorage.getItem('ddz_mode') || 'classic3';
  if (savedMode === 'six3balance' || savedMode === 'six2') savedMode = 'six3';
  const savedDebug = localStorage.getItem('ddz_debug') === '1';
  const savedTestMode = localStorage.getItem('ddz_testmode') === '1';
  state.recommendEnabled = localStorage.getItem('ddz_recommend') === '1';
  state.autoSelectRecommend = localStorage.getItem('ddz_autoselect') === '1';
  state.handInspectEnabled = localStorage.getItem('ddz_inspect') === '1';
  if (autoSelectRecommend) autoSelectRecommend.checked = state.autoSelectRecommend;
  if (savedName) nameInput.value = savedName;
  if (savedRoom) roomInput.value = savedRoom;
  if ([...modeInput.options].some((option) => option.value === savedMode)) modeInput.value = savedMode;
  testModeInput.checked = savedTestMode;
  debugInput.checked = savedDebug;
  state.playerId = savedPlayerId;
  state.name = savedName;
  state.roomCode = savedRoom;
}

const MODE_META = {
  classic3: '1 副牌 · 1 地主',
  five2: '2 副牌 · 2 地主',
  six3: '3 副牌 · 2 地主',
  twelve6: '6 副牌 · 4 地主',
};

function updateModeHint() {
  const isTwelve = modeInput.value === 'twelve6';
  if (testModeInput) {
    testModeInput.disabled = isTwelve;
    if (isTwelve) testModeInput.checked = false;
  }
  const testMode = Boolean(testModeInput && testModeInput.checked);
  modeInput.disabled = testMode || Boolean(state.room);
  if (modeMeta) {
    modeMeta.textContent = testMode
      ? '3 副牌 · 2 地主'
      : (MODE_META[modeInput.value] || '');
  }
  // 模式详情统一放到“游戏模式”右侧，不再在下方显示绿色提示。
  if (modeHint) {
    modeHint.textContent = '';
    modeHint.classList.add('hidden');
  }
}

function setStatus(text) {
  statusText.textContent = text;
}

function setJoinTip(text) {
  joinTip.textContent = text;
}

function setActionTip(text, isError = false) {
  actionTip.textContent = text;
  actionTip.classList.toggle('hidden', !text);
  actionTip.classList.toggle('error', Boolean(text && isError));
}

function getShareBase() {
  const params = new URLSearchParams(location.search || '');
  const raw = params.get('shareBase');
  if (raw && /^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, '');
  return API_BASE;
}

function escapeRoomUrl(roomCode) {
  const base = getShareBase();
  return `${base}${location.pathname || '/'}?room=${encodeURIComponent(roomCode)}${location.hash || ''}`;
}

function clearSource() {
  if (state.source) {
    state.source.close();
    state.source = null;
  }
}

function closeBrowserPage() {
  if (state.closingPage) return;
  state.closingPage = true;
  clearSource();
  clearChatTimer();
  clearDealAnimation();
  clearBombAnimation();
  document.documentElement.classList.add('page-closed-root');
  document.body.classList.add('page-closed');
}

function restoreBrowserPage() {
  if (!state.closingPage) return;
  state.closingPage = false;
  document.documentElement.classList.remove('page-closed-root');
  document.body.classList.remove('page-closed');

  if (state.roomCode && state.playerId) {
    openStream();
  }
  render();
}

function requestRoomEscapeClose() {
  if (!state.room || !state.roomCode || !state.playerId || state.closingPage) return;

  const payload = JSON.stringify({
    roomCode: state.roomCode,
    playerId: state.playerId,
    action: 'escapeClose',
  });
  const beaconBody = new Blob([payload], { type: 'application/json' });

  if (!navigator.sendBeacon || !navigator.sendBeacon(`${API_BASE}/api/action`, beaconBody)) {
    fetch(`${API_BASE}/api/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  }

  closeBrowserPage();
}

function clearChatTimer() {
  if (state.chatTimer) {
    window.clearTimeout(state.chatTimer);
    state.chatTimer = null;
  }
}

function clearDealAnimation() {
  if (state.dealTimer) {
    window.clearTimeout(state.dealTimer);
    state.dealTimer = null;
  }
  dealAnimationLayer.innerHTML = '';
  dealAnimationLayer.classList.add('hidden');
  gameShell.classList.remove('dealing');
}

function clearBombAnimation() {
  if (state.bombTimer) {
    window.clearTimeout(state.bombTimer);
    state.bombTimer = null;
  }
  bombAnimationLayer.innerHTML = '';
  bombAnimationLayer.classList.add('hidden');
}

function clearTurnPrompt() {
  if (state.turnPromptTimer) {
    window.clearTimeout(state.turnPromptTimer);
    state.turnPromptTimer = null;
  }
  turnPrompt.classList.add('hidden');
  turnPrompt.classList.remove('show');
}

function clearAutoPlayTicker() {
  if (state.autoPlayTicker) {
    window.clearInterval(state.autoPlayTicker);
    state.autoPlayTicker = null;
  }
}

function clearAutoPlayUi() {
  clearAutoPlayTicker();
  if (state.autoRestartTicker) {
    window.clearInterval(state.autoRestartTicker);
    state.autoRestartTicker = null;
  }
  state.autoPlayDeadline = 0;
  state.autoPlaySignature = '';
  autoPlayToggle.classList.add('hidden');
  keepAutoPlayToggle.classList.add('hidden');
  autoplayBar.classList.add('hidden');
  autoplayCards.innerHTML = '';
  autoplayCountdown.textContent = '';
}

function showTurnPrompt() {
  clearTurnPrompt();
  turnPrompt.classList.remove('hidden');
  // 强制重排，确保每次轮到自己都能重播一次淡入。
  void turnPrompt.offsetWidth;
  turnPrompt.classList.add('show');
  state.turnPromptTimer = window.setTimeout(() => {
    turnPrompt.classList.remove('show');
    turnPrompt.classList.add('hidden');
    state.turnPromptTimer = null;
  }, 2000);
}

function resetLocalRoom(message = '已退出房间') {
  clearSource();
  clearChatTimer();
  clearDealAnimation();
  clearBombAnimation();
  clearTurnPrompt();
  clearAutoPlayUi();
  state.lastTurnPromptKey = '';
  state.historyScrollTop = 0;
  state.roomCode = '';
  state.playerId = '';
  state.room = null;
  state.archives = null;
  state.archivesCount = null;
  state.historyBuf = [];
  state.historyBufRound = null;
  state.historyRenderedRound = null;
  state.historyRenderedCount = 0;
  state.selectedIds.clear();
  resetPreview(false);
  state.lastDealRound = 0;
  state.lastBombSignature = '';
  state.hasRenderedRoom = false;
  state.historyPage = 0;
  rulesModal.classList.add('hidden');
  historyModal.classList.add('hidden');
  const scoreboardModalNode = $('scoreboardModal');
  if (scoreboardModalNode) scoreboardModalNode.classList.add('hidden');
  const roomAdminModalNode = $('roomAdminModal');
  if (roomAdminModalNode) roomAdminModalNode.classList.add('hidden');
  localStorage.removeItem('ddz_room');
  localStorage.removeItem('ddz_playerId');
  roomInput.value = '';
  updateModeHint();
  roomBadge.textContent = '未加入';
  copyLinkBtn.dataset.share = '';
  copyLinkBtn.disabled = true;
  leaveBtn.classList.add('hidden');
  rulesBtn.classList.add('hidden');
  historyBtn.classList.add('hidden');
  scoreboardBtn.classList.add('hidden');
  roomAdminBtn.classList.add('hidden');
  seatSwitchBtn.classList.add('hidden');
  setStatus('等待加入房间');
  setJoinTip(message);
  setActionTip('');
  const params = new URLSearchParams(location.search || '');
  params.delete('room');
  const query = params.toString();
  history.replaceState(null, '', `${location.pathname || '/'}${query ? `?${query}` : ''}${location.hash || ''}`);
  render();
}

function rankText(rank) {
  return {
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
  }[rank] || String(rank);
}

function suitColor(card) {
  if (card.rank >= 16) return 'joker';
  return card.suit === 'H' || card.suit === 'D' ? 'red' : 'black';
}

function cardDisplay(card) {
  return card.display || `${rankText(card.rank)}${card.suit || ''}`;
}

function suitSymbol(card) {
  return {
    S: '♠',
    H: '♥',
    C: '♣',
    D: '♦',
    SJ: '☆',
    BJ: '★',
  }[card.suit] || '';
}

function cardLabel(card) {
  return card.rank >= 16 ? (card.rank === 17 ? '大王' : '小王') : rankText(card.rank);
}

function cardFaceHtml(card, compact = false) {
  const label = escapeHtml(cardLabel(card));
  const suit = escapeHtml(suitSymbol(card));
  const centerText = card.rank >= 16 ? label : suit;
  const extraClass = compact ? ' compact' : '';
  return `
    <div class="card-corner top-left${extraClass}">
      <span class="card-rank">${label}</span>
    </div>
    <div class="card-face-center${extraClass}">
      <span>${centerText}</span>
    </div>
    <div class="card-corner bottom-right${extraClass}">
      <span class="card-rank">${label}</span>
    </div>
  `;
}

function suitOrder(card) {
  return {
    S: 0,
    H: 1,
    C: 2,
    D: 3,
    SJ: 4,
    BJ: 5,
  }[card.suit] ?? 99;
}

function displaySortedCards(cards) {
  return (cards || []).slice().sort((a, b) => {
    if (a.rank !== b.rank) return b.rank - a.rank;
    return suitOrder(a) - suitOrder(b);
  });
}

function playerBySeat(seat) {
  return state.room?.players?.find((player) => player && player.seat === seat) || null;
}

function playerNameBySeat(seat) {
  const player = playerBySeat(seat);
  return player ? player.name : '空位';
}

function turnName(seat) {
  if (seat === null || seat === undefined || seat < 0) return '-';
  return playerNameBySeat(seat);
}

function currentSeatPlayerName(seat) {
  return turnName(seat);
}

function activeTurnSeat(room) {
  if (!room) return null;
  if (room.phase === 'bidding') return room.bidTurnSeat;
  if (room.phase === 'landlordAssignment') return room.pendingAssignmentSeat;
  if (room.phase === 'landlordCardSelection') {
    const picking = (room.players || []).find((player) => player && !player.empty && player.pendingGroupPicks > 0);
    return picking ? picking.seat : null;
  }
  if (room.phase === 'playing') return room.turnSeat;
  return null;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function activeChatMessages(room = state.room) {
  const now = Date.now();
  return (room?.chatMessages || []).filter((message) => message.expiresAt > now);
}

function latestChatBySeat(seat) {
  const messages = activeChatMessages().filter((message) => message.seat === seat);
  return messages.length ? messages[messages.length - 1] : null;
}

function scheduleChatExpiry() {
  clearChatTimer();
  const messages = activeChatMessages();
  if (!messages.length) return;
  const nextExpiry = Math.min(...messages.map((message) => message.expiresAt));
  const delay = Math.max(0, nextExpiry - Date.now() + 30);
  state.chatTimer = window.setTimeout(() => {
    state.chatTimer = null;
    render();
  }, delay);
}

function shouldStartDealAnimation(room) {
  if (!room || room.round <= 0 || room.phase === 'waiting' || room.phase === 'ended') return false;
  if (!state.hasRenderedRoom) {
    state.lastDealRound = room.round;
    return false;
  }
  if (state.lastDealRound === room.round) return false;
  state.lastDealRound = room.round;
  return true;
}

function bombSignature(room) {
  const combo = room?.currentCombo;
  if (!combo || combo.type !== 'bomb') return '';
  return [
    room.round,
    room.lastPlaySeat,
    combo.key || '',
    combo.bombKind || '',
    combo.n || '',
    combo.m || '',
    combo.mainRank,
    combo.cardCount,
    combo.bigCount || '',
  ].join(':');
}

function shouldStartBombAnimation(room) {
  const signature = bombSignature(room);
  if (!signature) return false;
  if (!state.hasRenderedRoom) {
    state.lastBombSignature = signature;
    return false;
  }
  if (state.lastBombSignature === signature) return false;
  state.lastBombSignature = signature;
  return true;
}

function elementCenter(node, fallback) {
  const rect = node?.getBoundingClientRect();
  if (!rect || rect.width <= 0 || rect.height <= 0) return fallback;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

function playDealAnimation() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  clearDealAnimation();
  const start = elementCenter(centerPanel, { x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const targets = [...opponents.querySelectorAll('.seat-panel')]
    .map((node) => elementCenter(node, start));
  targets.push(elementCenter(hand, start));

  dealAnimationLayer.classList.remove('hidden');
  gameShell.classList.add('dealing');

  const dealt = Array(targets.length).fill(0);
  const totalCards = Math.max(42, targets.length * 10);
  const duration = 620;
  const gap = 32;
  let longest = 0;

  for (let index = 0; index < totalCards; index += 1) {
    const targetIndex = index % targets.length;
    const target = targets[targetIndex];
    const slot = dealt[targetIndex];
    dealt[targetIndex] += 1;

    const card = document.createElement('div');
    card.className = 'deal-card';
    card.style.left = `${start.x}px`;
    card.style.top = `${start.y}px`;
    dealAnimationLayer.appendChild(card);

    const jitterX = ((slot % 5) - 2) * 10;
    const jitterY = (Math.floor(slot / 5) - 1) * 6;
    const dx = target.x - start.x + jitterX;
    const dy = target.y - start.y + jitterY;
    const delay = index * gap;
    const rotate = (targetIndex - 1) * 10 + ((slot % 3) - 1) * 4;
    longest = Math.max(longest, delay + duration);

    card.animate(
      [
        {
          opacity: 0,
          transform: 'translate(-50%, -50%) scale(0.72) rotate(0deg)',
        },
        {
          opacity: 1,
          offset: 0.18,
          transform: 'translate(-50%, -50%) scale(0.88) rotate(0deg)',
        },
        {
          opacity: 0.12,
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.96) rotate(${rotate}deg)`,
        },
      ],
      {
        duration,
        delay,
        easing: 'cubic-bezier(0.2, 0.78, 0.2, 1)',
        fill: 'forwards',
      },
    );
  }

  state.dealTimer = window.setTimeout(() => {
    clearDealAnimation();
  }, longest + 180);
}

function playBombAnimation(combo = {}) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  clearBombAnimation();
  const center = elementCenter(centerPanel, { x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const isKing = combo.bombKind === 'king';
  const particleCount = isKing ? 30 : 22;
  const duration = isKing ? 1100 : 920;
  const coreLabel = combo.label || (isKing ? '王炸' : '炸弹');

  bombAnimationLayer.classList.remove('hidden');

  const burst = document.createElement('div');
  burst.className = `bomb-burst ${isKing ? 'rocket' : ''}`;
  burst.style.left = `${center.x}px`;
  burst.style.top = `${center.y}px`;
  burst.innerHTML = `
    <div class="bomb-flash"></div>
    <div class="bomb-ring one"></div>
    <div class="bomb-ring two"></div>
    <div class="bomb-core">${coreLabel}</div>
  `;
  bombAnimationLayer.appendChild(burst);

  for (let index = 0; index < particleCount; index += 1) {
    const spark = document.createElement('div');
    const angle = (Math.PI * 2 * index) / particleCount;
    const distance = (isKing ? 160 : 125) + (index % 5) * 18;
    const size = 5 + (index % 4) * 2;
    spark.className = 'bomb-spark';
    spark.style.left = `${center.x}px`;
    spark.style.top = `${center.y}px`;
    spark.style.width = `${size}px`;
    spark.style.height = `${size}px`;
    spark.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
    spark.style.setProperty('--dy', `${Math.sin(angle) * distance}px`);
    spark.style.animationDelay = `${(index % 6) * 12}ms`;
    bombAnimationLayer.appendChild(spark);
  }

  state.bombTimer = window.setTimeout(() => {
    clearBombAnimation();
  }, duration + 180);
}

function formatScore(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value ?? '');
  const text = Number.isInteger(number) ? String(number) : String(Number(number.toFixed(2)));
  return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatDelta(delta) {
  return `${delta >= 0 ? '+' : ''}${formatScore(delta)}`;
}

function renderSeat(node, seat, viewerSeat, playerTotal) {
  if (!seat || seat.empty) {
    node.innerHTML = '<div class="subtle">等待玩家加入</div>';
    node.classList.add('empty');
    return;
  }
  node.classList.remove('empty');
  const offset = (seat.seat - viewerSeat + playerTotal) % playerTotal;
  const positionText = offset === 1 ? '下家' : (offset === playerTotal - 1 ? '上家' : `${offset}位后`);
  const roleText = seat.isLandlord
    ? `地主${(seat.landlordEntitlement || 1) >= 2 ? `×${seat.landlordEntitlement}` : ''}`
    : '农民';
  const onlineText = seat.connected ? '在线' : '离线';
  const identityText = seat.isBot ? 'AI' : '真人';
  const safeName = escapeHtml(seat.name);
  const chat = latestChatBySeat(seat.seat);
  node.title = chat ? `${seat.name}：${chat.text}` : seat.name;
  node.innerHTML = `
    <div class="opponent-name" title="${safeName}">${safeName}</div>
    <div class="opponent-line2">
      <span class="opponent-position">${positionText}</span>
      <span class="opponent-role${seat.isLandlord ? ' landlord' : ''}">${roleText}</span>
    </div>
    <div class="opponent-line3">
      <span class="opponent-online${seat.connected ? ' live' : ' offline'}">${onlineText}</span>
      <span class="opponent-ai">${identityText}</span>
      ${seat.isYou ? '<span class="opponent-you">你</span>' : ''}
    </div>
  `;
}

function renderOpponents(room) {
  opponents.innerHTML = '';
  const total = room.mode?.playerCount || room.players.length;
  opponents.classList.toggle('many', total > 8);
  const activeSeat = activeTurnSeat(room);
  for (let offset = 1; offset < total; offset += 1) {
    const seatIndex = (room.viewerSeat + offset + total) % total;
    const node = document.createElement('div');
    node.className = 'seat-panel';
    node.dataset.seat = String(seatIndex);
    node.classList.toggle('active-turn', seatIndex === activeSeat);
    renderSeat(node, room.players[seatIndex], room.viewerSeat, total);
    opponents.appendChild(node);
  }
}

const OPENING_PHASES = new Set([
  'waiting',
  'bidding',
  'landlordAssignment',
  'landlordCardSelection',
  'firstPlayerSelection',
]);

function isOpeningLandlordCardsPhase(room) {
  return OPENING_PHASES.has(room.phase);
}

function renderLandlordCards(room) {
  const opening = isOpeningLandlordCardsPhase(room);
  centerBottomCardsWrap.classList.toggle('hidden', !opening);
  sideBottomCardsWrap.classList.toggle('hidden', opening);
  sideBottomCardsWrap.classList.toggle('collapsed', state.sideLandlordCollapsed);
  if (sideLandlordToggle) {
    sideLandlordToggle.textContent = state.sideLandlordCollapsed ? '+' : '−';
    sideLandlordToggle.setAttribute('aria-expanded', String(!state.sideLandlordCollapsed));
    sideLandlordToggle.title = state.sideLandlordCollapsed ? '展开地主牌' : '折叠地主牌';
  }
  centerBottomCards.innerHTML = '';
  sideBottomCards.innerHTML = '';
  const target = opening ? centerBottomCards : sideBottomCards;
  const groups = room.landlordGroups || [];
  if (!groups.length) {
    const empty = document.createElement('div');
    empty.className = 'subtle';
    empty.textContent = '暂无';
    target.appendChild(empty);
    return;
  }

  const me = playerBySeat(room.viewerSeat);
  const canClaim = room.phase === 'landlordCardSelection' && me?.pendingGroupPicks > 0;
  groups.forEach((group, groupIndex) => {
    const wrapper = document.createElement('div');
    wrapper.className = `landlord-group${group.claimedBy !== null ? ' claimed' : ''}`;

    const heading = document.createElement('div');
    heading.className = 'landlord-group-title';
    const owner = group.claimedBy === null ? '' : ` · ${playerNameBySeat(group.claimedBy)}`;
    heading.textContent = `第 ${groupIndex + 1} 组${owner}`;
    wrapper.appendChild(heading);

    const cardsNode = document.createElement('div');
    cardsNode.className = 'landlord-group-cards';
    for (const card of group.cards) {
      const node = document.createElement('div');
      if (card.hidden) {
        node.className = 'mini-card back';
        node.setAttribute('aria-label', '隐藏地主牌');
      } else {
        node.className = `mini-card ${suitColor(card)}`;
        node.innerHTML = cardFaceHtml(card, true);
      }
      cardsNode.appendChild(node);
    }
    wrapper.appendChild(cardsNode);

    if (canClaim && group.claimedBy === null) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'small-btn';
      button.textContent = `选择第 ${groupIndex + 1} 组`;
      button.addEventListener('click', () => sendAction('claimLandlordGroup', { groupId: group.id }));
      wrapper.appendChild(button);
    }
    target.appendChild(wrapper);
  });
}

function renderScoreBoard(room) {
  scoreBoard.innerHTML = '';
  scoreBoard.classList.toggle('two-columns', (room.mode?.playerCount || 0) > 6);
  const activeSeat = activeTurnSeat(room);
  const players = (room.players || [])
    .filter((player) => player && !player.empty)
    .slice()
    .sort((a, b) => a.seat - b.seat);
  const showFormula = room.phase === 'ended' && Boolean(room.settlement);
  for (const player of players) {
    const item = document.createElement('div');
    item.className = `score-item${player.isYou ? ' you' : ''}${player.isLandlord ? ' landlord' : ''}${player.seat === activeSeat ? ' active-turn' : ''}`;
    item.dataset.seat = String(player.seat);

    const nameWrap = document.createElement('div');
    nameWrap.className = 'score-name-wrap';
    const name = document.createElement('span');
    name.className = `score-name${player.isLandlord ? ' landlord-name' : ''}`;
    const nickname = document.createElement('span');
    nickname.className = 'score-nickname';
    nickname.textContent = player.name;
    name.appendChild(nickname);
    if (player.isLandlord) {
      const role = document.createElement('span');
      role.className = 'score-role';
      role.textContent = `·地主${(player.landlordEntitlement || 1) >= 2 ? `×${player.landlordEntitlement}` : ''}`;
      name.appendChild(role);
    }
    if (player.isYou) {
      const you = document.createElement('span');
      you.className = 'score-you';
      you.textContent = '（你）';
      name.appendChild(you);
    }
    const finish = document.createElement('span');
    finish.className = 'score-finish';
    if (player.finishedPosition) {
      const finishRole = document.createElement('span');
      finishRole.className = `score-finish-role${player.isLandlord ? ' landlord' : ''}`;
      finishRole.textContent = player.isLandlord ? '地主' : '农民';
      const finishRest = document.createElement('span');
      finishRest.className = 'score-finish-rest';
      finishRest.textContent = `·第${player.finishedPosition}出完`;
      finish.append(finishRole, finishRest);
    }
    const bombs = document.createElement('span');
    const bombCount = player.bombsPlayed || 0;
    bombs.className = `score-bombs${bombCount >= 3 ? ' hot' : ''}`;
    bombs.title = '本局打出的炸弹数';
    bombs.textContent = `💣 ${bombCount}`;
    nameWrap.append(name, finish, bombs);
    item.appendChild(nameWrap);

    if (showFormula) {
      const formula = document.createElement('span');
      formula.className = 'score-formula';
      if (typeof player.roundDelta === 'number') {
        const start = document.createElement('span');
        start.className = 'score-start';
        start.textContent = formatScore(player.roundStartScore);
        const delta = document.createElement('span');
        const deltaClass = player.roundDelta > 0 ? 'positive' : (player.roundDelta < 0 ? 'negative' : 'zero');
        delta.className = `score-delta ${deltaClass}`;
        delta.textContent = formatDelta(player.roundDelta);
        const eq = document.createElement('span');
        eq.className = 'score-op';
        eq.textContent = ' = ';
        const end = document.createElement('span');
        const endClass = player.score > 0 ? 'positive' : (player.score < 0 ? 'negative' : 'zero');
        end.className = `score-end ${endClass}`;
        end.textContent = formatScore(player.score);
        formula.append(start, delta, eq, end);
      } else {
        const value = document.createElement('span');
        value.className = 'score-end zero';
        value.textContent = `${formatScore(player.score)}（未参与本局）`;
        formula.appendChild(value);
      }
      item.appendChild(formula);
    } else {
      const cards = document.createElement('span');
      cards.className = 'score-cards';
      if (player.cardCount <= 2) cards.classList.add('danger');
      if (player.cardCount === 0) cards.classList.add('finished');
      cards.textContent = `${player.cardCount} 张`;

      const value = document.createElement('span');
      value.className = 'score-value';
      value.textContent = `${formatScore(player.score)} 分`;

      item.appendChild(cards);
      item.appendChild(value);
    }
    scoreBoard.appendChild(item);
  }
}

function renderMyChatBubble(room) {
  const chat = latestChatBySeat(room.viewerSeat);
  if (!chat) {
    myChatBubble.classList.add('hidden');
    myChatBubble.textContent = '';
    return;
  }
  myChatBubble.textContent = chat.text;
  myChatBubble.classList.remove('hidden');
}

function renderPlayedCards(room) {
  playedCards.innerHTML = '';
  const cards = displaySortedCards(room.currentCards || []);
  const combo = room.currentCombo;
  const player = room.lastPlaySeat === null || room.lastPlaySeat === undefined
    ? null
    : playerBySeat(room.lastPlaySeat);

  if (!cards.length || !combo) {
    playedByName.textContent = '本轮未开牌';
    playedByRole.classList.add('hidden');
    playedByRole.classList.remove('landlord', 'farmer');
    playedComboLabel.textContent = '';
    const empty = document.createElement('div');
    empty.className = 'subtle';
    empty.textContent = '等待出牌';
    playedCards.appendChild(empty);
    return;
  }

  const role = player?.isLandlord ? '地主' : '农民';
  playedByName.textContent = player?.name || '未知玩家';
  playedByRole.textContent = role;
  playedByRole.classList.remove('hidden', 'landlord', 'farmer');
  playedByRole.classList.add(player?.isLandlord ? 'landlord' : 'farmer');
  playedComboLabel.textContent = combo.label || '';

  for (const card of cards) {
    const node = document.createElement('div');
    node.className = `mini-card played ${suitColor(card)}`;
    node.innerHTML = cardFaceHtml(card, true);
    playedCards.appendChild(node);
  }
}

// 服务端按游标只下发新增历史事件；这里按 seq 合并去重，并让 room.history 保持为完整列表。
function mergeHistory(room) {
  if (!room) {
    state.historyBuf = [];
    state.historyBufRound = null;
    return;
  }
  const incoming = room.history || [];
  if (room.historyReset || state.historyBufRound !== room.round) {
    state.historyBuf = incoming.slice();
    state.historyBufRound = room.round;
  } else if (incoming.length) {
    const seen = new Set(state.historyBuf.map((entry) => entry.seq));
    state.historyBuf = state.historyBuf
      .concat(incoming.filter((entry) => !seen.has(entry.seq)))
      .sort((a, b) => a.seq - b.seq);
  }
  room.history = state.historyBuf;
}

function currentRoundEvents(room) {
  return (room.history || []).filter((entry) => entry.round === room.round && entry.event);
}

function eventCardsText(cards) {
  return displaySortedCards(cards || []).map((card) => cardDisplay(card)).join(' ');
}

function setupEventLines(event) {
  const players = (event.players || []).map((player) => (
    `${player.name}（${player.role}${player.entitlement > 1 ? `×${player.entitlement}` : ''}）`
  )).join('、');
  const groups = (event.landlordGroups || []).map((group) => (
    `${group.name || '未选择'}${group.role ? `（${group.role}）` : ''} 第${group.index}组：${eventCardsText(group.cards)}`
  )).join('；');
  return [
    `开局身份：${players}`,
    `地主牌：${groups}`,
  ];
}

function aiPreferenceEventText(event) {
  const preferences = (event.preferences || []).map((player) => {
    const scores = (player.groups || []).map((group) => `第${group.index}组 ${group.score}`).join(' / ');
    const preferred = player.preferredGroupId ? `偏好第${player.preferredGroupIndex}组` : '无明确偏好';
    return `${player.name}：${scores}，${preferred}`;
  }).join('；');
  const assignment = (event.assignment || []).map((item) => `${item.name} 第${item.index}组`).join('；');
  return `AI地主偏好：${preferences}；分配：${assignment}`;
}

function historyEventText(entry) {
  const event = entry.event || {};
  if (event.type === 'setup') {
    return setupEventLines(event).join('\r\n');
  }
  if (event.type === 'aiPreference') {
    return aiPreferenceEventText(event);
  }
  if (event.type === 'play') {
    return `${event.name}（${event.role}）——${event.comboLabel}：${event.cardText}`;
  }
  if (event.type === 'lowCards') {
    return `${event.name}（${event.role}）剩余 ${event.count} 张牌`;
  }
  if (event.type === 'finish') {
    return `${event.role}-${event.name}-已出完牌`;
  }
  if (event.type === 'victory') {
    return `${event.camp}阵营胜利`;
  }
  return entry.text || '';
}

function renderCardCounter(room) {
  const deckCount = room.mode?.deckCount || 1;
  const counts = room.playedCounts || {};
  const ranks = [17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3];
  cardCounter.innerHTML = '';

  for (const rank of ranks) {
    const total = rank >= 16 ? deckCount : deckCount * 4;
    const played = Math.min(total, counts[rank] || counts[String(rank)] || 0);
    const row = document.createElement('div');
    row.className = 'card-counter-row';

    const label = document.createElement('span');
    label.className = 'counter-label';
    label.textContent = rankText(rank);

    const blocks = document.createElement('span');
    blocks.className = 'counter-blocks';
    for (let index = 0; index < total; index += 1) {
      const block = document.createElement('span');
      block.className = `counter-block${index < played ? ' lit' : ''}`;
      blocks.appendChild(block);
    }

    const value = document.createElement('span');
    value.className = 'counter-value';
    value.classList.toggle('finished', played >= total);
    value.title = `已出 ${played} 张 / 剩余 ${Math.max(0, total - played)} 张 / 共 ${total} 张`;
    value.textContent = `${played}/${Math.max(0, total - played)}`;

    row.appendChild(label);
    row.appendChild(blocks);
    row.appendChild(value);
    cardCounter.appendChild(row);
  }
}

function historyLineNode(entry) {
  const event = entry.event;
  const line = document.createElement('div');
  line.className = `history-line ${event.type || ''}`;
  line.title = new Date(entry.ts).toLocaleString();
  if (event.type === 'setup') {
    const [roles, groups] = setupEventLines(event);
    line.innerHTML = `<b>${escapeHtml(roles.split('：')[0])}</b>：${escapeHtml(roles.split('：').slice(1).join('：'))}`
      + `<br><b>${escapeHtml(groups.split('：')[0])}</b>：${escapeHtml(groups.split('：').slice(1).join('：'))}`;
  } else if (event.type === 'aiPreference') {
    line.textContent = aiPreferenceEventText(event);
  } else if (event.type === 'play') {
    line.innerHTML = `<b>${escapeHtml(event.name)}（${escapeHtml(event.role)}）</b>`
      + `——${escapeHtml(event.comboLabel)}：${escapeHtml(event.cardText)}`;
  } else if (event.type === 'lowCards') {
    line.textContent = `${event.name}（${event.role}）剩余 ${event.count} 张牌`;
  } else if (event.type === 'finish') {
    line.textContent = `${event.role}-${event.name}-已出完牌`;
  } else if (event.type === 'victory') {
    line.textContent = `${event.camp}阵营胜利`;
  } else {
    line.textContent = entry.text || '';
  }
  return line;
}

function renderHistory(room) {
  const events = currentRoundEvents(room);
  const wasAtBottom = historyScroll.scrollHeight - historyScroll.scrollTop - historyScroll.clientHeight < 24;
  historyRoundLabel.textContent = `第 ${room.round} 局`;

  // 换局或历史被重置时整体重建，其余情况只追加新行，避免每帧重建全部 DOM。
  if (state.historyRenderedRound !== room.round || events.length < state.historyRenderedCount) {
    historyScroll.innerHTML = '';
    state.historyRenderedRound = room.round;
    state.historyRenderedCount = 0;
  }

  // 终局剩余牌行会随状态变化，整块重画；display:contents 让它不参与 flex 间距计算。
  const oldTail = historyScroll.querySelector('.history-tail');
  if (oldTail) oldTail.remove();

  if (!events.length) {
    if (!historyScroll.querySelector('.history-empty')) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = '本局还没有出牌记录';
      historyScroll.appendChild(empty);
    }
  } else {
    const placeholder = historyScroll.querySelector('.history-empty');
    if (placeholder) placeholder.remove();
    for (const entry of events.slice(state.historyRenderedCount)) {
      historyScroll.appendChild(historyLineNode(entry));
    }
    state.historyRenderedCount = events.length;
  }

  const remaining = room.remainingHands || [];
  if (remaining.length) {
    const tail = document.createElement('div');
    tail.className = 'history-tail';
    tail.style.display = 'contents';
    for (const hand of remaining) {
      const line = document.createElement('div');
      line.className = 'history-line remaining';
      const cards = displaySortedCards(hand.cards || []).map((card) => cardDisplay(card)).join(' ');
      line.innerHTML = `<b>${escapeHtml(hand.role)}-${escapeHtml(hand.name)}</b>`
        + `-剩余 ${hand.cards.length} 张：${escapeHtml(cards)}`;
      tail.appendChild(line);
    }
    historyScroll.appendChild(tail);
  }

  saveHistoryBtn.disabled = room.phase !== 'ended';
  saveHistoryBtn.classList.toggle('hidden', room.phase !== 'ended');
  historyScroll.scrollTop = wasAtBottom ? historyScroll.scrollHeight : state.historyScrollTop;
}

function localTimestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function saveHistory() {
  const room = state.room;
  if (!room) return;
  const events = currentRoundEvents(room);
  const mode = room.mode
    ? `${room.mode.playerCount} 人 · ${room.mode.deckCount} 副 · ${room.mode.landlordSlots} 地主`
      + `${room.mode.testMode
        ? `（测试模式：手牌${room.mode.farmerHandCount}/地主${room.roundSettings?.landlordWinNeed ?? room.testConfig?.landlordWinNeed ?? 1}`
          + `/农民${room.farmerWinNeed ?? room.testConfig?.farmerWinNeed ?? 'auto'}`
          + `/地主牌${room.roundSettings?.landlordCardsVisible === false ? '隐藏' : '可见'}）`
        : ''}`
    : '-';
  const lines = [
    '斗地主对局记录',
    `房间：${room.roomCode}`,
    `模式：${mode}`,
    `局数：第 ${room.round} 局`,
    `导出时间：${new Date().toLocaleString()}`,
    '',
  ];
  if (events.length) {
    for (const entry of events) lines.push(historyEventText(entry));
  } else {
    for (const entry of room.history || []) {
      if (entry.round === room.round) lines.push(entry.text);
    }
  }
  lines.push('');
  if (room.settlement) {
    lines.push(`结算：本局总分 ${formatScore(room.settlement.poolScore ?? room.settlement.unitScore ?? 0)}，`
      + `倍率 x${formatScore(room.settlement.multiplier)}，`
      + `${room.settlement.landlordWon ? '地主阵营获胜' : '农民阵营获胜'}`);
    for (const player of room.players || []) {
      if (!player || player.empty || typeof player.roundDelta !== 'number') continue;
      lines.push(`${player.name}：${formatScore(player.roundStartScore)} ${formatDelta(player.roundDelta)}`
        + ` = ${formatScore(player.score)}（打出 ${player.cardsPlayed || 0} 张，出完奖励 ${formatScore(player.finishBonus || 0)}）`);
    }
  }
  if (room.remainingHands && room.remainingHands.length) {
    lines.push('', '终局剩余手牌：');
    for (const hand of room.remainingHands) {
      const cards = displaySortedCards(hand.cards || []).map((card) => cardDisplay(card)).join(' ');
      lines.push(`${hand.role}-${hand.name}-剩余 ${hand.cards.length} 张：${cards}`);
    }
  }
  const blob = new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `斗地主-${room.roomCode}-第${room.round}局-${localTimestamp()}.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function renderDebugHands(room) {
  const hands = room.debugHands || [];
  const viewer = room.players?.[room.viewerSeat] || null;
  const isDebugViewer = Boolean(viewer?.isDebug);
  debugEntry.classList.toggle('hidden', !isDebugViewer);
  debugPanel.classList.toggle('hidden', !isDebugViewer || !state.debugExpanded);
  centerColumn.classList.toggle('debug-open', isDebugViewer && state.debugExpanded);
  debugPanel.classList.toggle('collapsed', !state.debugExpanded);
  const label = state.debugExpanded ? '收起' : '展开';
  debugToggle.innerHTML = `调试：AI 手牌 <span>${label}</span>`;
  debugHands.innerHTML = '';
  if (!hands.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = isDebugViewer ? '当前没有可展示的 AI 手牌' : '';
    debugHands.appendChild(empty);
    return;
  }
  for (const hand of hands) {
    const row = document.createElement('div');
    row.className = 'debug-row';
    const title = document.createElement('div');
    title.className = 'debug-row-title';
    title.textContent = `${hand.role} · ${hand.name}（${hand.cards.length} 张）`;
    row.appendChild(title);
    const cards = document.createElement('div');
    cards.className = 'debug-row-cards';
    for (const card of displaySortedCards(hand.cards || [])) {
      const node = document.createElement('div');
      node.className = `mini-card ${suitColor(card)}`;
      node.innerHTML = cardFaceHtml(card, true);
      cards.appendChild(node);
    }
    row.appendChild(cards);
    debugHands.appendChild(row);
  }
}

function updateAutoPlayCountdown() {
  if (!state.autoPlayDeadline) {
    autoplayCountdown.textContent = '';
    return;
  }
  const seconds = Math.max(0, Math.ceil((state.autoPlayDeadline - Date.now()) / 1000));
  const action = state.room?.autoPlayPreview?.action;
  autoplayCountdown.textContent = action === 'claimGroup'
    ? `${seconds} 秒后选组`
    : (action === 'firstPlayer'
      ? `${seconds} 秒后确认`
      : (action === 'keepLandlordAssignment' ? `${seconds} 秒后选择独龙` : `${seconds} 秒后出牌`));
}

function renderAutoPlay(room) {
  autoPlayToggle.classList.toggle('hidden', !room.canAutoPlay);
  autoPlayToggle.textContent = room.yourAutoPlay ? 'AI托管：开' : 'AI托管：关';
  autoPlayToggle.classList.toggle('selected', Boolean(room.yourAutoPlay));
  keepAutoPlayToggle.classList.toggle('hidden', !room.canKeepAutoPlay && !room.yourKeepAutoPlay);
  keepAutoPlayToggle.textContent = room.yourKeepAutoPlay ? '保持托管：开' : '保持托管：关';
  keepAutoPlayToggle.classList.toggle('selected', Boolean(room.yourKeepAutoPlay));

  const preview = room.autoPlayPreview;
  if (!preview) {
    autoplayBar.classList.add('hidden');
    autoplayCards.innerHTML = '';
    autoplayCountdown.textContent = '';
    state.autoPlayDeadline = 0;
    state.autoPlaySignature = '';
    clearAutoPlayTicker();
    return;
  }

  const signature = `${preview.seat}:${preview.deadline}:${preview.action}:${preview.groupId || ''}:${preview.firstSeat ?? ''}:${(preview.cards || []).map((card) => card.id).join(',')}`;
  if (signature !== state.autoPlaySignature) {
    state.autoPlaySignature = signature;
    state.autoPlayDeadline = Date.now() + (preview.remainingMs ?? Math.max(0, (preview.deadline || 0) - Date.now()));
  }
  if (preview.action === 'claimGroup') {
    autoplayTitle.textContent = `AI 选择：${preview.label || '地主牌组'}`;
  } else if (preview.action === 'keepLandlordAssignment') {
    autoplayTitle.textContent = `AI 选择：${preview.label || '自己保留全部地主名额（独龙）'}`;
  } else if (preview.action === 'firstPlayer') {
    autoplayTitle.textContent = `AI 决定：${preview.label || '首次出牌'}`;
  } else {
    autoplayTitle.textContent = preview.action === 'pass'
      ? 'AI 选择：不要'
      : `AI 已选牌：${preview.combo?.label || ''}`;
  }
  autoplayCards.innerHTML = '';
  for (const card of displaySortedCards(preview.cards || [])) {
    const node = document.createElement('div');
    node.className = `mini-card ${suitColor(card)}`;
    node.innerHTML = cardFaceHtml(card, true);
    autoplayCards.appendChild(node);
  }
  autoplayBar.classList.remove('hidden');
  updateAutoPlayCountdown();
  if (!state.autoPlayTicker) {
    state.autoPlayTicker = window.setInterval(updateAutoPlayCountdown, 200);
  }
}

function recommendationSignature(room) {
  const hand = (room.yourHand || []).map((card) => card.id).join(',');
  const groups = (room.landlordGroups || []).map((group) => `${group.id}:${group.claimedBy}`).join(',');
  const me = room.players?.[room.viewerSeat];
  return [
    room.phase,
    room.round,
    room.turnSeat,
    room.viewerSeat,
    (room.history || []).length,
    room.currentCombo?.key || '',
    hand,
    me?.pendingGroupPicks || 0,
    groups,
    (room.firstPlayerCandidates || []).join(','),
  ].join(':');
}

function renderRecommendationBody() {
  if (!handRecommendBody) return;
  handRecommendBody.innerHTML = '';
  const recommendation = state.recommendation;
  if (!recommendation) {
    const empty = document.createElement('span');
    empty.className = 'hand-recommend-empty';
    empty.textContent = state.recommendLoading ? '正在计算推荐…' : '暂无建议';
    handRecommendBody.appendChild(empty);
    return;
  }
  if (recommendation.action === 'pass') {
    const label = document.createElement('span');
    label.className = 'hand-recommend-label';
    label.textContent = '建议：不要（过牌）';
    handRecommendBody.appendChild(label);
    return;
  }
  if (recommendation.action === 'firstPlayer') {
    const label = document.createElement('span');
    label.className = 'hand-recommend-label';
    label.textContent = `建议：${recommendation.label || '由候选地主先出'}`;
    handRecommendBody.appendChild(label);
    return;
  }
  for (const card of displaySortedCards(recommendation.cards || [])) {
    const node = document.createElement('div');
    node.className = `mini-card ${suitColor(card)}`;
    node.innerHTML = cardFaceHtml(card, true);
    handRecommendBody.appendChild(node);
  }
  const label = document.createElement('span');
  label.className = 'hand-recommend-label';
  label.textContent = `建议：${recommendation.label || recommendation.combo?.label || '出牌'}`;
  handRecommendBody.appendChild(label);
}

function applyAutoRecommendation(force = false) {
  if (!state.autoSelectRecommend || !state.room || !state.recommendation) return;
  const recommendation = state.recommendation;
  if (recommendation.action !== 'play' || !Array.isArray(recommendation.cards)) return;
  const handIds = new Set((state.room.yourHand || []).map((card) => card.id));
  const ids = recommendation.cards.map((card) => card.id).filter((id) => handIds.has(id));
  if (!ids.length) return;
  const key = `${state.recommendKey}|${ids.slice().sort().join(',')}`;
  if (!force && state.autoSelectKey === key) return;
  state.autoSelectKey = key;
  const same = ids.length === state.selectedIds.size
    && ids.every((id) => state.selectedIds.has(id));
  if (same) return;
  state.selectedIds = new Set(ids);
  renderHand(state.room.yourHand || []);
  // 延后到当前渲染结束，避免在 render() 内部递归。
  window.setTimeout(() => {
    if (state.room) schedulePreview();
  }, 0);
}

async function requestRecommendation(room, signature) {
  const seq = state.recommendSeq + 1;
  state.recommendSeq = seq;
  state.recommendation = null;
  state.recommendLoading = true;
  renderRecommendationBody();
  try {
    const res = await fetch(`${API_BASE}/api/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode: state.roomCode,
        playerId: state.playerId,
        action: 'recommend',
      }),
    });
    if (seq !== state.recommendSeq) return;
    if (!res.ok) return;
    const data = await res.json();
    if (seq !== state.recommendSeq) return;
    if (state.recommendKey !== signature) return;
    state.recommendation = data.recommendation || null;
    state.recommendLoading = false;
    renderRecommendationBody();
    applyAutoRecommendation();
  } catch (error) {
    if (seq === state.recommendSeq) {
      state.recommendLoading = false;
      renderRecommendationBody();
    }
  }
}

function renderRecommendation(room, force = false) {
  if (!recommendToggle || !handRecommend) return;
  const inRoom = room && room.viewerSeat >= 0;
  recommendToggle.classList.toggle('hidden', !inRoom);
  recommendToggle.textContent = state.recommendEnabled ? 'AI建议：开' : 'AI建议：关';
  recommendToggle.classList.toggle('selected', state.recommendEnabled);
  handArea.classList.toggle('recommend-off', !inRoom || !state.recommendEnabled);
  if (!inRoom || !state.recommendEnabled) {
    handRecommend.classList.add('hidden');
    state.recommendation = null;
    state.recommendLoading = false;
    state.recommendKey = '';
    state.autoSelectKey = '';
    return;
  }
  handRecommend.classList.remove('hidden');
  const me = room.players?.[room.viewerSeat];
  const canPickGroup = room.phase === 'landlordCardSelection' && (me?.pendingGroupPicks || 0) > 0;
  const canPickFirst = room.phase === 'firstPlayerSelection'
    && (room.landlordSeats || []).includes(room.viewerSeat);
  const yourTurn = room.phase === 'playing' && room.turnSeat === room.viewerSeat;
  if (!canPickGroup && !canPickFirst && !yourTurn) {
    const waiting = room.phase === 'landlordCardSelection'
      ? '等待选择地主牌'
      : (room.phase === 'firstPlayerSelection' ? '等待地主选择首家' : '等待轮到你出牌');
    handRecommendBody.innerHTML = `<span class="hand-recommend-empty">${waiting}</span>`;
    state.recommendation = null;
    state.recommendLoading = false;
    state.recommendKey = '';
    return;
  }
  const signature = recommendationSignature(room);
  if (force || signature !== state.recommendKey) {
    state.recommendKey = signature;
    requestRecommendation(room, signature);
  } else {
    renderRecommendationBody();
  }
}

function renderHandInspect(room) {
  if (!handInspectToggle || !handInspect) return;
  const inRoom = Boolean(room && room.viewerSeat >= 0);
  handInspectToggle.classList.toggle('hidden', !inRoom);
  handInspectToggle.textContent = state.handInspectEnabled ? '检视手牌：开' : '检视手牌：关';
  handInspectToggle.classList.toggle('selected', state.handInspectEnabled);
  handInspect.classList.toggle('hidden', !inRoom || !state.handInspectEnabled);
  handArea.classList.toggle('inspect-open', inRoom && state.handInspectEnabled);
  if (!inRoom || !state.handInspectEnabled) return;

  const counts = {};
  for (const card of room.yourHand || []) counts[card.rank] = (counts[card.rank] || 0) + 1;
  const columns = [
    [17, 16, 15, 14, 13],
    [12, 11, 10, 9, 8],
    [7, 6, 5, 4, 3],
  ];
  handInspectGrid.innerHTML = '';
  for (const ranks of columns) {
    const col = document.createElement('div');
    col.className = 'hand-inspect-col';
    for (const rank of ranks) {
      const count = counts[rank] || 0;
      const row = document.createElement('div');
      row.className = 'hand-inspect-row';
      const label = document.createElement('span');
      label.textContent = rankText(rank);
      const value = document.createElement('span');
      const isBomb = rank >= 16 ? count >= 1 : count >= 4;
      value.className = `hand-inspect-count${count === 0 ? ' zero' : (isBomb ? ' bomb' : '')}`;
      value.textContent = `× ${count}`;
      row.append(label, value);
      col.appendChild(row);
    }
    handInspectGrid.appendChild(col);
  }
}

function renderGiftPanel(room) {
  if (!giftPanel) return;
  const inRoom = Boolean(room && room.viewerSeat >= 0);
  giftPanel.classList.toggle('hidden', !inRoom);
  if (!inRoom) return;
  const me = room.players?.[room.viewerSeat];
  const myScore = Number.isFinite(me?.score) ? me.score : 0;
  giftScore.textContent = `我的分数 ${formatScore(myScore)}`;
  const targets = (room.players || []).filter(
    (player) => player && !player.empty && player.seat !== room.viewerSeat,
  );
  if (!targets.some((player) => player.seat === state.giftTargetSeat)) {
    state.giftTargetSeat = null;
  }
  giftTargets.innerHTML = '';
  for (const player of targets) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `gift-target${player.seat === state.giftTargetSeat ? ' selected' : ''}`;
    button.title = player.isBot ? `${player.name}（AI）` : player.name;
    button.textContent = player.name;
    button.addEventListener('click', () => {
      state.giftTargetSeat = player.seat;
      renderGiftPanel(state.room);
    });
    giftTargets.appendChild(button);
  }

  const gift = GIFTS.find((item) => item.id === state.giftItemId) || null;
  giftList.innerHTML = '';
  for (const item of GIFTS) {
    const button = document.createElement('button');
    button.type = 'button';
    const affordable = myScore >= item.price;
    button.className = `gift-item${item.id === state.giftItemId ? ' selected' : ''}${affordable ? '' : ' disabled'}`;
    button.disabled = !affordable;
    button.title = affordable ? `${item.name}（${formatScore(item.price)} 分）` : '分数不足';
    const icon = document.createElement('span');
    icon.className = 'gift-icon';
    icon.textContent = item.icon;
    const name = document.createElement('span');
    name.className = 'gift-name';
    name.textContent = item.name;
    const price = document.createElement('span');
    price.className = 'gift-price';
    price.textContent = formatScore(item.price);
    button.append(icon, name, price);
    button.addEventListener('click', () => {
      state.giftItemId = item.id;
      renderGiftPanel(state.room);
    });
    giftList.appendChild(button);
  }

  const target = targets.find((player) => player.seat === state.giftTargetSeat) || null;
  const canSend = Boolean(target && gift && myScore >= gift.price);
  giftSelection.textContent = target && gift
    ? `→ ${target.name} · ${gift.name}（${formatScore(gift.price)} 分）`
    : '请选择玩家和礼物';
  giftSendBtn.disabled = !canSend;
  giftSendBtn.textContent = target && gift && !canSend ? '分数不足' : '投掷';
  giftSendBtn.onclick = () => {
    if (!canSend) return;
    sendAction('gift', { targetSeat: state.giftTargetSeat, itemId: state.giftItemId });
  };
}

function giftSeatAnchor(seat) {
  if (seat === state.room?.viewerSeat) return handArea;
  return document.querySelector(`#opponents .seat-panel[data-seat="${seat}"]`)
    || document.querySelector(`#scoreBoard .score-item[data-seat="${seat}"]`)
    || centerPanel;
}

function giftFloat(text, rect, kind) {
  const node = document.createElement('div');
  node.className = `gift-score-float ${kind}`;
  node.textContent = text;
  node.style.left = `${rect.left + rect.width / 2}px`;
  node.style.top = `${rect.top + rect.height * 0.28}px`;
  giftAnimationLayer.appendChild(node);
  window.setTimeout(() => node.remove(), 1050);
}

function giftSplat(rect, itemId) {
  const isMessy = itemId === 'egg' || itemId === 'tomato';
  const wrap = document.createElement('div');
  wrap.className = `gift-splat${isMessy ? ' messy' : ' sparkle'}`;
  wrap.style.left = `${rect.left + rect.width / 2}px`;
  wrap.style.top = `${rect.top + rect.height / 2}px`;
  const core = document.createElement('span');
  core.className = 'gift-splat-core';
  core.textContent = isMessy ? '💥' : '✨';
  wrap.appendChild(core);
  const count = isMessy ? 10 : 6;
  for (let index = 0; index < count; index += 1) {
    const particle = document.createElement('span');
    particle.className = 'gift-particle';
    const angle = (Math.PI * 2 * index) / count + Math.random() * 0.4;
    const distance = 22 + Math.random() * 30;
    particle.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
    particle.style.setProperty('--dy', `${Math.sin(angle) * distance}px`);
    particle.style.background = isMessy
      ? ['#f4c542', '#f28c28', '#d94841', '#f7e3a1'][index % 4]
      : ['#f5d76e', '#fff4c2', '#b8e0ff'][index % 3];
    wrap.appendChild(particle);
  }
  giftAnimationLayer.appendChild(wrap);
  window.setTimeout(() => wrap.remove(), 900);
}

function playGiftAnimation(gift) {
  if (!giftAnimationLayer || !gift || !state.room) return;
  const from = giftSeatAnchor(gift.fromSeat);
  const to = giftSeatAnchor(gift.toSeat);
  if (!from || !to) return;
  const fromRect = from.getBoundingClientRect();
  const toRect = to.getBoundingClientRect();
  const item = GIFTS.find((entry) => entry.id === gift.itemId) || GIFTS[0];
  giftAnimationLayer.classList.remove('hidden');
  const fly = document.createElement('div');
  fly.className = 'gift-fly';
  fly.textContent = item.icon;
  fly.style.left = `${fromRect.left + fromRect.width / 2}px`;
  fly.style.top = `${fromRect.top + fromRect.height / 2}px`;
  giftAnimationLayer.appendChild(fly);
  giftFloat(`-${formatScore(gift.price)} 分`, fromRect, 'negative');
  const dx = (toRect.left + toRect.width / 2) - (fromRect.left + fromRect.width / 2);
  const dy = (toRect.top + toRect.height / 2) - (fromRect.top + fromRect.height / 2);
  const lift = Math.max(48, Math.min(150, Math.abs(dx) * 0.18 + 48));
  const duration = 900;
  const animation = fly.animate([
    { transform: 'translate(-50%, -50%) scale(0.65) rotate(0deg)', opacity: 0 },
    { transform: 'translate(-50%, -50%) scale(1.05) rotate(0deg)', opacity: 1, offset: 0.12 },
    {
      transform: `translate(calc(-50% + ${dx * 0.52}px), calc(-50% + ${dy * 0.52 - lift}px)) scale(1.12) rotate(180deg)`,
      opacity: 1,
      offset: 0.58,
    },
    {
      transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.85) rotate(360deg)`,
      opacity: 1,
    },
  ], { duration, easing: 'cubic-bezier(0.22, 0.72, 0.25, 1)' });
  animation.onfinish = () => {
    fly.remove();
    giftFloat(`+${formatScore(gift.price)} 分`, toRect, 'positive');
    giftSplat(toRect, gift.itemId);
    to.classList.add('gift-received');
    window.setTimeout(() => to.classList.remove('gift-received'), 700);
    if (!giftAnimationLayer.children.length) giftAnimationLayer.classList.add('hidden');
  };
}

function maybeShowTurnPrompt(room) {
  if (room.yourAutoPlay || room.autoPlayPreview) {
    clearTurnPrompt();
    return;
  }
  if (room.phase !== 'playing' || room.turnSeat !== room.viewerSeat) {
    if (state.turnPromptTimer || turnPrompt.classList.contains('show')) clearTurnPrompt();
    return;
  }
  const key = `${room.round}:${room.turnSeat}:${(room.history || []).length}:${room.currentCombo?.key || ''}`;
  if (state.lastTurnPromptKey === key) return;
  state.lastTurnPromptKey = key;
  showTurnPrompt();
}

function resetPreview(renderNow = false) {
  if (state.previewTimer) {
    window.clearTimeout(state.previewTimer);
    state.previewTimer = null;
  }
  state.previewSeq += 1;
  state.previewCombos = [];
  state.declaredKey = '';
  state.previewLoading = false;
  if (renderNow) render();
}

function schedulePreview() {
  if (state.previewTimer) {
    window.clearTimeout(state.previewTimer);
    state.previewTimer = null;
  }
  state.previewSeq += 1;
  state.previewCombos = [];
  state.declaredKey = '';
  state.previewLoading = false;

  const room = state.room;
  if (!room || room.phase !== 'playing' || room.turnSeat !== room.viewerSeat || !state.selectedIds.size) {
    render();
    return;
  }

  state.previewLoading = true;
  render();
  state.previewTimer = window.setTimeout(() => {
    state.previewTimer = null;
    requestPreview();
  }, 120);
}

async function requestPreview() {
  const room = state.room;
  if (!room || room.phase !== 'playing' || room.turnSeat !== room.viewerSeat) {
    resetPreview(true);
    return;
  }
  const ids = [...state.selectedIds];
  if (!ids.length) {
    resetPreview(true);
    return;
  }
  const seq = state.previewSeq;
  try {
    const res = await fetch(`${API_BASE}/api/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode: state.roomCode,
        playerId: state.playerId,
        action: 'preview',
        cardIds: ids,
      }),
    });
    const data = await res.json();
    if (seq !== state.previewSeq) return;
    state.previewLoading = false;
    if (!res.ok || !data.ok) {
      state.previewCombos = [];
      state.declaredKey = '';
      render();
      return;
    }
    state.previewCombos = Array.isArray(data.combos) ? data.combos : [];
    const playable = state.previewCombos.filter((combo) => combo.beatsCurrent);
    if (playable.length === 1) {
      state.declaredKey = playable[0].key;
    } else if (!playable.some((combo) => combo.key === state.declaredKey)) {
      state.declaredKey = '';
    }
    render();
  } catch (error) {
    if (seq !== state.previewSeq) return;
    state.previewLoading = false;
    state.previewCombos = [];
    state.declaredKey = '';
    render();
  }
}

function handleHandCardClick(card) {
  if (state.selectedIds.has(card.id)) {
    state.selectedIds.delete(card.id);
  } else {
    state.selectedIds.add(card.id);
  }
  schedulePreview();
}

function renderHand(cards, animateDeal = false) {
  hand.innerHTML = '';
  const handIds = new Set(cards.map((card) => card.id));
  for (const id of [...state.selectedIds]) {
    if (!handIds.has(id)) state.selectedIds.delete(id);
  }
  const selectedCount = state.selectedIds.size;
  handHint.textContent = selectedCount > 0 ? `已选择 ${selectedCount} 张` : '未选择牌';
  displaySortedCards(cards).forEach((card, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card ${suitColor(card)}${state.selectedIds.has(card.id) ? ' selected' : ''}${animateDeal ? ' dealt-in' : ''}${card.isLandlordMarker ? ' landlord-marker' : ''}`;
    if (animateDeal) {
      btn.style.animationDelay = `${180 + Math.min(index, 20) * 28}ms`;
    }
    btn.dataset.id = card.id;
    btn.setAttribute('aria-pressed', state.selectedIds.has(card.id) ? 'true' : 'false');
    btn.innerHTML = `${cardFaceHtml(card)}${card.isLandlordMarker ? '<span class="hand-marker-tag">地主标记</span>' : ''}`;
    btn.addEventListener('click', () => handleHandCardClick(card));
    hand.appendChild(btn);
  });
}

function renderTestConfig(room) {
  if (!testConfigPanel) return;
  const show = room.testMode && (room.phase === 'waiting' || room.phase === 'ended');
  testConfigPanel.classList.toggle('hidden', !show);
  testConfigPanel.innerHTML = '';
  if (!show) return;

  const config = room.testConfig || {
    farmerHandCount: room.mode?.farmerHandCount || 25,
    landlordWinNeed: 1,
    farmerWinNeed: 'auto',
    landlordCardsVisible: true,
  };
  const draft = { ...config };
  const editable = Boolean(room.canEditTestConfig);
  const playerCount = room.mode?.playerCount || 6;
  const deckCount = room.mode?.deckCount || 3;
  const landlordSlots = room.mode?.landlordSlots || 2;
  const groupSize = (farmerHand) => {
    const pool = 54 * deckCount - playerCount * farmerHand;
    return pool > 0 && pool % landlordSlots === 0 ? pool / landlordSlots : null;
  };

  const title = document.createElement('div');
  title.className = 'test-config-title';
  title.textContent = `测试模式 · 下一局配置${editable ? '（主机可改）' : '（由主机设置）'}`;
  testConfigPanel.appendChild(title);

  const grid = document.createElement('div');
  grid.className = 'test-config-grid';
  const push = () => sendAction('setTestConfig', { config: { ...draft } });
  const addField = (label, node) => {
    const field = document.createElement('label');
    field.className = 'test-config-field';
    const span = document.createElement('span');
    span.textContent = label;
    field.appendChild(span);
    field.appendChild(node);
    grid.appendChild(field);
  };
  const makeSelect = (value, options, onChange) => {
    const select = document.createElement('select');
    select.disabled = !editable;
    for (const option of options) {
      const node = document.createElement('option');
      node.value = String(option.value);
      node.textContent = option.label;
      select.appendChild(node);
    }
    select.value = String(value);
    select.addEventListener('change', () => {
      draft[onChange] = select.value;
      if (onChange === 'farmerHandCount') draft.farmerHandCount = Number(select.value);
      if (onChange === 'landlordWinNeed') draft.landlordWinNeed = Number(select.value);
      if (onChange === 'farmerWinNeed') {
        draft.farmerWinNeed = select.value === 'auto' ? 'auto' : Number(select.value);
      }
      if (onChange === 'landlordCardsVisible') draft.landlordCardsVisible = select.value === '1';
      push();
    });
    return select;
  };

  const handOptions = [23, 24, 25, 26].map((hand) => {
    const size = groupSize(hand);
    return { value: hand, label: `${hand} 张（地主组 ${size === null ? '?' : size} 张）` };
  });
  addField('农民手牌', makeSelect(config.farmerHandCount, handOptions, 'farmerHandCount'));
  addField('地主胜利条件', makeSelect(config.landlordWinNeed, [
    { value: 1, label: '1 个名额（标准）' },
    { value: 2, label: '2 个名额全部出完' },
  ], 'landlordWinNeed'));
  addField('农民胜利条件', makeSelect(config.farmerWinNeed === undefined ? 'auto' : config.farmerWinNeed, [
    { value: 'auto', label: '自动（普通 2 / 独龙 3）' },
    { value: 2, label: '固定 2 人' },
    { value: 3, label: '固定 3 人' },
  ], 'farmerWinNeed'));
  addField('地主牌可见', makeSelect(config.landlordCardsVisible === false ? 0 : 1, [
    { value: 1, label: '可见（选组前公开）' },
    { value: 0, label: '隐藏（盲选）' },
  ], 'landlordCardsVisible'));
  testConfigPanel.appendChild(grid);

  const farmerWinText = config.farmerWinNeed === 'auto' || config.farmerWinNeed === undefined
    ? '自动（普通 2 人 / 独龙 3 人）'
    : `${config.farmerWinNeed} 人`;
  const size = groupSize(config.farmerHandCount);
  const summary = document.createElement('div');
  summary.className = 'test-config-summary';
  summary.textContent = `地主手牌 ${config.farmerHandCount} + ${size === null ? '?' : size} = ${config.farmerHandCount + (size || 0)} 张`
    + `（独龙 ${config.farmerHandCount} + ${size === null ? '?' : size * 2} = ${config.farmerHandCount + (size || 0) * 2} 张）；`
    + `地主需 ${config.landlordWinNeed} 个名额；农民需 ${farmerWinText}；地主牌${config.landlordCardsVisible === false ? '隐藏' : '可见'}。`;
  testConfigPanel.appendChild(summary);

  if (room.phase === 'ended' && room.autoRestartAt) {
    const seconds = Math.max(0, Math.ceil((room.autoRestartAt - Date.now()) / 1000));
    const auto = document.createElement('div');
    auto.className = 'test-config-summary';
    auto.textContent = `保持 AI 托管已开启：约 ${seconds} 秒后自动开始下一局（主机可取消“保持托管”）。`;
    testConfigPanel.appendChild(auto);
  }
}

function renderActions(room) {
  if (state.autoRestartTicker && !room.autoRestartAt) {
    window.clearInterval(state.autoRestartTicker);
    state.autoRestartTicker = null;
  }
  actionBar.innerHTML = '';
  firstPlayerPanel.innerHTML = '';
  firstPlayerPanel.classList.add('hidden');
  const phase = room.phase;
  const mySeat = room.viewerSeat;
  const me = playerBySeat(mySeat);
  const isMyTurn = mySeat !== -1 && room.turnSeat === mySeat;
  const isMyBidTurn = mySeat !== -1 && room.bidTurnSeat === mySeat;
  const hasSelection = state.selectedIds.size > 0;

  if (phase === 'waiting') {
    const requiredPlayers = room.mode?.playerCount || 3;
    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'primary-btn';
    if (room.testMode && !room.isHost) {
      startBtn.textContent = '等待主机开始';
    } else {
      startBtn.textContent = room.canStart ? (room.testMode ? '开始对局（应用测试配置）' : '开始对局') : `等待 ${requiredPlayers} 名在线玩家`;
    }
    startBtn.disabled = !room.canStart;
    startBtn.addEventListener('click', () => sendAction('start'));
    actionBar.appendChild(startBtn);

    const emptySeats = (room.players || []).filter((player) => player && player.empty).length;
    if (emptySeats > 0) {
      const botBtn = document.createElement('button');
      botBtn.type = 'button';
      botBtn.className = 'small-btn';
      botBtn.textContent = emptySeats > 1 ? `补齐 ${emptySeats} 个模拟用户` : '补 1 个模拟用户';
      botBtn.addEventListener('click', () => sendAction('addBots'));
      actionBar.appendChild(botBtn);
    }
    return;
  }

  if (phase === 'bidding') {
    if (!isMyBidTurn) {
      const tip = document.createElement('div');
      tip.className = 'subtle';
      tip.textContent = `等待 ${currentSeatPlayerName(room.bidTurnSeat)} 叫分`;
      actionBar.appendChild(tip);
      return;
    }
    [0, 1, 2, 3].forEach((score) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = score === 3 ? 'primary-btn' : 'small-btn';
      btn.textContent = score === 0 ? '不叫' : `${score} 分`;
      btn.addEventListener('click', () => sendAction('bid', { score }));
      actionBar.appendChild(btn);
    });
    return;
  }

  if (phase === 'landlordAssignment') {
    if (room.pendingAssignmentSeat !== mySeat) {
      const tip = document.createElement('div');
      tip.className = 'subtle';
      tip.textContent = `等待 ${playerNameBySeat(room.pendingAssignmentSeat)} 决定是否指定地主`;
      actionBar.appendChild(tip);
      return;
    }
    for (const candidate of room.players.filter((player) => player && !player.empty
      && player.seat !== mySeat && !player.isLandlord && player.markerCount === 0)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'small-btn';
      btn.textContent = `指定 ${candidate.name} 为地主`;
      btn.addEventListener('click', () => sendAction('assignLandlord', { targetSeat: candidate.seat }));
      actionBar.appendChild(btn);
    }
    const keepBtn = document.createElement('button');
    keepBtn.type = 'button';
    keepBtn.className = 'primary-btn';
    keepBtn.textContent = `自己保留 ${me?.landlordEntitlement || 2} 个地主名额`;
    keepBtn.addEventListener('click', () => sendAction('assignLandlord', { targetSeat: null }));
    actionBar.appendChild(keepBtn);
    return;
  }

  if (phase === 'landlordCardSelection') {
    const tip = document.createElement('div');
    tip.className = 'subtle';
    tip.textContent = me?.pendingGroupPicks > 0
      ? `请在上方选择 ${me.pendingGroupPicks} 组地主牌`
      : '等待地主选完分组地主牌';
    actionBar.appendChild(tip);
    return;
  }

  if (phase === 'firstPlayerSelection') {
    if (!me?.isLandlord) {
      const tip = document.createElement('div');
      tip.className = 'subtle';
      tip.textContent = '等待地主决定首次出牌玩家';
      actionBar.appendChild(tip);
      return;
    }
    firstPlayerPanel.classList.remove('hidden');
    const title = document.createElement('div');
    title.className = 'first-player-choice-title';
    title.textContent = '地主到下一地主之间的农民数相同，请选择首位出牌者';
    firstPlayerPanel.appendChild(title);
    for (const candidateSeat of room.firstPlayerCandidates || []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = candidateSeat === mySeat ? 'primary-btn' : 'small-btn';
      btn.textContent = `由 ${playerNameBySeat(candidateSeat)} 先出`;
      btn.addEventListener('click', () => sendAction('selectFirstPlayer', { firstSeat: candidateSeat }));
      firstPlayerPanel.appendChild(btn);
    }
    return;
  }

  if (phase === 'playing') {
    if (!isMyTurn) {
      const tip = document.createElement('div');
      tip.className = 'subtle';
      tip.textContent = `等待 ${currentSeatPlayerName(room.turnSeat)} 出牌`;
      actionBar.appendChild(tip);
      return;
    }

    if (state.previewLoading) {
      const tip = document.createElement('div');
      tip.className = 'subtle';
      tip.textContent = '正在分析牌型...';
      actionBar.appendChild(tip);
    } else if (state.previewCombos.length) {
      const panel = document.createElement('div');
      panel.className = 'declaration-panel';
      const title = document.createElement('div');
      title.className = 'declaration-title';
      title.textContent = state.previewCombos.length > 1 ? '选择牌型声明' : '牌型声明';
      panel.appendChild(title);
      for (const combo of state.previewCombos) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'small-btn declaration-btn';
        btn.classList.toggle('selected', state.declaredKey === combo.key);
        btn.textContent = combo.beatsCurrent ? combo.label : `${combo.label}（压不过）`;
        btn.disabled = !combo.beatsCurrent;
        btn.addEventListener('click', () => {
          state.declaredKey = combo.key;
          render();
        });
        panel.appendChild(btn);
      }
      actionBar.appendChild(panel);
    } else if (hasSelection) {
      const tip = document.createElement('div');
      tip.className = 'subtle';
      tip.textContent = '当前选牌不构成合法牌型';
      actionBar.appendChild(tip);
    }

    const selectedCombo = state.previewCombos.find((combo) => combo.key === state.declaredKey);
    const canPlay = hasSelection
      && !state.previewLoading
      && Boolean(selectedCombo)
      && selectedCombo.beatsCurrent;

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'primary-btn';
    playBtn.textContent = '出牌';
    playBtn.disabled = !canPlay;
    playBtn.addEventListener('click', () => sendAction('play', {
      cardIds: [...state.selectedIds],
      declaredKey: state.declaredKey,
    }));
    actionBar.appendChild(playBtn);

    const passBtn = document.createElement('button');
    passBtn.type = 'button';
    passBtn.className = 'small-btn';
    passBtn.textContent = '不要';
    passBtn.disabled = !room.currentCombo;
    passBtn.addEventListener('click', () => sendAction('pass'));
    actionBar.appendChild(passBtn);

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'small-btn';
    clearBtn.textContent = '清空';
    clearBtn.addEventListener('click', () => {
      state.selectedIds.clear();
      resetPreview(false);
      render();
    });
    actionBar.appendChild(clearBtn);
    return;
  }

  if (phase === 'ended') {
    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'primary-btn';
    restartBtn.textContent = room.canRestart ? '再来一局' : '等待玩家重连';
    restartBtn.disabled = !room.canRestart;
    restartBtn.addEventListener('click', () => sendAction('restart'));
    actionBar.appendChild(restartBtn);
    if (room.autoRestartAt) {
      const tip = document.createElement('div');
      tip.className = 'subtle';
      tip.id = 'autoRestartTip';
      tip.textContent = '保持 AI 托管：即将自动开始下一局';
      actionBar.appendChild(tip);
      if (!state.autoRestartTicker) {
        state.autoRestartTicker = window.setInterval(() => {
          const node = $('autoRestartTip');
          if (!node || !state.room?.autoRestartAt) {
            window.clearInterval(state.autoRestartTicker);
            state.autoRestartTicker = null;
            return;
          }
          const seconds = Math.max(0, Math.ceil((state.room.autoRestartAt - Date.now()) / 1000));
          node.textContent = `保持 AI 托管：${seconds} 秒后自动开始下一局`;
        }, 200);
      }
    }
  }
}

function render() {
  const room = state.room;
  if (!room) {
    joinScreen.classList.remove('hidden');
    gameShell.classList.add('hidden');
    roomBadge.textContent = '未加入';
    copyLinkBtn.disabled = true;
    leaveBtn.classList.add('hidden');
    rulesBtn.classList.add('hidden');
    historyBtn.classList.add('hidden');
    scoreboardBtn.classList.add('hidden');
    roomAdminBtn.classList.add('hidden');
    seatSwitchBtn.classList.add('hidden');
    myChatBubble.classList.add('hidden');
    chatInput.disabled = true;
    clearChatTimer();
    clearBombAnimation();
    clearTurnPrompt();
    clearAutoPlayUi();
    state.hasRenderedRoom = false;
    return;
  }

  const animateDeal = shouldStartDealAnimation(room);
  const animateBomb = shouldStartBombAnimation(room);
  joinScreen.classList.add('hidden');
  gameShell.classList.remove('hidden');
  copyLinkBtn.disabled = false;
  leaveBtn.classList.remove('hidden');
  rulesBtn.classList.remove('hidden');
  historyBtn.classList.remove('hidden');
  scoreboardBtn.classList.remove('hidden');
  roomAdminBtn.classList.toggle('hidden', !room.canManageRoom);
  seatSwitchBtn.classList.toggle('hidden', !room.canSwitchSeat);
  chatInput.disabled = false;
  modeInput.disabled = true;

  roomBadge.textContent = `房间 ${room.roomCode}`;
  const farmerCount = room.mode ? room.mode.playerCount - room.mode.landlordSlots : 0;
  modeLabel.textContent = room.mode
    ? `${room.mode.playerCount}人 · ${room.mode.deckCount}副 · ${room.mode.landlordSlots} vs ${farmerCount}${room.testMode ? ' · 测试模式' : ''}`
    : '-';
  phaseLabel.textContent = ({
    waiting: '等待开局',
    bidding: '叫分中',
    landlordAssignment: '指定地主',
    landlordCardSelection: '选择地主牌',
    firstPlayerSelection: '决定首家',
    playing: '出牌中',
    ended: '已结束',
  }[room.phase] || room.phase);

  const me = room.viewerSeat >= 0 ? room.players[room.viewerSeat] : null;
  let currentTurn = room.phase === 'bidding' ? room.bidTurnSeat : room.turnSeat;
  if (room.phase === 'landlordAssignment') currentTurn = room.pendingAssignmentSeat;
  if (room.phase === 'landlordCardSelection') {
    const picking = (room.players || []).filter((player) => player && !player.empty && player.pendingGroupPicks > 0);
    turnLabel.textContent = picking.length ? picking.map((player) => player.name).join('、') : '-';
  } else if (room.phase === 'firstPlayerSelection') {
    turnLabel.textContent = '由地主决定';
  } else {
    turnLabel.textContent = currentTurn === null || currentTurn === undefined ? '-' : `${playerNameBySeat(currentTurn)}${currentTurn === room.viewerSeat ? '（你）' : ''}`;
  }

  landlordLabel.textContent = (room.landlordSeats || []).length
    ? room.landlordSeats.map((seat) => {
      const entitlement = room.landlordEntitlements?.[seat] || 1;
      return `${playerNameBySeat(seat)}${seat === room.viewerSeat ? '（你）' : ''}${entitlement > 1 ? ` ×${entitlement}` : ''}`;
    }).join('、')
    : '-';

  landlordProgressLabel.textContent = room.landlordWinNeed
    ? `${room.landlordFinishedMarkers || 0}/${room.landlordWinNeed}`
    : '-';
  farmerProgressLabel.textContent = room.farmerWinNeed
    ? `${room.farmerFinishedCount || 0}/${room.farmerWinNeed}`
    : '-';

  const baseScore = room.baseScore ?? 10;
  const multiplier = room.multiplier ?? 1;
  const roundScore = room.roundScore ?? baseScore * multiplier;
  baseScoreLabel.textContent = formatScore(roundScore);
  multiplierLabel.textContent = room.bombCount > 0
    ? `x${formatScore(multiplier)}（炸弹 ${room.bombCount}）`
    : `x${formatScore(multiplier)}`;
  if (room.settlement) {
    const delta = me?.roundDelta;
    settlementLabel.textContent = typeof delta === 'number'
      ? `本局总分 ${formatScore(room.settlement.poolScore ?? roundScore)}（你 ${formatDelta(delta)}）`
      : `本局总分 ${formatScore(room.settlement.poolScore ?? roundScore)}`;
  } else {
    settlementLabel.textContent = `实时累计 ${formatScore(roundScore)}`;
  }

  renderOpponents(room);
  renderScoreBoard(room);
  renderTestConfig(room);
  renderPlayedCards(room);
  renderMyChatBubble(room);
  renderLandlordCards(room);
  renderCardCounter(room);
  renderHistory(room);
  renderDebugHands(room);
  renderAutoPlay(room);
  renderHand(room.yourHand || [], animateDeal);
  renderRecommendation(room);
  renderHandInspect(room);
  renderGiftPanel(room);
  renderActions(room);
  if (typeof renderRoomAdmin === 'function') renderRoomAdmin(room);
  if (typeof renderScoreboardModal === 'function') renderScoreboardModal(room);
  handArea.classList.toggle('your-turn', room.phase === 'playing' && room.turnSeat === room.viewerSeat);
  maybeShowTurnPrompt(room);
  scheduleChatExpiry();
  if (animateDeal) {
    window.requestAnimationFrame(playDealAnimation);
  }
  if (animateBomb) {
    window.requestAnimationFrame(() => playBombAnimation(room.currentCombo));
  }
  state.hasRenderedRoom = true;

  if (me) {
    setStatus(`当前房间 ${room.roomCode}，你是 ${me.name}`);
  } else {
    setStatus(`当前房间 ${room.roomCode}`);
  }
  const share = escapeRoomUrl(room.roomCode);
  copyLinkBtn.dataset.share = share;
}

async function loadArchives() {
  if (!state.roomCode || !state.playerId) return [];
  try {
    const res = await fetch(`${API_BASE}/api/archives?roomCode=${encodeURIComponent(state.roomCode)}&playerId=${encodeURIComponent(state.playerId)}`);
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '读取历史对局失败');
    state.archives = data.archives || [];
    state.archivesCount = state.archives.length;
  } catch (error) {
    state.archives = [];
    state.archivesCount = 0;
  }
  return state.archives;
}

async function sendAction(action, extra = {}) {
  if (!state.roomCode || !state.playerId) return;
  setJoinTip(action === 'chat' ? '正在发送消息...' : '正在发送操作...');
  setActionTip(action === 'chat' ? '正在发送消息...' : '正在发送操作...');
  try {
    const res = await fetch(`${API_BASE}/api/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode: state.roomCode,
        playerId: state.playerId,
        action,
        ...extra,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || '操作失败');
    }
    if (action === 'play' || action === 'pass') {
      state.selectedIds.clear();
      resetPreview(false);
    }
    setJoinTip(action === 'chat' ? '消息已发送' : '操作成功');
    setActionTip(action === 'chat' ? '消息已发送' : '操作成功');
    if (data.state) {
      state.room = data.state;
      mergeHistory(state.room);
      render();
    }
  } catch (error) {
    setJoinTip(error.message || '操作失败');
    setActionTip(error.message || '操作失败', true);
  }
}

async function leaveRoom() {
  if (!state.roomCode || !state.playerId) {
    resetLocalRoom();
    return;
  }

  if (state.room && !['waiting', 'ended'].includes(state.room.phase)) {
    const ok = window.confirm('退出会结束当前对局，确定退出房间？');
    if (!ok) return;
  }

  const roomCode = state.roomCode;
  const playerId = state.playerId;
  setJoinTip('正在退出房间...');
  leaveBtn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/api/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode, playerId }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || '退出失败');
    }
    resetLocalRoom('已退出房间');
  } catch (error) {
    resetLocalRoom(`本机已退出；服务器返回：${error.message || '连接失败'}`);
  } finally {
    leaveBtn.disabled = false;
  }
}

function openStream() {
  clearSource();
  const url = `/api/events?roomCode=${encodeURIComponent(state.roomCode)}&playerId=${encodeURIComponent(state.playerId)}`;
  const source = new EventSource(`${API_BASE}${url}`);
  state.source = source;

  source.addEventListener('state', (event) => {
    state.room = JSON.parse(event.data);
    mergeHistory(state.room);
    const previousSize = state.selectedIds.size;
    state.selectedIds = new Set([...state.selectedIds].filter((id) => state.room.yourHand.some((card) => card.id === id)));
    const room = state.room;
    const myTurn = room.phase === 'playing' && room.turnSeat === room.viewerSeat;
    if (!myTurn || state.selectedIds.size === 0) {
      resetPreview(false);
    } else if (state.selectedIds.size !== previousSize
      || (!state.previewCombos.length && !state.previewLoading)) {
      setJoinTip('已连接到房间');
      schedulePreview();
      return;
    }
    setJoinTip('已连接到房间');
    render();
  });

  source.addEventListener('gift', (event) => {
    try {
      playGiftAnimation(JSON.parse(event.data || '{}'));
    } catch (error) {
      // 礼物动画失败不影响对局。
    }
  });

  source.addEventListener('left', () => {
    resetLocalRoom('已退出房间');
  });

  source.addEventListener('hostLeft', (event) => {
    let message = '主机已退出，房间已关闭';
    try {
      const data = JSON.parse(event.data || '{}');
      if (data.message) message = data.message;
    } catch (error) {
      // 使用默认提示
    }
    resetLocalRoom(message);
  });

  source.addEventListener('kicked', (event) => {
    let message = '你已被主机移出房间';
    try {
      const data = JSON.parse(event.data || '{}');
      if (data.message) message = data.message;
    } catch (error) {
      // 使用默认提示
    }
    resetLocalRoom(message);
  });

  source.addEventListener('escapeClose', closeBrowserPage);

  source.onerror = () => {
    setStatus('连接有波动，正在重连...');
  };
}

async function joinRoom() {
  const name = nameInput.value.trim() || '玩家';
  const roomCode = roomInput.value.trim();
  const playerId = state.playerId || localStorage.getItem('ddz_playerId') || '';
  setJoinTip('正在加入房间...');
  joinBtn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/api/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        roomCode,
        playerId,
        mode: testModeInput.checked ? 'six3test' : modeInput.value,
        testMode: testModeInput.checked,
        debug: debugInput.checked,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || '加入失败');
    }

    state.roomCode = data.roomCode;
    state.playerId = data.playerId;
    state.name = name;
    state.historyBuf = [];
    state.historyBufRound = null;
    state.historyRenderedRound = null;
    state.historyRenderedCount = 0;
    state.room = data.state;
    mergeHistory(state.room);

    localStorage.setItem('ddz_room', data.roomCode);
    localStorage.setItem('ddz_playerId', data.playerId);
    localStorage.setItem('ddz_name', name);
    localStorage.setItem('ddz_mode', data.state?.mode?.id || modeInput.value);
    localStorage.setItem('ddz_testmode', testModeInput.checked ? '1' : '0');
    localStorage.setItem('ddz_debug', debugInput.checked ? '1' : '0');

    roomInput.value = data.roomCode;
    setJoinTip(`已进入房间 ${data.roomCode}，把链接发给另外两台设备`);
    setStatus(`当前房间 ${data.roomCode}`);
    openStream();
    render();
  } catch (error) {
    setJoinTip(error.message || '加入失败');
  } finally {
    joinBtn.disabled = false;
  }
}

copyLinkBtn.addEventListener('click', async () => {
  const share = copyLinkBtn.dataset.share || escapeRoomUrl(roomInput.value.trim() || state.roomCode || '');
  if (!share || share.endsWith('room=')) return;
  try {
    await navigator.clipboard.writeText(share);
    setJoinTip('邀请链接已复制');
  } catch (error) {
    window.prompt('复制这个链接给其它玩家：', share);
  }
});

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = chatInput.value.trim();
  if (!text || !state.roomCode || !state.playerId) return;
  chatInput.value = '';
  sendAction('chat', { text });
});

document.addEventListener('keydown', (event) => {
  const isUndo = event.ctrlKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === 'z';
  if (isUndo && state.closingPage) {
    event.preventDefault();
    restoreBrowserPage();
    return;
  }

  if (event.key !== 'Escape' || !state.room || state.closingPage) return;
  if (rulesModal && !rulesModal.classList.contains('hidden')) {
    event.preventDefault();
    closeRules();
    return;
  }
  if (historyModal && !historyModal.classList.contains('hidden')) {
    event.preventDefault();
    closeHistoryModal();
    return;
  }
  if ($('scoreboardModal') && !$('scoreboardModal').classList.contains('hidden')) return;
  if ($('roomAdminModal') && !$('roomAdminModal').classList.contains('hidden')) return;
  event.preventDefault();
  requestRoomEscapeClose();
}, true);

leaveBtn.addEventListener('click', leaveRoom);
joinBtn.addEventListener('click', joinRoom);
historyScroll.addEventListener('scroll', () => {
  state.historyScrollTop = historyScroll.scrollTop;
});
saveHistoryBtn.addEventListener('click', saveHistory);
debugToggle.addEventListener('click', () => {
  state.debugExpanded = !state.debugExpanded;
  render();
});
debugEntry.addEventListener('click', () => {
  state.debugExpanded = true;
  render();
});
sideLandlordToggle.addEventListener('click', () => {
  state.sideLandlordCollapsed = !state.sideLandlordCollapsed;
  render();
});
autoPlayToggle.addEventListener('click', () => {
  if (!state.room) return;
  sendAction('toggleAutoPlay', { enabled: !state.room.yourAutoPlay });
});
recommendToggle.addEventListener('click', () => {
  state.recommendEnabled = !state.recommendEnabled;
  localStorage.setItem('ddz_recommend', state.recommendEnabled ? '1' : '0');
  state.autoSelectKey = '';
  if (state.room) renderRecommendation(state.room, true);
});
if (autoSelectRecommend) {
  autoSelectRecommend.addEventListener('change', () => {
    state.autoSelectRecommend = autoSelectRecommend.checked;
    localStorage.setItem('ddz_autoselect', state.autoSelectRecommend ? '1' : '0');
    state.autoSelectKey = '';
    if (state.autoSelectRecommend) applyAutoRecommendation(true);
  });
}
handInspectToggle.addEventListener('click', () => {
  state.handInspectEnabled = !state.handInspectEnabled;
  localStorage.setItem('ddz_inspect', state.handInspectEnabled ? '1' : '0');
  if (state.room) renderHandInspect(state.room);
});
keepAutoPlayToggle.addEventListener('click', () => {
  if (!state.room) return;
  sendAction('toggleKeepAutoPlay', { enabled: !state.room.yourKeepAutoPlay });
});
cancelAutoPlayBtn.addEventListener('click', () => {
  sendAction('toggleAutoPlay', { enabled: false });
});
nameInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') joinRoom();
});
roomInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') joinRoom();
});
modeInput.addEventListener('change', updateModeHint);
testModeInput.addEventListener('change', updateModeHint);

loadSaved();
updateModeHint();
render();

if (state.roomCode && state.playerId && state.name) {
  joinRoom();
}
