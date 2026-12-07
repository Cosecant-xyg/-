const assert = require('node:assert/strict');
const { GAME_MODES, getModeConfig, victoryNeeds } = require('../server.js');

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
assert.equal(balance.landlordWinNeed, 2);
assert.equal(balance.balance, true);

// 平衡性调整：普通双地主 4 农民 → 2 人；独龙 5 农民 → 3 人；地主固定 2 个名额
assert.deepEqual(victoryNeeds(balance, 2, 4), { landlordWinNeed: 2, farmerWinNeed: 2 });
assert.deepEqual(victoryNeeds(balance, 2, 5), { landlordWinNeed: 2, farmerWinNeed: 3 });

// 标准模式仍按动态“过半”规则
const six3 = getModeConfig('six3');
assert.deepEqual(victoryNeeds(six3, 2, 4), { landlordWinNeed: 1, farmerWinNeed: 2 });
assert.deepEqual(victoryNeeds(six3, 2, 5), { landlordWinNeed: 1, farmerWinNeed: 3 });

// 未知模式仍回退经典 3 人
assert.equal(getModeConfig('no-such-mode').id, 'classic3');

console.log('ALL MODE TESTS PASSED');
