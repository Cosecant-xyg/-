extends RefCounted
## 牌、牌堆、排序与牌面文本。
## 对应网页版 server.js 的 SUITS / rankLabel / createDeck / shuffle / sortCards / cloneCard。

const Util = preload("res://scripts/core/util.gd")

class Card:
	extends RefCounted

	var id := ""
	var rank := 0
	var suit := ""
	var label := ""
	var display := ""
	var isLandlordMarker := false

	func _init(p_id := "", p_rank := 0, p_suit := "", p_label := "", p_display := "", p_marker := false) -> void:
		id = p_id
		rank = p_rank
		suit = p_suit
		label = p_label
		display = p_display
		isLandlordMarker = p_marker

	func to_dict() -> Dictionary:
		return {
			"id": id,
			"rank": rank,
			"suit": suit,
			"label": label,
			"display": display,
			"isLandlordMarker": isLandlordMarker,
		}


const SUITS: Array = [
	{ "key": "S", "symbol": "♠", "order": 0 },
	{ "key": "H", "symbol": "♥", "order": 1 },
	{ "key": "C", "symbol": "♣", "order": 2 },
	{ "key": "D", "symbol": "♦", "order": 3 },
]

const RANK_LABELS: Dictionary = {
	3: "3",
	4: "4",
	5: "5",
	6: "6",
	7: "7",
	8: "8",
	9: "9",
	10: "10",
	11: "J",
	12: "Q",
	13: "K",
	14: "A",
	15: "2",
	16: "小王",
	17: "大王",
}

static var rng := RandomNumberGenerator.new()
static var _rng_seeded := false


static func seed_rng(value: int) -> void:
	_rng_seeded = true
	rng.seed = value


static func random_int(limit: int) -> int:
	if not _rng_seeded:
		_rng_seeded = true
		rng.randomize()
	if limit <= 1:
		return 0
	return rng.randi_range(0, limit - 1)


static func suit_order(suit: String) -> int:
	for item in SUITS:
		if item["key"] == suit:
			return item["order"]
	return 99


static func rank_label(rank: int) -> String:
	return RANK_LABELS.get(rank, str(rank))


static func rank_text(rank: int) -> String:
	return RANK_LABELS.get(rank, str(rank))


static func create_deck(deck_count: int = 1) -> Array:
	var deck: Array = []
	var index := 0
	for deck_index in deck_count:
		for rank in range(3, 16):
			for suit in SUITS:
				index += 1
				deck.append(Card.new(
					"%d-%d-%s-%d" % [deck_index, rank, suit["key"], index],
					rank,
					suit["key"],
					rank_label(rank),
					rank_label(rank) + suit["symbol"]
				))
		index += 1
		deck.append(Card.new("%d-16-SJ-%d" % [deck_index, index], 16, "SJ", "小王", "小王"))
		index += 1
		deck.append(Card.new("%d-17-BJ-%d" % [deck_index, index], 17, "BJ", "大王", "大王"))
	return deck


static func shuffle(cards: Array) -> Array:
	var arr: Array = cards.duplicate()
	for i in range(arr.size() - 1, 0, -1):
		var j := random_int(i + 1)
		var tmp = arr[i]
		arr[i] = arr[j]
		arr[j] = tmp
	return arr


## 原地按点数升序、同点按花色排序；与 JS 一样会改动传入的数组。
## JS 的 Array.prototype.sort 是稳定排序，同点同花色时保留原顺序。
static func sort_cards(cards: Array) -> Array:
	Util.stable_sort(cards, func(a, b) -> int:
		if a.rank != b.rank:
			return a.rank - b.rank
		return suit_order(a.suit) - suit_order(b.suit))
	return cards


static func sort_cards_desc(cards: Array) -> Array:
	var sorted: Array = sort_cards(cards).duplicate()
	sorted.reverse()
	return sorted


static func clone_card(card) -> Card:
	return Card.new(
		card.id,
		card.rank,
		card.suit,
		card.label,
		card.display,
		card.isLandlordMarker
	)


static func clone_cards(cards: Array) -> Array:
	var result: Array = []
	for card in cards:
		result.append(clone_card(card))
	return result


static func card_from_dict(data: Dictionary) -> Card:
	return Card.new(
		data.get("id", ""),
		int(data.get("rank", 0)),
		data.get("suit", ""),
		data.get("label", ""),
		data.get("display", ""),
		bool(data.get("isLandlordMarker", false))
	)


static func cards_from_dicts(items: Array) -> Array:
	var result: Array = []
	for item in items:
		result.append(card_from_dict(item))
	return result


static func cards_to_dicts(cards: Array) -> Array:
	var result: Array = []
	for card in cards:
		result.append(card.to_dict())
	return result


static func format_card(card) -> String:
	return card.display


static func format_cards(cards: Array) -> String:
	var parts: PackedStringArray = []
	for card in cards:
		parts.append(card.display)
	return " ".join(parts)
