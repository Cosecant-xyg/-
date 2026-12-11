extends RefCounted
## 自对弈模拟器：对应网页版 ai/simulator.js。
## 状态用 Dictionary 表示，字段名与 JS 版保持一致，方便 PIMC 直接复用。

const Cards = preload("res://scripts/core/cards.gd")
const Combo = preload("res://scripts/core/combo.gd")
const Modes = preload("res://scripts/core/modes.gd")
const Util = preload("res://scripts/core/util.gd")
const Movegen = preload("res://scripts/ai/movegen.gd")
const Evaluate = preload("res://scripts/ai/evaluate.gd")

const PLAYER_COUNT := 6
const FARMER_HAND := 25
const LANDLORD_GROUP_SIZE := 6
const LANDLORD_GROUP_COUNT := 2


## mulberry32：与 JS 版 makeRng 完全一致（32 位截断）。
class Rng:
	extends RefCounted

	var state: int

	func _init(seed_value: int) -> void:
		state = seed_value & 0xFFFFFFFF
		if state == 0:
			state = 0x9e3779b9

	func next() -> float:
		state = (state + 0x6d2b79f5) & 0xFFFFFFFF
		var t: int = state
		t = _imul(t ^ (t >> 15), t | 1)
		t = (t ^ ((t + _imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
		return float((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0

	static func _imul(a: int, b: int) -> int:
		return ((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF)) & 0xFFFFFFFF


static func make_rng(seed_value: int) -> Callable:
	var generator := Rng.new(seed_value)
	return func() -> float: return generator.next()


static func shuffle(cards: Array, rng: Callable) -> Array:
	var arr: Array = cards.duplicate()
	for i in range(arr.size() - 1, 0, -1):
		var j := int(floor(float(rng.call()) * float(i + 1)))
		var tmp = arr[i]
		arr[i] = arr[j]
		arr[j] = tmp
	return arr


static func next_unfinished(state: Dictionary, from_seat: int):
	var player_count := int(state["playerCount"])
	var hands: Array = state["hands"]
	for offset in range(1, player_count + 1):
		var seat := (from_seat + offset) % player_count
		if hands[seat].size() > 0:
			return seat
	return null


static func active_count(state: Dictionary) -> int:
	var total := 0
	for hand in state["hands"]:
		if hand.size() > 0:
			total += 1
	return total


static func is_teammate(state: Dictionary, first_seat, second_seat) -> bool:
	if first_seat == null or second_seat == null:
		return false
	var roles: Array = state["roles"]
	return roles[int(first_seat)] == roles[int(second_seat)]


static func group_sizes_for(mode: Dictionary) -> Array:
	var sizes = mode.get("landlordGroupSizes")
	if sizes is Array and not sizes.is_empty():
		return sizes.duplicate()
	var result: Array = []
	for _index in int(mode["landlordSlots"]):
		result.append(int(mode["landlordGroupSize"]))
	return result


## 每个地主按自己的手牌，从剩余组里挑让手牌最整齐的组合。
static func choose_groups(
	state: Dictionary,
	groups: Array,
	landlord_seats: Array,
	entitlements: Array,
	visible: bool = true
) -> Dictionary:
	var claimed: Dictionary = {}
	var remaining: Array = []
	for index in groups.size():
		remaining.append(index)
	var hands: Array = state["hands"]
	for seat in landlord_seats:
		var picks := maxi(0, int(entitlements[int(seat)]))
		var chosen: Array = []
		for _pick in picks:
			if remaining.is_empty():
				break
			var best_index := -1
			var best_moves := 999999
			if visible:
				for group_index in remaining:
					var candidate: Array = hands[int(seat)].duplicate()
					candidate.append_array(chosen)
					candidate.append_array(groups[int(group_index)])
					var moves: int = Evaluate.hand_features(candidate)["moves"]
					if moves < best_moves:
						best_moves = moves
						best_index = int(group_index)
			if best_index == -1:
				best_index = int(remaining[0])
			chosen.append_array(groups[best_index])
			remaining.erase(best_index)
		claimed[int(seat)] = chosen
	return claimed


## 通用发牌：从 GAME_MODES 读取人数、副数、地主名额、农民手牌、地主组大小。
static func deal_mode(seed_value: int, mode_id: String = "six3") -> Dictionary:
	var mode: Dictionary = Modes.get_mode_config(mode_id)
	var player_count := int(mode["playerCount"])
	var farmer_hand_count := int(mode["farmerHandCount"])
	var group_sizes := group_sizes_for(mode)
	var group_count := group_sizes.size()
	var marker_count := int(mode["landlordSlots"])
	var rng := make_rng(seed_value)

	var deck := shuffle(Cards.create_deck(int(mode["deckCount"])), rng)
	var landlord_card_count := 0
	for size in group_sizes:
		landlord_card_count += int(size)
	var landlord_cards: Array = deck.slice(0, landlord_card_count)
	var rest: Array = deck.slice(landlord_card_count, deck.size())
	var groups: Array = []
	var group_offset := 0
	for size in group_sizes:
		groups.append(Cards.sort_cards(landlord_cards.slice(group_offset, group_offset + int(size))))
		group_offset += int(size)

	# 标记牌从剩余牌中随机落点；落点则决定它属于哪名玩家的手牌。
	var marker_positions: Dictionary = {}
	while marker_positions.size() < marker_count:
		marker_positions[int(floor(float(rng.call()) * float(rest.size())))] = true
	var marker_counts: Array = []
	for _seat in player_count:
		marker_counts.append(0)
	for position in marker_positions.keys():
		marker_counts[int(position) / farmer_hand_count] += 1

	var hands: Array = []
	for seat in player_count:
		hands.append(Cards.sort_cards(rest.slice(seat * farmer_hand_count, (seat + 1) * farmer_hand_count)))
	var landlord_seats: Array = []
	for seat in player_count:
		if int(marker_counts[seat]) > 0:
			landlord_seats.append(seat)
	var entitlements: Array = marker_counts.duplicate()
	var claimed := choose_groups(
		{ "hands": hands },
		groups,
		landlord_seats,
		entitlements,
		mode.get("landlordCardsVisible", true) != false
	)
	for seat in landlord_seats:
		var merged: Array = hands[int(seat)].duplicate()
		merged.append_array(claimed.get(int(seat), []))
		hands[int(seat)] = Cards.sort_cards(merged)

	var roles: Array = []
	for seat in player_count:
		roles.append("landlord" if landlord_seats.has(seat) else "farmer")
	var farmer_seats: Array = []
	for seat in player_count:
		if roles[seat] == "farmer":
			farmer_seats.append(seat)
	var farmer_count := player_count - landlord_seats.size()
	var landlord_marker_total := 0
	for seat in landlord_seats:
		landlord_marker_total += int(entitlements[int(seat)])
	var landlord_win_need = mode.get("landlordWinNeed")
	if not Util.is_number(landlord_win_need):
		landlord_win_need = int(ceil(float(landlord_marker_total) / 2.0))
	var farmer_win_need = mode.get("farmerWinNeed")
	if not Util.is_number(farmer_win_need):
		farmer_win_need = int(ceil(float(farmer_count) / 2.0))

	# 首家：地主到下一地主之间农民数最多者；并列随机。
	var gaps: Array = []
	var max_gap := 0
	for from_seat in landlord_seats:
		var farmers_passed := 0
		for offset in range(1, player_count + 1):
			var seat: int = (int(from_seat) + offset) % player_count
			if roles[seat] == "landlord":
				break
			farmers_passed += 1
		gaps.append({ "seat": int(from_seat), "farmersPassed": farmers_passed })
		max_gap = maxi(max_gap, farmers_passed)
	var candidates: Array = []
	for item in gaps:
		if int(item["farmersPassed"]) == max_gap:
			candidates.append(int(item["seat"]))
	var first_seat: int = candidates[int(floor(float(rng.call()) * float(candidates.size())))]

	var initial_hand_sizes: Array = []
	for hand in hands:
		initial_hand_sizes.append(hand.size())
	var cards_played: Array = []
	var finished: Array = []
	for _seat in player_count:
		cards_played.append(0)
		finished.append(false)

	return {
		"seed": seed_value,
		"rng": rng,
		"modeId": str(mode["id"]),
		"playerCount": player_count,
		"deckCount": int(mode["deckCount"]),
		"farmerHandCount": farmer_hand_count,
		"landlordGroupSize": int(group_sizes[0]),
		"landlordGroupSizes": group_sizes,
		"landlordGroupCount": group_count,
		"landlordCardsVisible": mode.get("landlordCardsVisible", true) != false,
		"hands": hands,
		"initialHandSizes": initial_hand_sizes,
		"roles": roles,
		"landlordSeats": landlord_seats,
		"farmerSeats": farmer_seats,
		"entitlements": entitlements,
		"markerCounts": marker_counts,
		"landlordGroups": groups,
		"landlordMarkerTotal": landlord_marker_total,
		"landlordWinNeed": int(landlord_win_need),
		"farmerWinNeed": int(farmer_win_need),
		"landlordFinishedMarkers": 0,
		"farmerFinishedCount": 0,
		"finished": finished,
		"finishedOrder": [],
		"currentCombo": null,
		"currentCards": [],
		"lastPlaySeat": null,
		"turnSeat": first_seat,
		"passCount": 0,
		"playedCards": [],
		"cardsPlayed": cards_played,
		"history": [],
		"turns": 0,
		"winnerCamp": null,
		"winnerSeat": null,
	}


static func deal_standard(seed_value: int, mode_id: String = "six3") -> Dictionary:
	return deal_mode(seed_value, mode_id)


static func observe(state: Dictionary, seat: int) -> Dictionary:
	var played_counts: Dictionary = {}
	for card in state["playedCards"]:
		played_counts[card.rank] = int(played_counts.get(card.rank, 0)) + 1
	var players: Array = []
	var hands: Array = state["hands"]
	var roles: Array = state["roles"]
	for index in hands.size():
		players.append({
			"seat": index,
			"role": roles[index],
			"count": hands[index].size(),
			"finished": bool(state["finished"][index]),
			"entitlement": int(state["entitlements"][index]),
			"markerCount": int(state["markerCounts"][index]),
		})
	var group_cards: Array = []
	if state.get("landlordCardsVisible", true) != false:
		for group in state.get("landlordGroups", []):
			if group is Array:
				group_cards.append_array(group)
			else:
				group_cards.append_array(group.get("cards", []))
	return {
		"seat": seat,
		"role": roles[seat],
		"modeId": state["modeId"],
		"playerCount": int(state["playerCount"]),
		"deckCount": int(Util.default(state.get("deckCount"), 3)),
		"farmerHandCount": state["farmerHandCount"],
		"landlordGroupSize": state["landlordGroupSize"],
		"landlordGroupCount": state["landlordGroupCount"],
		"landlordGroupCards": group_cards,
		"landlordCardsVisible": state.get("landlordCardsVisible", true) != false,
		"hand": hands[seat].duplicate(),
		"players": players,
		"landlordSeats": state["landlordSeats"].duplicate(),
		"farmerSeats": state["farmerSeats"].duplicate(),
		"landlordWinNeed": state["landlordWinNeed"],
		"farmerWinNeed": state["farmerWinNeed"],
		"landlordFinishedMarkers": state["landlordFinishedMarkers"],
		"farmerFinishedCount": state["farmerFinishedCount"],
		"currentCombo": state["currentCombo"],
		"currentCards": state["currentCards"].duplicate(),
		"lastPlaySeat": state["lastPlaySeat"],
		"turnSeat": state["turnSeat"],
		"passCount": state["passCount"],
		"playedCards": state["playedCards"].duplicate(),
		"playedCounts": played_counts,
		"finishedOrder": state["finishedOrder"].duplicate(),
		"legalMoves": legal_moves(state, seat),
	}


static func legal_moves(state: Dictionary, seat: int) -> Array:
	if state["winnerCamp"] != null or state["hands"][seat].is_empty():
		return []
	var moves := Movegen.generate_moves(state["hands"][seat])
	var current = state["currentCombo"]
	if current == null or (current is Dictionary and current.is_empty()):
		return moves
	var result: Array = []
	for move in moves:
		if Combo.can_beat(move["combo"], current):
			result.append(move)
	return result


static func finish_player(state: Dictionary, seat: int) -> void:
	state["finished"][seat] = true
	state["finishedOrder"].append(seat)

	if state["roles"][seat] == "landlord":
		state["landlordFinishedMarkers"] = int(state["landlordFinishedMarkers"]) + int(state["entitlements"][seat])
	else:
		state["farmerFinishedCount"] = int(state["farmerFinishedCount"]) + 1

	var landlord_won: bool = int(state["landlordFinishedMarkers"]) >= int(state["landlordWinNeed"])
	var farmer_won: bool = int(state["farmerFinishedCount"]) >= int(state["farmerWinNeed"])
	state["currentCombo"] = null
	state["currentCards"] = []
	state["lastPlaySeat"] = null
	if landlord_won or farmer_won:
		state["winnerCamp"] = "landlord" if landlord_won else "farmer"
		state["winnerSeat"] = seat
		state["turnSeat"] = null
		return

	state["passCount"] = 0
	state["turnSeat"] = next_unfinished(state, seat)


static func apply_move(state: Dictionary, seat: int, move: Dictionary) -> bool:
	if state["winnerCamp"] != null:
		return false
	if state["turnSeat"] == null or int(state["turnSeat"]) != seat:
		return false
	var chosen: Dictionary = {}
	for card in move["cards"]:
		chosen[card.id] = true
	var before: int = state["hands"][seat].size()
	var remaining: Array = []
	for card in state["hands"][seat]:
		if not chosen.has(card.id):
			remaining.append(card)
	state["hands"][seat] = remaining
	if remaining.size() == before:
		return false

	state["currentCombo"] = move["combo"]
	state["currentCards"] = move["cards"].duplicate()
	state["lastPlaySeat"] = seat
	state["passCount"] = 0
	state["playedCards"].append_array(move["cards"])
	if not state.has("cardsPlayed") or state["cardsPlayed"] == null:
		var counts: Array = []
		for _index in int(state["playerCount"]):
			counts.append(0)
		state["cardsPlayed"] = counts
	state["cardsPlayed"][seat] = int(state["cardsPlayed"][seat]) + move["cards"].size()
	state["history"].append({ "seat": seat, "type": "play", "combo": move["combo"], "cards": move["cards"] })
	state["turns"] = int(state["turns"]) + 1

	if state["hands"][seat].is_empty():
		finish_player(state, seat)
	else:
		state["turnSeat"] = next_unfinished(state, seat)
	return true


static func apply_pass(state: Dictionary, seat: int) -> bool:
	if state["winnerCamp"] != null or state["turnSeat"] == null or int(state["turnSeat"]) != seat:
		return false
	var current = state["currentCombo"]
	if current == null or (current is Dictionary and current.is_empty()):
		return false
	state["passCount"] = int(state["passCount"]) + 1
	state["history"].append({ "seat": seat, "type": "pass" })
	state["turns"] = int(state["turns"]) + 1
	var required := maxi(1, active_count(state) - 1)
	if int(state["passCount"]) >= required:
		state["currentCombo"] = null
		state["currentCards"] = []
		state["turnSeat"] = state["lastPlaySeat"]
		state["lastPlaySeat"] = null
		state["passCount"] = 0
	else:
		state["turnSeat"] = next_unfinished(state, seat)
	return true


## policy_for(state, seat) 返回一个带 choose_action(observation, rng) 的策略对象。
static func play_game(options: Dictionary = {}) -> Dictionary:
	var seed_value: int = int(Util.default(options.get("seed"), 0))
	var mode_id: String = str(Util.default(options.get("modeId"), "six3"))
	var policy_for = options.get("policyFor")
	var max_turns: int = int(Util.default(options.get("maxTurns"), 4000))
	var on_decision = options.get("onDecision")
	var state := deal_mode(seed_value, mode_id)
	var policies: Array = []
	for seat in int(state["playerCount"]):
		policies.append(policy_for.call(state, seat) if policy_for != null else null)

	while state["winnerCamp"] == null and int(state["turns"]) < max_turns:
		if state["turnSeat"] == null:
			break
		var seat := int(state["turnSeat"])
		var policy = policies[seat]
		if policy == null:
			push_error("seat %d has no policy" % seat)
			break
		var observation := observe(state, seat)
		var action: Dictionary = policy.choose_action(observation, state["rng"])
		if on_decision != null:
			on_decision.call({ "state": state, "seat": seat, "observation": observation, "action": action })
		var applied := false
		if action == null or action.get("action") == "pass":
			applied = apply_pass(state, seat)
		elif action.get("action") == "play":
			applied = apply_move(state, seat, action["move"])
		else:
			push_error("unknown action %s" % str(action.get("action")))
			break
		if not applied:
			# 领出时不能 pass、动作被拒时保底打第一手合法牌。
			var fallback: Array = legal_moves(state, seat)
			if fallback.is_empty():
				break
			apply_move(state, seat, fallback[0])

	return {
		"winnerCamp": state["winnerCamp"],
		"winnerSeat": state["winnerSeat"],
		"turns": state["turns"],
		"modeId": state["modeId"],
		"state": state,
	}
