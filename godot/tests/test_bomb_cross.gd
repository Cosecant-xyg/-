extends RefCounted
## 王炸-星炸跨序列规则核验，移植自网页版 test/bomb-cross.test.js。

const Combo = preload("res://scripts/core/combo.gd")
const BombRules = preload("res://scripts/core/bomb_rules.gd")


static func title() -> String:
	return "王炸-星炸跨序列规则"


static func cards_of(t, rank: int, count: int) -> Array:
	var result: Array = []
	for i in count:
		result.append(t.card(rank))
	return result


static func king_combo(t, king_count: int, big_count: int) -> Dictionary:
	var cards: Array = []
	cards.append_array(cards_of(t, 17, big_count))
	cards.append_array(cards_of(t, 16, king_count - big_count))
	for combo in Combo.list_combos(cards):
		if combo["type"] == "bomb" and combo["bombKind"] == "king":
			return combo
	t.ok(false, "找不到 %d 王炸（%d 大）" % [king_count, big_count])
	return {}


static func star_combo(t, star_count: int) -> Dictionary:
	for combo in Combo.list_combos(cards_of(t, 3, star_count)):
		if combo["type"] == "bomb" and combo["bombKind"] == "star":
			return combo
	t.ok(false, "找不到 %d 星炸" % star_count)
	return {}


static func run(t) -> bool:
	print("=== 1 王 ≈ 2 星：规则核验 ===")
	for king_count in range(2, 7):
		var min_big := maxi(0, king_count - 3)
		var max_big := mini(3, king_count)
		for big_count in range(min_big, max_big + 1):
			var king = king_combo(t, king_count, big_count)
			var expected_high: bool = big_count >= ceili(float(king_count) / 2.0)
			var expected_power: float = king_count * 2 + 1.5 if expected_high else king_count * 2 + 0.5
			t.eq(BombRules.king_power(king_count, big_count), expected_power, "kingPower(%d,%d)" % [king_count, big_count])
			t.eq(king["bigCount"], big_count, "bigCount")
			t.eq(king["m"], king_count, "m")

			var win_star = star_combo(t, king_count * 2)
			var contested_star = star_combo(t, king_count * 2 + 1)
			var lose_star = star_combo(t, king_count * 2 + 2)

			t.eq(Combo.can_beat(king, win_star), true, "%d王(%d大) 应压 %d星" % [king_count, big_count, king_count * 2])
			t.eq(Combo.can_beat(win_star, king), false, "%d星 不应压 %d王" % [king_count * 2, king_count])
			t.eq(Combo.can_beat(king, lose_star), false, "%d王 不应压 %d星" % [king_count, king_count * 2 + 2])
			t.eq(Combo.can_beat(lose_star, king), true, "%d星 应压 %d王" % [king_count * 2 + 2, king_count])
			t.eq(Combo.can_beat(king, contested_star), expected_high, "%d王(%d大) vs %d星" % [king_count, big_count, king_count * 2 + 1])
			t.eq(Combo.can_beat(contested_star, king), not expected_high, "%d星 vs %d王" % [king_count * 2 + 1, king_count])
			t.eq(BombRules.compare_king_to_star(king_count, big_count, king_count * 2 + 1), 1 if expected_high else -1, "compareKingToStar")
		print("OK: %d 王炸 vs %d/%d/%d 星炸" % [king_count, king_count * 2, king_count * 2 + 1, king_count * 2 + 2])

	print("=== 王炸内部：n 大者胜，同 n 大王多者胜 ===")
	for king_count in range(2, 6):
		var high = king_combo(t, king_count, mini(3, king_count))
		var low_next = king_combo(t, king_count + 1, maxi(0, king_count + 1 - 3))
		t.eq(Combo.can_beat(high, low_next), false, "%d王 应压 %d王" % [king_count + 1, king_count])
		t.eq(Combo.can_beat(low_next, high), true, "%d王 应压 %d王" % [king_count + 1, king_count])
	for king_count in range(2, 6):
		var min_big := maxi(0, king_count - 3)
		var max_big := mini(3, king_count)
		if max_big > min_big:
			var high = king_combo(t, king_count, max_big)
			var low = king_combo(t, king_count, min_big)
			t.eq(Combo.can_beat(high, low), true, "同 %d 王，大王多者应胜" % king_count)
	print("OK: 王炸内部层级未被跨序列规则破坏")

	print("=== 战力字典 ===")
	for king_count in range(2, 13):
		var tier = BombRules.KING_POWER_TIERS.get(king_count)
		t.ok(tier != null, "缺少 %d 王字典项" % king_count)
		t.eq(tier["requiredBig"], ceili(float(king_count) / 2.0), "requiredBig")
		t.eq(tier["low"], king_count * 2 + 0.5, "low")
		t.eq(tier["high"], king_count * 2 + 1.5, "high")
		t.eq(BombRules.star_power(king_count * 2), king_count * 2, "starPower")
	print("OK: 2~12 王字典项与公式一致")

	print("=== 无平局/全序抽查 ===")
	for king_count in range(2, 13):
		for big_count in range(0, mini(3, king_count) + 1):
			for star_count in range(4, 25):
				var result := BombRules.compare_king_to_star(king_count, big_count, star_count)
				t.ok(result != 0, "%d王(%d大) vs %d星 不应平局" % [king_count, big_count, star_count])
				t.eq(result, 1 if Combo.can_beat(king_combo(t, king_count, big_count), star_combo(t, star_count)) else -1, "compareKingToStar 与 canBeat 一致")
	print("OK: 王炸-星炸无平局，比较结果与 canBeat 一致")
	return true
