extends RefCounted
## 本局计分：边打边算。
## - 星炸 n：当前总分 × (n / 2)
## - 王炸 n：当前总分 × n
## - 除单张/对子/炸弹外的牌型：当前总分 + 牌数
##   包括顺子、连对、飞机、三带单/对、四带单/对、N带M（服务端类型为 attachment）。
## 加分会立刻进入总分，因此后面的炸弹会把它一起翻倍。

const Util = preload("res://scripts/core/util.gd")

const BASE_SCORE := 10


static func create_round_score(base: int = BASE_SCORE) -> Dictionary:
	return {
		"base": base,
		"total": base,
		"multiplier": 1,
		"events": [],
	}


static func combo_score_effect(combo) -> Dictionary:
	if combo == null or combo.is_empty():
		return { "added": 0, "factor": 1, "kind": "normal" }
	if combo.get("type") == "bomb":
		var factor: float
		if combo.get("bombKind") == "king":
			factor = float(combo.get("m") if combo.get("m") else 2)
		else:
			factor = float(combo.get("n") if combo.get("n") else 4) / 2.0
		return { "added": 0, "factor": factor, "kind": "bomb" }
	if combo.get("type") != "single" and combo.get("type") != "pair":
		var added = combo.get("cardCount")
		return { "added": added if added else 0, "factor": 1, "kind": "structure" }
	return { "added": 0, "factor": 1, "kind": "normal" }


static func apply_play_score(state: Dictionary, combo) -> Dictionary:
	var effect := combo_score_effect(combo)
	var before = state["total"]
	if effect["factor"] != 1:
		state["total"] = float(state["total"]) * float(effect["factor"])
		state["multiplier"] = float(state["multiplier"]) * float(effect["factor"])
	if effect["added"]:
		state["total"] = float(state["total"]) + float(effect["added"])
	var has_combo: bool = combo != null and not combo.is_empty()
	var entry := {
		"kind": effect["kind"],
		"label": combo.get("label", "") if has_combo else "",
		"key": combo.get("key", "") if has_combo else "",
		"added": effect["added"],
		"factor": effect["factor"],
		"before": before,
		"after": state["total"],
	}
	state["events"].append(entry)
	return entry


static func finish_bonus_weights(finished_order: Array, winner_seats: Array, initial_hands: Array) -> Array:
	var bonus: Array = Util.filled(initial_hands.size(), 0)
	var k := finished_order.size()
	if k == 0:
		return bonus
	var winner_set: Dictionary = {}
	for seat in winner_seats:
		winner_set[seat] = true
	for index in k:
		var seat: int = finished_order[index]
		if not winner_set.has(seat):
			continue
		# 第一位 +30%，之后线性递减，最后一个出完的 +30%/K，未出完的 +0%。
		var position := index + 1
		bonus[seat] = Util.num(initial_hands[seat]) * 0.30 * (float(k - position + 1) / float(k))
	return bonus


static func split_pool(pool: int, seat_count: int, seats: Array, weights: Array, sign: int) -> Array:
	var deltas: Array = Util.filled(seat_count, 0)
	if seats.is_empty() or pool <= 0:
		return deltas
	var total_weight := 0.0
	for seat in seats:
		total_weight += maxf(0.0, Util.num(weights[seat]))
	if total_weight <= 0:
		# 权重全为 0 时退化为均分，避免除零。
		var base := pool / seats.size()
		var remainder_even := pool - base * seats.size()
		for seat in seats:
			deltas[seat] = sign * (base + (1 if remainder_even > 0 else 0))
			if remainder_even > 0:
				remainder_even -= 1
		return deltas

	var shares: Array = []
	for seat in seats:
		var raw := float(pool) * maxf(0.0, Util.num(weights[seat])) / total_weight
		var floor_value := floori(raw)
		shares.append({
			"seat": seat,
			"raw": raw,
			"floor": floor_value,
			"fraction": raw - floor_value,
		})
	var assigned := 0
	for item in shares:
		assigned += int(item["floor"])
	var remainder := pool - assigned
	shares.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		if a["fraction"] != b["fraction"]:
			return a["fraction"] > b["fraction"]
		return int(a["seat"]) < int(b["seat"]))
	for index in shares.size():
		if remainder <= 0:
			break
		shares[index]["floor"] = int(shares[index]["floor"]) + 1
		remainder -= 1
	for item in shares:
		deltas[item["seat"]] = sign * int(item["floor"])
	return deltas


## 计算本局分数分配。
## input: { poolScore, seatCount, winnerSeats, loserSeats, finishedOrder, cardsPlayed, remainingCards }
static func compute_settlement(input: Dictionary) -> Dictionary:
	var seat_count := int(input.get("seatCount"))
	var pool_score := maxi(0, roundi(float(Util.default(input.get("poolScore"), 0))))
	var cards_played: Array = Util.default(input.get("cardsPlayed"), Util.filled(seat_count, 0))
	var remaining_cards: Array = Util.default(input.get("remainingCards"), Util.filled(seat_count, 0))
	var initial_hands: Array = []
	for seat in seat_count:
		initial_hands.append(int(Util.num(cards_played[seat])) + int(Util.num(remaining_cards[seat])))
	var winner_seats: Array = Util.default(input.get("winnerSeats"), [])
	var loser_seats: Array = Util.default(input.get("loserSeats"), [])
	var finish_bonus := finish_bonus_weights(
		Util.default(input.get("finishedOrder"), []),
		winner_seats,
		initial_hands
	)

	var winner_weights: Array = Util.filled(seat_count, 0)
	for seat in winner_seats:
		winner_weights[seat] = Util.num(cards_played[seat]) + Util.num(finish_bonus[seat])
	var loser_weights: Array = Util.filled(seat_count, 0)
	for seat in loser_seats:
		# 败方按“剩余牌数 + 1”加权：打得少、剩得多的人扣得多。
		loser_weights[seat] = int(Util.num(remaining_cards[seat])) + 1

	var deltas: Array = Util.filled(seat_count, 0)
	var winner_deltas := split_pool(pool_score, seat_count, winner_seats, winner_weights, 1)
	var loser_deltas := split_pool(pool_score, seat_count, loser_seats, loser_weights, -1)
	for seat in seat_count:
		deltas[seat] = int(winner_deltas[seat]) + int(loser_deltas[seat])

	return {
		"poolScore": pool_score,
		"deltas": deltas,
		"winnerWeights": winner_weights,
		"loserWeights": loser_weights,
		"finishBonus": finish_bonus,
		"initialHands": initial_hands,
	}
