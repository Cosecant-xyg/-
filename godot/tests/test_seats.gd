extends RefCounted
## 座位操作测试，移植自网页版 test/seats.test.js。

const Seats = preload("res://scripts/core/seats.gd")


class FakeRoom:
	extends RefCounted

	var seats: Array = ["a", "b", null, null]
	var players: Dictionary = {
		"a": { "id": "a", "name": "A", "seat": 0 },
		"b": { "id": "b", "name": "B", "seat": 1 },
	}
	var connections: Dictionary = {}


static func title() -> String:
	return "座位操作"


static func run(t) -> bool:
	var room := FakeRoom.new()
	t.eq(Seats.find_empty_seat(room), 2, "第一个空位是 2 号")
	t.eq(Seats.move_to_empty(room, 1, 2), null, "1 号移到 2 号成功")
	t.eq(room.seats, ["a", null, "b", null], "座位数组")
	t.eq(room.players["b"]["seat"], 2, "b 的座位同步为 2")
	t.eq(Seats.move_to_empty(room, 0, 2), "目标座位不是空位", "目标有人时失败")
	t.eq(Seats.swap_seats(room, 0, 2), null, "0 号与 2 号交换成功")
	t.eq(room.seats, ["b", null, "a", null], "交换后座位数组")
	t.eq(room.players["a"]["seat"], 2, "a 的座位同步为 2")
	t.eq(room.players["b"]["seat"], 0, "b 的座位同步为 0")
	var removed = Seats.clear_seat(room, 2)
	t.eq(removed["id"], "a", "移除的是 a")
	t.eq(room.seats[2], null, "2 号已清空")
	t.eq(room.players.has("a"), false, "玩家表里没有 a")
	return true
