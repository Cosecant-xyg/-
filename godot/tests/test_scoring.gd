extends RefCounted
## 计分回归测试，移植自网页版 test/scoring.test.js。

const Scoring = preload("res://scripts/core/scoring.gd")
const Combo = preload("res://scripts/core/combo.gd")


static func title() -> String:
	return "计分"


static func make_combo(overrides: Dictionary) -> Dictionary:
	var combo := {
		"type": "single",
		"label": "单张",
		"key": "single:3",
		"cardCount": 1,
	}
	combo.merge(overrides, true)
	return combo


static func run(t) -> bool:
	print("=== 边打边算计分 ===")
	var star4 := make_combo({ "type": "bomb", "bombKind": "star", "n": 4, "label": "4星炸", "cardCount": 4 })
	var star5 := make_combo({ "type": "bomb", "bombKind": "star", "n": 5, "label": "5星炸", "cardCount": 5 })
	var star6 := make_combo({ "type": "bomb", "bombKind": "star", "n": 6, "label": "6星炸", "cardCount": 6 })
	var king2 := make_combo({ "type": "bomb", "bombKind": "king", "m": 2, "label": "2王炸", "cardCount": 2 })
	var king3 := make_combo({ "type": "bomb", "bombKind": "king", "m": 3, "label": "3王炸", "cardCount": 3 })
	t.eq(Scoring.combo_score_effect(star4)["factor"], 2, "4星炸倍率")
	t.eq(Scoring.combo_score_effect(star5)["factor"], 2.5, "5星炸倍率")
	t.eq(Scoring.combo_score_effect(star6)["factor"], 3, "6星炸倍率")
	t.eq(Scoring.combo_score_effect(king2)["factor"], 2, "2王炸倍率")
	t.eq(Scoring.combo_score_effect(king3)["factor"], 3, "3王炸倍率")

	# 单张/对子不加结构分；三带、四带、N带M（attachment）按实际牌数加分。
	t.eq(Scoring.combo_score_effect(make_combo({ "type": "single", "cardCount": 1 }))["added"], 0, "单张不加分")
	t.eq(Scoring.combo_score_effect(make_combo({ "type": "pair", "cardCount": 2 }))["added"], 0, "对子不加分")
	t.eq(Scoring.combo_score_effect(make_combo({ "type": "attachment", "cardCount": 4, "label": "三带一" }))["added"], 4, "三带一 +4")
	t.eq(Scoring.combo_score_effect(make_combo({ "type": "attachment", "cardCount": 5, "label": "三带二" }))["added"], 5, "三带二 +5")
	t.eq(Scoring.combo_score_effect(make_combo({ "type": "attachment", "cardCount": 8, "label": "四带二对" }))["added"], 8, "四带二对 +8")
	t.eq(Scoring.combo_score_effect(make_combo({ "type": "attachment", "cardCount": 12, "label": "6带3对" }))["added"], 12, "6带3对 +12")

	var round := Scoring.create_round_score(10)
	Scoring.apply_play_score(round, star4)
	t.eq(round["total"], 20, "4星炸把 10 翻倍到 20")
	Scoring.apply_play_score(round, make_combo({ "type": "straight", "cardCount": 5, "label": "顺子" }))
	t.eq(round["total"], 25, "顺子立刻 +5")
	Scoring.apply_play_score(round, star5)
	t.eq(round["total"], 62.5, "5星炸把已加入的顺子分一起 ×2.5")
	Scoring.apply_play_score(round, make_combo({ "type": "attachment", "cardCount": 6, "label": "6带3对" }))
	t.eq(round["total"], 68.5, "N带M 立刻 +6")
	Scoring.apply_play_score(round, king3)
	t.eq(round["total"], 205.5, "3王炸 ×3")
	t.eq(round["multiplier"], 2 * 2.5 * 3, "倍率累计")

	# 用真实牌型解析确认：服务端的“三带一”类型是 attachment，而不是 attach。
	var three_with_one = null
	for combo in Combo.list_combos([t.card(3), t.card(3), t.card(3), t.card(4)]):
		if combo["type"] == "attachment":
			three_with_one = combo
			break
	t.eq(three_with_one["cardCount"], 4, "三带一牌数")
	t.eq(Scoring.combo_score_effect(three_with_one)["added"], 4, "三带一加分")

	print("=== 出完奖励线性递减 ===")
	# 26 张手牌，3 人出完：30% / 20% / 10%
	var bonus := Scoring.finish_bonus_weights([2, 0, 5], [0, 2, 5], [26, 26, 26, 26, 26, 26])
	t.near(bonus[2], 26 * 0.30, "第一位 +30%")
	t.near(bonus[0], 26 * 0.20, "第二位 +20%")
	t.near(bonus[5], 26 * 0.10, "第三位 +10%")
	t.near(bonus[1], 0, "未出完 +0")

	# 仅 2 人出完：30% / 15%
	var bonus2 := Scoring.finish_bonus_weights([0, 1], [0, 1], [26, 26, 26, 26, 26, 26])
	t.near(bonus2[0], 26 * 0.30, "第一位 +30%")
	t.near(bonus2[1], 26 * 0.15, "第二位 +15%")

	print("=== 胜方/败方分配与零和 ===")
	var settlement := Scoring.compute_settlement({
		"poolScore": 100,
		"seatCount": 6,
		"winnerSeats": [0, 1],
		"loserSeats": [2, 3, 4, 5],
		"finishedOrder": [0, 2],
		"cardsPlayed": [26, 25, 20, 10, 0, 5],
		"remainingCards": [0, 0, 6, 16, 26, 21],
	})
	t.eq(settlement["poolScore"], 100, "总分")
	var total := 0
	for value in settlement["deltas"]:
		total += int(value)
	t.eq(total, 0, "所有玩家分数变化之和必须为 0")
	t.eq(int(settlement["deltas"][0]) + int(settlement["deltas"][1]), 100, "胜方合计 +100")
	t.eq(int(settlement["deltas"][2]) + int(settlement["deltas"][3]) + int(settlement["deltas"][4]) + int(settlement["deltas"][5]), -100, "败方合计 -100")
	t.ok(settlement["deltas"][4] < settlement["deltas"][2], "败方剩牌越多扣得越多")
	t.ok(settlement["winnerWeights"][0] > settlement["winnerWeights"][1], "胜方出完奖励 + 出牌数")

	# 小数总分四舍五入后再分配
	var fraction := Scoring.compute_settlement({
		"poolScore": 68.5,
		"seatCount": 3,
		"winnerSeats": [0],
		"loserSeats": [1, 2],
		"finishedOrder": [0],
		"cardsPlayed": [17, 10, 2],
		"remainingCards": [0, 7, 15],
	})
	t.eq(fraction["poolScore"], 69, "68.5 四舍五入到 69")
	var fraction_total := 0
	for value in fraction["deltas"]:
		fraction_total += int(value)
	t.eq(fraction_total, 0, "零和")
	return true
