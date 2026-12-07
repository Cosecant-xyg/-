'use strict';

// 座位操作纯函数：只改 room.seats / player.seat，不处理广播、SSE、分数。
function inRange(room, seat) {
  return Number.isInteger(seat) && seat >= 0 && seat < room.seats.length;
}

function playerAt(room, seat) {
  const playerId = room.seats[seat];
  return playerId ? room.players.get(playerId) || null : null;
}

function findEmptySeat(room) {
  return room.seats.findIndex((playerId) => !playerId);
}

function findSeatOf(room, playerId) {
  return room.seats.indexOf(playerId);
}

function syncPlayerSeats(room) {
  room.seats.forEach((playerId, seat) => {
    const player = playerId ? room.players.get(playerId) : null;
    if (player) player.seat = seat;
  });
}

function moveToEmpty(room, fromSeat, toSeat) {
  if (!inRange(room, fromSeat) || !inRange(room, toSeat)) return '座位不存在';
  if (fromSeat === toSeat) return '已经在目标座位';
  if (!room.seats[fromSeat]) return '原座位没有人';
  if (room.seats[toSeat]) return '目标座位不是空位';
  room.seats[toSeat] = room.seats[fromSeat];
  room.seats[fromSeat] = null;
  syncPlayerSeats(room);
  return null;
}

function swapSeats(room, seatA, seatB) {
  if (!inRange(room, seatA) || !inRange(room, seatB)) return '座位不存在';
  if (seatA === seatB) return '不能和自己交换';
  const playerA = room.seats[seatA];
  const playerB = room.seats[seatB];
  if (!playerA && !playerB) return '两个座位都是空的';
  room.seats[seatA] = playerB;
  room.seats[seatB] = playerA;
  syncPlayerSeats(room);
  return null;
}

function clearSeat(room, seat) {
  if (!inRange(room, seat)) return null;
  const playerId = room.seats[seat];
  const player = playerId ? room.players.get(playerId) : null;
  room.seats[seat] = null;
  if (playerId) {
    room.players.delete(playerId);
    room.sse.delete(playerId);
  }
  return player || (playerId ? { id: playerId } : null);
}

module.exports = {
  inRange,
  playerAt,
  findEmptySeat,
  findSeatOf,
  syncPlayerSeats,
  moveToEmpty,
  swapSeats,
  clearSeat,
};
