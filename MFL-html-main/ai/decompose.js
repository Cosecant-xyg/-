'use strict';

// 手牌拆解：把一手牌拆成若干“一手牌”的组合，尽量少的手数。
// 与 evaluate.js 的 estimateMoves 不同，这里会真的把带牌（三带一/三带二、
// 飞机带单/带对、四带二）算进同一手，并给出可执行的出牌序列。
//
// 设计目标：
// 1. 贪心版足够快，可以每个候选动作都跑一次；
// 2. 手牌较少（残局）时用带记忆化的 DFS 找更少手数的拆法；
// 3. 输出可直接被 policy 使用的 { cards, combo }，并支持“换一种带牌”的候选。

const { createCombo, canBeat } = require('../server.js');
const { countsFromCards } = require('./evaluate.js');

const MAX_RANK = 17;
const MIN_RANK = 3;

function totalCount(counts) {
  let total = 0;
  for (let rank = MIN_RANK; rank <= MAX_RANK; rank += 1) total += counts[rank];
  return total;
}

function lowestRank(counts) {
  for (let rank = MIN_RANK; rank <= MAX_RANK; rank += 1) {
    if (counts[rank] > 0) return rank;
  }
  return -1;
}

function countsKey(counts) {
  return String.fromCharCode.apply(null, counts);
}

function play(ranks, fields) {
  return { ranks, fields };
}

function consume(counts, ranks) {
  for (const rank of ranks) counts[rank] -= 1;
}

function restore(counts, ranks) {
  for (const rank of ranks) counts[rank] += 1;
}

// 带牌候选：只从“最便宜”的几个点数里枚举多重集，避免组合爆炸。
// kind = 'single'（m 张单牌）或 'pair'（m 个对子）。
function attachmentMultisets(counts, m, kind, cap = 8, poolSize = 6) {
  if (m <= 0) return [[]];
  // 带牌超过 4 张（飞机带 5 单等）枚举量爆炸，且实战几乎不会用；直接跳过。
  if (m > 4) return [];
  const pool = [];
  for (let rank = MIN_RANK; rank <= MAX_RANK; rank += 1) {
    // 2 和王不当带牌：带出去会丢掉控制/王炸，实战几乎总是亏。
    if (rank >= 15) continue;
    const need = kind === 'pair' ? 2 : 1;
    if (counts[rank] < need) continue;
    const capacity = kind === 'pair' ? Math.floor(counts[rank] / 2) : counts[rank];
    const penalty = (counts[rank] >= 4 ? 50 : 0) + (counts[rank] === 3 ? 8 : 0);
    pool.push({ rank, capacity, score: rank + penalty });
  }
  pool.sort((left, right) => left.score - right.score);
  const candidates = pool.slice(0, poolSize);
  if (!candidates.length) return [];

  const results = [];
  const current = [];
  const walk = (index, remaining) => {
    if (results.length >= cap * 3) return;
    if (remaining === 0) {
      results.push(current.slice());
      return;
    }
    if (index >= candidates.length) return;
    const item = candidates[index];
    const maxTake = Math.min(item.capacity, remaining);
    for (let take = maxTake; take >= 0; take -= 1) {
      for (let copy = 0; copy < take; copy += 1) current.push(item.rank);
      walk(index + 1, remaining - take);
      for (let copy = 0; copy < take; copy += 1) current.pop();
    }
  };
  walk(0, m);

  results.sort((left, right) => {
    const leftSum = left.reduce((sum, rank) => sum + rank, 0);
    const rightSum = right.reduce((sum, rank) => sum + rank, 0);
    return leftSum - rightSum;
  });
  const seen = new Set();
  const unique = [];
  for (const ranks of results) {
    const signature = ranks.slice().sort((a, b) => a - b).join(',');
    if (seen.has(signature)) continue;
    seen.add(signature);
    unique.push(ranks);
    if (unique.length >= cap) break;
  }
  return unique;
}

function expandPairs(ranks) {
  const expanded = [];
  for (const rank of ranks) expanded.push(rank, rank);
  return expanded;
}

