extends RefCounted
## AI 入口：把房间状态转成观测，再交给策略。对应网页版 ai/agent.js。
## 通用动作模型（universal-*）尚未移植，这里始终走启发式 + 价值模型 + PIMC。

const Room = preload("res://scripts/room/room.gd")
const Util = preload("res://scripts/core/util.gd")
const Movegen = preload("res://scripts/ai/movegen.gd")
const Evaluate = preload("res://scripts/ai/evaluate.gd")
const HeuristicPolicy = preload("res://scripts/ai/heuristic_policy.gd")

static var _policies: Dictionary = {}


static func _load_json(path: String) -> Dictionary:
	if not FileAccess.file_exists(path):
		return {}
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		return {}
	var parsed = JSON.parse_string(file.get_as_text())
	return parsed if parsed is Dictionary else {}


static func _merge(base: Dictionary, overrides) -> Dictionary:
	var result: Dictionary = base.duplicate()
	if overrides is Dictionary:
		for key in overrides.keys():
			result[key] = overrides[key]
	return result


static func load_weights(mode_id = null) -> Dictionary:
	var data := _load_json("res://data/weights.json")
	if data.is_empty():
		return {}
	var base: Dictionary = data.get("weights", data)
	if mode_id == null:
		return base
	var mode_weights: Dictionary = data.get("modeWeights", {})
	if not mode_weights.has(mode_id):
		return base
	var overrides: Dictionary = mode_weights[mode_id]
	return {
		"landlord": _merge(base.get("landlord", {}), overrides.get("landlord", {})),
		"farmer": _merge(base.get("farmer", {}), overrides.get("farmer", {})),
	}


static func load_value_model():
	var data := _load_json("res://data/value-model.json")
	if data.is_empty():
		return null
	return data.get("models", data.get("model", data))


static func load_endgame_value_model(mode_id: String = "six3"):
	var file := "value-endgame.json"
	if mode_id == "six3":
		file = "value-endgame-six.json"
	elif mode_id == "twelve6":
		file = "value-endgame-twelve.json"
	var data := _load_json("res://data/%s" % file)
	if data.is_empty():
		return null
	return data.get("models", null)


static func get_policy(mode_id: String = "six3") -> RefCounted:
	if _policies.has(mode_id):
		return _policies[mode_id]
	var policy = HeuristicPolicy.make_policy(
		load_weights(mode_id),
		load_value_model(),
		{ "endgameValueModel": load_endgame_value_model(mode_id) }
	)
	_policies[mode_id] = policy
	return policy


static func build_observation(room: Room, seat: int) -> Dictionary:
	var hand: Array = room.hands[seat] if seat < room.hands.size() else []
	var roles: Array = []
	var farmer_seats: Array = []
	for index in room.seats.size():
		var is_landlord := room.landlordSeats.has(index)
		roles.append("landlord" if is_landlord else "farmer")
		if not is_landlord:
			farmer_seats.append(index)

	var legal_moves: Array = []
	for move in Movegen.generate_moves(hand):
		if room.can_beat_current(move["combo"]):
			legal_moves.append(move)

	var played_counts: Dictionary = {}
	for card in room.playedCards:
		played_counts[card.rank] = int(played_counts.get(card.rank, 0)) + 1

	var mode: Dictionary = room.mode_of()
	var group_cards: Array = []
	if room.roundMode == null or room.roundMode.get("landlordCardsVisible", true) != false:
		for group in room.landlordGroups:
			group_cards.append_array(group.get("cards", []))

	var players: Array = []
	for index in room.seats.size():
		players.append({
			"seat": index,
			"role": roles[index],
			"count": room.hands[index].size() if index < room.hands.size() else 0,
			"finished": room.finishedSeats.has(index),
			"entitlement": room.landlordEntitlements[index] if index < room.landlordEntitlements.size() else 0,
			"markerCount": room.markerCounts[index] if index < room.markerCounts.size() else 0,
		})

	return {
		"seat": seat,
		"role": roles[seat],
		"modeId": room.modeId if room.modeId != "" else str(mode.get("id", "six3")),
		"playerCount": room.seats.size(),
		"deckCount": int(Util.default(mode.get("deckCount"), 3)),
		"farmerHandCount": int(Util.default(mode.get("farmerHandCount"), 26)),
		"landlordGroupSize": int(Util.default(mode.get("landlordGroupSize"), 3)),
		"landlordGroupCount": room.landlordGroups.size() if not room.landlordGroups.is_empty() \
			else int(Util.default(mode.get("landlordSlots"), 2)),
		"landlordGroupCards": group_cards,
		"landlordCardsVisible": room.roundMode == null \
			or room.roundMode.get("landlordCardsVisible", true) != false,
		"hand": hand.duplicate(),
		"players": players,
		"landlordSeats": room.landlordSeats.duplicate(),
		"farmerSeats": farmer_seats,
		"landlordWinNeed": room.landlordWinNeed,
		"farmerWinNeed": room.farmerWinNeed,
		"landlordFinishedMarkers": room.landlordFinishedMarkers,
		"farmerFinishedCount": room.farmerFinishedCount,
		"currentCombo": room.currentCombo,
		"currentCards": room.currentCards.duplicate(),
		"lastPlaySeat": room.lastPlaySeat,
		"turnSeat": room.turnSeat,
		"passCount": room.passCount,
		"playedCards": room.playedCards.duplicate(),
		"playedCounts": played_counts,
		"finishedOrder": room.finishedOrder.duplicate(),
		"legalMoves": legal_moves,
	}


static func choose_bot_action(room: Room, seat: int):
	var observation := build_observation(room, seat)
	if observation["legalMoves"].is_empty():
		var has_combo: bool = room.currentCombo != null and not room.currentCombo.is_empty()
		return { "action": "pass" } if has_combo else null
	var policy = get_policy(observation["modeId"])
	var action: Dictionary = policy.choose_action(observation, func() -> float: return randf())
	if action.get("action") == "play" and action.get("move") != null:
		return action
	var has_current: bool = room.currentCombo != null and not room.currentCombo.is_empty()
	if not has_current:
		return { "action": "play", "move": observation["legalMoves"][0] }
	return { "action": "pass" }


static func choose_bot_group(room: Room, seat: int):
	var groups: Array = []
	for group in room.landlordGroups:
		if group["claimedBy"] == null:
			groups.append(group)
	if groups.is_empty():
		return null
	# 测试模式关闭“地主牌可见”时，AI 也不能偷看，随机选一组。
	if room.roundMode != null and room.roundMode.get("landlordCardsVisible", true) == false:
		return groups[int(floor(randf() * groups.size()))]
	var best = groups[0]
	var best_moves := INF
	for group in groups:
		var candidate: Array = room.hands[seat].duplicate()
		candidate.append_array(group["cards"])
		var moves: int = Evaluate.hand_features(candidate)["moves"]
		if moves < best_moves:
			best_moves = moves
			best = group
	return best
