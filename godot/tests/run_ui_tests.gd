extends SceneTree
## 界面层冒烟测试：把真实服务器产生的状态快照喂给牌桌界面，确认渲染不报错、按钮随阶段出现。

const GameServer = preload("res://scripts/server/game_server.gd")
const State = preload("res://scripts/room/state.gd")
const Actions = preload("res://scripts/room/actions.gd")
const TableScreen = preload("res://scripts/ui/table.gd")

var failures: Array = []


func _check(condition: bool, message: String) -> void:
	if condition:
		print("OK: " + message)
	else:
		failures.append(message)
		printerr("FAIL: " + message)


func _initialize() -> void:
	# SceneTree 的 root 要等第一帧才真正进入场景树，节点只在树上才会触发 _ready。
	await process_frame
	_test_main_scene()
	_test_bidding_flow()
	_test_marker_flow()
	if failures.is_empty():
		print("ALL UI TESTS PASSED")
		quit(0)
	else:
		printerr("UI TESTS FAILED: %d" % failures.size())
		quit(1)


func _test_main_scene() -> void:
	var scene: PackedScene = load("res://scenes/main.tscn")
	_check(scene != null, "主场景可加载")
	if scene == null:
		return
	var main = scene.instantiate()
	root.add_child(main)
	_check(main.get("lobby") != null, "主场景创建了大厅")
	_check(main.get("table_screen") != null, "主场景创建了牌桌")
	main.queue_free()


func _test_bidding_flow() -> void:
	var server = GameServer.new()
	var first = server.join({ "roomCode": "", "name": "甲", "playerId": "u1", "mode": "classic3" })
	if not bool(first.get("ok", false)):
		_check(false, "三名玩家建房（%s）" % str(first.get("error", "")))
		return
	var code := str(first["roomCode"])
	server.join({ "roomCode": code, "name": "乙", "playerId": "u2" })
	server.join({ "roomCode": code, "name": "丙", "playerId": "u3" })

	var start = server.handle_action({ "roomCode": code, "playerId": "u1", "action": "start" })
	if not bool(start.get("ok", false)):
		_check(false, "开始对局（%s）" % str(start.get("error", "")))
		return

	var table = TableScreen.new()
	root.add_child(table)
	var room = server.rooms[code]
	_check(str(room.phase) == "bidding", "3 人局进入叫分阶段")

	# 叫分从随机座位开始：以该玩家的视角渲染，然后按顺序叫分。
	var bid_seat := int(room.bidTurnSeat)
	var bid_player := str(room.seats[bid_seat])
	var bid_state: Dictionary = State.build_state(room, bid_player)
	table.update_state(bid_state)
	_check(_child_count(table.get("_actions")) > 0, "叫分阶段有操作按钮")
	_check(_card_count(table) == 17, "手牌显示 17 张")
	_check(_array_size(table.get("_status_lines")) == 3, "状态行已渲染")
	_check(str(table.get("_hand_hint").text).contains("手牌 17"), "手牌提示文字正确")

	var guard := 0
	while str(room.phase) == "bidding" and guard < 10:
		guard += 1
		var seat := int(room.bidTurnSeat)
		var player_id := str(room.seats[seat])
		var score := 3 if guard == 1 else 0
		var bid_result: Dictionary = server.handle_action({
			"roomCode": code, "playerId": player_id, "action": "bid", "score": score,
		})
		if not bool(bid_result.get("ok", false)):
			_check(false, "叫分（%s）" % str(bid_result.get("error", "")))
			return
		table.update_state(bid_result["state"])
	_check(str(room.phase) == "playing", "叫分结束进入出牌")
	table.update_state(State.build_state(room, bid_player))
	_check(_card_count(table) == 20, "地主手牌 20 张")
	_check(str(table.get("_hand_hint").text).contains("手牌"), "出牌阶段手牌提示正常")
	_check(not str(table.get("_history_log").text).is_empty(), "历史记录已渲染")

	var preview_state := State.build_state(room, bid_player)
	preview_state["autoPlayPreview"] = {
		"seat": 0,
		"action": "pass",
		"label": "不要",
		"cards": [],
		"deadline": 1,
		"remainingMs": 2500,
	}
	table.update_state(preview_state)
	_check(bool(table.get("_preview_bar").visible), "托管预览条可见")
	table.queue_free()


