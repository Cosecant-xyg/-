'use strict';

// 6~12 人局 · 初始手牌炸弹概率：精确组合计算
//
// 口径：
//   - 牌堆按 m 副牌：13 个点数 × 4m 张 + m 张小王 + m 张大王 = 54m 张。
//   - 每名农民先拿 F 张；余下 G = 54m - nF 张为地主牌池，按配置表切成 N 组。
//   - N 个地主标记随机落在 nF 个“农民牌位置”中的 N 个不同位置；
//     一名玩家拿到 k 个标记，就领取 k 组地主牌（k 组从 N 组里随机取）。
//   - 星炸按“至少 k 张同点”统计；王炸按“至少 j 张王”统计。
//   - 单手的边际分布 = 从整副牌中均匀抽 H 张（标记位置与点数无关），
//     因此所有概率都可以用组合数精确算出，不依赖模拟。
//
// 重要：普通地主/独龙的“随机取组”是中性基准。真实牌局里地主会挑组，
// 炸弹概率只会比这里更高（对普通地主尤其如此）。

const CONFIGS = [
  {
    id: 'six3',
    players: 6,
    decks: 3,
    markers: 2,
    farmerHand: 25,
    groups: [6, 6],
    title: '6 人 · 3 副 · 2 标记（标准）',
    note: '配置表第 1 个 6 人行；当前游戏 six3 使用',
  },
  {
    id: 'six2',
    players: 6,
    decks: 2,
    markers: 2,
    farmerHand: 17,
    groups: [3, 3],
    title: '6 人 · 2 副 · 2 标记（备用）',
    note: '配置表第 2 个 6 人行；当前游戏 six2 使用',
  },
  {
    id: 'seven3',
    players: 7,
    decks: 3,
    markers: 3,
    farmerHand: 22,
    groups: [3, 3, 2],
    title: '7 人 · 3 副 · 3 标记（3/3/2）',
    note: '配置表注明地主牌组不等：3/3/2',
  },
  {
    id: 'eight3',
    players: 8,
    decks: 3,
    markers: 3,
    farmerHand: 18,
    groups: [6, 6, 6],
    title: '8 人 · 3 副 · 3 标记',
    note: '',
  },
  {
    id: 'nine4',
    players: 9,
    decks: 4,
    markers: 3,
    farmerHand: 22,
    groups: [6, 6, 6],
    title: '9 人 · 4 副 · 3 标记',
    note: '',
  },
  {
    id: 'ten4',
    players: 10,
    decks: 4,
    markers: 4,
    farmerHand: 20,
    groups: [4, 4, 4, 4],
    title: '10 人 · 4 副 · 4 标记',
    note: '',
  },
  {
    id: 'eleven5',
    players: 11,
    decks: 5,
    markers: 4,
    farmerHand: 23,
    groups: [5, 4, 4, 4],
    title: '11 人 · 5 副 · 4 标记（5/4/4/4）',
    note: '配置表注明地主牌组不等：5/4/4/4',
  },
  {
    id: 'twelve6',
    players: 12,
    decks: 6,
    markers: 4,
    farmerHand: 25,
    groups: [6, 6, 6, 6],
    title: '12 人 · 6 副 · 4 标记',
    note: '',
  },
];

function validateConfigs() {
  for (const c of CONFIGS) {
    const total = 54 * c.decks;
    const groupSum = c.groups.reduce((a, b) => a + b, 0);
    if (c.groups.length !== c.markers) {
      throw new Error(`${c.id}: groups.length != markers`);
    }
    if (c.players * c.farmerHand + groupSum !== total) {
      throw new Error(`${c.id}: cards do not add up`);
    }
  }
}
validateConfigs();

const CHOOSE_CACHE = new Map();

