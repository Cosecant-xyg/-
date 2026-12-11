extends RefCounted
## 牌型识别与比较。
## 对应网页版 server.js 的 listCombos / analyzeCombo / canBeat / createCombo / publicCombo。

const Cards = preload("res://scripts/core/cards.gd")
const BombRules = preload("res://scripts/core/bomb_rules.gd")
const Util = preload("res://scripts/core/util.gd")

const TYPE_ORDER: Dictionary = {
	"bomb": 0,
	"plane": 1,
	"attachment": 2,
	"straight": 3,
	"pairStraight": 3,
	"pair": 4,
	"single": 5,
}


static func make_combo_label(combo: Dictionary) -> String:
	match combo.get("type"):
		"single":
			return "单张"
		"pair":
			return "对子"
		"straight":
			return "顺子"
		"pairStraight":
			return "连对"
		"bomb":
			if combo.get("bombKind") == "king":
				return "%d王炸" % int(combo.get("m"))
			return "%d星炸" % int(combo.get("n"))
		"plane":
			if combo.get("attachType") == "pair":
				return "飞机带对"
			if combo.get("attachType") == "single":
				return "飞机带单"
			return "飞机"
		"attachment":
			var n := int(combo.get("n"))
			var attach: String = combo.get("attachType")
			if n == 3:
				if attach == "pair":
					return "三带二"
				if attach == "single":
					return "三带一"
				return "三张"
			if n == 4:
				if attach == "pair":
					return "四带二对"
				if attach == "single":
					return "四带二单"
				return "四带零"
			if attach == "pair":
				return "%d带%d对" % [n, int(combo.get("m"))]
			if attach == "single":
				return "%d带%d单" % [n, int(combo.get("m"))]
			return "%d带零" % n
	return str(combo.get("type"))


static func make_combo_key(combo: Dictionary) -> String:
	match combo.get("type"):
		"bomb":
			if combo.get("bombKind") == "king":
				return "king:%d:%d" % [int(combo.get("m")), int(combo.get("bigCount"))]
			return "star:%d:%d" % [int(combo.get("n")), int(combo.get("mainRank"))]
		"attachment":
			return "attach:%d:%s:%d" % [
				int(combo.get("n")),
				str(combo.get("attachType")),
				int(combo.get("mainRank")),
			]
		"plane":
			return "plane:%d:%s:%d" % [
				int(combo.get("a")),
				str(combo.get("attachType")),
				int(combo.get("b")),
			]
	return "%s:%d:%d" % [
		str(combo.get("type")),
		int(combo.get("mainRank")),
		int(combo.get("cardCount")),
	]


static func create_combo(fields: Dictionary) -> Dictionary:
	var combo := fields.duplicate()
	combo["key"] = make_combo_key(combo)
	combo["label"] = make_combo_label(combo)
	return combo


static func public_combo(combo):
	if combo == null or combo.is_empty():
		return null
	var main_rank = combo.get("mainRank")
	return {
		"key": combo.get("key"),
		"type": combo.get("type"),
		"bombKind": combo.get("bombKind"),
		"label": combo.get("label"),
		"mainRank": main_rank,
		"mainRankText": Cards.rank_text(main_rank) if main_rank != null else null,
		"cardCount": combo.get("cardCount"),
		"groupCount": combo.get("a") if combo.get("type") == "plane"
			else (combo.get("m") if (combo.get("type") == "bomb" and combo.get("bombKind") == "king") else null),
		"n": combo.get("n"),
		"m": combo.get("m"),
		"attachType": combo.get("attachType"),
		"a": combo.get("a"),
		"b": combo.get("b"),
		"bigCount": combo.get("bigCount"),
		"smallCount": combo.get("smallCount"),
	}


static func is_consecutive_ranks(ranks: Array) -> bool:
	for i in range(1, ranks.size()):
		if int(ranks[i]) != int(ranks[i - 1]) + 1:
			return false
	return true


static func _all_in_range(ranks: Array, low: int, high: int) -> bool:
	for rank in ranks:
		if int(rank) < low or int(rank) > high:
			return false
	return true


static func _all_counts_equal(counts: Dictionary, ranks: Array, expected: int) -> bool:
	for rank in ranks:
		if int(counts.get(rank, 0)) != expected:
			return false
	return true


