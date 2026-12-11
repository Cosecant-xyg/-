extends RefCounted
## 传输层报文编解码：全部走 JSON，字段名与网页版接口保持一致，方便对照。

static func encode(message: Dictionary) -> PackedByteArray:
	return JSON.stringify(message).to_utf8_buffer()


static func decode(packet: PackedByteArray) -> Dictionary:
	if packet.is_empty():
		return {}
	var text := packet.get_string_from_utf8()
	if text == "":
		return {}
	var parsed = JSON.parse_string(text)
	return parsed if parsed is Dictionary else {}
