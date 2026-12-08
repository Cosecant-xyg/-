'use strict';

const assert = require('node:assert/strict');
const {
  GAME_MODES,
  getModeConfig,
  victoryNeeds,
  landlordGroupSizeFor,
  createRoom,
  makeRound,
} = require('../server.js');

console.log('=== 12 人局配置与发牌 ===');

const mode = getModeConfig('twelve6');
assert.equal(mode.id, 'twelve6');
assert.equal(mode.playerCount, 12);
assert.equal(mode.deckCount, 6);
assert.equal(mode.landlordSlots, 4);
assert.equal(mode.farmerHandCount, 25);
assert.equal(mode.landlordGroupSize, 6);
assert.equal(mode.markerFlow, true);
assert.equal(landlordGroupSizeFor(mode, 25), 6);
assert.deepEqual(victoryNeeds(mode, 4, 8), { landlordWinNeed: 2, farmerWinNeed: 4 });
assert.deepEqual(victoryNeeds(mode, 4, 11), { landlordWinNeed: 2, farmerWinNeed: 6 });

function makeTwelveRoom(code) {
  const room = createRoom(code, 'twelve6');
  room.hostId = 'p0';
  for (let seat = 0; seat < 12; seat += 1) {
    const id = `p${seat}`;
    room.seats[seat] = id;
    room.players.set(id, {
      id,
      name: `P${seat}`,
      seat,
      connected: true,
      isBot: seat > 0,
      score: 100,
      joinedAt: Date.now(),
    });
  }
  return room;
}

for (let index = 0; index < 10; index += 1) {
  const room = makeTwelveRoom(`T12-${index}`);
  makeRound(room);
  assert.ok(['landlordAssignment', 'landlordCardSelection'].includes(room.phase));
  assert.equal(room.hands.length, 12);
  assert.ok(room.hands.every((hand) => hand.length === 25), '12 人每人先发 25 张');
  assert.equal(room.bottomCards.length, 24, '4 组 × 6 张地主牌');
  assert.equal(room.landlordGroups.length, 4);
  assert.ok(room.landlordGroups.every((group) => group.cards.length === 6));
  assert.equal(room.markerCounts.reduce((sum, count) => sum + count, 0), 4);
  assert.equal(room.landlordEntitlements.reduce((sum, count) => sum + count, 0), 4);
  assert.ok(room.landlordSeats.length >= 1 && room.landlordSeats.length <= 4);
  assert.equal(room.roundStartScores.length, 12);
  assert.equal(room.cardsPlayed.length, 12);

  const allCards = [...room.hands.flat(), ...room.bottomCards];
  assert.equal(allCards.length, 324, '12 人 6 副牌共 324 张');
  assert.equal(new Set(allCards.map((card) => card.id)).size, 324, '牌 id 不应重复');
}

assert.ok(GAME_MODES.twelve6);
console.log('ALL TWELVE MODE TESTS PASSED');
