extends RefCounted
## 出完牌后最后一手的接牌策略接口。
## 默认：保留最后一手，按正常压牌规则继续，炸弹/王炸都可以压。

const FINISH_TRICK_POLICY: Dictionary = {
	"keepLastPlay": true,
	"bombCanBeat": true,
	"kingBombCanBeat": true,
}


static func can_beat_finished_play(combo, last_combo, can_beat: Callable, policy: Dictionary = FINISH_TRICK_POLICY) -> bool:
	if not policy.get("keepLastPlay"):
		return false
	if combo == null or combo.is_empty():
		return false
	# 一圈都不要后牌权已经清空：此时是自由领出，不能拿“已出完者的最后一手”继续卡住。
	if last_combo == null or last_combo.is_empty():
		return true
	if combo.get("type") == "bomb":
		if combo.get("bombKind") == "king" and not policy.get("kingBombCanBeat"):
			return false
		if not policy.get("bombCanBeat"):
			return false
	return can_beat.call(combo, last_combo)


## 还需要多少家“不要”才结束这一轮。
## 最后一手如果来自已出完的玩家，他本人不在未出完列表里，所有剩余玩家都要表态。
static func required_passes(unfinished_seats: Array, last_play_seat) -> int:
	if unfinished_seats.is_empty():
		return 0
	if last_play_seat == null:
		return 0
	var count := 0
	for seat in unfinished_seats:
		if seat != last_play_seat:
			count += 1
	return count


## 一圈都不要之后，谁重新领出。
## 最后一手玩家还在场 -> 他领出；已出完 -> 他的下家领出。
static func leader_after_pass(unfinished_seats: Array, last_play_seat, next_unfinished_seat: Callable):
	if last_play_seat == null:
		return null
	if unfinished_seats.has(last_play_seat):
		return last_play_seat
	return next_unfinished_seat.call(last_play_seat)
