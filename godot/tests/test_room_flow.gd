extends RefCounted
## 房间状态机：叫分、出牌/不要、出完、结算与归档，以及地主标记流程的选组与先手决定。

const Room = preload("res://scripts/room/room.gd")
const Combo = preload("res://scripts/core/combo.gd")


static func title() -> String:
	return "房间状态机"


static func make_room(code: String, mode_id: String, count: int) -> RefCounted:
	var room := Room.new(code, mode_id)
	room.hostId = "p0"
	for seat in count:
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


static func play_first_card(room, seat: int) -> void:
	var player = room.players[room.seats[seat]]
	var card = room.hands[seat][0]
	room.commit_play(player, [card], Combo.list_combos([card])[0])


static func run(t) -> bool:
	print("=== 经典叫分流程 ===")
	var room = make_room("R1", "classic3", 3)
	room.make_round()
	t.eq(room.phase, "bidding", "经典模式进入叫分")
	t.eq(room.hands.size(), 3, "3 份手牌")
	t.eq(room.bottomCards.size(), 3, "3 张底牌")
	var hand_sizes_ok := true
	for hand in room.hands:
		if hand.size() != 17:
			hand_sizes_ok = false
	t.ok(hand_sizes_ok, "每人 17 张")

	var first := int(room.bidTurnSeat)
	for offset in 3:
		room.bids[(first + offset) % 3] = 3 if offset == 0 else 0
	room.resolve_bidding()
	t.eq(room.phase, "playing", "叫分结束后进入出牌")
	t.eq(room.landlordSeats, [first], "叫分最高者成为地主")
	t.eq(room.hands[first].size(), 20, "地主拿到底牌后 20 张")
	t.eq(room.turnSeat, first, "地主先出")
	t.ok(room.landlordWinNeed > 0 and room.farmerWinNeed > 0, "胜利条件已设置")

	print("=== 出牌与不要 ===")
	play_first_card(room, first)
	t.eq(room.hands[first].size(), 19, "出牌后手牌减一")
	t.eq(room.turnSeat, (first + 1) % 3, "轮到下家")
	t.ok(room.currentCombo != null and not room.currentCombo.is_empty(), "桌面保留当前牌型")
	t.eq(room.cardsPlayed[first], 1, "出牌计数")

	var second := int(room.turnSeat)
	room.commit_pass(room.players[room.seats[second]])
	t.eq(room.turnSeat, (second + 1) % 3, "不要后轮到下家")
	room.commit_pass(room.players[room.seats[room.turnSeat]])
	t.ok(room.currentCombo == null, "一圈都不要后牌权清空")
	t.eq(room.turnSeat, first, "由最后出牌者重新领出")

	print("=== 出完与结算 ===")
	room.hands[first] = [room.hands[first][0]]
	room.turnSeat = first
	play_first_card(room, first)
	t.eq(room.phase, "ended", "地主出完即获胜")
	t.eq(room.winnerSeat, first, "胜者是地主")
	t.ok(room.settlement != null, "生成结算")
	t.eq(room.settlement["landlordWon"], true, "地主阵营获胜")
	var delta_total := 0
	for delta in room.settlement["deltas"]:
		delta_total += int(delta)
	t.eq(delta_total, 0, "结算零和")
	t.eq(room.roundArchives.size(), 1, "归档一局")
	t.ok(room.history.size() > 0, "历史有记录")

	print("=== 地主标记流程 ===")
	var six = make_room("R2", "six3", 6)
	six.make_round()
	t.ok(
		six.phase == "landlordAssignment" or six.phase == "landlordCardSelection",
		"标记流程进入指定或选组阶段（实际 %s）" % str(six.phase)
	)
	if six.phase == "landlordAssignment":
		# 独龙：指定一名无标记玩家当第二地主。
		var assigner := int(six.pendingAssignmentSeat)
		for seat in six.seats.size():
			if seat != assigner and int(six.markerCounts[seat]) == 0:
				six.landlordEntitlements[assigner] = int(six.landlordEntitlements[assigner]) - 1
				six.landlordEntitlements[seat] = int(six.landlordEntitlements[seat]) + 1
				six.set_landlord_seats(six.landlordSeats + [seat])
				break
		six.begin_landlord_card_selection()
	t.eq(six.phase, "landlordCardSelection", "进入选组阶段")
	t.eq(six.public_landlord_groups(-1).size(), 2, "公开 2 组地主牌")

	for group in six.landlordGroups:
		var chooser := -1
		for seat in six.landlordSeats:
			if six.pending_group_picks(seat) > 0:
				chooser = seat
				break
		t.ok(chooser >= 0, "有可认领的地主")
		six.claim_landlord_group(chooser, group)

	t.ok(six.phase == "playing" or six.phase == "firstPlayerSelection", "选完组进入出牌或先手选择（实际 %s）" % str(six.phase))
	if six.phase == "firstPlayerSelection":
		t.ok(six.firstPlayerCandidates.size() >= 2, "并列候选多于 1 人")
		six.start_playing(six.firstPlayerCandidates[0])
	t.eq(six.phase, "playing", "进入出牌阶段")
	t.ok(six.turnSeat != null, "有明确的出牌座位")

	var entitlements_ok := true
	for seat in six.seats.size():
		var expected := 26 + 3 * int(six.landlordEntitlements[seat])
		if six.hands[seat].size() != expected:
			entitlements_ok = false
	t.ok(entitlements_ok, "地主按名额拿牌（26 + 3 × 名额）")

	print("=== 重新发牌与重置 ===")
	six.make_round()
	t.eq(six.round, 2, "进入第 2 局")
	t.eq(six.settlement, null, "新局清空结算")
	six.reset_to_waiting()
	t.eq(six.phase, "waiting", "重置回等待")
	return true
