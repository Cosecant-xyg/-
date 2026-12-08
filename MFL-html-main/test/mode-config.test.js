const assert = require('node:assert/strict');
const { GAME_MODES, getModeConfig, victoryNeeds, normalizeTestConfig, landlordGroupSizeFor } = require('../server.js');

console.log('=== 模式配置：发牌总数、平衡性调整阈值 ===');

// 每个模式：所有人先发的牌 + 地主牌池 = 整副牌，不能多也不能少
for (const mode of Object.values(GAME_MODES)) {
  const dealt = mode.playerCount * mode.farmerHandCount + mode.landlordSlots * mode.landlordGroupSize;
  assert.equal(
    dealt,
    54 * mode.deckCount,
    `${mode.id} 发牌总数 ${dealt} 应等于 ${54 * mode.deckCount}`,
  );
}

const balance = getModeConfig('six3balance');
assert.equal(balance.playerCount, 6);
assert.equal(balance.deckCount, 3);
assert.equal(balance.landlordSlots, 2);
assert.equal(balance.farmerHandCount, 26);
assert.equal(balance.landlordGroupSize, 3);
assert.equal(balance.landlordWinNeed, undefined);
assert.equal(balance.balance, true);

// 平衡性调整：普通双地主 4 农民 → 2 人；独龙 5 农民 → 3 人；地主保持标准 1 个名额
assert.deepEqual(victoryNeeds(balance, 2, 4), { landlordWinNeed: 1, farmerWinNeed: 2 });
assert.deepEqual(victoryNeeds(balance, 2, 5), { landlordWinNeed: 1, farmerWinNeed: 3 });

// 标准模式仍按动态“过半”规则
const six3 = getModeConfig('six3');
assert.deepEqual(victoryNeeds(six3, 2, 4), { landlordWinNeed: 1, farmerWinNeed: 2 });
assert.deepEqual(victoryNeeds(six3, 2, 5), { landlordWinNeed: 1, farmerWinNeed: 3 });

// 12 人局：12 人 / 6 副 / 4 地主；25 张农民手牌，4 组各 6 张
const twelve6 = getModeConfig('twelve6');
assert.equal(twelve6.playerCount, 12);
assert.equal(twelve6.deckCount, 6);
assert.equal(twelve6.landlordSlots, 4);
assert.equal(twelve6.farmerHandCount, 25);
assert.equal(twelve6.landlordGroupSize, 6);
assert.equal(landlordGroupSizeFor(twelve6, 25), 6);
assert.deepEqual(victoryNeeds(twelve6, 4, 8), { landlordWinNeed: 2, farmerWinNeed: 4 });

// 未知模式仍回退经典 3 人
assert.equal(getModeConfig('no-such-mode').id, 'classic3');

// 测试模式：固定 6/3/2，农民手牌 23~26 对应地主组 12/9/6/3
const testMode = getModeConfig('six3test');
assert.equal(testMode.testMode, true);
assert.equal(testMode.playerCount, 6);
assert.equal(testMode.deckCount, 3);
assert.equal(testMode.landlordSlots, 2);
for (const [hand, groupSize] of [[23, 12], [24, 9], [25, 6], [26, 3]]) {
  assert.equal(landlordGroupSizeFor(testMode, hand), groupSize, `农民 ${hand} 张对应地主组 ${groupSize}`);
  const config = normalizeTestConfig({
    farmerHandCount: hand,
    landlordWinNeed: 1,
    farmerWinNeed: 'auto',
    landlordCardsVisible: true,
  }, testMode);
  assert.equal(config.farmerHandCount, hand);
}
assert.throws(() => normalizeTestConfig({ farmerHandCount: 27 }, testMode));
assert.throws(() => normalizeTestConfig({ farmerHandCount: 25, landlordWinNeed: 3 }, testMode));
const custom = normalizeTestConfig({
  farmerHandCount: 26,
  landlordWinNeed: 2,
  farmerWinNeed: 3,
  landlordCardsVisible: false,
}, testMode);
assert.deepEqual(custom, {
  farmerHandCount: 26,
  landlordWinNeed: 2,
  farmerWinNeed: 3,
  landlordCardsVisible: false,
});

// 测试模式的显式胜场条件覆盖默认动态值
assert.deepEqual(
  victoryNeeds({ ...testMode, landlordWinNeed: 2, farmerWinNeed: 3 }, 2, 4),
  { landlordWinNeed: 2, farmerWinNeed: 3 },
);

console.log('ALL MODE TESTS PASSED');
