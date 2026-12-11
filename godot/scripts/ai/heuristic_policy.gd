extends RefCounted
## 启发式策略对象：对应网页版 ai/policy.js 的 HeuristicPolicy / makePolicy。

const Util = preload("res://scripts/core/util.gd")
const Evaluate = preload("res://scripts/ai/evaluate.gd")
const Policy = preload("res://scripts/ai/policy.gd")
const Pimc = preload("res://scripts/ai/pimc.gd")

var weights: Dictionary = {}
var value_model = null
var value_models: Dictionary = { "landlord": null, "farmer": null }
var endgame_value_models: Dictionary = { "landlord": null, "farmer": null }
var name := "heuristic"
var enable_pimc := true
var rollout_policy = null


func _init(p_weights = {}, p_value_model = null, options: Dictionary = {}) -> void:
	var source: Dictionary = p_weights if p_weights is Dictionary else {}
	if source.has("landlord") and source.has("farmer"):
		weights = {
			"landlord": _merged(source["landlord"]),
			"farmer": _merged(source["farmer"]),
		}
	else:
		weights = {
			"landlord": _merged(source),
			"farmer": _merged(source),
		}
	value_model = p_value_model
	if p_value_model is Dictionary and p_value_model.has("landlord") and p_value_model.has("farmer"):
		value_models = { "landlord": p_value_model["landlord"], "farmer": p_value_model["farmer"] }
	else:
		value_models = { "landlord": p_value_model, "farmer": p_value_model }
	var endgame_model = options.get("endgameValueModel")
	if endgame_model is Dictionary and endgame_model.has("landlord") and endgame_model.has("farmer"):
		endgame_value_models = {
			"landlord": endgame_model["landlord"],
			"farmer": endgame_model["farmer"],
		}
	else:
		endgame_value_models = { "landlord": endgame_model, "farmer": endgame_model }
	enable_pimc = options.get("pimc", true) != false


static func _merged(source) -> Dictionary:
	var merged: Dictionary = Policy.DEFAULT_WEIGHTS.duplicate()
	if source is Dictionary:
		for key in source.keys():
			merged[key] = source[key]
	return merged


static func _has_combo(combo) -> bool:
	return combo != null and combo is Dictionary and not combo.is_empty()


func _build_context(observation: Dictionary) -> Dictionary:
	var role: String = observation["role"]
	return {
		"weights": weights.get(role, weights["landlord"]),
		"counts": Evaluate.counts_from_cards(observation["hand"]),
		"hand": observation["hand"],
		"handLength": observation["hand"].size(),
		"isLead": not _has_combo(observation.get("currentCombo")),
		"isFollow": _has_combo(observation.get("currentCombo")),
		"allowBomb": false,
		"protect": false,
		"observation": observation,
		"valueModel": value_models.get(role),
		"endgameValueModel": endgame_value_models.get(role),
	}


func score_moves(observation: Dictionary, moves: Array = []) -> Array:
	var target: Array = moves if not moves.is_empty() else observation.get("legalMoves", [])
	if target.is_empty():
		return []
	var context := _build_context(observation)
	var result: Array = []
	for move in target:
		result.append({ "move": move, "score": Policy.score_move(move, context) })
	return result


func choose_action(observation: Dictionary, rng: Callable = Callable()) -> Dictionary:
	var legal_moves: Array = observation.get("legalMoves", [])
	if legal_moves.is_empty():
		return { "action": "pass" }
	var random: Callable = rng
	if not random.is_valid():
		random = func() -> float: return randf()

	for move in legal_moves:
		if move["cards"].size() == observation["hand"].size():
			return { "action": "play", "move": move }

	var role: String = observation["role"]
	var role_weights: Dictionary = weights.get(role, weights["landlord"])
	var context := _build_context(observation)
	var has_combo := _has_combo(observation.get("currentCombo"))

	if enable_pimc \
		and observation["hand"].size() <= int(role_weights.get("pimcMaxCards", 0)) \
		and legal_moves.size() > 1 \
		and (not bool(role_weights.get("pimcCriticalOnly", false)) or Policy.critical_endgame(observation)):
		if rollout_policy == null:
			rollout_policy = make_policy(weights, value_model, { "pimc": false })
		if role_weights.has("pimcRolloutTeammatePassMode") and role == "farmer":
			rollout_policy.weights["farmer"]["teammatePassMode"] = role_weights["pimcRolloutTeammatePassMode"]
		var ranked: Array = []
		for move in legal_moves:
			ranked.append({ "move": move, "score": Policy.score_move(move, context) })
		Util.stable_sort(ranked, func(a: Dictionary, b: Dictionary) -> int:
			var diff := float(a["score"]) - float(b["score"])
			if diff == 0.0:
				return 0
			return 1 if diff > 0.0 else -1)
		var candidates: Array = []
		for index in mini(int(role_weights.get("pimcCandidates", 4)), ranked.size()):
			candidates.append(ranked[index]["move"])
		var endgame = Pimc.choose_endgame_action({
			"observation": observation,
			"candidates": candidates,
			"passAllowed": has_combo,
			"rolloutPolicy": rollout_policy,
			"worlds": int(role_weights.get("pimcWorlds", 6)),
			"referenceMove": candidates[0] if not candidates.is_empty() else null,
			"minGain": float(role_weights.get("pimcMinGain", 0)),
		})
		if endgame != null:
			return endgame

	if observation["hand"].size() <= 10 and not has_combo and Policy.has_one_card_opponent(observation):
		return {
			"action": "play",
			"move": Policy.choose_block_lead(observation, legal_moves, context, random),
		}

	if observation["hand"].size() <= 10:
		var owner = null
		var owner_seat = observation.get("lastPlaySeat")
		if has_combo and owner_seat != null:
			owner = observation["players"][int(owner_seat)]
		var can_use_plan: bool = not has_combo or (owner != null and owner["role"] != observation["role"])
		if can_use_plan:
			if not has_combo:
				var plan = Policy.find_finish_plan(observation["hand"], 3)
				if plan != null and plan.size() > 1:
					return { "action": "play", "move": plan[0] }
			else:
				var planned: Array = []
				for move in legal_moves:
					var used: Dictionary = {}
					for card in move["cards"]:
						used[card.id] = true
					var remaining: Array = []
					for card in observation["hand"]:
						if not used.has(card.id):
							remaining.append(card)
					if Policy.find_finish_plan(remaining, 2) != null:
						planned.append(move)
				if not planned.is_empty():
					return { "action": "play", "move": Policy.pick_best(planned, context, random) }

	var move = null
	if not has_combo:
		move = Policy.choose_lead(observation, legal_moves, context, random)
	else:
		move = Policy.choose_follow(observation, legal_moves, context, random)
	if move == null:
		return { "action": "pass" }
	return { "action": "play", "move": move }


static func make_policy(weights = {}, value_model = null, options: Dictionary = {}) -> RefCounted:
	var script: GDScript = load("res://scripts/ai/heuristic_policy.gd")
	return script.new(weights, value_model, options)
