extends Node
## ENet 服务器：把 GameServer 的房间逻辑接到网络。
## 报文协议见 scripts/net/protocol.gd；一个 ENetPeer 对应一个玩家会话。

const Protocol = preload("res://scripts/net/protocol.gd")
const GameServer = preload("res://scripts/server/game_server.gd")
const State = preload("res://scripts/room/state.gd")
const Room = preload("res://scripts/room/room.gd")

signal peer_joined(peer_id: int, player_id: String)
signal peer_left(peer_id: int, player_id: String)

const CHANNEL_RELIABLE := 0
const CHANNEL_COUNT := 2

var game = GameServer.new()
var connection: ENetConnection = null
var port := 0
## peer_id -> { "playerId": String, "roomCode": String }
var sessions: Dictionary = {}


## 在 _init 里连接信号，这样节点即使还没进入场景树（例如无头测试）也能正常广播。
func _init() -> void:
	game.room_changed.connect(_on_room_changed)
	game.room_event.connect(_on_room_event)


func start(p_port: int, max_clients: int = 32) -> Error:
	connection = ENetConnection.new()
	var error := connection.create_host_bound("*", p_port, max_clients, CHANNEL_COUNT)
	if error != OK:
		connection = null
		return error
	port = p_port
	return OK


func stop() -> void:
	if connection != null:
		connection.destroy()
		connection = null
	sessions.clear()


func _process(_delta: float) -> void:
	poll()


## 每帧调用：处理连接事件与收包，并驱动机器人/托管定时器。
func poll() -> void:
	if connection == null:
		return
	while true:
		var event = connection.service(0)
		if event == null or event.is_empty() or int(event[0]) == ENetConnection.EVENT_NONE:
			break
		var peer = event[1]
		match int(event[0]):
			ENetConnection.EVENT_DISCONNECT:
				if peer != null:
					_on_peer_disconnected(peer)
			ENetConnection.EVENT_RECEIVE:
				if peer != null:
					while peer.get_available_packet_count() > 0:
						_handle_packet(peer, Protocol.decode(peer.get_packet()))
	game.tick()


func _session_key(peer: ENetPacketPeer) -> int:
	return peer.get_instance_id()


func _handle_packet(peer: ENetPacketPeer, message: Dictionary) -> void:
	if message.is_empty():
		return
	match str(message.get("t", "")):
		"join":
			_handle_join(peer, message)
		"action":
			_handle_action(peer, message)
		"leave":
			_handle_leave(peer, message)
		"ping":
			_send(peer, { "t": "pong", "ts": message.get("ts", 0) })


func _handle_join(peer: ENetPacketPeer, message: Dictionary) -> void:
	var result: Dictionary = game.join({
		"roomCode": message.get("roomCode", ""),
		"name": message.get("name", ""),
		"playerId": message.get("playerId", ""),
		"mode": message.get("mode", "classic3"),
		"testMode": message.get("testMode", false),
		"debug": message.get("debug", false),
	})
	if not bool(result.get("ok", false)):
		_send(peer, {
			"t": "error",
			"message": result.get("error", "加入失败"),
			"statusCode": result.get("statusCode", 400),
		})
		return
	var player_id := str(result["playerId"])
	sessions[_session_key(peer)] = {
		"peer": peer,
		"playerId": player_id,
		"roomCode": str(result["roomCode"]),
	}
	_send(peer, {
		"t": "joined",
		"roomCode": result["roomCode"],
		"playerId": player_id,
		"seat": result["seat"],
		"state": result["state"],
	})
	peer_joined.emit(peer.get_instance_id(), player_id)


