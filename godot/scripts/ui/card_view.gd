extends Control
## 单张扑克牌：自绘白底 + 点数/花色，可点击切换选中。

signal clicked(card_id: String)

const UiTheme = preload("res://scripts/ui/ui_theme.gd")

const CARD_SIZE := Vector2(48, 72)
const SUIT_SYMBOL := { "S": "♠", "H": "♥", "C": "♣", "D": "♦" }
const SUIT_COLOR := {
	"S": Color("#262a2f"),
	"C": Color("#262a2f"),
	"H": Color("#c0392b"),
	"D": Color("#c0392b"),
	"SJ": Color("#262a2f"),
	"BJ": Color("#c0392b"),
}

var card: Dictionary = {}
var selected := false
var selectable := true
var view_size: Vector2 = CARD_SIZE


func configure(p_card: Dictionary, p_selectable: bool, p_size: Vector2 = CARD_SIZE) -> void:
	card = p_card
	selectable = p_selectable
	view_size = p_size
	tooltip_text = "牌背" if is_hidden() else str(card.get("display", card.get("label", "")))


func is_hidden() -> bool:
	return bool(card.get("hidden", false))


func card_id() -> String:
	return str(card.get("id", ""))


func set_selected(value: bool) -> void:
	if selected == value:
		return
	selected = value
	queue_redraw()


func _ready() -> void:
	custom_minimum_size = view_size
	mouse_filter = Control.MOUSE_FILTER_STOP
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND if selectable else Control.CURSOR_ARROW


func _gui_input(event: InputEvent) -> void:
	if not selectable:
		return
	if event is InputEventMouseButton \
			and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		selected = not selected
		queue_redraw()
		clicked.emit(card_id())


func _draw() -> void:
	var rect := Rect2(Vector2.ZERO, view_size)
	if is_hidden():
		_draw_back(rect)
		return
	var face := UiTheme.panel_style(UiTheme.CARD, UiTheme.CARD_LINE, 6)
	face.content_margin_left = 0.0
	face.content_margin_right = 0.0
	face.content_margin_top = 0.0
	face.content_margin_bottom = 0.0
	draw_style_box(face, rect)
	if selected:
		var glow := UiTheme.panel_style(Color(0, 0, 0, 0), UiTheme.ACCENT, 7, 2)
		draw_style_box(glow, rect.grow(-1.0))
	_draw_face()


func _draw_back(rect: Rect2) -> void:
	var style := UiTheme.panel_style(UiTheme.PANEL_2, UiTheme.ACCENT.darkened(0.2), 6)
	style.content_margin_left = 0.0
	style.content_margin_right = 0.0
	style.content_margin_top = 0.0
	style.content_margin_bottom = 0.0
	draw_style_box(style, rect)
	var font := get_theme_default_font()
	var scale := view_size.y / CARD_SIZE.y
	draw_string(font, Vector2(16, 42) * scale, "?", HORIZONTAL_ALIGNMENT_LEFT, -1, int(22 * scale), UiTheme.MUTED)


func _draw_face() -> void:
	var font := get_theme_default_font()
	var scale := view_size.y / CARD_SIZE.y
	var suit := str(card.get("suit", ""))
	var color: Color = SUIT_COLOR.get(suit, Color("#262a2f"))
	if suit == "SJ" or suit == "BJ":
		var big := "小" if suit == "SJ" else "大"
		draw_string(font, Vector2(9, 40) * scale, big, HORIZONTAL_ALIGNMENT_LEFT, -1, int(24 * scale), color)
		draw_string(font, Vector2(27, 62) * scale, "王", HORIZONTAL_ALIGNMENT_LEFT, -1, int(16 * scale), color)
		if selected:
			draw_string(font, Vector2(30, 16) * scale, "★", HORIZONTAL_ALIGNMENT_LEFT, -1, int(12 * scale), UiTheme.ACCENT)
		return
	var label := str(card.get("label", ""))
	var size := 16 if label.length() > 1 else 20
	draw_string(font, Vector2(6, 22) * scale, label, HORIZONTAL_ALIGNMENT_LEFT, -1, int(size * scale), color)
	draw_string(font, Vector2(11, 54) * scale, str(SUIT_SYMBOL.get(suit, "?")), HORIZONTAL_ALIGNMENT_LEFT, -1, int(26 * scale), color)
	if bool(card.get("isLandlordMarker", false)):
		draw_string(font, Vector2(30, 68) * scale, "地", HORIZONTAL_ALIGNMENT_LEFT, -1, int(12 * scale), UiTheme.ACCENT)