function choose(n, k) {
  if (k < 0 || k > n) return 0n;
  k = Math.min(k, n - k);
  const key = `${n},${k}`;
  const cached = CHOOSE_CACHE.get(key);
  if (cached !== undefined) return cached;
  let result = 1n;
  for (let i = 1; i <= k; i += 1) {
    result = (result * BigInt(n - k + i)) / BigInt(i);
  }
  CHOOSE_CACHE.set(key, result);
  return result;
}

function ratio(numerator, denominator) {
  if (numerator === 0n) return 0;
  return Number(numerator) / Number(denominator);
}

function polyMul(a, b, maxDegree) {
  const length = Math.min(a.length + b.length - 1, maxDegree + 1);
  const out = new Array(length).fill(0n);
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] === 0n) continue;
    const maxJ = Math.min(b.length - 1, maxDegree - i);
    for (let j = 0; j <= maxJ; j += 1) {
      if (b[j] === 0n) continue;
      out[i + j] += a[i] * b[j];
    }
  }
  return out;
}

// P(手中没有任何点数达到 t+1 张) = P(每种点数 <= t)
function starCdf(decks, handSize, t) {
  const copies = 4 * decks;
  const jokers = 2 * decks;
  const deckSize = 54 * decks;
  if (handSize > deckSize) return 0;
  if (t < 0) return 0;
  if (t >= copies) return 1;

  const rankPoly = [];
  for (let i = 0; i <= Math.min(copies, t); i += 1) {
    rankPoly.push(choose(copies, i));
  }
  let poly = [1n];
  for (let rank = 0; rank < 13; rank += 1) {
    poly = polyMul(poly, rankPoly, handSize);
  }
  const jokerPoly = [];
  for (let i = 0; i <= Math.min(jokers, handSize); i += 1) {
    jokerPoly.push(choose(jokers, i));
  }
  poly = polyMul(poly, jokerPoly, handSize);
  return ratio(poly[handSize] || 0n, choose(deckSize, handSize));
}

// P(至少 k 张同点)（“至少”口径：7 张同点也算能出 4/5/6/7 星炸）
function starBombProb(decks, handSize, k) {
  if (k > 4 * decks || k > handSize) return 0;
  const p = 1 - starCdf(decks, handSize, k - 1);
  return p < 0 ? 0 : p;
}

// P(至少 j 张王)
function kingBombProb(decks, handSize, j) {
  const jokers = 2 * decks;
  const deckSize = 54 * decks;
  if (j > jokers || j > handSize) return 0;
  let ways = 0n;
  for (let t = j; t <= jokers && t <= handSize; t += 1) {
    ways += choose(jokers, t) * choose(deckSize - jokers, handSize - t);
  }
  return ratio(ways, choose(deckSize, handSize));
}

// P(至少 j 张王，且其中大王数 >= ceil(j/2))
// 等价于：王总数 >= j 且大王总数 >= ceil(j/2)。
function kingBombHighProb(decks, handSize, j) {
  const big = decks;
  const small = decks;
  const jokers = big + small;
  const deckSize = 54 * decks;
  if (j > jokers || j > handSize) return 0;
  const needBig = Math.ceil(j / 2);
  let ways = 0n;
  for (let bi = needBig; bi <= Math.min(big, handSize); bi += 1) {
    const minSmall = Math.max(0, j - bi);
    for (let si = minSmall; si <= Math.min(small, handSize - bi); si += 1) {
      ways += choose(big, bi) * choose(small, si) * choose(deckSize - jokers, handSize - bi - si);
    }
  }
  return ratio(ways, choose(deckSize, handSize));
}

function roleName(markerCount) {
  if (markerCount === 1) return '普通地主';
  return `${markerCount}独龙`;
}

