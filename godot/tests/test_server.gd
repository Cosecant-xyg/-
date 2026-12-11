extends RefCounted
## 服务器层：加入/退出、机器人回合调度、AI 托管。对应网页版 server.js 的对应逻辑与 test/autoplay.test.js。

const Room = preload("res://scripts/room/room.gd")
const GameServer = preload("res://scripts/server/game_server.gd")


static func title() -> String:
	return "服务器调度与 AI 托管"


static func run(t) -> bool:
	_phases(t)
	_join_leave(t)
	_bot_turns(t)
	_auto_play(t)
	_auto_restart(t)
	return true


static func _is_human(room: Room, seat: int) -> bool:
	if seat < 0 or seat >= room.seats.size():
		return false
	var player = room.players.get(room.seats[seat])
	return player != null and not bool(player.get("isBot", false))


## 替真人座位走一步（选地主/选组/选首家/出牌/不要），返回是否成功发送了动作。
static func _human_action(server, room: Room, code: String) -> bool:
	var seat := -1
	var body: Dictionary = {}
	match room.phase:
		"landlordAssignment":
			if room.pendingAssignmentSeat != null:
				seat = int(room.pendingAssignmentSeat)
			body = { "action": "assignLandlord" }
		"landlordCardSelection":
			for candidate in room.landlordSeats:
				if room.pending_group_picks(int(candidate)) > 0 and _is_human(room, int(candidate)):
					seat = int(candidate)
					break
			var group_id := ""
			for item in room.landlordGroups:
				if item["claimedBy"] == null:
					group_id = str(item["id"])
					break
			if seat >= 0 and group_id != "":
				body = { "action": "claimLandlordGroup", "groupId": group_id }
		"firstPlayerSelection":
			for candidate in room.landlordSeats:
				if _is_human(room, int(candidate)):
					seat = int(candidate)
					break
			if seat >= 0 and not room.firstPlayerCandidates.is_empty():
				body = { "action": "selectFirstPlayer", "firstSeat": int(room.firstPlayerCandidates[0]) }
		"playing":
			if room.turnSeat != null:
				seat = int(room.turnSeat)
			if seat >= 0:
				if room.currentCombo == null or room.currentCombo.is_empty():
					body = { "action": "play", "cardIds": [room.hands[seat][0].id] }
				else:
					body = { "action": "pass" }
	if seat < 0 or body.is_empty() or not _is_human(room, seat):
		return false
	body["roomCode"] = code
	body["playerId"] = room.seats[seat]
	var result: Dictionary = server.handle_action(body)
	return bool(result.get("ok", false))


static func _play_to_end(server, room: Room, code: String, limit: int = 4000) -> int:
	var guard := 0
	while room.phase != "ended" and guard < limit:
		guard += 1
		server.tick(Room.now_ms() + guard * 50)
		if room.phase != "ended":
			_human_action(server, room, code)
	return guard


static func _phases(t) -> void:
	t.ok(Room.AUTO_PLAY_PHASES.has("landlordAssignment"), "地主指定阶段允许 AI 托管")
	t.ok(Room.AUTO_PLAY_PHASES.has("landlordCardSelection"), "选组阶段允许 AI 托管")
	t.ok(Room.AUTO_PLAY_PHASES.has("firstPlayerSelection"), "选首家阶段允许 AI 托管")
	t.ok(Room.AUTO_PLAY_PHASES.has("playing"), "出牌阶段允许 AI 托管")
	t.ok(not Room.AUTO_PLAY_PHASES.has("waiting"), "等待阶段不允许 AI 托管")


static func _join_leave(t) -> void:
	var server = GameServer.new()
	var result: Dictionary = server.join({
		"roomCode": "ab-12", "name": "  小明  ", "playerId": "p1", "mode": "classic3",
	})
	t.eq(result["ok"], true, "加入房间成功")
	t.eq(result["roomCode"], "AB12", "房间号归一化")
	t.eq(server.rooms["AB12"].players["p1"]["name"], "小明", "昵称去空格")
	t.eq(server.rooms["AB12"].hostId, "p1", "首个玩家成为主机")
	t.eq(server.rooms["AB12"].seat_of("p1"), 0, "坐进第一个空位")

	var again: Dictionary = server.join({
		"roomCode": "AB12", "name": "小明2", "playerId": "p1", "mode": "classic3",
	})
	t.eq(again["ok"], true, "重连成功")
	t.eq(server.rooms["AB12"].players["p1"]["name"], "小明2", "重连更新昵称")
	t.eq(server.rooms["AB12"].player_count(), 1, "重连不会重复占座")

	var denied: Dictionary = server.join({
		"roomCode": "AB12", "name": "别人", "playerId": "p9", "mode": "classic3",
	})
	t.eq(denied["ok"], true, "第二个玩家可以加入")

	var left: Dictionary = server.leave({ "roomCode": "AB12", "playerId": "p9" })
	t.eq(left["ok"], true, "非主机退出成功")
	t.eq(left.get("hostLeft", false), false, "非主机退出不关闭房间")
	t.eq(server.rooms.has("AB12"), true, "房间仍在")

	var host_left: Dictionary = server.leave({ "roomCode": "AB12", "playerId": "p1" })
	t.eq(host_left["ok"], true, "主机退出成功")
	t.eq(host_left.get("hostLeft", false), true, "主机退出关闭房间")
	t.eq(server.rooms.has("AB12"), false, "房间已删除")

	t.eq(
		server.leave({ "roomCode": "NOPE", "playerId": "p1" })["ok"],
		true,
		"退出不存在的房间也返回成功"
	)