// 贪心拆牌：炸弹 → 飞机 → 顺子 → 连对 → 三张（尽量带牌）→ 对子 → 单张。
// 返回 { plays, count }，plays[i] = { ranks, fields }。
function greedyPlan(inputCounts) {
  const counts = Uint8Array.from(inputCounts);
  const plays = [];

  const push = (ranks, fields) => {
    plays.push(play(ranks, fields));
    consume(counts, ranks);
  };

  // 王炸（把所有王一次打完；与 estimateMoves 一致）
  const jokers = counts[16] + counts[17];
  if (jokers >= 2) {
    const ranks = [];
    for (let index = 0; index < counts[16]; index += 1) ranks.push(16);
    for (let index = 0; index < counts[17]; index += 1) ranks.push(17);
    push(ranks, {
      type: 'bomb',
      bombKind: 'king',
      m: jokers,
      bigCount: counts[17],
      smallCount: counts[16],
      mainRank: 17,
      cardCount: jokers,
    });
  }

  // 星炸
  for (let rank = MIN_RANK; rank <= 15; rank += 1) {
    if (counts[rank] >= 4) {
      const size = counts[rank];
      push(Array(size).fill(rank), {
        type: 'bomb',
        bombKind: 'star',
        n: size,
        mainRank: rank,
        cardCount: size,
      });
    }
  }

  // 飞机（连续三张，长度 >=2），尽量带牌
  for (;;) {
    let bestStart = -1;
    let bestLength = 0;
    for (let start = MIN_RANK; start <= 14; start += 1) {
      let end = start;
      while (end <= 14 && counts[end] >= 3) end += 1;
      const length = end - start;
      if (length >= 2 && length > bestLength) {
        bestLength = length;
        bestStart = start;
      }
    }
    if (bestLength < 2) break;
    const main = [];
    for (let rank = bestStart; rank < bestStart + bestLength; rank += 1) {
      main.push(rank, rank, rank);
    }
    countsGuard(counts, main, 'plane');
    consume(counts, main);
    const single = attachmentMultisets(counts, bestLength, 'single', 1)[0];
    const pair = attachmentMultisets(counts, bestLength, 'pair', 1)[0];
    let ranks = main;
    let fields = { type: 'plane', a: bestLength, b: bestStart + bestLength - 1, mainRank: bestStart + bestLength - 1, attachType: 'none', cardCount: main.length };
    if (single) {
      ranks = main.concat(single);
      consume(counts, single);
      fields = { ...fields, attachType: 'single', cardCount: ranks.length };
    } else if (pair) {
      const expanded = expandPairs(pair);
      ranks = main.concat(expanded);
      consume(counts, expanded);
      fields = { ...fields, attachType: 'pair', cardCount: ranks.length };
    }
    plays.push(play(ranks, fields));
  }

  // 顺子（>=5）
  for (;;) {
    let bestStart = -1;
    let bestLength = 0;
    for (let start = MIN_RANK; start <= 14; start += 1) {
      let end = start;
      while (end <= 14 && counts[end] >= 1) end += 1;
      const length = end - start;
      if (length >= 5 && length > bestLength) {
        bestLength = length;
        bestStart = start;
      }
    }
    if (bestLength < 5) break;
    const ranks = [];
    for (let rank = bestStart; rank < bestStart + bestLength; rank += 1) ranks.push(rank);
    push(ranks, { type: 'straight', mainRank: bestStart, cardCount: ranks.length });
  }

  // 连对（>=3 对）
  for (;;) {
    let bestStart = -1;
    let bestLength = 0;
    for (let start = MIN_RANK; start <= 14; start += 1) {
      let end = start;
      while (end <= 14 && counts[end] >= 2) end += 1;
      const length = end - start;
      if (length >= 3 && length > bestLength) {
        bestLength = length;
        bestStart = start;
      }
    }
    if (bestLength < 3) break;
    const ranks = [];
    for (let rank = bestStart; rank < bestStart + bestLength; rank += 1) ranks.push(rank, rank);
    push(ranks, { type: 'pairStraight', mainRank: bestStart, cardCount: ranks.length, groupCount: bestLength });
  }

  // 三张：优先带单，其次带对
  for (let rank = MIN_RANK; rank <= 15; rank += 1) {
    while (counts[rank] >= 3) {
      const main = [rank, rank, rank];
      consume(counts, main);
      const single = attachmentMultisets(counts, 1, 'single', 1)[0];
      const pair = attachmentMultisets(counts, 1, 'pair', 1)[0];
      let ranks = main;
      let fields = { type: 'attachment', n: 3, m: 1, attachType: 'none', mainRank: rank, cardCount: 3 };
      if (single) {
        ranks = main.concat(single);
        consume(counts, single);
        fields = { ...fields, attachType: 'single', cardCount: 4 };
      } else if (pair) {
        const expanded = expandPairs(pair);
        ranks = main.concat(expanded);
        consume(counts, expanded);
        fields = { ...fields, attachType: 'pair', cardCount: 5 };
      }
      plays.push(play(ranks, fields));
    }
  }

  // 对子
  for (let rank = MIN_RANK; rank <= 15; rank += 1) {
    while (counts[rank] >= 2) {
      push([rank, rank], { type: 'pair', mainRank: rank, cardCount: 2 });
    }
  }

  // 单张（含剩下的王）
  for (let rank = MIN_RANK; rank <= MAX_RANK; rank += 1) {
    while (counts[rank] > 0) {
      push([rank], { type: 'single', mainRank: rank, cardCount: 1 });
    }
  }

  return { plays, count: plays.length };
}

