extends RefCounted
## 玩家操作校验与状态快照：对应网页版 server.js 的 handleAction / buildState。

const Actions = preload("res://scripts/room/actions.gd")
const Room = preload("res://scripts/room/room.gd")
const State = preload("res://scripts/room/state.gd")


static func title() -> String:
	return "玩家操作与状态快照"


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


static func ids_of(cards: Array) -> Array:
	var result: Array = []
	for card in cards:
		result.append(card.id)
	return result


static func run(t) -> bool:
	print("=== 开局前置校验 ===")
	var short_room = make_room("A0", "classic3", 3)
	short_room.seats[1] = null
	short_room.players.erase("p1")
	var res: Dictionary = Actions.handle(short_room, "p0", { "action": "start" })
	t.eq(res["ok"], false, "人数不足不能开始")
	t.eq(res["statusCode"], 409, "返回 409")
	var room = make_room("A1", "classic3", 3)
	res = Actions.handle(room, "nobody", { "action": "start" })
	t.eq(res["statusCode"], 403, "不在房间内返回 403")
	res = Actions.handle(room, "p0", { "action": "start" })
	t.eq(res["ok"], true, "3 人到齐可以开始")
	t.eq(room.phase, "bidding", "进入叫分")

	print("=== 状态快照 ===")
	var state: Dictionary = State.build_state(room, "p0")
	t.eq(state["viewerSeat"], 0, "观察者座位")
	t.eq(state["yourHand"].size(), 17, "自己的手牌 17 张")
	t.eq(state["players"].size(), 3, "3 个座位")
	t.eq(state["mode"]["id"], "classic3", "模式 id")
	t.eq(state["isHost"], true, "p0 是主机")
	t.eq(State.build_state(room, "p2")["historyReset"], true, "首次拉取历史标记为重置")
	t.eq(state["historyReset"], false, "同一观察者再次拉取是增量")
	t.eq(State.build_state(room, "p1")["isHost"], false, "p1 不是主机")
	t.eq(state["canStart"], false, "对局中不能开始")

	print("=== 叫分 ===")
	var first := int(room.bidTurnSeat)
	res = Actions.handle(room, room.seats[first], { "action": "bid", "score": 3 })
	t.eq(res["ok"], true, "叫 3 分")
	res = Actions.handle(room, room.seats[first], { "action": "bid", "score": 2 })
	t.eq(res["ok"], false, "已经叫过之后不能再叫")
	res = Actions.handle(room, room.seats[(first + 1) % 3], { "action": "bid", "score": 9 })
	t.eq(res["ok"], false, "叫分只能是 0~3")
	Actions.handle(room, room.seats[(first + 1) % 3], { "action": "bid", "score": 0 })
	res = Actions.handle(room, room.seats[(first + 2) % 3], { "action": "bid", "score": 0 })
	t.eq(res["ok"], true, "最后一家不叫")
	t.eq(room.phase, "playing", "叫分结束进入出牌")
	t.eq(room.landlordSeats, [first], "叫分最高者成为地主")

	print("=== 出牌校验 ===")
	room.hands[0] = t.cards([[3, 2], [9, 1]])
	room.hands[1] = t.cards([[4, 1], [8, 1]])
	room.hands[2] = t.cards([[5, 1], [7, 1]])
	room.turnSeat = 0
	res = Actions.handle(room, "p0", { "action": "preview", "cardIds": ids_of(room.hands[0].slice(0, 2)) })
	t.eq(res["ok"], true, "预览成功")
	t.eq(res["combos"].size(), 1, "两张 3 只有一种解释")
	t.eq(res["combos"][0]["label"], "对子", "预览牌型为对子")

	res = Actions.handle(room, "p1", { "action": "play", "cardIds": [room.hands[1][0].id] })
	t.eq(res["ok"], false, "没轮到不能出牌")
	res = Actions.handle(room, "p0", { "action": "play", "cardIds": [room.hands[0][0].id, room.hands[0][0].id] })
	t.eq(res["ok"], false, "不能重复选择同一张牌")
	res = Actions.handle(room, "p0", { "action": "play", "cardIds": [room.hands[0][2].id] })
	t.eq(res["ok"], true, "出单张 9")
	t.eq(room.turnSeat, 1, "轮到 1 号")

	res = Actions.handle(room, "p1", { "action": "play", "cardIds": [room.hands[1][0].id] })
	t.eq(res["ok"], false, "4 压不过 9")
	t.eq(res["error"], "这手牌压不过上家", "错误文案")
	res = Actions.handle(room, "p1", { "action": "pass" })
	t.eq(res["ok"], true, "1 号不要")
	res = Actions.handle(room, "p2", { "action": "pass" })
	t.eq(res["ok"], true, "2 号不要")
	t.ok(room.currentCombo == null, "一圈都不要后牌权清空")
	t.eq(room.turnSeat, 0, "回到最后出牌者")
	res = Actions.handle(room, "p0", { "action": "pass" })
	t.eq(res["ok"], false, "领出时不能直接不要")

	res = Actions.handle(room, "p0", { "action": "play", "cardIds": ids_of(room.hands[0]) })
	t.eq(res["ok"], true, "出完最后一手")
	t.eq(room.phase, "ended", "出完最后一手即结束")
	t.eq(State.build_state(room, "p1")["settlement"] != null, true, "快照带结算")

	print("=== 聊天与礼物 ===")
	var chat_room = make_room("A2", "classic3", 3)
	res = Actions.handle(chat_room, "p0", { "action": "chat", "text": "  你好  " })
	t.eq(res["ok"], true, "聊天成功")
	t.eq(chat_room.chatMessages.size(), 1, "聊天记录 1 条")
	t.eq(chat_room.chatMessages[0]["text"], "你好", "聊天内容去首尾空格")
	res = Actions.handle(chat_room, "p0", { "action": "chat", "text": "   " })
	t.eq(res["ok"], false, "空聊天被拒绝")
	res = Actions.handle(chat_room, "p0", { "action": "gift", "targetSeat": 1, "itemId": "egg" })
	t.eq(res["ok"], true, "投掷臭鸡蛋")
	t.eq(chat_room.players["p0"]["score"], 99, "送出 1 分")
	t.eq(chat_room.players["p1"]["score"], 101, "收到 1 分")
	res = Actions.handle(chat_room, "p0", { "action": "gift", "targetSeat": 0, "itemId": "egg" })
	t.eq(res["ok"], false, "不能送给自己")
	res = Actions.handle(chat_room, "p0", { "action": "gift", "targetSeat": 1, "itemId": "diamond" })
	t.eq(res["ok"], false, "分数不足")

	print("=== 座位与机器人 ===")
	var seat_room := Room.new("A3", "classic3")
	seat_room.hostId = "p0"
	seat_room.seats[0] = "p0"
	seat_room.players["p0"] = {
		"id": "p0", "name": "P0", "seat": 0, "connected": true, "isBot": false, "score": 100, "joinedAt": 0,
	}
	res = Actions.handle(seat_room, "p0", { "action": "start" })
	t.eq(res["ok"], false, "只有 1 人不能开始")
	res = Actions.handle(seat_room, "p0", { "action": "moveSeat", "targetSeat": 2 })
	t.eq(res["ok"], true, "换到空位")
	t.eq(seat_room.players["p0"]["seat"], 2, "座位已同步")
	res = Actions.handle(seat_room, "p0", { "action": "addBots" })
	t.eq(res["ok"], true, "补充模拟用户")
	t.eq(res["added"], 2, "补 2 个机器人")
	res = Actions.handle(seat_room, "p0", { "action": "moveSeat", "targetSeat": 0 })
	t.eq(res["ok"], false, "目标座位有人")
	res = Actions.handle(seat_room, "p0", { "action": "adminKick", "seat": 0 })
	t.eq(res["ok"], true, "主机移除玩家")
	t.eq(seat_room.seats[0], null, "座位已清空")

	print("=== 测试模式配置 ===")
	var test_room = make_room("A4", "six3test", 6)
	res = Actions.handle(test_room, "p1", { "action": "setTestConfig", "config": { "farmerHandCount": 26, "landlordWinNeed": 1 } })
	t.eq(res["ok"], false, "只有主机能改测试配置")
	res = Actions.handle(test_room, "p0", { "action": "setTestConfig", "config": { "farmerHandCount": 26, "landlordWinNeed": 1 } })
	t.eq(res["ok"], true, "主机修改测试配置")
	t.eq(test_room.testConfig["farmerHandCount"], 26, "农民 26 张")
	res = Actions.handle(test_room, "p0", { "action": "setTestConfig", "config": { "farmerHandCount": 27, "landlordWinNeed": 1 } })
	t.eq(res["ok"], false, "非法手牌数被拒绝")
	return true
