'use strict';

// 出完牌后最后一手的接牌策略接口。
// 默认：保留最后一手，按正常压牌规则继续，炸弹/王炸都可以压。
// 后续如果想改成“最后一手不能被炸”，只改这里，不动主流程。
const FINISH_TRICK_POLICY = {
  keepLastPlay: true,
  bombCanBeat: true,
  kingBombCanBeat: true,
};

function canBeatFinishedPlay(combo, lastCombo, canBeat, policy = FINISH_TRICK_POLICY) {
  if (!policy.keepLastPlay) return false;
  if (!combo) return false;
  // 一圈都不要后牌权已经清空：此时是自由领出，不能拿“已出完者的最后一手”继续卡住。
  if (!lastCombo) return true;
  if (combo.type === 'bomb') {
    if (combo.bombKind === 'king' && !policy.kingBombCanBeat) return false;
    if (!policy.bombCanBeat) return false;
  }
  return canBeat(combo, lastCombo);
}

// 还需要多少家“不要”才结束这一轮。
// 最后一手如果来自已出完的玩家，他本人不在未出完列表里，所有剩余玩家都要表态。
function requiredPasses(unfinishedSeats, lastPlaySeat) {
  if (!Array.isArray(unfinishedSeats) || !unfinishedSeats.length) return 0;
  if (lastPlaySeat === null || lastPlaySeat === undefined) return 0;
  return unfinishedSeats.filter((seat) => seat !== lastPlaySeat).length;
}

// 一圈都不要之后，谁重新领出。
// 最后一手玩家还在场 -> 他领出；已出完 -> 他的下家领出。
function leaderAfterPass(unfinishedSeats, lastPlaySeat, nextUnfinishedSeat) {
  if (lastPlaySeat === null || lastPlaySeat === undefined) return null;
  if (unfinishedSeats.includes(lastPlaySeat)) return lastPlaySeat;
  return nextUnfinishedSeat(lastPlaySeat);
}

module.exports = {
  FINISH_TRICK_POLICY,
  canBeatFinishedPlay,
  requiredPasses,
  leaderAfterPass,
};