function countsGuard(counts, ranks, label) {
  const need = new Map();
  for (const rank of ranks) need.set(rank, (need.get(rank) || 0) + 1);
  for (const [rank, amount] of need) {
    if (counts[rank] < amount) {
      throw new Error(`decompose: ${label} 需要 ${rank} x${amount}，实际 ${counts[rank]}`);
    }
  }
}

// 枚举所有“包含最低点数 r”的合法牌型。因为 r 是当前最低点数，
// 顺子/连对/飞机只能从 r 开始，分支数因此可控。
function playsAt(counts, rank, attachmentCap = 3) {
  const options = [];
  const c = counts[rank] || 0;
  if (c <= 0) return options;

  const add = (ranks, fields) => options.push(play(ranks, fields));

  add([rank], { type: 'single', mainRank: rank, cardCount: 1 });
  if (c >= 2 && rank <= 15) add([rank, rank], { type: 'pair', mainRank: rank, cardCount: 2 });
  if (c >= 3 && rank <= 15) {
    const main = [rank, rank, rank];
    consume(counts, main);
    add(main, { type: 'attachment', n: 3, m: 1, attachType: 'none', mainRank: rank, cardCount: 3 });
    const singles = attachmentMultisets(counts, 1, 'single', attachmentCap);
    for (const extra of singles) {
      add(main.concat(extra), { type: 'attachment', n: 3, m: 1, attachType: 'single', mainRank: rank, cardCount: 4 });
    }
    const pairs = attachmentMultisets(counts, 1, 'pair', attachmentCap);
    for (const extra of pairs) {
      const expanded = expandPairs(extra);
      add(main.concat(expanded), { type: 'attachment', n: 3, m: 1, attachType: 'pair', mainRank: rank, cardCount: 5 });
    }
    restore(counts, main);
  }
  if (c >= 4 && rank <= 15) {
    for (let size = 4; size <= c; size += 1) {
      const main = Array(size).fill(rank);
      add(main, { type: 'bomb', bombKind: 'star', n: size, mainRank: rank, cardCount: size });
      if (size === 4) {
        consume(counts, main);
        const singles = attachmentMultisets(counts, 2, 'single', attachmentCap);
        for (const extra of singles) {
          add(main.concat(extra), { type: 'attachment', n: 4, m: 2, attachType: 'single', mainRank: rank, cardCount: 6 });
        }
        const pairs = attachmentMultisets(counts, 2, 'pair', attachmentCap);
        for (const extra of pairs) {
          const expanded = expandPairs(extra);
          add(main.concat(expanded), { type: 'attachment', n: 4, m: 2, attachType: 'pair', mainRank: rank, cardCount: 8 });
        }
        restore(counts, main);
      }
    }
  }

  // 王炸
  if (rank >= 16) {
    const small = counts[16];
    const big = counts[17];
    for (let smallCount = 0; smallCount <= small; smallCount += 1) {
      for (let bigCount = 0; bigCount <= big; bigCount += 1) {
        const total = smallCount + bigCount;
        if (total < 2) continue;
        const ranks = [];
        for (let index = 0; index < smallCount; index += 1) ranks.push(16);
        for (let index = 0; index < bigCount; index += 1) ranks.push(17);
        add(ranks, {
          type: 'bomb',
          bombKind: 'king',
          m: total,
          bigCount,
          smallCount,
          mainRank: 17,
          cardCount: total,
        });
      }
    }
    return options;
  }

  // 顺子
  let end = rank;
  while (end <= 14 && counts[end] >= 1) end += 1;
  for (let length = 5; length <= end - rank; length += 1) {
    const ranks = [];
    for (let offset = 0; offset < length; offset += 1) ranks.push(rank + offset);
    add(ranks, { type: 'straight', mainRank: rank, cardCount: length });
  }

  // 连对
  end = rank;
  while (end <= 14 && counts[end] >= 2) end += 1;
  for (let length = 3; length <= end - rank; length += 1) {
    const ranks = [];
    for (let offset = 0; offset < length; offset += 1) ranks.push(rank + offset, rank + offset);
    add(ranks, { type: 'pairStraight', mainRank: rank, cardCount: length * 2, groupCount: length });
  }

  // 飞机
  end = rank;
  while (end <= 14 && counts[end] >= 3) end += 1;
  for (let length = 2; length <= end - rank; length += 1) {
    const main = [];
    for (let offset = 0; offset < length; offset += 1) main.push(rank + offset, rank + offset, rank + offset);
    consume(counts, main);
    const b = rank + length - 1;
    add(main, { type: 'plane', a: length, b, mainRank: b, attachType: 'none', cardCount: main.length });
    const singles = attachmentMultisets(counts, length, 'single', attachmentCap);
    for (const extra of singles) {
      add(main.concat(extra), { type: 'plane', a: length, b, mainRank: b, attachType: 'single', cardCount: main.length + extra.length });
    }
    const pairs = attachmentMultisets(counts, length, 'pair', attachmentCap);
    for (const extra of pairs) {
      const expanded = expandPairs(extra);
      add(main.concat(expanded), { type: 'plane', a: length, b, mainRank: b, attachType: 'pair', cardCount: main.length + expanded.length });
    }
    restore(counts, main);
  }

  return options;
}