static func _all_even(values: Dictionary) -> bool:
	for value in values.values():
		if int(value) % 2 != 0:
			return false
	return true


## 列出一组牌所有合法的牌型解释；同一 key 只保留第一次出现的。
static func list_combos(cards: Array) -> Array:
	var sorted: Array = Cards.sort_cards(cards.duplicate())
	var total := sorted.size()
	if total == 0:
		return []

	var counts: Dictionary = {}
	for card in sorted:
		counts[card.rank] = int(counts.get(card.rank, 0)) + 1
	var ranks: Array = counts.keys()
	ranks.sort()

	var combos: Array = []
	var add := func(combo) -> void:
		if combo == null:
			return
		for item in combos:
			if item["key"] == combo["key"]:
				return
		combos.append(combo)

	# 经典牌型：单张、对子、顺子、连对
	if total == 1:
		add.call(create_combo({ "type": "single", "mainRank": sorted[0].rank, "cardCount": 1 }))
	if total == 2 and ranks.size() == 1 and int(ranks[0]) <= 15:
		add.call(create_combo({ "type": "pair", "mainRank": ranks[0], "cardCount": 2 }))
	var ranks_in_range := _all_in_range(ranks, 3, 14)
	if total >= 5 and ranks.size() == total and ranks_in_range and is_consecutive_ranks(ranks):
		add.call(create_combo({ "type": "straight", "mainRank": ranks[0], "cardCount": total }))
	var is_pair_straight := total >= 6 and total % 2 == 0 and ranks.size() == total / 2 \
		and ranks_in_range and _all_counts_equal(counts, ranks, 2) and is_consecutive_ranks(ranks)
	if is_pair_straight:
		add.call(create_combo({
			"type": "pairStraight",
			"mainRank": ranks[0],
			"cardCount": total,
			"groupCount": total / 2,
		}))

	# 炸弹：星炸（非王同点 n>=4）与王炸（任意王 m>=2）
	var all_jokers := ranks.size() > 0 and _all_in_range(ranks, 16, 99)
	if all_jokers and total >= 2:
		add.call(create_combo({
			"type": "bomb",
			"bombKind": "king",
			"m": total,
			"bigCount": int(counts.get(17, 0)),
			"smallCount": int(counts.get(16, 0)),
			"mainRank": 17,
			"cardCount": total,
		}))
	elif ranks.size() == 1 and int(ranks[0]) <= 15 and total >= 4:
		add.call(create_combo({
			"type": "bomb",
			"bombKind": "star",
			"n": total,
			"mainRank": ranks[0],
			"cardCount": total,
		}))

	# N 带 M：M=floor(N/2) 组；带单 M 张 / 带对 M 个对子 / 不带
	for n in range(3, total + 1):
		var m := n / 2
		for main_rank in ranks:
			if int(main_rank) >= 16:
				continue
			var main_count := int(counts.get(main_rank, 0))
			if main_count < n:
				continue

			var remaining := counts.duplicate()
			var left := main_count - n
			if left > 0:
				remaining[main_rank] = left
			else:
				remaining.erase(main_rank)
			var remaining_total := total - n

			if remaining_total == 0:
				add.call(create_combo({
					"type": "attachment",
					"n": n,
					"m": m,
					"attachType": "none",
					"mainRank": main_rank,
					"cardCount": total,
				}))
			if remaining_total == m:
				add.call(create_combo({
					"type": "attachment",
					"n": n,
					"m": m,
					"attachType": "single",
					"mainRank": main_rank,
					"cardCount": total,
				}))
			if remaining_total == m * 2 and _all_even(remaining):
				add.call(create_combo({
					"type": "attachment",
					"n": n,
					"m": m,
					"attachType": "pair",
					"mainRank": main_rank,
					"cardCount": total,
				}))

	# 飞机：a 组连续三张；带牌必须全带单、全带对或全不带
	for a in range(2, 13):
		for start in range(3, 15):
			if start + a - 1 > 14:
				break
			var sequence: Array = []
			var enough := true
			for index in a:
				var rank := start + index
				if int(counts.get(rank, 0)) < 3:
					enough = false
					break
				sequence.append(rank)
			if not enough:
				continue

			var remaining := counts.duplicate()
			for rank in sequence:
				var left := int(remaining.get(rank, 0)) - 3
				if left > 0:
					remaining[rank] = left
				else:
					remaining.erase(rank)
			var remaining_total := total - a * 3
			var b := start + a - 1

			if remaining_total == 0:
				add.call(create_combo({
					"type": "plane",
					"a": a,
					"b": b,
					"mainRank": b,
					"attachType": "none",
					"cardCount": total,
				}))
			if remaining_total == a:
				add.call(create_combo({
					"type": "plane",
					"a": a,
					"b": b,
					"mainRank": b,
					"attachType": "single",
					"cardCount": total,
				}))
			if remaining_total == a * 2 and _all_even(remaining):
				add.call(create_combo({
					"type": "plane",
					"a": a,
					"b": b,
					"mainRank": b,
					"attachType": "pair",
					"cardCount": total,
				}))

	Util.stable_sort(combos, func(first: Dictionary, second: Dictionary) -> int:
		var first_order: int = TYPE_ORDER.get(first.get("type"), 9)
		var second_order: int = TYPE_ORDER.get(second.get("type"), 9)
		if first_order != second_order:
			return first_order - second_order
		if first.get("type") == "bomb" and first.get("bombKind") != second.get("bombKind"):
			return -1 if first.get("bombKind") == "star" else 1
		if first.get("type") == "attachment" and first.get("n") != second.get("n"):
			return int(second.get("n")) - int(first.get("n"))
		if first.get("type") == "plane" and first.get("a") != second.get("a"):
			return int(second.get("a")) - int(first.get("a"))
		if first.get("cardCount") != second.get("cardCount"):
			return int(second.get("cardCount")) - int(first.get("cardCount"))
		return int(Util.default(first.get("mainRank"), 0)) - int(Util.default(second.get("mainRank"), 0)))
	return combos


