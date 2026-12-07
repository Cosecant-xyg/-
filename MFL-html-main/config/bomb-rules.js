'use strict';

// 王炸-星炸跨序列比较规则（老板 2026-12-07 确认：1 王 ≈ 2 星）
//
// 星炸战力 = 星数
// n 王炸战力：
//   大王数 b <  ceil(n/2) -> 2n + 0.5
//   大王数 b >= ceil(n/2) -> 2n + 1.5
//
// 等价于：
//   n 王炸 > 2n 星炸
//   n 王炸 vs (2n+1) 星炸：b >= ceil(n/2) 时王炸胜，否则星炸胜
//   n 王炸 < (2n+2) 星炸
//
// 这个表是唯一需要改的地方；>12 王炸按同一公式自动扩展。
// 同为王炸时仍先比 n（王张数），再比大王数；同为星炸时先比星数，再比点数。

const KING_POWER_TIERS = {
  2: { low: 4.5, high: 5.5, requiredBig: 1 },
  3: { low: 6.5, high: 7.5, requiredBig: 2 },
  4: { low: 8.5, high: 9.5, requiredBig: 2 },
  5: { low: 10.5, high: 11.5, requiredBig: 3 },
  6: { low: 12.5, high: 13.5, requiredBig: 3 },
  // 以下为未来更多副牌的预留，数值仍按同一公式
  7: { low: 14.5, high: 15.5, requiredBig: 4 },
  8: { low: 16.5, high: 17.5, requiredBig: 4 },
  9: { low: 18.5, high: 19.5, requiredBig: 5 },
  10: { low: 20.5, high: 21.5, requiredBig: 5 },
  11: { low: 22.5, high: 23.5, requiredBig: 6 },
  12: { low: 24.5, high: 25.5, requiredBig: 6 },
};

function kingPower(kingCount, bigCount) {
  const tier = KING_POWER_TIERS[kingCount];
  if (tier) return bigCount >= tier.requiredBig ? tier.high : tier.low;
  const requiredBig = Math.ceil(kingCount / 2);
  return bigCount >= requiredBig ? kingCount * 2 + 1.5 : kingCount * 2 + 0.5;
}

function starPower(starCount) {
  return starCount;
}

// 1 = 王炸胜；-1 = 星炸胜；0 = 平（当前 .5 vs 整数不会出现）
function compareKingToStar(kingCount, bigCount, starCount) {
  const king = kingPower(kingCount, bigCount);
  const star = starPower(starCount);
  if (king > star) return 1;
  if (king < star) return -1;
  return 0;
}

module.exports = {
  KING_POWER_TIERS,
  kingPower,
  starPower,
  compareKingToStar,
};
