'use strict';

const assert = require('node:assert/strict');
const {
  FINISH_TRICK_POLICY,
  canBeatFinishedPlay,
  requiredPasses,
  leaderAfterPass,
} = require('../game/finish-trick.js');

const canBeat = (combo, last) => (
  combo.type === 'bomb' ? true : Boolean(combo && last && combo.rank > last.rank)
);
const single = (rank) => ({ type: 'single', rank });
const bomb = (kind) => ({ type: 'bomb', bombKind: kind });

console.log('=== 出完牌后最后一手接牌 ===');

assert.equal(requiredPasses([1, 2, 3, 4, 5], 0), 5, '0 号已出完，其余 5 家都要表态');
assert.equal(requiredPasses([1, 2, 3, 4, 5], 1), 4, '最后出牌者还在场，只需其余 4 家表态');
assert.equal(leaderAfterPass([1, 2, 3, 4, 5], 0, (seat) => (seat + 1) % 6), 1, '0 号已出完，下家 1 号领出');
assert.equal(leaderAfterPass([1, 2, 3, 4, 5], 2, (seat) => (seat + 1) % 6), 2, '最后出牌者还在场，本人领出');

assert.equal(canBeatFinishedPlay(single(5), single(3), canBeat), true);
assert.equal(canBeatFinishedPlay(bomb('star'), single(3), canBeat), true, '默认允许炸弹压最后一手');
assert.equal(
  canBeatFinishedPlay(bomb('star'), single(3), canBeat, { ...FINISH_TRICK_POLICY, bombCanBeat: false }),
  false,
  '策略关闭后炸弹不能压',
);
assert.equal(
  canBeatFinishedPlay(bomb('king'), single(3), canBeat, { ...FINISH_TRICK_POLICY, kingBombCanBeat: false }),
  false,
  '策略关闭后王炸不能压',
);
assert.equal(
  canBeatFinishedPlay(single(5), single(3), canBeat, { ...FINISH_TRICK_POLICY, keepLastPlay: false }),
  false,
  '不保留最后一手时不进入接牌流程',
);

console.log('ALL FINISH TRICK TESTS PASSED');
