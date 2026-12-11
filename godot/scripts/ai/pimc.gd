extends RefCounted
## 终局 PIMC：按公开信息采样对手手牌，对候选动作做启发式 rollout。
## 对应网页版 ai/pimc.js。

const Cards = preload("res://scripts/core/cards.gd")
const Util = preload("res://scripts/core/util.gd")
const Simulator = preload("res://scripts/ai/simulator.gd")

const MAX_ROLLOUT_TURNS := 400


static func hash_observation(observation: Dictionary) -> int:
	var hand_ids: Array = []
	for card in observation["hand"]:
		hand_ids.append(str(card.id))
	hand_ids.sort()
	var played_ids: Array = []
	for card in observation["playedCards"]:
		played_ids.append(str(card.id))
	var counts: Array = []
	for player in observation["players"]:
		counts.append(int(player["count"]))
	var turn_seat = observation.get("turnSeat")
	var text := "%s|%s|%s|%s" % [
		",".join(hand_ids),
		",".join(played_ids),
		"" if turn_seat == null else str(int(turn_seat)),
		",".join(counts),
	]
	var hash_value := 2166136261
	for index in text.length():
		hash_value = ((hash_value ^ text.unicode_at(index)) * 16777619) & 0xFFFFFFFF
	return hash_value


static func unseen_cards(observation: Dictionary) -> Array:
	var seen: Dictionary = {}
	for card in observation["hand"]:
		seen[card.id] = true
	for card in observation["playedCards"]:
		seen[card.id] = true
	var raw_deck = observation.get("deckCount")
	var deck_count: int = 3
	if raw_deck != null and int(raw_deck) > 0:
		deck_count = int(raw_deck)
	var result: Array = []
	for card in Cards.create_deck(deck_count):
		if not seen.has(card.id):
			result.append(card)
	return result


static func build_world(observation: Dictionary, unseen: Array, seed_value: int):
	var rng := Simulator.make_rng(seed_value)
	var players: Array = observation["players"]
	var seat := int(observation["seat"])
	var others: Array = []
	var total := 0
	for player in players:
		if int(player["seat"]) != seat and not bool(player["finished"]) and int(player["count"]) > 0:
			others.append(player)
			total += int(player["count"])
	if total != unseen.size():
		return null

	# 地主牌组是公开信息：未打出的组牌只能在地主手里，不能采样给农民。
	var visible_groups: Array = []
	if observation.get("landlordCardsVisible", true) != false:
		visible_groups = observation.get("landlordGroupCards", [])
	var known_ids: Dictionary = {}
	for card in visible_groups:
		known_ids[card.id] = true
	var known_source: Array = []
	var other_source: Array = []
	for card in unseen:
		if known_ids.has(card.id):
			known_source.append(card)
		else:
			other_source.append(card)
	var known_pool := Simulator.shuffle(known_source, rng)
	var other_pool := Simulator.shuffle(other_source, rng)
	var landlord_others: Array = []
	var landlord_capacity := 0
	for player in others:
		if player["role"] == "landlord":
			landlord_others.append(player)
			landlord_capacity += int(player["count"])
	if known_pool.size() > landlord_capacity:
		return null

	var hands: Array = []
	for _index in players.size():
		hands.append([])
	hands[seat] = observation["hand"].duplicate()
	var remaining: Dictionary = {}
	for player in others:
		remaining[int(player["seat"])] = int(player["count"])

	# 组牌先在仍存活的地主之间随机分配（具体哪名地主拿哪组不是公开信息）。
	for player in Simulator.shuffle(landlord_others, rng):
		if known_pool.is_empty():
			break
		var player_seat := int(player["seat"])
		var take := mini(int(remaining[player_seat]), known_pool.size())
		hands[player_seat] = known_pool.slice(0, take)
		known_pool = known_pool.slice(take, known_pool.size())
		remaining[player_seat] = int(remaining[player_seat]) - take

	var offset := 0
	for player in others:
		var player_seat := int(player["seat"])
		var need := int(remaining[player_seat])
		if need <= 0:
			continue
		var extra: Array = hands[player_seat].duplicate()
		extra.append_array(other_pool.slice(offset, offset + need))
		hands[player_seat] = extra
		offset += need
	if offset != other_pool.size():
		return null

	var roles: Array = []
	var entitlements: Array = []
	var marker_counts: Array = []
	var finished: Array = []
	for player in players:
		roles.append(player["role"])
		entitlements.append(int(player["entitlement"]))
		marker_counts.append(int(player["markerCount"]))
		finished.append(bool(player["finished"]))

	return {
		"hands": hands,
		"roles": roles,
		"modeId": observation["modeId"],
		"playerCount": int(observation["playerCount"]),
		"deckCount": int(Util.default(observation.get("deckCount"), 3)),
		"farmerHandCount": observation["farmerHandCount"],
		"landlordGroupSize": observation["landlordGroupSize"],
		"landlordGroupCount": observation["landlordGroupCount"],
		"landlordCardsVisible": observation.get("landlordCardsVisible", true) != false,
		"landlordSeats": observation["landlordSeats"].duplicate(),
		"farmerSeats": observation["farmerSeats"].duplicate(),
		"entitlements": entitlements,
		"markerCounts": marker_counts,
		"landlordWinNeed": observation["landlordWinNeed"],
		"farmerWinNeed": observation["farmerWinNeed"],
		"landlordFinishedMarkers": observation["landlordFinishedMarkers"],
		"farmerFinishedCount": observation["farmerFinishedCount"],
		"finished": finished,
		"finishedOrder": observation["finishedOrder"].duplicate(),
		"currentCombo": observation["currentCombo"],
		"currentCards": observation["currentCards"].duplicate(),
		"lastPlaySeat": observation["lastPlaySeat"],
		"turnSeat": observation["turnSeat"],
		"passCount": observation["passCount"],
		"playedCards": observation["playedCards"].duplicate(),
		"history": [],
		"turns": 0,
		"winnerCamp": null,
		"winnerSeat": null,
		"rngSeed": seed_value,
		"rng": rng,
	}


