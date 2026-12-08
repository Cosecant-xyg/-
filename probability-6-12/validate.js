'use strict';

// 蒙特卡洛校验：按“完整发牌”流程模拟，与 results.json 的精确值对比。
// 用法：node validate.js [trials] [configId ...]
// 例：node validate.js 200000 six3
//     node validate.js 100000

const fs = require('fs');
const path = require('path');
const { CONFIGS } = require('./lib.js');

const args = process.argv.slice(2);
let trials = 100000;
if (args.length > 0 && /^\d+$/.test(args[0])) {
  trials = Number(args[0]);
  args.shift();
}
const selected = args.length > 0 ? new Set(args) : null;
const configs = CONFIGS.filter((c) => !selected || selected.has(c.id));

const exact = JSON.parse(fs.readFileSync(path.join(__dirname, 'results.json'), 'utf8'));

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = array[i];
    array[i] = array[j];
    array[j] = tmp;
  }
}

function buildDeck(config) {
  const copies = 4 * config.decks;
  const deck = [];
  for (let rank = 0; rank < 13; rank += 1) {
    for (let i = 0; i < copies; i += 1) deck.push(rank);
  }
  for (let i = 0; i < config.decks; i += 1) deck.push(13); // 小王
  for (let i = 0; i < config.decks; i += 1) deck.push(14); // 大王
  return deck;
}

function emptyBucket(maxStar, maxKing) {
  return {
    hands: 0,
    star: new Array(maxStar + 1).fill(0),
    king: new Array(maxKing + 1).fill(0),
    kingHigh: new Array(maxKing + 1).fill(0),
  };
}

const report = {
  trials,
  generatedAt: new Date().toISOString(),
  configs: [],
};

