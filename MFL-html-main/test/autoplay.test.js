'use strict';

const assert = require('node:assert/strict');
const { AUTO_PLAY_PHASES, autoPlaySeatForPhase } = require('../server.js');

console.log('=== AI 托管阶段与独龙选择 ===');

assert.equal(AUTO_PLAY_PHASES.has('landlordAssignment'), true, '地主指定阶段必须允许 AI 托管');
assert.equal(AUTO_PLAY_PHASES.has('landlordCardSelection'), true);
assert.equal(AUTO_PLAY_PHASES.has('firstPlayerSelection'), true);
assert.equal(AUTO_PLAY_PHASES.has('playing'), true);

const assignmentRoom = {
  phase: 'landlordAssignment',
  pendingAssignmentSeat: 2,
  autoPlaySeats: new Set([2]),
};
assert.equal(autoPlaySeatForPhase(assignmentRoom), 2, '双地主标记落在托管玩家时，应自动选择独龙');

assignmentRoom.autoPlaySeats.clear();
assert.equal(autoPlaySeatForPhase(assignmentRoom), null, '没有开启托管时仍由玩家手动选择');

const selectionRoom = {
  phase: 'landlordCardSelection',
  landlordSeats: [0],
  landlordGroups: [{ claimedBy: null }, { claimedBy: null }],
  landlordEntitlements: [2],
  autoPlaySeats: new Set([0]),
};
assert.equal(autoPlaySeatForPhase(selectionRoom), 0, '独龙选组阶段继续由托管接管');

console.log('ALL AUTOPLAY TESTS PASSED');
