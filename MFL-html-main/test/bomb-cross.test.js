const assert = require('node:assert/strict');
const { listCombos, canBeat } = require('../server.js');
const {
  KING_POWER_TIERS,
  kingPower,
  starPower,
  compareKingToStar,
} = require('../config/bomb-rules.js');

let seq = 0;
const card = (rank) => ({ id: `cross-${++seq}`, rank, suit: 'S', label: String(rank), display: String(rank) });
const cardsOf = (rank, count) => Array.from({ length: count }, () => card(rank));

function kingCombo(kingCount, bigCount) {
  const cards = [
    ...cardsOf(17, bigCount),
    ...cardsOf(16, kingCount - bigCount),
  ];
  const combo = listCombos(cards).find((item) => item.type === 'bomb' && item.bombKind === 'king');
  assert.ok(combo, `找不到 ${kingCount} 王炸（${bigCount} 大）`);
  return combo;
}

function starCombo(starCount) {
  const combo = listCombos(cardsOf(3, starCount)).find((item) => item.type === 'bomb' && item.bombKind === 'star');
  assert.ok(combo, `找不到 ${starCount} 星炸`);
  return combo;
}

console.log('=== 1 王 ≈ 2 星：规则核验 ===');
for (let kingCount = 2; kingCount <= 6; kingCount += 1) {
  const minBig = Math.max(0, kingCount - 3);
  const maxBig = Math.min(3, kingCount);
  for (let bigCount = minBig; bigCount <= maxBig; bigCount += 1) {
    const king = kingCombo(kingCount, bigCount);
    const expectedHigh = bigCount >= Math.ceil(kingCount / 2);
    const expectedPower = expectedHigh ? kingCount * 2 + 1.5 : kingCount * 2 + 0.5;
    assert.equal(kingPower(kingCount, bigCount), expectedPower);
    assert.equal(king.bigCount, bigCount);
    assert.equal(king.m, kingCount);

    const winStar = starCombo(kingCount * 2);
    const contestedStar = starCombo(kingCount * 2 + 1);
    const loseStar = starCombo(kingCount * 2 + 2);

    assert.equal(canBeat(king, winStar), true, `${kingCount}王(${bigCount}大) 应压 ${kingCount * 2}星`);
    assert.equal(canBeat(winStar, king), false, `${kingCount * 2}星 不应压 ${kingCount}王`);
    assert.equal(canBeat(king, loseStar), false, `${kingCount}王 不应压 ${kingCount * 2 + 2}星`);
    assert.equal(canBeat(loseStar, king), true, `${kingCount * 2 + 2}星 应压 ${kingCount}王`);
    assert.equal(canBeat(king, contestedStar), expectedHigh, `${kingCount}王(${bigCount}大) vs ${kingCount * 2 + 1}星`);
    assert.equal(canBeat(contestedStar, king), !expectedHigh, `${kingCount * 2 + 1}星 vs ${kingCount}王`);
    assert.equal(compareKingToStar(kingCount, bigCount, kingCount * 2 + 1), expectedHigh ? 1 : -1);
  }
  console.log(`OK: ${kingCount} 王炸 vs ${kingCount * 2}/${kingCount * 2 + 1}/${kingCount * 2 + 2} 星炸`);
}

console.log('\n=== 王炸内部：n 大者胜，同 n 大王多者胜 ===');
for (let kingCount = 2; kingCount <= 5; kingCount += 1) {
  const high = kingCombo(kingCount, Math.min(3, kingCount));
  const lowNext = kingCombo(kingCount + 1, Math.max(0, kingCount + 1 - 3));
  assert.equal(canBeat(high, lowNext), false, `${kingCount + 1}王 应压 ${kingCount}王`);
  assert.equal(canBeat(lowNext, high), true, `${kingCount + 1}王 应压 ${kingCount}王`);
}
for (let kingCount = 2; kingCount <= 5; kingCount += 1) {
  const minBig = Math.max(0, kingCount - 3);
  const maxBig = Math.min(3, kingCount);
  if (maxBig > minBig) {
    const high = kingCombo(kingCount, maxBig);
    const low = kingCombo(kingCount, minBig);
    assert.equal(canBeat(high, low), true, `同 ${kingCount} 王，大王多者应胜`);
  }
}
console.log('OK: 王炸内部层级未被跨序列规则破坏');

console.log('\n=== 战力字典 ===');
for (let kingCount = 2; kingCount <= 12; kingCount += 1) {
  const tier = KING_POWER_TIERS[kingCount];
  assert.ok(tier, `缺少 ${kingCount} 王字典项`);
  assert.equal(tier.requiredBig, Math.ceil(kingCount / 2));
  assert.equal(tier.low, kingCount * 2 + 0.5);
  assert.equal(tier.high, kingCount * 2 + 1.5);
  assert.equal(starPower(kingCount * 2), kingCount * 2);
}
console.log('OK: 2~12 王字典项与公式一致');

console.log('\n=== 无平局/全序抽查 ===');
for (let kingCount = 2; kingCount <= 12; kingCount += 1) {
  for (let bigCount = 0; bigCount <= Math.min(3, kingCount); bigCount += 1) {
    for (let starCount = 4; starCount <= 24; starCount += 1) {
      const result = compareKingToStar(kingCount, bigCount, starCount);
      assert.notEqual(result, 0, `${kingCount}王(${bigCount}大) vs ${starCount}星 不应平局`);
      assert.equal(result, canBeat(kingCombo(kingCount, bigCount), starCombo(starCount)) ? 1 : -1);
    }
  }
}
console.log('OK: 王炸-星炸无平局，比较结果与 canBeat 一致');

console.log('\nALL CROSS-RULE TESTS PASSED');