static func analyze_combo(cards: Array):
	var combos := list_combos(cards)
	if combos.is_empty():
		return null
	if combos.size() == 1:
		return combos[0]
	for combo in combos:
		if combo.get("type") == "bomb":
			return combo
	return combos[0]


static func bomb_beats(candidate: Dictionary, current: Dictionary) -> bool:
	if candidate.get("bombKind") == current.get("bombKind"):
		if candidate.get("bombKind") == "star":
			if candidate.get("n") != current.get("n"):
				return int(candidate.get("n")) > int(current.get("n"))
			return int(candidate.get("mainRank")) > int(current.get("mainRank"))
		if candidate.get("m") != current.get("m"):
			return int(candidate.get("m")) > int(current.get("m"))
		return int(candidate.get("bigCount")) > int(current.get("bigCount"))
	# 跨序列：1 王 ≈ 2 星；具体门槛集中在 bomb_rules.gd
	if candidate.get("bombKind") == "king":
		return BombRules.king_power(int(candidate.get("m")), int(candidate.get("bigCount"))) \
			> BombRules.star_power(int(current.get("n")))
	return BombRules.star_power(int(candidate.get("n"))) \
		> BombRules.king_power(int(current.get("m")), int(current.get("bigCount")))


static func can_beat(candidate, current) -> bool:
	if candidate == null or candidate.is_empty():
		return false
	if current == null or current.is_empty():
		return true

	var candidate_is_bomb: bool = candidate.get("type") == "bomb"
	var current_is_bomb: bool = current.get("type") == "bomb"
	if candidate_is_bomb or current_is_bomb:
		if candidate_is_bomb and current_is_bomb:
			return bomb_beats(candidate, current)
		return candidate_is_bomb

	if candidate.get("type") != current.get("type"):
		return false

	match candidate.get("type"):
		"attachment":
			return candidate.get("n") == current.get("n") \
				and candidate.get("attachType") == current.get("attachType") \
				and int(candidate.get("mainRank")) > int(current.get("mainRank"))
		"plane":
			return candidate.get("a") == current.get("a") \
				and candidate.get("attachType") == current.get("attachType") \
				and int(candidate.get("b")) > int(current.get("b"))
		"straight", "pairStraight":
			return candidate.get("cardCount") == current.get("cardCount") \
				and int(candidate.get("mainRank")) > int(current.get("mainRank"))
		"single", "pair":
			return int(candidate.get("mainRank")) > int(current.get("mainRank"))
	return false
