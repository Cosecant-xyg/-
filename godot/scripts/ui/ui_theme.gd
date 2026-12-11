extends RefCounted
## 统一配色与控件样式，取自网页版 style.css 的配色变量。

const BG := Color("#183524")
const BG_2 := Color("#1f4030")
const PANEL := Color("#254b39")
const PANEL_2 := Color("#2c5742")
const LINE := Color(1, 1, 1, 0.1)
const TEXT := Color("#f6efe2")
const MUTED := Color("#c8d0c2")
const ACCENT := Color("#efc35f")
const ACCENT_2 := Color("#89d1a7")
const DANGER := Color("#ef6a6a")
const CARD := Color("#f9f6ef")
const CARD_LINE := Color("#d9cfbf")


static func make_theme() -> Theme:
	var theme := Theme.new()
	var font := SystemFont.new()
	font.font_names = PackedStringArray([
		"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC",
		"Noto Sans CJK SC", "Source Han Sans SC", "sans-serif",
	])
	theme.default_font = font
	theme.default_font_size = 16
	return theme


static func panel_style(
	bg: Color = PANEL,
	border: Color = LINE,
	radius: int = 8,
	border_width: int = 1
) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = bg
	style.border_color = border
	style.set_border_width_all(border_width)
	style.set_corner_radius_all(radius)
	style.content_margin_left = 10.0
	style.content_margin_right = 10.0
	style.content_margin_top = 8.0
	style.content_margin_bottom = 8.0
	return style


static func make_label(text: String, size: int = 16, color: Color = TEXT) -> Label:
	var node := Label.new()
	node.text = text
	node.add_theme_font_size_override("font_size", size)
	node.add_theme_color_override("font_color", color)
	return node


static func make_button(text: String, primary: bool = false) -> Button:
	var node := Button.new()
	node.text = text
	node.add_theme_font_size_override("font_size", 15)
	if primary:
		node.add_theme_stylebox_override("normal", panel_style(ACCENT, ACCENT.darkened(0.35), 8))
		node.add_theme_stylebox_override("hover", panel_style(ACCENT.lightened(0.12), ACCENT, 8))
		node.add_theme_stylebox_override("pressed", panel_style(ACCENT.darkened(0.1), ACCENT, 8))
		node.add_theme_stylebox_override("disabled", panel_style(PANEL_2, LINE, 8))
		node.add_theme_color_override("font_color", Color("#2a2110"))
		node.add_theme_color_override("font_hover_color", Color("#2a2110"))
		node.add_theme_color_override("font_pressed_color", Color("#2a2110"))
		node.add_theme_color_override("font_disabled_color", Color("#6c6350"))
	else:
		node.add_theme_stylebox_override("normal", panel_style(PANEL_2, LINE, 8))
		node.add_theme_stylebox_override("hover", panel_style(PANEL_2.lightened(0.08), ACCENT, 8))
		node.add_theme_stylebox_override("pressed", panel_style(PANEL, ACCENT, 8))
		node.add_theme_stylebox_override("disabled", panel_style(PANEL_2.darkened(0.15), LINE, 8))
		node.add_theme_color_override("font_color", TEXT)
		node.add_theme_color_override("font_disabled_color", MUTED.darkened(0.35))
	return node


static func make_panel(style: StyleBoxFlat = null) -> PanelContainer:
	var node := PanelContainer.new()
	node.add_theme_stylebox_override("panel", style if style != null else panel_style())
	return node
