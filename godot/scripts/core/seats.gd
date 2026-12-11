extends RefCounted
## 座位操作纯函数：只改 room.seats / player.seat，不处理广播、连接、分数。
## room 需要有 seats（Array）、players（Dictionary）、connections（Dictionary）。

static func in_range(room, seat) -> bool:
	return typeof(seat) == TYPE_INT and seat >= 0 and seat < room.seats.size()


static func player_at(room, seat: int):
	var player_id = room.seats[seat]
	if player_id == null or player_id == "":
		return null
	return room.players.get(player_id)


static func find_empty_seat(room) -> int:
	for seat in room.seats.size():
		var player_id = room.seats[seat]
		if player_id == null or player_id == "":
			return seat
	return -1


static func find_seat_of(room, player_id) -> int:
	return room.seats.find(player_id)


static func sync_player_seats(room) -> void:
	for seat in room.seats.size():
		var player_id = room.seats[seat]
		if player_id == null or player_id == "":
			continue
		var player = room.players.get(player_id)
		if player != null:
			player.seat = seat


## 返回 null 表示成功，否则返回错误文案。
static func move_to_empty(room, from_seat, to_seat):
	if not in_range(room, from_seat) or not in_range(room, to_seat):
		return "座位不存在"
	if from_seat == to_seat:
		return "已经在目标座位"
	if room.seats[from_seat] == null or room.seats[from_seat] == "":
		return "原座位没有人"
	if room.seats[to_seat] != null and room.seats[to_seat] != "":
		return "目标座位不是空位"
	room.seats[to_seat] = room.seats[from_seat]
	room.seats[from_seat] = null
	sync_player_seats(room)
	return null


static func swap_seats(room, seat_a, seat_b):
	if not in_range(room, seat_a) or not in_range(room, seat_b):
		return "座位不存在"
	if seat_a == seat_b:
		return "不能和自己交换"
	var player_a = room.seats[seat_a]
	var player_b = room.seats[seat_b]
	var a_empty: bool = player_a == null or player_a == ""
	var b_empty: bool = player_b == null or player_b == ""
	if a_empty and b_empty:
		return "两个座位都是空的"
	room.seats[seat_a] = player_b
	room.seats[seat_b] = player_a
	sync_player_seats(room)
	return null


## 返回被移除的玩家（没有玩家对象时返回 { id }），座位为空时返回 null。
static func clear_seat(room, seat: int):
	if not in_range(room, seat):
		return null
	var player_id = room.seats[seat]
	var player = room.players.get(player_id) if (player_id != null and player_id != "") else null
	room.seats[seat] = null
	if player_id != null and player_id != "":
		room.players.erase(player_id)
		room.connections.erase(player_id)
	if player != null:
		return player
	if player_id != null and player_id != "":
		return { "id": player_id }
	return null