for (const config of configs) {
  const n = config.players;
  const F = config.farmerHand;
  const N = config.markers;
  const groupTotal = config.groups.reduce((a, b) => a + b, 0);
  const deckTemplate = buildDeck(config);
  const maxStar = 4 * config.decks;
  const maxKing = 2 * config.decks;

  const exactConfig = exact.configs.find((c) => c.id === config.id);
  const exactByKey = new Map();
  for (const scenario of exactConfig.scenarios) {
    exactByKey.set(`${scenario.markerCount}|${scenario.hand}`, scenario);
  }

  const buckets = new Map();
  const markerCounts = new Array(N + 1).fill(0);
  const gameHasStar = new Array(maxStar + 1).fill(0);
  const gameHasKing = new Array(maxKing + 1).fill(0);
  const gameHasKingHigh = new Array(maxKing + 1).fill(0);
  let gameNoDragon = 0;

  for (let trial = 0; trial < trials; trial += 1) {
    const deck = deckTemplate.slice();
    shuffle(deck);

    const groupPool = deck.slice(0, groupTotal);
    const groups = [];
    let cursor = 0;
    for (const size of config.groups) {
      groups.push(groupPool.slice(cursor, cursor + size));
      cursor += size;
    }

    const rest = deck.slice(groupTotal);
    const farmerHands = [];
    for (let seat = 0; seat < n; seat += 1) {
      farmerHands.push(rest.slice(seat * F, (seat + 1) * F));
    }

    const markerPositions = new Set();
    while (markerPositions.size < N) {
      markerPositions.add(Math.floor(Math.random() * (n * F)));
    }
    const counts = new Array(n).fill(0);
    for (const position of markerPositions) {
      counts[Math.floor(position / F)] += 1;
    }

    const groupOrder = [];
    for (let i = 0; i < N; i += 1) groupOrder.push(i);
    shuffle(groupOrder);
    let groupCursor = 0;
    const seatGroups = Array.from({ length: n }, () => []);
    for (let seat = 0; seat < n; seat += 1) {
      for (let i = 0; i < counts[seat]; i += 1) {
        seatGroups[seat].push(groups[groupOrder[groupCursor]]);
        groupCursor += 1;
      }
    }

    const gameStar = new Array(maxStar + 1).fill(false);
    const gameKing = new Array(maxKing + 1).fill(false);
    const gameKingHigh = new Array(maxKing + 1).fill(false);
    let dragonSeen = false;

    for (let seat = 0; seat < n; seat += 1) {
      const k = counts[seat];
      markerCounts[k] += 1;
      if (k >= 2) dragonSeen = true;

      const hand = farmerHands[seat].slice();
      for (const group of seatGroups[seat]) {
        for (const card of group) hand.push(card);
      }

      const rankCounts = new Array(13).fill(0);
      let big = 0;
      let small = 0;
      for (const card of hand) {
        if (card === 13) small += 1;
        else if (card === 14) big += 1;
        else rankCounts[card] += 1;
      }
      let maxRank = 0;
      for (let r = 0; r < 13; r += 1) {
        if (rankCounts[r] > maxRank) maxRank = rankCounts[r];
      }

      const key = `${k}|${hand.length}`;
      if (!buckets.has(key)) buckets.set(key, emptyBucket(maxStar, maxKing));
      const bucket = buckets.get(key);
      bucket.hands += 1;

      for (let grade = 4; grade <= maxRank; grade += 1) {
        bucket.star[grade] += 1;
        gameStar[grade] = true;
      }

      const jokers = big + small;
      for (let j = 2; j <= jokers; j += 1) {
        bucket.king[j] += 1;
        gameKing[j] = true;
        if (big >= Math.ceil(j / 2)) {
          bucket.kingHigh[j] += 1;
          gameKingHigh[j] = true;
        }
      }
    }

    if (!dragonSeen) gameNoDragon += 1;
    for (let grade = 4; grade <= maxStar; grade += 1) if (gameStar[grade]) gameHasStar[grade] += 1;
    for (let j = 2; j <= maxKing; j += 1) {
      if (gameKing[j]) gameHasKing[j] += 1;
      if (gameKingHigh[j]) gameHasKingHigh[j] += 1;
    }
  }

  const rows = [];
  for (const [key, bucket] of buckets.entries()) {
    const [k, hand] = key.split('|').map(Number);
    const scenario = exactByKey.get(key);
    if (!scenario) continue;
    for (let grade = 4; grade <= maxStar; grade += 1) {
      const p = scenario ? exactConfig.star.find((r) => r.grade === grade)?.byScenario[scenario.key] : undefined;
      if (p === undefined) continue;
      const hits = bucket.star[grade];
      const nHands = bucket.hands;
      if (hits < 10 && p < 1e-4) continue;
      const mc = hits / nHands;
      const se = Math.sqrt(Math.max(p * (1 - p), 1e-12) / nHands);
      rows.push({
        kind: 'star',
        markerCount: k,
        hand,
        grade,
        nHands,
        exact: p,
        mc,
        diff: mc - p,
        z: se > 0 ? (mc - p) / se : 0,
        lowSample: nHands * Math.min(p, 1 - p) < 25,
      });
    }
    for (let j = 2; j <= maxKing; j += 1) {
      const p = exactConfig.king.find((r) => r.grade === j)?.byScenario[scenario.key];
      if (p === undefined) continue;
      const hits = bucket.king[j];
      const nHands = bucket.hands;
      if (hits < 10 && p < 1e-4) continue;
      const mc = hits / nHands;
      const se = Math.sqrt(Math.max(p * (1 - p), 1e-12) / nHands);
      rows.push({
        kind: 'king',
        markerCount: k,
        hand,
        grade: j,
        nHands,
        exact: p,
        mc,
        diff: mc - p,
        z: se > 0 ? (mc - p) / se : 0,
        lowSample: nHands * Math.min(p, 1 - p) < 25,
      });
    }
  }

  const validRows = rows.filter((r) => !r.lowSample);
  const maxZ = validRows.reduce((m, r) => Math.max(m, Math.abs(r.z)), 0);
  const failures = validRows.filter((r) => Math.abs(r.z) > 5).length;
  const markerExact = exactConfig.markerStats.perPlayer;
  const markerMc = markerCounts.map((count) => count / (trials * n));

  const configReport = {
    id: config.id,
    title: config.title,
    trials,
    rows,
    maxZ,
    failures,
    marker: {
      exact: markerExact,
      mc: markerMc,
      diff: markerMc.map((p, k) => p - (markerExact[k] || 0)),
    },
    game: {
      noDragon: { exact: exactConfig.markerStats.noDragon, mc: gameNoDragon / trials },
      star: gameHasStar.map((count, grade) => ({ grade, mc: count / trials })).filter((r) => r.grade >= 4),
      king: gameHasKing.map((count, j) => ({ j, mc: count / trials })).filter((r) => r.j >= 2),
      kingHigh: gameHasKingHigh.map((count, j) => ({ j, mc: count / trials })).filter((r) => r.j >= 2),
    },
  };
  report.configs.push(configReport);

  console.log(`\n=== ${config.title} (${trials} 局)`);
  console.log(`校验点 ${validRows.length}（另有 ${rows.length - validRows.length} 个样本过少），max|z| = ${maxZ.toFixed(2)}，|z|>5 的点 ${failures} 个`);
  console.log('标记分布 精确/模拟:', markerExact.slice(0, N + 1).map((p, k) => `${k}:${(p * 100).toFixed(2)}/${(markerMc[k] * 100).toFixed(2)}`).join('  '));
  console.log(`无独龙 精确 ${(exactConfig.markerStats.noDragon * 100).toFixed(3)}% / 模拟 ${(gameNoDragon / trials * 100).toFixed(3)}%`);
  const worst = validRows.slice().sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 3);
  for (const r of worst) {
    console.log(`  最大偏差: ${r.kind}${r.grade} k=${r.markerCount} H=${r.hand} 精确=${(r.exact * 100).toFixed(4)}% 模拟=${(r.mc * 100).toFixed(4)}% z=${r.z.toFixed(2)}`);
  }
}

const outPath = path.join(__dirname, 'validation.json');
fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
console.log(`\n已写入 ${outPath}`);
