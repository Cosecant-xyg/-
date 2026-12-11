extends Control
## 加入房间界面：昵称、房间码、模式，以及服务器地址。

signal submitted(body: Dictionary, host_local: bool)

const UiTheme = preload("res://scripts/ui/ui_theme.gd")
const Modes = preload("res://scripts/core/modes.gd")

const MODE_OPTIONS: Array = [
	{ "id": "classic3", "text": "3 人 · 1 副牌" },
	{ "id": "five2", "text": "5 人 · 2 副牌" },
	{ "id": "six3", "text": "6 人 · 3 副牌" },
	{ "id": "twelve6", "text": "12 人 · 6 副牌" },
]

var _name_input: LineEdit
var _room_input: LineEdit
var _mode_select: OptionButton
var _test_check: CheckBox
var _debug_check: CheckBox
var _host_input: LineEdit
var _port_input: SpinBox
var _mode_hint: Label
var _status: Label


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var bg := ColorRect.new()
	bg.color = UiTheme.BG
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)

	var scroll := ScrollContainer.new()
	scroll.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	add_child(scroll)

	var center := CenterContainer.new()
	center.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	center.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.add_child(center)

	var panel := UiTheme.make_panel(UiTheme.panel_style(UiTheme.PANEL, UiTheme.LINE, 12))
	panel.custom_minimum_size = Vector2(560, 0)
	center.add_child(panel)

	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 8)
	panel.add_child(box)

	var title := UiTheme.make_label("斗地主 · Godot 联机版", 24, UiTheme.TEXT)
	box.add_child(title)
	box.add_child(UiTheme.make_label(
		"创建时选择人数模式；加入已有房间会自动使用房间模式。", 14, UiTheme.MUTED))

	_name_input = _line_edit("昵称", "例如：小明")
	box.add_child(_field("昵称", _name_input))
	_room_input = _line_edit("房间码", "留空自动创建")
	box.add_child(_field("房间码", _room_input))

	_mode_select = OptionButton.new()
	for option in MODE_OPTIONS:
		_mode_select.add_item(str(option["text"]))
	_mode_select.item_selected.connect(func(_index: int) -> void: _refresh_mode_hint())
	box.add_child(_field("游戏模式（创建时生效）", _mode_select))

	_mode_hint = UiTheme.make_label("", 13, UiTheme.ACCENT_2)
	_mode_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(_mode_hint)

	_test_check = CheckBox.new()
	_test_check.text = "测试模式（6 人 · 3 副 · 2 地主，主机可调参数）"
	_test_check.add_theme_font_size_override("font_size", 14)
	box.add_child(_test_check)

	_debug_check = CheckBox.new()
	_debug_check.text = "调试者模式（可查看其它 AI 手牌）"
	_debug_check.add_theme_font_size_override("font_size", 14)
	box.add_child(_debug_check)

	var server_row := HBoxContainer.new()
	server_row.add_theme_constant_override("separation", 8)
	_host_input = _line_edit("服务器地址", "127.0.0.1")
	_host_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_port_input = SpinBox.new()
	_port_input.min_value = 1
	_port_input.max_value = 65535
	_port_input.value = 27960
	_port_input.custom_minimum_size = Vector2(110, 0)
	server_row.add_child(_host_input)
	server_row.add_child(_port_input)
	box.add_child(_field("服务器地址 / 端口", server_row))

	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 10)
	var join_btn := UiTheme.make_button("创建 / 加入房间", true)
	join_btn.pressed.connect(func() -> void: _submit(false))
	actions.add_child(join_btn)
	var local_btn := UiTheme.make_button("本机开服并加入")
	local_btn.pressed.connect(func() -> void: _submit(true))
	actions.add_child(local_btn)
	box.add_child(actions)

	_status = UiTheme.make_label("首次进入会自动创建房间；把房间码发给朋友即可。", 13, UiTheme.MUTED)
	_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(_status)

	_refresh_mode_hint()


func prefill(name_text: String, room_code: String, host: String, port: int) -> void:
	if _name_input == null:
		return
	if name_text != "":
		_name_input.text = name_text
	if room_code != "":
		_room_input.text = room_code
	if host != "":
		_host_input.text = host
	if port > 0:
		_port_input.value = port


func set_status(text: String, is_error: bool = false) -> void:
	if _status == null:
		return
	_status.text = text
	_status.add_theme_color_override("font_color", UiTheme.DANGER if is_error else UiTheme.MUTED)


func _submit(host_local: bool) -> void:
	var name_text := _name_input.text.strip_edges()
	if name_text == "":
		name_text = "玩家"
	var port := int(_port_input.value)
	var body := {
		"host": _host_input.text.strip_edges() if _host_input.text.strip_edges() != "" else "127.0.0.1",
		"port": port,
		"name": name_text,
		"roomCode": _room_input.text.strip_edges(),
		"mode": str(MODE_OPTIONS[maxi(0, _mode_select.selected)]["id"]),
		"testMode": _test_check.button_pressed,
		"debug": _debug_check.button_pressed,
	}
	submitted.emit(body, host_local)


func _refresh_mode_hint() -> void:
	if _mode_hint == null:
		return
	var mode_id := str(MODE_OPTIONS[maxi(0, _mode_select.selected)]["id"])
	var mode := Modes.get_mode_config(mode_id)
	_mode_hint.text = "%s：%d 人 · %d 副牌 · %d 个地主名额 · 农民 %d 张 · 每组地主牌 %d 张" % [
		str(mode["name"]),
		int(mode["playerCount"]),
		int(mode["deckCount"]),
		int(mode["landlordSlots"]),
		int(mode["farmerHandCount"]),
		int(mode["landlordGroupSize"]),
	]


func _line_edit(title: String, placeholder: String) -> LineEdit:
	var input := LineEdit.new()
	input.placeholder_text = placeholder
	input.tooltip_text = title
	input.add_theme_color_override("font_color", UiTheme.TEXT)
	input.add_theme_stylebox_override("normal", UiTheme.panel_style(UiTheme.BG_2, UiTheme.LINE, 8))
	input.add_theme_stylebox_override("focus", UiTheme.panel_style(UiTheme.BG_2, UiTheme.ACCENT, 8))
	return input


func _field(title: String, control: Control) -> VBoxContainer:
	var wrapper := VBoxContainer.new()
	wrapper.add_theme_constant_override("separation", 4)
	wrapper.add_child(UiTheme.make_label(title, 13, UiTheme.MUTED))
	wrapper.add_child(control)
	return wrapper