static func clone_world(world: Dictionary) -> Dictionary:
	var copy: Dictionary = world.duplicate()
	var hands: Array = []
	for hand in world["hands"]:
		hands.append(hand.duplicate())
	copy["hands"] = hands
	copy["finished"] = world["finished"].duplicate()
	copy["finishedOrder"] = world["finishedOrder"].duplicate()
	copy["currentCards"] = world["currentCards"].duplicate()
	copy["playedCards"] = world["playedCards"].duplicate()
	copy["history"] = []
	copy["rng"] = Simulator.make_rng(int(world["rngSeed"]))
	return copy


static func rollout(world: Dictionary, policy, my_role: String) -> float:
	while world["winnerCamp"] == null and int(world["turns"]) < MAX_ROLLOUT_TURNS:
		if world["turnSeat"] == null:
			break
		var seat := int(world["turnSeat"])
		var observation := Simulator.observe(world, seat)
		var action: Dictionary = policy.choose_action(observation, world["rng"])
		var applied := false
		if action.get("action") == "pass":
			applied = Simulator.apply_pass(world, seat)
		elif action.get("action") == "play":
			applied = Simulator.apply_move(world, seat, action["move"])
		else:
			break
		if not applied:
			var fallback: Array = observation["legalMoves"]
			if fallback.is_empty():
				break
			Simulator.apply_move(world, seat, fallback[0])
	if world["winnerCamp"] == null:
		return 0.0
	return 1.0 if world["winnerCamp"] == my_role else -1.0


## 评估一组候选动作的平均 rollout 收益（-1~1）。返回 null 表示信息不足/无法采样。
static func evaluate_candidates(options: Dictionary):
	var observation: Dictionary = options["observation"]
	var candidates: Array = options["candidates"]
	if candidates.is_empty():
		return null
	var rollout_policy = options["rolloutPolicy"]
	var worlds := int(Util.default(options.get("worlds"), 6))
	var pass_allowed: bool = options.get("passAllowed", false) == true
	var unseen := unseen_cards(observation)
	var seed_value = options.get("seed")
	var base_seed: int = hash_observation(observation) if seed_value == null else (int(seed_value) & 0xFFFFFFFF)
	var sampled: Array = []
	for index in worlds:
		var world = build_world(observation, unseen, (base_seed + index * 7919) & 0xFFFFFFFF)
		if world == null:
			return null
		sampled.append(world)

	var my_role: String = observation["role"]
	var seat := int(observation["seat"])
	var results: Array = []
	for move in candidates:
		var total := 0.0
		for world in sampled:
			var copy := clone_world(world)
			if not Simulator.apply_move(copy, seat, move):
				total -= 2.0
				continue
			total += rollout(copy, rollout_policy, my_role)
		results.append({ "move": move, "value": total / float(sampled.size()) })

	var pass_value = null
	if pass_allowed:
		var pass_total := 0.0
		for world in sampled:
			var copy := clone_world(world)
			if not Simulator.apply_pass(copy, seat):
				pass_total -= 2.0
				continue
			pass_total += rollout(copy, rollout_policy, my_role)
		pass_value = pass_total / float(sampled.size())

	return { "results": results, "passValue": pass_value }


## 返回 null 表示信息不足/无法采样，交由启发式策略决策。
static func choose_endgame_action(options: Dictionary):
	var evaluated = evaluate_candidates(options)
	if evaluated == null:
		return null

	var reference_move = options.get("referenceMove")
	var min_gain := float(Util.default(options.get("minGain"), 0.0))
	var results: Array = evaluated["results"]
	var best = null
	var best_value := -INF
	var reference_value = null
	for order in results.size():
		var item: Dictionary = results[order]
		var value := float(item["value"]) + (results.size() - order) * 0.001
		if reference_move != null and is_same(item["move"], reference_move):
			reference_value = value
		if value > best_value:
			best_value = value
			best = { "action": "play", "move": item["move"] }

	if evaluated["passValue"] != null and float(evaluated["passValue"]) > best_value:
		best_value = float(evaluated["passValue"])
		best = { "action": "pass" }
	if min_gain > 0.0 and reference_value != null and best_value - float(reference_value) < min_gain:
		return null

	return best