// 标记分布：N 个标记落在 nF 个农民牌位置中的 N 个不同位置。
function markerStats(n, farmerHand, markers) {
  const positions = n * farmerHand;
  const denom = choose(positions, markers);

  const perPlayer = [];
  for (let k = 0; k <= Math.min(markers, farmerHand); k += 1) {
    perPlayer[k] = ratio(
      choose(farmerHand, k) * choose(positions - farmerHand, markers - k),
      denom,
    );
  }
  // 补齐 0
  for (let k = 0; k <= markers; k += 1) {
    if (perPlayer[k] === undefined) perPlayer[k] = 0;
  }

  const counts = new Array(n).fill(0);
  const patternWays = new Map();
  const existsWays = new Array(markers + 1).fill(0n);
  let noDragonWays = 0n;

  function walk(seat, remaining, ways) {
    if (seat === n - 1) {
      if (remaining > farmerHand) return;
      counts[seat] = remaining;
      const totalWays = ways * choose(farmerHand, remaining);
      const pattern = counts.slice().sort((a, b) => b - a).filter((x) => x > 0);
      const key = pattern.length === 0 ? '无地主' : pattern.join('+');
      patternWays.set(key, (patternWays.get(key) || 0n) + totalWays);
      if (pattern.length === 0 || pattern[0] <= 1) noDragonWays += totalWays;
      for (let k = 2; k <= markers; k += 1) {
        if (pattern.includes(k)) existsWays[k] += totalWays;
      }
      return;
    }
    for (let k = 0; k <= Math.min(farmerHand, remaining); k += 1) {
      counts[seat] = k;
      walk(seat + 1, remaining - k, ways * choose(farmerHand, k));
    }
  }
  walk(0, markers, 1n);

  let sumWays = 0n;
  for (const ways of patternWays.values()) sumWays += ways;
  if (sumWays !== denom) {
    throw new Error(`marker distribution mismatch: ${sumWays} != ${denom}`);
  }

  const patterns = [];
  for (const [key, ways] of patternWays.entries()) {
    patterns.push({ pattern: key, prob: ratio(ways, denom) });
  }
  patterns.sort((a, b) => b.prob - a.prob);

  const exists = [];
  for (let k = 2; k <= markers; k += 1) {
    exists[k] = ratio(existsWays[k], denom);
  }

  const noDragon = ratio(noDragonWays, denom);
  const expectedLandlords = n * (1 - perPlayer[0]);

  return {
    positions,
    perPlayer,
    exists,
    noDragon,
    expectedLandlords,
    patterns,
  };
}

// 从 N 组中随机取 k 组，按“额外牌数”聚合。
function groupSubsetDist(groups, k) {
  const map = new Map();
  const chosen = [];
  function walk(start, left) {
    if (left === 0) {
      const sum = chosen.reduce((a, b) => a + b, 0);
      map.set(sum, (map.get(sum) || 0) + 1);
      return;
    }
    for (let i = start; i <= groups.length - left; i += 1) {
      chosen.push(groups[i]);
      walk(i + 1, left - 1);
      chosen.pop();
    }
  }
  walk(0, k);
  const total = Number(choose(groups.length, k));
  return [...map.entries()]
    .map(([extra, count]) => ({ extra, count, prob: count / total }))
    .sort((a, b) => a.extra - b.extra);
}

function buildScenarios(config) {
  const { players, farmerHand, markers, groups, decks } = config;
  const stats = markerStats(players, farmerHand, markers);
  const list = [];

  list.push({
    key: 'farmer',
    role: 'farmer',
    roleLabel: '农民',
    markerCount: 0,
    hand: farmerHand,
    groupExtra: 0,
    roleShare: 1,
    playerProb: stats.perPlayer[0],
    handShare: 0,
  });

  for (let k = 1; k <= markers; k += 1) {
    const p = stats.perPlayer[k];
    if (p <= 0) continue;
    for (const item of groupSubsetDist(groups, k)) {
      const hand = farmerHand + item.extra;
      list.push({
        key: `${k}-${hand}`,
        role: roleName(k),
        roleLabel: roleName(k),
        markerCount: k,
        hand,
        groupExtra: item.extra,
        roleShare: item.prob,
        playerProb: p * item.prob,
        handShare: (players * p * item.prob) / stats.expectedLandlords,
      });
    }
  }

  return { stats, list };
}

