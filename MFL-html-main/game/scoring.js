'use strict';

// 本局计分：边打边算。
// - 星炸 n：当前总分 × (n / 2)
// - 王炸 n：当前总分 × n
// - 顺子 / 连对 / 飞机 / N带M：当前总分 + 牌数
// 加分会立刻进入总分，因此后面的炸弹会把它一起翻倍。
const BASE_SCORE = 10;
const STRUCTURE_TYPES = new Set(['straight', 'pairStraight', 'plane', 'attach']);

function createRoundScore(base = BASE_SCORE) {
  return {
    base,
    total: base,
    multiplier: 1,
    events: [],
  };
}

function comboScoreEffect(combo) {
  if (!combo) return { added: 0, factor: 1, kind: 'normal' };
  if (combo.type === 'bomb') {
    const factor = combo.bombKind === 'king'
      ? (combo.m || 2)
      : (combo.n || 4) / 2;
    return { added: 0, factor, kind: 'bomb' };
  }
  if (STRUCTURE_TYPES.has(combo.type)) {
    return { added: combo.cardCount || 0, factor: 1, kind: 'structure' };
  }
  return { added: 0, factor: 1, kind: 'normal' };
}

function applyPlayScore(state, combo) {
  const effect = comboScoreEffect(combo);
  const before = state.total;
  if (effect.factor !== 1) {
    state.total *= effect.factor;
    state.multiplier *= effect.factor;
  }
  if (effect.added) state.total += effect.added;
  const entry = {
    kind: effect.kind,
    label: combo ? combo.label : '',
    key: combo ? combo.key : '',
    added: effect.added,
    factor: effect.factor,
    before,
    after: state.total,
  };
  state.events.push(entry);
  return entry;
}

function finishBonusWeights(finishedOrder, winnerSeats, initialHands) {
  const bonus = new Array(initialHands.length).fill(0);
  const finishers = Array.isArray(finishedOrder) ? finishedOrder : [];
  const k = finishers.length;
  if (!k) return bonus;
  const winnerSet = new Set(winnerSeats);
  finishers.forEach((seat, index) => {
    if (!winnerSet.has(seat)) return;
    // 第一位 +30%，之后线性递减，最后一个出完的 +30%/K，未出完的 +0%。
    const position = index + 1;
    bonus[seat] = (initialHands[seat] || 0) * 0.30 * ((k - position + 1) / k);
  });
  return bonus;
}

function splitPool(pool, seatCount, seats, weights, sign) {
  const deltas = new Array(seatCount).fill(0);
  if (!seats.length || pool <= 0) return deltas;
  const totalWeight = seats.reduce((sum, seat) => sum + Math.max(0, weights[seat] || 0), 0);
  if (totalWeight <= 0) {
    // 权重全为 0 时退化为均分，避免除零。
    const base = Math.floor(pool / seats.length);
    let remainder = pool - base * seats.length;
    for (const seat of seats) {
      deltas[seat] = sign * (base + (remainder > 0 ? 1 : 0));
      if (remainder > 0) remainder -= 1;
    }
    return deltas;
  }

  const shares = seats.map((seat) => {
    const raw = pool * Math.max(0, weights[seat] || 0) / totalWeight;
    return { seat, raw, floor: Math.floor(raw), fraction: raw - Math.floor(raw) };
  });
  let assigned = shares.reduce((sum, item) => sum + item.floor, 0);
  let remainder = pool - assigned;
  shares.sort((a, b) => b.fraction - a.fraction || a.seat - b.seat);
  for (let index = 0; index < shares.length && remainder > 0; index += 1) {
    shares[index].floor += 1;
    remainder -= 1;
  }
  for (const item of shares) deltas[item.seat] = sign * item.floor;
  return deltas;
}

/**
 * 计算本局分数分配。
 * @param {object} input
 * @param {number} input.poolScore 本局总分（通常是浮点，按四舍五入取整分配）
 * @param {number} input.seatCount 座位数
 * @param {number[]} input.winnerSeats 胜方座位
 * @param {number[]} input.loserSeats 败方座位
 * @param {number[]} input.finishedOrder 全场出完顺序
 * @param {number[]} input.cardsPlayed 每个座位打出的牌数
 * @param {number[]} input.remainingCards 每个座位剩余牌数
 * @returns {{poolScore:number,deltas:number[],winnerWeights:number[],loserWeights:number[],finishBonus:number[]}}
 */
function computeSettlement(input) {
  const seatCount = input.seatCount;
  const poolScore = Math.max(0, Math.round(input.poolScore || 0));
  const cardsPlayed = input.cardsPlayed || new Array(seatCount).fill(0);
  const remainingCards = input.remainingCards || new Array(seatCount).fill(0);
  const initialHands = Array.from({ length: seatCount }, (_, seat) => (
    (cardsPlayed[seat] || 0) + (remainingCards[seat] || 0)
  ));
  const finishBonus = finishBonusWeights(input.finishedOrder || [], input.winnerSeats || [], initialHands);

  const winnerWeights = new Array(seatCount).fill(0);
  for (const seat of input.winnerSeats || []) {
    winnerWeights[seat] = (cardsPlayed[seat] || 0) + finishBonus[seat];
  }
  const loserWeights = new Array(seatCount).fill(0);
  for (const seat of input.loserSeats || []) {
    // 败方按“剩余牌数 + 1”加权：打得少、剩得多的人扣得多。
    loserWeights[seat] = (remainingCards[seat] || 0) + 1;
  }

  const deltas = new Array(seatCount).fill(0);
  const winnerDeltas = splitPool(poolScore, seatCount, input.winnerSeats || [], winnerWeights, 1);
  const loserDeltas = splitPool(poolScore, seatCount, input.loserSeats || [], loserWeights, -1);
  for (let seat = 0; seat < seatCount; seat += 1) {
    deltas[seat] = winnerDeltas[seat] + loserDeltas[seat];
  }

  return {
    poolScore,
    deltas,
    winnerWeights,
    loserWeights,
    finishBonus,
    initialHands,
  };
}

module.exports = {
  BASE_SCORE,
  STRUCTURE_TYPES,
  createRoundScore,
  comboScoreEffect,
  applyPlayScore,
  finishBonusWeights,
  computeSettlement,
};
