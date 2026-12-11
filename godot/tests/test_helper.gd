extends RefCounted
## 断言与造牌辅助，供 tests/ 下各模块共用。

const Cards = preload("res://scripts/core/cards.gd")

var failures := 0
var _seq := 0


func ok(cond: bool, msg: String) -> void:
	if cond:
		print("OK: ", msg)
	else:
		failures += 1
		printerr("FAIL: ", msg)


func eq(actual, expected, msg: String) -> void:
	ok(actual == expected, "%s（实际 %s，期望 %s）" % [msg, str(actual), str(expected)])


func near(actual: float, expected: float, msg: String) -> void:
	ok(absf(actual - expected) < 1e-9, "%s（实际 %s，期望 %s）" % [msg, str(actual), str(expected)])


func card(rank: int, suit: String = "S") -> RefCounted:
	_seq += 1
	return Cards.Card.new("t-%d" % _seq, rank, suit, str(rank), str(rank))


func cards(spec: Array) -> Array:
	var result: Array = []
	for item in spec:
		for i in int(item[1]):
			result.append(card(int(item[0])))
	return result


func show(spec: Array) -> String:
	var parts: PackedStringArray = []
	for item in spec:
		parts.append("%dx%d" % [int(item[0]), int(item[1])])
	return "+".join(parts)


func names(list: Array) -> String:
	var parts: PackedStringArray = []
	for combo in list:
		parts.append("%s[%s]" % [str(combo.get("label")), str(combo.get("key"))])
	return " | ".join(parts) if parts.size() > 0 else "null"