func _handle_action(peer: ENetPacketPeer, message: Dictionary) -> void:
	var session: Dictionary = sessions.get(_session_key(peer), {})
	if session.is_empty():
		_send(peer, { "t": "error", "message": "尚未加入房间", "statusCode": 403 })
		return
	var body: Dictionary = message.duplicate()
	body["roomCode"] = session["roomCode"]
	body["playerId"] = session["playerId"]
	var result: Dictionary = game.handle_action(body)
	var action := str(body.get("action", ""))
	if not bool(result.get("ok", false)):
		_send(peer, {
			"t": "error",
			"message": result.get("error", "操作失败"),
			"statusCode": result.get("statusCode", 400),
			"action": action,
			"result": _extras(result),
		})
		return
	if result.has("gift"):
		_broadcast_event(session["roomCode"], "gift", result["gift"])
	if result.has("kickedId"):
		_notify_kicked(str(result["kickedId"]))
	if result.has("state"):
		_send(peer, { "t": "state", "state": result["state"] })
	var extras := _extras(result)
	if not extras.is_empty():
		_send(peer, { "t": "result", "action": action, "result": extras })


## 动作结果里除通用字段外的附加信息（AI 建议、牌型候选、踢人对象等）。
static func _extras(result: Dictionary) -> Dictionary:
	var extras: Dictionary = {}
	for key in result.keys():
		if key == "ok" or key == "statusCode" or key == "state" or key == "error":
			continue
		extras[key] = result[key]
	return extras


func _handle_leave(peer: ENetPacketPeer, message: Dictionary) -> void:
	var session: Dictionary = sessions.get(_session_key(peer), {})
	if session.is_empty():
		return
	var body: Dictionary = message.duplicate()
	body["roomCode"] = session["roomCode"]
	body["playerId"] = session["playerId"]
	var result: Dictionary = game.leave(body)
	var room_code := str(session["roomCode"])
	sessions.erase(_session_key(peer))
	_send(peer, { "t": "left", "ok": true, "hostLeft": bool(result.get("hostLeft", false)) })
	if bool(result.get("hostLeft", false)):
		# 房间已关闭：同房间的其它会话全部失效，等对端自己断开。
		var stale: Array = []
		for other in sessions.values():
			if str(other["roomCode"]) == room_code:
				stale.append(_session_key(other["peer"]))
		for key in stale:
			sessions.erase(key)


func _on_peer_disconnected(peer: ENetPacketPeer) -> void:
	var key := _session_key(peer)
	if not sessions.has(key):
		return
	var session: Dictionary = sessions[key]
	sessions.erase(key)
	var room_code := str(session["roomCode"])
	var player_id := str(session["playerId"])
	if game.rooms.has(room_code):
		var room: Room = game.rooms[room_code]
		var player = room.players.get(player_id)
		if player != null:
			player["connected"] = false
			room.push_history("%s 断线了" % str(player["name"]))
			game.broadcast(room)
	peer_left.emit(peer.get_instance_id(), player_id)


func _notify_kicked(player_id: String) -> void:
	var targets: Array = []
	for session in sessions.values():
		if str(session["playerId"]) == player_id:
			targets.append(session["peer"])
	for peer in targets:
		_send(peer, { "t": "kicked", "message": "你已被主机移出房间" })
		sessions.erase(_session_key(peer))


func _on_room_changed(room: Room) -> void:
	for session in sessions.values():
		if str(session["roomCode"]) != room.code:
			continue
		_send(session["peer"], {
			"t": "state",
			"state": State.build_state(room, session["playerId"]),
		})


func _on_room_event(room: Room, event: String, data: Dictionary) -> void:
	_broadcast_event(room.code, event, data)


func _broadcast_event(room_code: String, event: String, data: Dictionary) -> void:
	for session in sessions.values():
		if str(session["roomCode"]) != room_code:
			continue
		_send(session["peer"], { "t": "event", "event": event, "data": data })


func _send(peer: ENetPacketPeer, message: Dictionary) -> void:
	if peer == null or not peer.is_active():
		return
	peer.send(CHANNEL_RELIABLE, Protocol.encode(message), ENetPacketPeer.FLAG_RELIABLE)
