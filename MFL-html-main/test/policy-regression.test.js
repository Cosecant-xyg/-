'use strict';

const assert = require('assert');
const { createDeck, createCombo, canBeat } = require('../server.js');
const { generateMoves } = require('../ai/movegen.js');
const { makePolicy, DEFAULT_WEIGHTS } = require('../ai/policy.js');

const deck = createDeck(3);
let cardSeq = 0;

function pick(rank, count = 1) {
  return deck
    .filter((card) => card.rank === rank)
    .slice(0, count)
    .map((card) => ({ ...card, id: `t${cardSeq += 1}-${card.id}` }));
}

function makeObservation({
  hand,
  role = 'landlord',
  counts,
  currentCombo = null,
  lastPlaySeat = null,
  playedCounts = {},
}) {
  const players = counts.map((count, seat) => ({
    seat,
    role: seat === 0 ? role : (role === 'landlord' ? 'farmer' : 'landlord'),
    count,
    finished: false,
    entitlement: 0,
    markerCount: 0,
  }));
  const legalMoves = generateMoves(hand)
    .filter((move) => !currentCombo || canBeat(move.combo, currentCombo));
  return {
    seat: 0,
    role,
    deckCount: 3,
    hand,
    players,
    currentCombo,
    currentCards: [],
    lastPlaySeat,
    playedCounts,
    playedCards: [],
    legalMoves,
  };
}

const policy = makePolicy(DEFAULT_WEIGHTS);

function act(observation) {
  return policy.chooseAction(observation, () => 0.5);
}

// G20-1：对手剩 1 张，地主 {4,10,Q} 领出，不得先出 4。
{
  const hand = [...pick(4), ...pick(10), ...pick(12)];
  const result = act(makeObservation({ hand, counts: [3, 10, 10, 1, 10, 10] }));
  assert.strictEqual(result.action, 'play');
  assert.strictEqual(result.move.combo.type, 'single');
  assert.ok(result.move.combo.mainRank >= 10, `应出 10 或 Q，实际 ${result.move.combo.mainRank}`);
  console.log('OK: G20-1 对手 1 张时先出 10/Q');
}

// G12-1：对手剩 1 张，农民 {8,2} 领出，应出 2（大牌安全）。
{
  const hand = [...pick(8), ...pick(15)];
  const playedCounts = { 16: 3, 17: 3 };
  const result = act(makeObservation({
    hand,
    role: 'farmer',
    counts: [2, 10, 10, 1, 10, 10],
    playedCounts,
  }));
  assert.strictEqual(result.action, 'play');
  assert.strictEqual(result.move.combo.mainRank, 15);
  console.log('OK: G12-1 对手 1 张时出 2 而不是 8');
}

// P2-1：1 张对手不在下家（下家是队友）也要封锁。
{
  const hand = [...pick(8), ...pick(15)];
  const counts = [2, 5, 10, 10, 1, 10];
  const result = act(makeObservation({ hand, role: 'farmer', counts }));
  assert.strictEqual(result.action, 'play');
  assert.strictEqual(result.move.combo.mainRank, 15);
  console.log('OK: P2-1 全桌扫描 1 张对手');
}

// G20-2：不为一手小对子拆 9999；无威胁时应过牌。
{
  const hand = [...pick(9, 4), ...pick(8, 2), ...pick(6), ...pick(15)];
  const currentCombo = createCombo({ type: 'pair', mainRank: 8, cardCount: 2 });
  const result = act(makeObservation({
    hand,
    counts: [8, 10, 10, 10, 10, 10],
    currentCombo,
    lastPlaySeat: 1,
  }));
  assert.strictEqual(result.action, 'pass');
  console.log('OK: G20-2 不为接小对子拆四张');
}

// D3：对手剩 1 张可炸时，优先用 4 星炸而不是 5 星炸。
{
  const hand = [...pick(4, 4), ...pick(5, 5)];
  const currentCombo = createCombo({ type: 'single', mainRank: 15, cardCount: 1 });
  const result = act(makeObservation({
    hand,
    counts: [9, 10, 10, 1, 10, 10],
    currentCombo,
    lastPlaySeat: 1,
  }));
  assert.strictEqual(result.action, 'play');
  assert.strictEqual(result.move.combo.type, 'bomb');
  assert.strictEqual(result.move.combo.n, 4);
  console.log('OK: D3 威胁时优先 4 星炸而非 5 星炸');
}

// D5-1：出牌者有 24 张、只是另一农民剩 4 张时，不为压单张王浪费炸弹。
{
  const hand = [...pick(8, 4), ...pick(3), ...pick(4), ...pick(5), ...pick(6), ...pick(7), ...pick(9), ...pick(10), ...pick(11)];
  const currentCombo = createCombo({ type: 'single', mainRank: 17, cardCount: 1 });
  const result = act(makeObservation({
    hand,
    counts: [6, 24, 10, 10, 4, 10],
    currentCombo,
    lastPlaySeat: 1,
  }));
  assert.strictEqual(result.action, 'pass');
  console.log('OK: D5-1 非紧迫时不炸 4 张对手');
}

console.log('ALL POLICY REGRESSION TESTS PASSED');
