'use strict';

const assert = require('node:assert/strict');
const seats = require('../room/seats.js');

function makeRoom() {
  const players = new Map([
    ['a', { id: 'a', name: 'A', seat: 0 }],
    ['b', { id: 'b', name: 'B', seat: 1 }],
  ]);
  return { seats: ['a', 'b', null, null], players, sse: new Map() };
}

console.log('=== 座位操作 ===');
const room = makeRoom();
assert.equal(seats.findEmptySeat(room), 2);
assert.equal(seats.moveToEmpty(room, 1, 2), null);
assert.deepEqual(room.seats, ['a', null, 'b', null]);
assert.equal(room.players.get('b').seat, 2);
assert.equal(seats.moveToEmpty(room, 0, 2), '目标座位不是空位');
assert.equal(seats.swapSeats(room, 0, 2), null);
assert.deepEqual(room.seats, ['b', null, 'a', null]);
assert.equal(room.players.get('a').seat, 2);
assert.equal(room.players.get('b').seat, 0);
const removed = seats.clearSeat(room, 2);
assert.equal(removed.id, 'a');
assert.equal(room.seats[2], null);
assert.equal(room.players.has('a'), false);
console.log('ALL SEAT TESTS PASSED');
