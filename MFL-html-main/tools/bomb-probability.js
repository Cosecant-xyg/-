// 标准局面：6 人 / 3 副牌 / 2 个地主标记 / 农民 25 张。
// 用法：node tools/bomb-probability.js [trials]
// 说明：普通地主按随机拿一组计算；独龙拿两组；结果为单位“手牌中出现该牌型的概率”。
// 星炸按“至少 n 张同点”（5 张同点也算能出 4 星炸）。
// 王炸组合按“能凑出 x 大 + y 小”，同一手牌可同时满足多个组合，概率会重叠。

const TRIALS = Number(process.argv[2] || 200000);
const RANKS = 13;
const COPIES = 12;
const DECK_SIZE = RANKS * COPIES + 6;

const deck = [];
for (let rank = 0; rank < RANKS; rank += 1) {
  for (let i = 0; i < COPIES; i += 1) deck.push(rank);
}
for (let i = 0; i < 3; i += 1) deck.push(16); // 小王
for (let i = 0; i < 3; i += 1) deck.push(17); // 大王

const categories = ['farmer', 'normal', 'dragon'];
const hands = { farmer: 0, normal: 0, dragon: 0 };
const star = { farmer: {}, normal: {}, dragon: {} };
const king = { farmer: {}, normal: {}, dragon: {} };
const kingComposition = { farmer: {}, normal: {}, dragon: {} };

for (const category of categories) {
  for (let n = 4; n <= 12; n += 1) star[category][n] = 0;
  for (let m = 2; m <= 6; m += 1) {
    king[category][m] = 0;
    kingComposition[category][m] = {};
    for (let big = 0; big <= m; big += 1) {
      const small = m - big;
      if (big <= 3 && small <= 3) kingComposition[category][m][`${big}-${small}`] = 0;
    }
  }
}

const rankCounts = new Uint8Array(18);

function record(category, hand) {
  hands[category] += 1;
  rankCounts.fill(0);
  let big = 0;
  let small = 0;
  for (const rank of hand) {
    if (rank === 17) big += 1;
    else if (rank === 16) small += 1;
    else rankCounts[rank] += 1;
  }

  let maxRankCount = 0;
  for (let rank = 0; rank < RANKS; rank += 1) {
    if (rankCounts[rank] > maxRankCount) maxRankCount = rankCounts[rank];
  }
  for (let n = 4; n <= maxRankCount && n <= 12; n += 1) star[category][n] += 1;

  const jokers = big + small;
  for (let m = 2; m <= 6; m += 1) {
    if (jokers >= m) king[category][m] += 1;
    for (let b = 0; b <= m; b += 1) {
      const s = m - b;
      if (b <= 3 && s <= 3 && big >= b && small >= s) {
        kingComposition[category][m][`${b}-${s}`] += 1;
      }
    }
  }
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

for (let trial = 0; trial < TRIALS; trial += 1) {
  shuffleInPlace(deck);
  const landlordCards = deck.slice(0, 12);
  const rest = deck.slice(12); // 150 张
  const groups = [landlordCards.slice(0, 6), landlordCards.slice(6, 12)];

  const markerA = Math.floor(Math.random() * 150);
  let markerB = Math.floor(Math.random() * 149);
  if (markerB >= markerA) markerB += 1;
  const seatA = Math.floor(markerA / 25);
  const seatB = Math.floor(markerB / 25);
  const markerCounts = Array(6).fill(0);
  markerCounts[seatA] += 1;
  markerCounts[seatB] += 1;

  const normalSeats = [];
  for (let seat = 0; seat < 6; seat += 1) {
    if (markerCounts[seat] === 1) normalSeats.push(seat);
  }
  if (normalSeats.length === 2 && Math.random() < 0.5) normalSeats.reverse();
  const groupPick = new Map(normalSeats.map((seat, index) => [seat, groups[index]]));

  for (let seat = 0; seat < 6; seat += 1) {
    const dealt = rest.slice(seat * 25, (seat + 1) * 25);
    const count = markerCounts[seat];
    if (count === 0) {
      record('farmer', dealt);
    } else if (count === 1) {
      record('normal', dealt.concat(groupPick.get(seat)));
    } else {
      record('dragon', dealt.concat(groups[0], groups[1]));
    }
  }
}

function percent(count, total) {
  return `${(count / total * 100).toFixed(6)}%`;
}

console.log(`标准局面模拟：${TRIALS} 局，牌堆 ${DECK_SIZE} 张`);
console.log('手牌样本数:', hands);
console.log('独龙出现率:', `${(hands.dragon / TRIALS * 100).toFixed(4)}%`);

for (const category of categories) {
  const total = hands[category];
  console.log(`\n[${category}] 样本=${total}`);
  console.log('星炸（至少 n 张同点）:');
  for (let n = 12; n >= 4; n -= 1) {
    console.log(`  ${n}星: ${percent(star[category][n], total)}`);
  }
  console.log('王炸（至少 m 张王）:');
  for (let m = 6; m >= 2; m -= 1) {
    console.log(`  ${m}王: ${percent(king[category][m], total)}`);
  }
  console.log('王炸组成（能凑出 x 大 + y 小）:');
  for (let m = 2; m <= 4; m += 1) {
    for (let b = 0; b <= m; b += 1) {
      const s = m - b;
      if (b <= 3 && s <= 3) {
        console.log(`  ${m}王 ${b}大${s}小: ${percent(kingComposition[category][m][`${b}-${s}`], total)}`);
      }
    }
  }
}