func _test_marker_flow() -> void:
	var server = GameServer.new()
	var first = server.join({ "roomCode": "", "name": "甲", "playerId": "m1", "mode": "six3" })
	if not bool(first.get("ok", false)):
		_check(false, "六人局建房（%s）" % str(first.get("error", "")))
		return
	var code := str(first["roomCode"])
	for index in range(2, 7):
		server.join({ "roomCode": code, "name": "玩家%d" % index, "playerId": "m%d" % index })

	var start = server.handle_action({ "roomCode": code, "playerId": "m1", "action": "start" })
	if not bool(start.get("ok", false)):
		_check(false, "六人局开始（%s）" % str(start.get("error", "")))
		return
	var room = server.rooms[code]
	_check(str(room.phase) == "landlordAssignment" or str(room.phase) == "landlordCardSelection",
		"标记流程开局阶段正确（实际 %s）" % str(room.phase))

	# 两名地主标记可能落在同一人（先指定）或两人身上（直接选牌）。
	var pending_id := ""
	if str(room.phase) == "landlordAssignment":
		var pending_seat := int(room.pendingAssignmentSeat)
		pending_id = str(room.seats[pending_seat])
	else:
		pending_id = str(room.seats[int(room.landlordSeats[0])])
	var table = TableScreen.new()
	root.add_child(table)
	table.update_state(State.build_state(room, pending_id))
	_check(_child_count(table.get("_actions")) > 0, "地主阶段有操作按钮")

	if str(room.phase) == "landlordAssignment":
		var assign = server.handle_action({ "roomCode": code, "playerId": pending_id, "action": "assignLandlord" })
		if not bool(assign.get("ok", false)):
			_check(false, "主机保留全部名额（%s）" % str(assign.get("error", "")))
			return
		table.update_state(State.build_state(room, pending_id))
	_check(str(room.phase) == "landlordCardSelection", "进入挑选地主牌阶段（实际 %s）" % str(room.phase))
	_check(bool(table.get("_group_box").visible), "地主牌组面板可见")

	var guard := 0
	while str(room.phase) == "landlordCardSelection" and guard < 20:
		guard += 1
		var progressed := false
		for seat in room.landlordSeats:
			if room.pending_group_picks(int(seat)) <= 0:
				continue
			var group_id := ""
			for group in room.landlordGroups:
				if group["claimedBy"] == null:
					group_id = str(group["id"])
					break
			if group_id == "":
				break
			var result: Dictionary = Actions.handle(room, room.seats[int(seat)], {
				"action": "claimLandlordGroup", "groupId": group_id,
			})
			if not bool(result.get("ok", false)):
				_check(false, "认领地主牌组（%s）" % str(result.get("error", "")))
				return
			progressed = true
		if not progressed:
			break
	var landlord_id := str(room.seats[int(room.landlordSeats[0])])
	if str(room.phase) == "firstPlayerSelection":
		var first_seat := int(room.firstPlayerCandidates[0]) if not room.firstPlayerCandidates.is_empty() else int(room.landlordSeats[0])
		var pick = server.handle_action({
			"roomCode": code, "playerId": landlord_id,
			"action": "selectFirstPlayer", "firstSeat": first_seat,
		})
		if not bool(pick.get("ok", false)):
			_check(false, "决定先手（%s）" % str(pick.get("error", "")))
			return
	table.update_state(State.build_state(room, landlord_id))
	_check(str(room.phase) == "playing", "标记流程进入出牌阶段（实际 %s）" % str(room.phase))
	var viewer_seat: int = room.seat_of(landlord_id)
	_check(_card_count(table) == room.hands[viewer_seat].size(),
		"地主手牌全部渲染（%d 张）" % room.hands[viewer_seat].size())
	table.queue_free()


func _child_count(node) -> int:
	if node == null:
		return 0
	return node.get_child_count()


func _card_count(table) -> int:
	var hand = table.get("_hand_view")
	if hand == null:
		return 0
	return _array_size(hand.get("_views"))


func _array_size(value) -> int:
	if typeof(value) != TYPE_ARRAY:
		return 0
	return value.size()
