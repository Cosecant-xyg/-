extends SceneTree
## ENet 传输层集成测试：真实起一个服务器节点 + 多个客户端节点，走完
## 加入 → 状态广播 → 动作 → 报错 → 踢人 → 断线 → 主机退出 的全流程。

const EnetServer = preload("res://scripts/net/enet_server.gd")
const GameClient = preload("res://scripts/net/game_client.gd")

var server = null
var failures: Array = []


func _check(condition: bool, message: String) -> void:
	if condition:
		print("OK: " + message)
	else:
		failures.append(message)
		printerr("FAIL: " + message)


func _pump(clients: Array, max_ms: int, until: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + max_ms
	while Time.get_ticks_msec() < deadline:
		server.poll()
		for client in clients:
			client.poll()
		if until.is_valid() and bool(until.call()):
			return true
		OS.delay_msec(2)
	return false


func _make_client() -> Node:
	var client = GameClient.new()
	root.add_child(client)
	return client


func _initialize() -> void:
	server = EnetServer.new()
	root.add_child(server)

	var port := 0
	for _attempt in 8:
		var candidate := randi_range(30000, 45000)
		if server.start(candidate) == OK:
			port = candidate
			break
	_check(port != 0, "服务器绑定端口")
	if port == 0:
		_finish()
		return

	var a = _make_client()
	var b = _make_client()

	var a_joined: Array = []
	var b_joined: Array = []
	var a_states: Array = []
	var b_states: Array = []
	var a_events: Array = []
	var a_errors: Array = []
	var b_errors: Array = []
	var b_kicked: Array = []
	var a_left: Array = []
	var a_rtt: Array = []

	a.joined.connect(func(payload: Dictionary) -> void: a_joined.append(payload))
	b.joined.connect(func(payload: Dictionary) -> void: b_joined.append(payload))
	a.state_updated.connect(func(state: Dictionary) -> void: a_states.append(state))
	b.state_updated.connect(func(state: Dictionary) -> void: b_states.append(state))
	a.event_received.connect(func(event: String, data: Dictionary) -> void: a_events.append([event, data]))
	a.server_error.connect(func(message: String, code: int, action: String) -> void:
		a_errors.append({ "message": message, "code": code, "action": action }))
	b.server_error.connect(func(message: String, code: int, action: String) -> void:
		b_errors.append({ "message": message, "code": code, "action": action }))
	b.kicked.connect(func(message: String) -> void: b_kicked.append(message))
	a.left_room.connect(func() -> void: a_left.append(true))
	a.latency_updated.connect(func(ms: int) -> void: a_rtt.append(ms))

	# 1. 主机建房
	_check(a.connect_to("127.0.0.1", port, {
		"roomCode": "", "name": "甲", "playerId": "p1", "mode": "classic3",
	}) == OK, "客户端 A 发起连接")
	_check(_pump([a, b], 5000, func() -> bool: return not a_joined.is_empty()), "客户端 A 收到 joined")
	_check(a.room_code.length() == 6, "房间号为 6 位（实际 %s）" % a.room_code)
	_check(a.seat == 0, "主机坐在 0 号位（实际 %d）" % a.seat)
	_check(a.player_id == "p1", "playerId 回传正确")
	_check(not a.state.is_empty(), "joined 携带初始状态")

	var room_code: String = a.room_code

	# 2. 第二名玩家加入同一房间
	_check(b.connect_to("127.0.0.1", port, {
		"roomCode": room_code, "name": "乙", "playerId": "p2", "mode": "classic3",
	}) == OK, "客户端 B 发起连接")
	_check(_pump([a, b], 5000, func() -> bool: return not b_joined.is_empty()), "客户端 B 收到 joined")
	_check(b.seat == 1, "B 坐在 1 号位（实际 %d）" % b.seat)
	_check(_pump([a, b], 2000, func() -> bool: return a_states.size() >= 2), "A 收到 B 加入后的状态广播")

	# 3. ping / pong 延迟
	a.ping()
	_check(_pump([a, b], 3000, func() -> bool: return not a_rtt.is_empty()), "收到 pong 延迟回包")
	_check(a.rtt_ms >= 0, "往返延迟非负（%d ms）" % a.rtt_ms)

	# 4. 动作广播：聊天
	var b_state_count: int = b_states.size()
	a.send_action({ "action": "chat", "text": "你好" })
	_check(_pump([a, b], 3000, func() -> bool: return b_states.size() > b_state_count), "B 收到聊天后的状态广播")
	var room = server.game.rooms.get(room_code)
	_check(room != null and room.chatMessages.size() == 1, "服务器记录了一条聊天")
	_check(room != null and str(room.chatMessages[0]["text"]) == "你好", "聊天内容正确")

	# 5. 非法动作返回错误
	b.send_action({ "action": "chat", "text": "" })
	_check(_pump([a, b], 3000, func() -> bool: return not b_errors.is_empty()), "B 收到错误回包")
	_check(not b_errors.is_empty() and int(b_errors[0]["code"]) == 400, "错误状态码为 400")
	_check(not b_errors.is_empty() and str(b_errors[0]["action"]) == "chat", "错误回包带动作名")

	# 6. 第三名玩家加入后掉线：服务器标记断线并广播
	var c = _make_client()
	var c_joined: Array = []
	c.joined.connect(func(payload: Dictionary) -> void: c_joined.append(payload))
	_check(c.connect_to("127.0.0.1", port, {
		"roomCode": room_code, "name": "丙", "playerId": "p3", "mode": "classic3",
	}) == OK, "客户端 C 发起连接")
	_check(_pump([a, b, c], 5000, func() -> bool: return not c_joined.is_empty()), "客户端 C 收到 joined")
	_check(c.seat == 2, "C 坐在 2 号位（实际 %d）" % c.seat)
	var a_state_count: int = a_states.size()
	c.disconnect_from()
	_check(_pump([a, b], 5000, func() -> bool:
		var current = server.game.rooms.get(room_code)
		return current != null and not bool(current.players["p3"]["connected"])), "服务器把 C 标记为断线")
	_check(_pump([a, b], 2000, func() -> bool: return a_states.size() > a_state_count), "A 收到掉线广播")

	# 7. 主机踢人
	a.send_action({ "action": "adminKick", "seat": 1 })
	_check(_pump([a, b], 3000, func() -> bool: return not b_kicked.is_empty()), "B 收到被踢通知")
	_check(server.game.rooms[room_code].kickedIds.has("p2"), "服务器记录被踢玩家")
	_check(not server.game.rooms[room_code].players.has("p2"), "被踢玩家已离开座位")

	# 8. 被踢玩家无法重新加入
	var e = _make_client()
	var e_errors: Array = []
	e.server_error.connect(func(message: String, code: int, action: String) -> void:
		e_errors.append({ "message": message, "code": code, "action": action }))
	_check(e.connect_to("127.0.0.1", port, {
		"roomCode": room_code, "name": "乙", "playerId": "p2", "mode": "classic3",
	}) == OK, "被踢玩家尝试重连")
	_check(_pump([a, b, e], 5000, func() -> bool: return not e_errors.is_empty()), "被踢玩家收到拒绝")
	_check(not e_errors.is_empty() and int(e_errors[0]["code"]) == 403, "拒绝状态码为 403")

	# 9. 主机退出：房间关闭并广播 hostLeft
	var f = _make_client()
	var f_joined: Array = []
	var f_events: Array = []
	f.joined.connect(func(payload: Dictionary) -> void: f_joined.append(payload))
	f.event_received.connect(func(event: String, data: Dictionary) -> void: f_events.append([event, data]))
	_check(f.connect_to("127.0.0.1", port, {
		"roomCode": room_code, "name": "丁", "playerId": "p4", "mode": "classic3",
	}) == OK, "客户端 F 发起连接")
	_check(_pump([a, b, e, f], 5000, func() -> bool: return not f_joined.is_empty()), "客户端 F 收到 joined")

	a.leave()
	_check(_pump([a, b, e, f], 3000, func() -> bool: return not a_left.is_empty()), "A 收到 left 回包")
	_check(_pump([a, b, e, f], 3000, func() -> bool:
		for item in f_events:
			if str(item[0]) == "hostLeft":
				return true
		return false), "F 收到 hostLeft 事件")
	_check(not server.game.rooms.has(room_code), "房间已从服务器移除")
	_check(server.sessions.is_empty(), "服务器会话已清空（剩余 %d）" % server.sessions.size())

	a.disconnect_from()
	b.disconnect_from()
	c.disconnect_from()
	e.disconnect_from()
	f.disconnect_from()
	server.stop()
	_finish()


func _finish() -> void:
	if failures.is_empty():
		print("ALL NET TESTS PASSED")
		quit(0)
	else:
		printerr("NET TESTS FAILED: %d" % failures.size())
		quit(1)