const starCache = new Map();
function cachedStar(decks, hand, k) {
  const key = `${decks}|${hand}|${k}`;
  if (!starCache.has(key)) starCache.set(key, starBombProb(decks, hand, k));
  return starCache.get(key);
}

const kingCache = new Map();
function cachedKing(decks, hand, j) {
  const key = `${decks}|${hand}|${j}`;
  if (!kingCache.has(key)) kingCache.set(key, kingBombProb(decks, hand, j));
  return kingCache.get(key);
}

const kingHighCache = new Map();
function cachedKingHigh(decks, hand, j) {
  const key = `${decks}|${hand}|${j}`;
  if (!kingHighCache.has(key)) kingHighCache.set(key, kingBombHighProb(decks, hand, j));
  return kingHighCache.get(key);
}

function aggregateRole(scenarios, role, valueFn) {
  const items = scenarios.filter((s) => s.role === role);
  if (items.length === 0) return null;
  return items.reduce((sum, s) => sum + s.roleShare * valueFn(s.hand), 0);
}

function computeConfig(config) {
  const { decks, players, markers, farmerHand, groups } = config;
  const total = 54 * decks;
  const { stats, list } = buildScenarios(config);

  const maxHand = Math.max(...list.map((s) => s.hand));
  const maxStar = Math.min(4 * decks, maxHand);
  const maxKing = Math.min(2 * decks, maxHand);

  const roles = [];
  for (let k = 1; k <= markers; k += 1) {
    const role = roleName(k);
    if (list.some((s) => s.role === role)) roles.push(role);
  }

  const star = [];
  for (let k = 4; k <= maxStar; k += 1) {
    const byScenario = {};
    for (const scenario of list) {
      byScenario[scenario.key] = cachedStar(decks, scenario.hand, k);
    }
    const byRole = {};
    for (const role of roles) {
      byRole[role] = aggregateRole(list, role, (hand) => cachedStar(decks, hand, k));
    }
    star.push({ grade: k, byScenario, byRole });
  }

  const king = [];
  for (let j = 2; j <= maxKing; j += 1) {
    const byScenario = {};
    const highByScenario = {};
    for (const scenario of list) {
      byScenario[scenario.key] = cachedKing(decks, scenario.hand, j);
      highByScenario[scenario.key] = cachedKingHigh(decks, scenario.hand, j);
    }
    const byRole = {};
    const highByRole = {};
    for (const role of roles) {
      byRole[role] = aggregateRole(list, role, (hand) => cachedKing(decks, hand, j));
      highByRole[role] = aggregateRole(list, role, (hand) => cachedKingHigh(decks, hand, j));
    }
    king.push({ grade: j, byScenario, highByScenario, byRole, highByRole });
  }

  return {
    id: config.id,
    title: config.title,
    note: config.note,
    players,
    decks,
    markers,
    farmerHand,
    groups,
    total,
    groupTotal: groups.reduce((a, b) => a + b, 0),
    copiesPerRank: 4 * decks,
    jokers: 2 * decks,
    maxHand,
    markerStats: stats,
    scenarios: list,
    roles,
    star,
    king,
  };
}

function computeAll() {
  return {
    generatedAt: new Date().toISOString(),
    model: {
      markerPlacement: 'N 个标记等概率落在 nF 个农民牌位置中的 N 个不同位置',
      groupAssignment: '每名地主从 N 组地主牌中随机领取与标记数相同的组（中性基准）',
      starCounting: '至少 k 张同点；7 张同点同时计入 4/5/6/7 星',
      kingCounting: '至少 j 张王；王炸内部大王数另见门槛表',
    },
    configs: CONFIGS.map(computeConfig),
  };
}

module.exports = {
  CONFIGS,
  choose,
  starBombProb,
  starCdf,
  kingBombProb,
  kingBombHighProb,
  markerStats,
  buildScenarios,
  computeConfig,
  computeAll,
  roleName,
};
