'use strict';

function emptyCounts() {
  return new Uint8Array(18);
}

function countsFromCards(cards) {
  const counts = emptyCounts();
  for (const card of cards) counts[card.rank] += 1;
  return counts;
}

function subtractCards(counts, cards) {
  const next = counts.slice();
  for (const card of cards) next[card.rank] -= 1;
  return next;
}

function countCards(counts) {
  let total = 0;
  for (let rank = 3; rank <= 17; rank += 1) total += counts[rank];
  return total;
}

// 粗略估计“按最优拆牌，至少还要出几手”。
// 先拆炸弹/王炸/飞机/顺子/连对，再按三张、对子、单张计数。
// 它不追求精确，只用于比较候选出牌后的手牌结构。
function estimateMoves(inputCounts) {
  const counts = inputCounts.slice();
  let moves = 0;

  if (counts[16] + counts[17] >= 2) {
    moves += 1;
    counts[16] = 0;
    counts[17] = 0;
  }

  for (let rank = 3; rank <= 15; rank += 1) {
    if (counts[rank] >= 4) {
      moves += 1;
      counts[rank] = 0;
    }
  }

  // 飞机：连续三张，长度 >=2
  let foundPlane = true;
  while (foundPlane) {
    foundPlane = false;
    let bestStart = -1;
    let bestLength = 0;
    for (let start = 3; start <= 14; start += 1) {
      if (counts[start] < 3) continue;
      let end = start;
      while (end <= 14 && counts[end] >= 3) end += 1;
      const length = end - start;
      if (length >= 2 && length > bestLength) {
        bestLength = length;
        bestStart = start;
      }
    }
    if (bestLength >= 2) {
      for (let rank = bestStart; rank < bestStart + bestLength; rank += 1) counts[rank] -= 3;
      moves += 1;
      foundPlane = true;
    }
  }

  // 顺子：连续单张，长度 >=5
  let foundStraight = true;
  while (foundStraight) {
    foundStraight = false;
    let bestStart = -1;
    let bestLength = 0;
    for (let start = 3; start <= 14; start += 1) {
      if (counts[start] < 1) continue;
      let end = start;
      while (end <= 14 && counts[end] >= 1) end += 1;
      const length = end - start;
      if (length >= 5 && length > bestLength) {
        bestLength = length;
        bestStart = start;
      }
    }
    if (bestLength >= 5) {
      for (let rank = bestStart; rank < bestStart + bestLength; rank += 1) counts[rank] -= 1;
      moves += 1;
      foundStraight = true;
    }
  }

  // 连对：连续对子，长度 >=3
  let foundPairStraight = true;
  while (foundPairStraight) {
    foundPairStraight = false;
    let bestStart = -1;
    let bestLength = 0;
    for (let start = 3; start <= 14; start += 1) {
      if (counts[start] < 2) continue;
      let end = start;
      while (end <= 14 && counts[end] >= 2) end += 1;
      const length = end - start;
      if (length >= 3 && length > bestLength) {
        bestLength = length;
        bestStart = start;
      }
    }
    if (bestLength >= 3) {
      for (let rank = bestStart; rank < bestStart + bestLength; rank += 1) counts[rank] -= 2;
      moves += 1;
      foundPairStraight = true;
    }
  }

  for (let rank = 3; rank <= 15; rank += 1) {
    while (counts[rank] >= 3) {
      counts[rank] -= 3;
      moves += 1;
    }
    while (counts[rank] >= 2) {
      counts[rank] -= 2;
      moves += 1;
    }
    moves += counts[rank];
    counts[rank] = 0;
  }

  // 单张王（如果还剩）
  moves += counts[16] + counts[17];
  return moves;
}

function handFeatures(cards) {
  const counts = countsFromCards(cards);
  const total = cards.length;
  let bombs = 0;
  for (let rank = 3; rank <= 15; rank += 1) {
    if (counts[rank] >= 4) bombs += 1;
  }
  if (counts[16] + counts[17] >= 2) bombs += 1;
  let singles = 0;
  let pairs = 0;
  let triples = 0;
  for (let rank = 3; rank <= 15; rank += 1) {
    if (counts[rank] === 1) singles += 1;
    else if (counts[rank] === 2) pairs += 1;
    else if (counts[rank] === 3) triples += 1;
  }
  return {
    total,
    moves: estimateMoves(counts),
    bombs,
    highCards: counts[15] + counts[16] + counts[17],
    twos: counts[15],
    jokers: counts[16] + counts[17],
    singles,
    pairs,
    triples,
  };
}

module.exports = {
  emptyCounts,
  countsFromCards,
  subtractCards,
  countCards,
  estimateMoves,
  handFeatures,
};