static func _bot_turns(t) -> void:
	var server = GameServer.new()
	server.join({ "roomCode": "BOT01", "name": "房主", "playerId": "host", "mode": "six3" })
	server.join({ "roomCode": "BOT01", "name": "玩家2", "playerId": "p2", "mode": "six3" })
	var room = server.rooms["BOT01"]
	var added: Dictionary = server.handle_action({
		"roomCode": "BOT01", "playerId": "host", "action": "addBots",
	})
	t.eq(added["ok"], true, "补机器人成功")
	t.eq(room.player_count(), 6, "6 人到齐")

	var started: Dictionary = server.handle_action({
		"roomCode": "BOT01", "playerId": "host", "action": "start",
	})
	t.eq(started["ok"], true, "开局成功")

	var guard := _play_to_end(server, room, "BOT01")
	t.ok(guard < 4000, "对局在 %d 次 tick 内结束" % guard)
	t.eq(room.phase, "ended", "机器人与真人交替把对局打到结束")
	t.ok(room.winnerSeat != null, "有获胜座位")
	t.ok(room.finishedOrder.size() >= 1, "有人先出完")
	t.ok(room.roundArchives.size() >= 1, "本局已归档")


static func _auto_play(t) -> void:
	var server = GameServer.new()
	server.join({ "roomCode": "AUTO1", "name": "房主", "playerId": "host", "mode": "six3" })
	var room = server.rooms["AUTO1"]
	server.handle_action({ "roomCode": "AUTO1", "playerId": "host", "action": "addBots" })
	var started: Dictionary = server.handle_action({ "roomCode": "AUTO1", "playerId": "host", "action": "start" })
	t.eq(started["ok"], true, "托管测试开局成功")

	var enabled: Dictionary = server.handle_action({
		"roomCode": "AUTO1", "playerId": "host", "action": "toggleAutoPlay", "enabled": true,
	})
	t.eq(enabled["ok"], true, "对局阶段可开启托管")
	t.ok(room.autoPlaySeats.has(0), "主机座位已加入托管集合")

	var saw_preview := false
	var guard := 0
	while room.phase != "ended" and guard < 4000:
		guard += 1
		server.tick(Room.now_ms() + guard * 50)
		if room.autoPlayPreview != null:
			saw_preview = true
			t.ok(int(room.autoPlayPreview["deadline"]) > 0, "预览带截止时间")
			t.eq(int(room.autoPlayPreview["seat"]), 0, "预览属于主机座位")
			server.tick(int(room.autoPlayPreview["deadline"]) + 1)
	t.ok(saw_preview, "托管生成过预览")
	t.eq(room.phase, "ended", "托管把整局打完")
	t.ok(room.finishedOrder.size() >= 1, "托管对局有人出完")

	var off: Dictionary = server.handle_action({
		"roomCode": "AUTO1", "playerId": "host", "action": "toggleAutoPlay", "enabled": false,
	})
	if bool(off.get("ok", false)):
		t.ok(not room.autoPlaySeats.has(0), "关闭托管后移出集合")


static func _auto_restart(t) -> void:
	var server = GameServer.new()
	server.join({ "roomCode": "RST01", "name": "房主", "playerId": "host", "mode": "six3" })
	var room = server.rooms["RST01"]
	server.handle_action({ "roomCode": "RST01", "playerId": "host", "action": "addBots" })
	server.handle_action({ "roomCode": "RST01", "playerId": "host", "action": "start" })
	_play_to_end(server, room, "RST01")
	t.eq(room.phase, "ended", "对局结束")

	var keep: Dictionary = server.handle_action({
		"roomCode": "RST01", "playerId": "host", "action": "toggleKeepAutoPlay", "enabled": true,
	})
	t.eq(keep["ok"], true, "结束后可设置保持托管")
	t.ok(room.autoRestartAt > 0, "已安排自动开下一局")
	var round_before: int = room.round
	server.tick(room.autoRestartAt + 1)
	t.ok(room.phase != "ended", "到点后自动开始下一局（%s）" % room.phase)
	t.eq(room.round, round_before + 1, "局数 +1")