// 带记忆化的 DFS：在 left 手内能否出完；返回实际出牌序列。
function dfsPlan(counts, left, acc, context) {
  if (context.aborted) return null;
  if (totalCount(counts) === 0) return acc.slice();
  if (left <= 0) return null;
  if (context.nodes >= context.maxNodes) {
    context.aborted = true;
    return null;
  }
  const key = `${countsKey(counts)}|${left}`;
  if (context.memo.has(key)) return null;
  context.nodes += 1;

  const rank = lowestRank(counts);
  const options = playsAt(counts, rank, context.attachmentCap);
  options.sort((first, second) => second.ranks.length - first.ranks.length);
  for (const option of options) {
    consume(counts, option.ranks);
    const result = dfsPlan(counts, left - 1, [...acc, option], context);
    restore(counts, option.ranks);
    if (result) return result;
    if (context.aborted) return null;
  }
  context.memo.add(key);
  return null;
}

/**
 * 拆牌搜索：先用贪心获得上界，再逐手尝试更少手数。
 * 只在小手牌（残局）下启用，避免中局开销。
 */
function searchPlan(cards, { maxCards = 16, maxNodes = 6000, attachmentCap = 3, maxPlays = null } = {}) {
  if (!cards || !cards.length) return { plays: [], count: 0 };
  if (cards.length > maxCards) return null;
  const counts = countsFromCards(cards);
  const greedy = greedyPlan(counts);
  let best = greedy;
  const start = Math.min(greedy.count - 1, maxPlays === null ? greedy.count - 1 : maxPlays);
  for (let target = start; target >= 1; target -= 1) {
    const context = { nodes: 0, maxNodes, memo: new Set(), aborted: false, attachmentCap };
    const result = dfsPlan(Uint8Array.from(counts), target, [], context);
    if (context.aborted || !result) break;
    best = { plays: result, count: result.length };
  }
  return best;
}

// 残局收尾：能否在 maxMoves 手内出完；能则返回具体出牌序列。
function finishPlanMoves(hand, maxMoves) {
  const plan = searchPlan(hand, { maxCards: 12, maxNodes: 2500, maxPlays: maxMoves });
  if (!plan || plan.count > maxMoves) return null;
  return planToMoves(plan, hand);
}

// 把手牌池按点数分组，便于把 rank 序列还原成具体牌。
function cardPools(hand) {
  const pools = new Map();
  for (const card of hand) {
    if (!pools.has(card.rank)) pools.set(card.rank, []);
    pools.get(card.rank).push(card);
  }
  for (const list of pools.values()) {
    list.sort((first, second) => String(first.id).localeCompare(String(second.id)));
  }
  return pools;
}

function takeCards(pools, ranks) {
  const cards = [];
  for (const rank of ranks) {
    const pool = pools.get(rank);
    if (!pool || !pool.length) return null;
    cards.push(pool.pop());
  }
  return cards;
}

// 把 plan 还原成可出牌的 { cards, combo } 列表。
function planToMoves(plan, hand) {
  const pools = cardPools(hand);
  const moves = [];
  for (const item of plan.plays) {
    const cards = takeCards(pools, item.ranks);
    if (!cards) return null;
    moves.push({ cards, combo: createCombo(item.fields) });
  }
  return moves;
}

