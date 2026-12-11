extends RefCounted
## 游戏模式与测试模式配置。
## 对应网页版 server.js 的 GAME_MODES / getModeConfig / landlordGroupSizeFor / normalizeTestConfig / victoryNeeds。

const Util = preload("res://scripts/core/util.gd")

const GAME_MODES: Dictionary = {
	"classic3": {
		"id": "classic3",
		"name": "经典 3 人",
		"playerCount": 3,
		"deckCount": 1,
		"landlordSlots": 1,
		"farmerHandCount": 17,
		"landlordGroupSize": 3,
		"markerFlow": false,
	},
	"five2": {
		"id": "five2",
		"name": "5 人 · 2 副牌",
		"playerCount": 5,
		"deckCount": 2,
		"landlordSlots": 2,
		"farmerHandCount": 20,
		"landlordGroupSize": 4,
		"markerFlow": true,
	},
	"six3": {
		"id": "six3",
		"name": "6 人 · 3 副牌",
		"playerCount": 6,
		"deckCount": 3,
		"landlordSlots": 2,
		# 正式标准局面：农民 26 张、2 组地主牌各 3 张（地主 29 张）。
		"farmerHandCount": 26,
		"landlordGroupSize": 3,
		"markerFlow": true,
	},
	"twelve6": {
		"id": "twelve6",
		"name": "12 人 · 6 副牌 · 4 地主",
		"playerCount": 12,
		"deckCount": 6,
		"landlordSlots": 4,
		# 平衡性调整：农民 25→26 张，4 组地主牌 6→3 张（地主 29 张）。
		# 324 张 = 12×26 + 4×3；地主/农民胜利条件保持默认 2 个名额 / 4 人。
		"farmerHandCount": 26,
		"landlordGroupSize": 3,
		"markerFlow": true,
	},
	"six2": {
		"id": "six2",
		"name": "6 人 · 2 副牌",
		"playerCount": 6,
		"deckCount": 2,
		"landlordSlots": 2,
		"farmerHandCount": 17,
		"landlordGroupSize": 3,
		"markerFlow": true,
	},
	"six3test": {
		"id": "six3test",
		"name": "6人·3副·2地主（测试模式）",
		"playerCount": 6,
		"deckCount": 3,
		"landlordSlots": 2,
		"farmerHandCount": 25,
		"landlordGroupSize": 6,
		"markerFlow": true,
		"testMode": true,
	},
}

# 测试模式可调项：农民手牌（必须能整除地主牌池）、地主胜场所需名额、农民胜场所需人数、地主牌是否可见。
const TEST_FARMER_HANDS: Array = [23, 24, 25, 26]
const TEST_LANDLORD_WIN_NEEDS: Array = [1, 2]
const TEST_FARMER_WIN_NEEDS: Array = [2, 3]
const DEFAULT_TEST_CONFIG: Dictionary = {
	"farmerHandCount": 25,
	"landlordWinNeed": 1,
	"farmerWinNeed": "auto",
	"landlordCardsVisible": true,
}


static func get_mode_config(mode_id) -> Dictionary:
	if mode_id != null and GAME_MODES.has(mode_id):
		return GAME_MODES[mode_id]
	return GAME_MODES["classic3"]


static func landlord_group_size_for(mode: Dictionary, farmer_hand_count: int):
	var pool := 54 * int(mode["deckCount"]) - int(mode["playerCount"]) * farmer_hand_count
	if pool <= 0 or pool % int(mode["landlordSlots"]) != 0:
		return null
	var size := pool / int(mode["landlordSlots"])
	return size if size >= 1 else null


## 返回 { "error": String 或 null, "config": Dictionary }
static func normalize_test_config(input: Dictionary, mode: Dictionary) -> Dictionary:
	var farmer_hand_count = _to_int(input.get("farmerHandCount"))
	if not TEST_FARMER_HANDS.has(farmer_hand_count):
		return { "error": "农民手牌数只能是 %s 张" % "/".join(TEST_FARMER_HANDS.map(func(v): return str(v))), "config": {} }
	var landlord_group_size = landlord_group_size_for(mode, farmer_hand_count)
	if landlord_group_size == null:
		return { "error": "农民手牌 %d 张无法均匀分配地主牌" % farmer_hand_count, "config": {} }
	var landlord_win_need = _to_int(input.get("landlordWinNeed"))
	if not TEST_LANDLORD_WIN_NEEDS.has(landlord_win_need):
		return { "error": "地主胜利条件只能是 1 或 2 个名额", "config": {} }
	var raw_farmer_win_need = input.get("farmerWinNeed")
	var farmer_win_need
	if raw_farmer_win_need == null or (typeof(raw_farmer_win_need) == TYPE_STRING and raw_farmer_win_need == "auto"):
		farmer_win_need = "auto"
	else:
		farmer_win_need = _to_int(raw_farmer_win_need)
		if not TEST_FARMER_WIN_NEEDS.has(farmer_win_need):
			return { "error": "农民胜利条件只能是自动、2 人或 3 人", "config": {} }
	return {
		"error": null,
		"config": {
			"farmerHandCount": farmer_hand_count,
			"landlordWinNeed": landlord_win_need,
			"farmerWinNeed": farmer_win_need,
			"landlordCardsVisible": input.get("landlordCardsVisible") != false,
		},
	}


static func victory_needs(mode: Dictionary, total_markers: int, farmer_count: int) -> Dictionary:
	var landlord_win_need = mode.get("landlordWinNeed")
	if not (Util.is_number(landlord_win_need) and landlord_win_need > 0):
		landlord_win_need = ceili(float(total_markers) / 2.0)
	var farmer_win_need = mode.get("farmerWinNeed")
	if not (Util.is_number(farmer_win_need) and farmer_win_need > 0):
		farmer_win_need = ceili(float(farmer_count) / 2.0)
	return { "landlordWinNeed": landlord_win_need, "farmerWinNeed": farmer_win_need }


static func test_config_summary(config: Dictionary) -> String:
	var farmer_win := "自动（普通 2 / 独龙 3）" if config.get("farmerWinNeed") == "auto" else "%d 人" % int(config.get("farmerWinNeed"))
	return "农民 %d 张；地主需 %d 个名额；农民需 %s；地主牌%s" % [
		int(config.get("farmerHandCount")),
		int(config.get("landlordWinNeed")),
		farmer_win,
		"可见" if config.get("landlordCardsVisible") else "隐藏",
	]


static func _to_int(value):
	if typeof(value) == TYPE_INT:
		return value
	if typeof(value) == TYPE_FLOAT:
		return int(value)
	if typeof(value) == TYPE_STRING and value.is_valid_int():
		return int(value)
	return null
