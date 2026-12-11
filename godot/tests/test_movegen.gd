extends RefCounted
## 合法出牌生成：对应网页版 test/ai.test.js 的“合法出牌生成”部分。

const Cards = preload("res://scripts/core/cards.gd")
const Combo = preload("res://scripts/core/combo.gd")
const Movegen = preload("res://scripts/ai/movegen.gd")
const Evaluate = preload("res://scripts/ai/evaluate.gd")


static func title() -> String:
	return "合法出牌生成"


static func pick(deck: Array, rank: int, count: int) -> Array:
	var result: Array = []
	for card in deck:
		if card.rank == rank and result.size() < count:
			result.append(card)
	return result


static func run(t) -> bool:
	var deck := Cards.create_deck(3)
	var sample: Array = []
	sample.append_array(pick(deck, 3, 4))
	sample.append_array(pick(deck, 4, 3))
	sample.append_array(pick(deck, 5, 3))
	sample.append_array(pick(deck, 6, 3))
	sample.append_array(pick(deck, 7, 2))
	sample.append_array(pick(deck, 8, 1))
	sample.append_array(pick(deck, 15, 3))
	sample.append_array(pick(deck, 16, 2))
	sample.append_array(pick(deck, 17, 2))
	t.eq(sample.size(), 23, "样本手牌 23 张")

	var moves := Movegen.generate_moves(sample)
	t.ok(moves.size() > 20, "生成 %d 种出牌" % moves.size())

	var labels: Dictionary = {}
	for move in moves:
		labels[str(move["combo"]["label"])] = true
	for required in ["单张", "对子", "顺子", "连对", "三带一", "三带二", "飞机", "飞机带单", "飞机带对", "4星炸", "2王炸"]:
		t.ok(labels.has(required), "覆盖牌型 %s" % required)

	var hand_ids: Dictionary = {}
	for card in sample:
		hand_ids[card.id] = true
	var all_valid := true
	var all_unique := true
	var all_from_hand := true
	for move in moves:
		var ids: Dictionary = {}
		for card in move["cards"]:
			ids[card.id] = true
			if not hand_ids.has(card.id):
				all_from_hand = false
		if ids.size() != move["cards"].size():
			all_unique = false
		var combos := Combo.list_combos(move["cards"])
		var matched := false
		for combo in combos:
			if str(combo["key"]) == str(move["combo"]["key"]):
				matched = true
				break
		if not matched:
			all_valid = false
	t.ok(all_unique, "出牌不重复")
	t.ok(all_from_hand, "出牌必须来自手牌")
	t.ok(all_valid, "生成的牌型必须能被牌型引擎识别")

	print("=== 手牌特征 ===")
	var features := Evaluate.hand_features(sample)
	t.eq(int(features["total"]), 23, "总牌数")
	t.eq(int(features["bombs"]), 2, "1 个星炸 + 1 个王炸")
	t.eq(int(features["jokers"]), 4, "4 张王")
	t.eq(int(features["twos"]), 3, "3 张 2")
	t.eq(int(features["highCards"]), 7, "2 + 王 共 7 张高牌")
	t.ok(int(features["moves"]) > 0, "手数大于 0")
	t.eq(Evaluate.count_cards(Evaluate.counts_from_cards(sample)), 23, "计数与牌数一致")

	# 空手牌与单张
	t.eq(Movegen.generate_moves([]).size(), 0, "空手牌没有出牌")
	t.eq(Movegen.generate_moves([sample[0]]).size(), 1, "单张只有一种出牌")
	return true
