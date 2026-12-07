'use strict';

const { createCombo } = require('../server.js');

const NON_JOKER_RANKS = Array.from({ length: 13 }, (_, index) => index + 3);
const ALL_RANKS = [...NON_JOKER_RANKS, 16, 17];

function groupByRank(cards) {
  const groups = new Map();
  for (const card of cards) {
    if (!groups.has(card.rank)) groups.set(card.rank, []);
    groups.get(card.rank).push(card);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  }
  return groups;
}

function pickSingles(available, count) {
  if (available.length < count) return null;
  const groups = groupByRank(available);
  const candidates = [];
  for (const [rank, cards] of groups) {
    const penalty = cards.length >= 4 ? 80 : cards.length === 3 ? 40 : cards.length === 2 ? 15 : 0;
    const jokerPenalty = rank >= 16 ? 30 : 0;
    cards.forEach((card, index) => {
      candidates.push({ card, score: rank + penalty + jokerPenalty + index * 0.01 });
    });
  }
  candidates.sort((a, b) => a.score - b.score);
  return candidates.slice(0, count).map((item) => item.card);
}

function pickPairs(available, count) {
  const groups = groupByRank(available);
  const candidates = [];
  for (const [rank, cards] of groups) {
    if (rank >= 16 || cards.length < 2) continue;
    const penalty = cards.length >= 4 ? 60 : cards.length === 3 ? 25 : 0;
    const maxPairs = Math.floor(cards.length / 2);
    for (let index = 0; index < maxPairs; index += 1) {
      candidates.push({
        cards: cards.slice(index * 2, index * 2 + 2),
        score: rank + penalty + index * 0.1,
      });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  if (candidates.length < count) return null;
  return candidates.slice(0, count).flatMap((item) => item.cards);
}

function generateMoves(hand) {
  const moves = [];
  const seen = new Set();
  const groups = groupByRank(hand);
  const ranks = [...groups.keys()].sort((a, b) => a - b);

  const add = (cards, fields) => {
    if (!cards.length) return;
    const ids = cards.map((card) => card.id).sort();
    const signature = `${fields.type}|${fields.bombKind || ''}|${fields.n || ''}|${fields.attachType || ''}|${fields.a || ''}|${fields.mainRank || ''}|${fields.cardCount}|${ids.join(',')}`;
    if (seen.has(signature)) return;
    seen.add(signature);
    moves.push({ cards, combo: createCombo(fields) });
  };

  // 单张
  for (const rank of ranks) {
    add([groups.get(rank)[0]], {
      type: 'single',
      mainRank: rank,
      cardCount: 1,
    });
  }

  // 对子（王牌归王炸，不作为对子）
  for (const rank of ranks) {
    if (rank >= 16) continue;
    if (groups.get(rank).length >= 2) {
      add(groups.get(rank).slice(0, 2), {
        type: 'pair',
        mainRank: rank,
        cardCount: 2,
      });
    }
  }

  // 星炸：4~n 张同点；多张同点也算能出低星炸
  for (const rank of ranks) {
    if (rank >= 16) continue;
    const count = groups.get(rank).length;
    for (let n = 4; n <= count; n += 1) {
      add(groups.get(rank).slice(0, n), {
        type: 'bomb',
        bombKind: 'star',
        n,
        mainRank: rank,
        cardCount: n,
      });
    }
  }

  // 王炸：所有可行的大王/小王组合
  const bigJokers = groups.get(17) || [];
  const smallJokers = groups.get(16) || [];
  for (let big = 0; big <= bigJokers.length; big += 1) {
    for (let small = 0; small <= smallJokers.length; small += 1) {
      const total = big + small;
      if (total < 2) continue;
      add([...bigJokers.slice(0, big), ...smallJokers.slice(0, small)], {
        type: 'bomb',
        bombKind: 'king',
        m: total,
        bigCount: big,
        smallCount: small,
        mainRank: 17,
        cardCount: total,
      });
    }
  }

  // 顺子
  for (let start = 3; start <= 14; start += 1) {
    let end = start;
    while (end <= 14 && groups.has(end)) end += 1;
    const maxLength = end - start;
    for (let length = 5; length <= maxLength; length += 1) {
      const cards = [];
      for (let rank = start; rank < start + length; rank += 1) {
        cards.push(groups.get(rank)[0]);
      }
      add(cards, {
        type: 'straight',
        mainRank: start,
        cardCount: length,
      });
    }
  }

  // 连对
  for (let start = 3; start <= 14; start += 1) {
    let end = start;
    while (end <= 14 && (groups.get(end) || []).length >= 2) end += 1;
    const maxLength = end - start;
    for (let length = 3; length <= maxLength; length += 1) {
      const cards = [];
      for (let rank = start; rank < start + length; rank += 1) {
        cards.push(...groups.get(rank).slice(0, 2));
      }
      add(cards, {
        type: 'pairStraight',
        mainRank: start,
        cardCount: length * 2,
        groupCount: length,
      });
    }
  }

  // N 带 M：N>=3，M=floor(N/2) 组
  for (const mainRank of ranks) {
    if (mainRank >= 16) continue;
    const mainCards = groups.get(mainRank);
    for (let n = 3; n <= mainCards.length; n += 1) {
      const main = mainCards.slice(0, n);
      const mainIds = new Set(main.map((card) => card.id));
      const available = hand.filter((card) => !mainIds.has(card.id));
      const m = Math.floor(n / 2);

      add(main, {
        type: 'attachment',
        n,
        m,
        attachType: 'none',
        mainRank,
        cardCount: n,
      });

      const singleAttachments = pickSingles(available, m);
      if (singleAttachments) {
        add([...main, ...singleAttachments], {
          type: 'attachment',
          n,
          m,
          attachType: 'single',
          mainRank,
          cardCount: n + m,
        });
      }

      const pairAttachments = pickPairs(available, m);
      if (pairAttachments) {
        add([...main, ...pairAttachments], {
          type: 'attachment',
          n,
          m,
          attachType: 'pair',
          mainRank,
          cardCount: n + m * 2,
        });
      }
    }
  }

  // 飞机：a 组连续三张；带牌必须全带单/全带对/全不带
  for (let start = 3; start <= 14; start += 1) {
    let end = start;
    while (end <= 14 && (groups.get(end) || []).length >= 3) end += 1;
    const run = [];
    for (let rank = start; rank < end; rank += 1) run.push(rank);
    for (let a = 2; a <= run.length; a += 1) {
      for (let offset = 0; offset + a <= run.length; offset += 1) {
        const sequence = run.slice(offset, offset + a);
        const main = sequence.flatMap((rank) => groups.get(rank).slice(0, 3));
        const mainIds = new Set(main.map((card) => card.id));
        const available = hand.filter((card) => !mainIds.has(card.id));
        const b = sequence[sequence.length - 1];

        add(main, {
          type: 'plane',
          a,
          b,
          mainRank: b,
          attachType: 'none',
          cardCount: a * 3,
        });

        const singleAttachments = pickSingles(available, a);
        if (singleAttachments) {
          add([...main, ...singleAttachments], {
            type: 'plane',
            a,
            b,
            mainRank: b,
            attachType: 'single',
            cardCount: a * 3 + a,
          });
        }

        const pairAttachments = pickPairs(available, a);
        if (pairAttachments) {
          add([...main, ...pairAttachments], {
            type: 'plane',
            a,
            b,
            mainRank: b,
            attachType: 'pair',
            cardCount: a * 3 + a * 2,
          });
        }
      }
    }
  }

  return moves;
}

module.exports = {
  ALL_RANKS,
  NON_JOKER_RANKS,
  groupByRank,
  pickSingles,
  pickPairs,
  generateMoves,
};