function subtractRanks(counts, ranks) {
  const next = Uint8Array.from(counts);
  for (const rank of ranks) next[rank] -= 1;
  return next;
}

// 从原手牌里按点数取出对应张数（同点按 id 顺序），失败返回 null。
function cardsForRanks(hand, ranks) {
  const need = new Map();
  for (const rank of ranks) need.set(rank, (need.get(rank) || 0) + 1);
  const cards = [];
  for (const card of hand) {
    const left = need.get(card.rank) || 0;
    if (left > 0) {
      cards.push(card);
      need.set(card.rank, left - 1);
    }
  }
  for (const left of need.values()) {
    if (left > 0) return null;
  }
  return cards;
}

// 为 plan 中的主牌生成“换一种带牌”的候选（含不带），只返回 rank 序列。
function variantRanks(planItem, counts, limit = 4) {
  const fields = planItem.fields;
  const isAttachment = fields.type === 'attachment';
  const isPlane = fields.type === 'plane';
  if (!isAttachment && !isPlane) return [];
  const mainSize = isPlane ? fields.a * 3 : fields.n;
  const mainRanks = planItem.ranks.slice(0, mainSize);
  const rest = subtractRanks(counts, mainRanks);
  const m = isPlane ? fields.a : fields.m;
  const makeFields = (attachType, extraRanks) => {
    if (isPlane) {
      return {
        type: 'plane',
        a: fields.a,
        b: fields.b,
        mainRank: fields.b,
        attachType,
        cardCount: mainSize + extraRanks.length,
      };
    }
    return {
      type: 'attachment',
      n: fields.n,
      m,
      attachType,
      mainRank: fields.mainRank,
      cardCount: mainSize + extraRanks.length,
    };
  };
  const results = [{ ranks: mainRanks, fields: makeFields('none', []) }];
  for (const extra of attachmentMultisets(rest, m, 'single', limit)) {
    if (extra.length !== m) continue;
    results.push({ ranks: mainRanks.concat(extra), fields: makeFields('single', extra) });
  }
  for (const extra of attachmentMultisets(rest, m, 'pair', limit)) {
    const expanded = expandPairs(extra);
    if (expanded.length !== m * 2) continue;
    results.push({ ranks: mainRanks.concat(expanded), fields: makeFields('pair', expanded) });
  }
  return results;
}

function moveSignature(move) {
  // 同样的牌可能有多种解释（4 张同点：星炸/四带零），必须保留 combo.key。
  return `${move.combo.key}|${move.cards.map((card) => card.id).sort().join(',')}`;
}

/**
 * 扩展候选出牌：旧 movegen 的候选 + 拆牌方案里的出牌 + 换带牌变体。
 * 所有候选都会用 canBeat 过滤，保证可执行。
 */
function buildCandidateMoves(observation, {
  maxCards = 16,
  maxNodes = 4000,
  variantLimit = 3,
  maxHandForVariants = 24,
} = {}) {
  const hand = observation.hand || [];
  const base = observation.legalMoves || [];
  const seen = new Set();
  const result = [];
  const add = (move) => {
    if (!move || !move.cards || !move.cards.length) return;
    if (observation.currentCombo && !canBeat(move.combo, observation.currentCombo)) return;
    const signature = moveSignature(move);
    if (seen.has(signature)) return;
    seen.add(signature);
    result.push(move);
  };
  for (const move of base) add(move);

  const counts = countsFromCards(hand);
  const plan = searchPlan(hand, { maxCards, maxNodes }) || greedyPlan(counts);
  const planMoves = planToMoves(plan, hand);
  if (planMoves) {
    for (const move of planMoves) add(move);
  }
  if (hand.length > maxHandForVariants) return result;

  for (const item of plan.plays) {
    for (const variant of variantRanks(item, counts, variantLimit)) {
      const cards = cardsForRanks(hand, variant.ranks);
      if (!cards) continue;
      add({ cards, combo: createCombo(variant.fields) });
    }
  }
  return result;
}

// 只算手数，不保留出牌序列；用于策略评分。
function planCount(counts) {
  return greedyPlan(counts).count;
}

module.exports = {
  greedyPlan,
  planCount,
  searchPlan,
  playsAt,
  planToMoves,
  buildCandidateMoves,
  finishPlanMoves,
  attachmentMultisets,
  countsKey,
};
