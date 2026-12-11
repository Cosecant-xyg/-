extends Node
## ENet 客户端：连接服务器、加入房间、收发状态快照。

const Protocol = preload("res://scripts/net/protocol.gd")

signal connected_to_server
signal connection_failed(reason: String)
signal disconnected_from_server
signal joined(payload: Dictionary)
signal state_updated(state: Dictionary)
signal event_received(event: String, data: Dictionary)
signal kicked(message: String)
signal left_room
signal server_error(message: String, status_code: int, action: String)
signal action_result(action: String, data: Dictionary)
signal action_error(action: String, message: String, details: Dictionary)
signal latency_updated(ms: int)

const CHANNEL_RELIABLE := 0
const CHANNEL_COUNT := 2

var connection: ENetConnection = null
var server_peer: ENetPacketPeer = null
var room_code := ""
var player_id := ""
var seat := -1
var state: Dictionary = {}
var rtt_ms := -1
var _pending_join: Dictionary = {}
var _connected := false
var _ping_sent_at := 0


func connect_to(host: String, p_port: int, join_body: Dictionary = {}) -> Error:
	disconnect_from()
	connection = ENetConnection.new()
	var error := connection.create_host(1, CHANNEL_COUNT)
	if error != OK:
		connection = null
		return error
	server_peer = connection.connect_to_host(host, p_port, CHANNEL_COUNT)
	if server_peer == null:
		connection.destroy()
		connection = null
		return ERR_CANT_CONNECT
	_pending_join = join_body
	return OK


func disconnect_from() -> void:
	if connection != null:
		if server_peer != null and server_peer.is_active():
			server_peer.peer_disconnect_now(0)
		connection.destroy()
	connection = null
	server_peer = null
	_connected = false
	room_code = ""
	player_id = ""
	seat = -1
	state = {}


func _process(_delta: float) -> void:
	poll()


func poll() -> void:
	if connection == null:
		return
	while true:
		var event = connection.service(0)
		if event == null or event.is_empty() or int(event[0]) == ENetConnection.EVENT_NONE:
			break
		var peer = event[1]
		match int(event[0]):
			ENetConnection.EVENT_CONNECT:
				if not _connected:
					_connected = true
					server_peer = peer
					connected_to_server.emit()
					_send(_with_type("join", _pending_join))
					_pending_join = {}
			ENetConnection.EVENT_DISCONNECT:
				var was_connected := _connected
				_connected = false
				server_peer = null
				if was_connected:
					disconnected_from_server.emit()
				else:
					connection_failed.emit("无法连接服务器")
				return
			ENetConnection.EVENT_RECEIVE:
				if peer != null:
					while peer.get_available_packet_count() > 0:
						_handle_message(Protocol.decode(peer.get_packet()))


static func _with_type(type: String, body: Dictionary) -> Dictionary:
	var message: Dictionary = body.duplicate()
	message["t"] = type
	return message


func _handle_message(message: Dictionary) -> void:
	if message.is_empty():
		return
	match str(message.get("t", "")):
		"joined":
			room_code = str(message.get("roomCode", ""))
			player_id = str(message.get("playerId", ""))
			seat = int(message.get("seat", -1))
			state = message.get("state", {})
			joined.emit(message)
			state_updated.emit(state)
		"state":
			state = message.get("state", {})
			state_updated.emit(state)
		"event":
			event_received.emit(str(message.get("event", "")), message.get("data", {}))
		"kicked":
			kicked.emit(str(message.get("message", "你已被主机移出房间")))
		"left":
			left_room.emit()
		"error":
			server_error.emit(
				str(message.get("message", "操作失败")),
				int(message.get("statusCode", 400)),
				str(message.get("action", ""))
			)
			action_error.emit(
				str(message.get("action", "")),
				str(message.get("message", "操作失败")),
				message.get("result", {})
			)
		"result":
			action_result.emit(str(message.get("action", "")), message.get("result", {}))
		"pong":
			rtt_ms = Time.get_ticks_msec() - int(message.get("ts", Time.get_ticks_msec()))
			latency_updated.emit(rtt_ms)


func send_action(body: Dictionary) -> void:
	_send(_with_type("action", body))


func leave() -> void:
	_send({ "t": "leave" })


## 测量往返延迟（毫秒），结果通过 latency_updated 发出。
func ping() -> void:
	_ping_sent_at = Time.get_ticks_msec()
	_send({ "t": "ping", "ts": _ping_sent_at })


func _send(message: Dictionary) -> void:
	if server_peer == null or not server_peer.is_active():
		return
	server_peer.send(CHANNEL_RELIABLE, Protocol.encode(message), ENetPacketPeer.FLAG_RELIABLE)
