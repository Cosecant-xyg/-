extends RefCounted
## 出完牌后最后一手接牌规则，移植自网页版 test/finish-trick.test.js。

const FinishTrick = preload("res://scripts/core/finish_trick.gd")


static func title() -> String:
	return "终手接牌"


static func single(rank: int) -> Dictionary:
	return { "type": "single", "rank": rank }


static func bomb(kind: String) -> Dictionary:
	return { "type": "bomb", "bombKind": kind }


static func run(t) -> bool:
	var can_beat := func(combo, last) -> bool:
		if combo.get("type") == "bomb":
			return true
		return combo != null and last != null and int(combo.get("rank")) > int(last.get("rank"))

	t.eq(FinishTrick.required_passes([1, 2, 3, 4, 5], 0), 5, "0 号已出完，其余 5 家都要表态")
	t.eq(FinishTrick.required_passes([1, 2, 3, 4, 5], 1), 4, "最后出牌者还在场，只需其余 4 家表态")
	t.eq(FinishTrick.leader_after_pass([1, 2, 3, 4, 5], 0, func(seat): return (seat + 1) % 6), 1, "0 号已出完，下家 1 号领出")
	t.eq(FinishTrick.leader_after_pass([1, 2, 3, 4, 5], 2, func(seat): return (seat + 1) % 6), 2, "最后出牌者还在场，本人领出")

	t.eq(FinishTrick.can_beat_finished_play(single(5), single(3), can_beat), true, "单张 5 压 3")
	t.eq(FinishTrick.can_beat_finished_play(single(5), null, can_beat), true, "一圈不要后牌权清空，可以自由领出")
	t.eq(FinishTrick.can_beat_finished_play(bomb("star"), null, can_beat), true, "牌权清空时炸弹也可以领出")
	t.eq(FinishTrick.can_beat_finished_play(bomb("star"), single(3), can_beat), true, "默认允许炸弹压最后一手")

	var no_bomb := FinishTrick.FINISH_TRICK_POLICY.duplicate()
	no_bomb["bombCanBeat"] = false
	t.eq(FinishTrick.can_beat_finished_play(bomb("star"), single(3), can_beat, no_bomb), false, "策略关闭后炸弹不能压")

	var no_king := FinishTrick.FINISH_TRICK_POLICY.duplicate()
	no_king["kingBombCanBeat"] = false
	t.eq(FinishTrick.can_beat_finished_play(bomb("king"), single(3), can_beat, no_king), false, "策略关闭后王炸不能压")

	var no_keep := FinishTrick.FINISH_TRICK_POLICY.duplicate()
	no_keep["keepLastPlay"] = false
	t.eq(FinishTrick.can_beat_finished_play(single(5), single(3), can_beat, no_keep), false, "不保留最后一手时不进入接牌流程")
	return true
