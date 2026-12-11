extends RefCounted
## 12 人局配置与发牌：对应网页版 test/twelve-mode.test.js。

const Room = preload("res://scripts/room/room.gd")
const Modes = preload("res://scripts/core/modes.gd")

const MODE := "twelve6"


static func title() -> String:
	return "12 人局配置与发牌"


static func make_twelve_room(code: String) -> RefCounted:
	var room := Room.new(code, MODE)
	room.hostId = "p0"
	for seat in 12:
		var id := "p%d" % seat
		room.seats[seat] = id
		room.players[id] = {
			"id": id,
			"name": "P%d" % seat,
			"seat": seat,
			"connected": true,
			"isBot": seat > 0,
			"score": 100,
			"joinedAt": 0,
		}
	return room


static func run(t) -> bool:
	var mode := Modes.get_mode_config(MODE)
	t.eq(mode["id"], "twelve6", "模式 id")
	t.eq(int(mode["playerCount"]), 12, "12 人")
	t.eq(int(mode["deckCount"]), 6, "6 副牌")
	t.eq(int(mode["landlordSlots"]), 4, "4 个地主名额")
	t.eq(int(mode["farmerHandCount"]), 26, "农民 26 张")
	t.eq(int(mode["landlordGroupSize"]), 3, "地主组 3 张")
	t.eq(mode["markerFlow"], true, "走地主标记流程")
	t.eq(Modes.landlord_group_size_for(mode, 26), 3, "26 张农民手牌对应 3 张地主组")

	for index in 10:
		var room = make_twelve_room("T12-%d" % index)
		room.make_round()
		t.ok(
			room.phase == "landlordAssignment" or room.phase == "landlordCardSelection",
			"进入地主指定或选组阶段（实际 %s）" % str(room.phase)
		)
		t.eq(room.hands.size(), 12, "12 份手牌")
		var all_26 := true
		for hand in room.hands:
			if hand.size() != 26:
				all_26 = false
		t.ok(all_26, "12 人每人先发 26 张")
		t.eq(room.bottomCards.size(), 12, "4 组 × 3 张地主牌")
		t.eq(room.landlordGroups.size(), 4, "4 组地主牌")
		var all_3 := true
		for group in room.landlordGroups:
			if group["cards"].size() != 3:
				all_3 = false
		t.ok(all_3, "每组 3 张")

		var marker_total := 0
		for count in room.markerCounts:
			marker_total += int(count)
		t.eq(marker_total, 4, "标记牌共 4 张")
		var entitlement_total := 0
		for count in room.landlordEntitlements:
			entitlement_total += int(count)
		t.eq(entitlement_total, 4, "地主名额共 4 个")
		t.ok(room.landlordSeats.size() >= 1 and room.landlordSeats.size() <= 4, "地主人数在 1~4 之间")
		t.eq(room.roundStartScores.size(), 12, "开局分数 12 份")
		t.eq(room.cardsPlayed.size(), 12, "出牌数 12 份")

		var all_cards: Array = []
		for hand in room.hands:
			all_cards.append_array(hand)
		all_cards.append_array(room.bottomCards)
		t.eq(all_cards.size(), 324, "12 人 6 副牌共 324 张")
		var ids: Dictionary = {}
		for card in all_cards:
			ids[card.id] = true
		t.eq(ids.size(), 324, "牌 id 不应重复")

	t.ok(Modes.GAME_MODES.has("twelve6"), "模式表里有 twelve6")
	return true
