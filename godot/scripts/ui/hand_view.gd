extends Control
## 手牌区：横向排列可点击的牌，选中的牌上浮，牌多时自动重叠。

signal selection_changed(ids: Array)

const CardView = preload("res://scripts/ui/card_view.gd")

var _cards: Array = []
var _views: Array = []
var _selected: Dictionary = {}
var _selectable := true


func set_cards(cards: Array, selectable: bool = true) -> void:
	_selectable = selectable
	var keep: Dictionary = {}
	for card in cards:
		var id := str(card.get("id", ""))
		if _selected.has(id):
			keep[id] = true
	_selected = keep
	_cards = cards
	_rebuild()
	selection_changed.emit(selected_ids())


func clear_selection() -> void:
	_selected.clear()
	for view in _views:
		_sync_view(view)
	_layout()
	selection_changed.emit([])


func set_selection(ids: Array) -> void:
	_selected.clear()
	for id in ids:
		_selected[str(id)] = true
	for view in _views:
		_sync_view(view)
	_layout()
	selection_changed.emit(selected_ids())


func selected_ids() -> Array:
	var ids: Array = []
	for card in _cards:
		var id := str(card.get("id", ""))
		if _selected.has(id):
			ids.append(id)
	return ids


func _rebuild() -> void:
	for view in _views:
		view.queue_free()
	_views.clear()
	for card in _cards:
		var view = CardView.new()
		view.configure(card, _selectable)
		view.clicked.connect(_on_card_clicked)
		add_child(view)
		_views.append(view)
		_sync_view(view)
	_layout()


func _sync_view(view) -> void:
	view.set_selected(_selected.has(view.card_id()))


func _on_card_clicked(_id: String) -> void:
	_selected.clear()
	for view in _views:
		if view.selected:
			_selected[view.card_id()] = true
	_layout()
	selection_changed.emit(selected_ids())


func _notification(what: int) -> void:
	if what == NOTIFICATION_RESIZED:
		_layout()


func _layout() -> void:
	var count: int = _views.size()
	if count == 0:
		return
	var card_w: float = CardView.CARD_SIZE.x
	var card_h: float = CardView.CARD_SIZE.y
	var step := card_w + 6.0
	if count > 1:
		step = clampf((size.x - card_w - 12.0) / float(count - 1), 16.0, card_w + 6.0)
	for index in count:
		var view: CardView = _views[index]
		var lift := 12.0 if view.selected else 0.0
		view.position = Vector2(12.0 + index * step, size.y - card_h - lift)
		view.size = CardView.CARD_SIZE
		view.z_index = index
