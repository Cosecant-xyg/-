extends RefCounted
## 价值模型：特征提取与推理。对应网页版 ai/value.js 的运行时部分（不含训练）。
## 特征顺序必须与 data/value-*.json 里的 featureNames 完全一致。

const Evaluate = preload("res://scripts/ai/evaluate.gd")
const Util = preload("res://scripts/core/util.gd")

const FEATURE_NAMES: Array = [
	"afterCount",
	"afterMoves",
	"afterBombs",
	"afterHigh",
	"afterSingles",
	"afterPairs",
	"afterTriples",
	"isLandlord",
	"isLead",
	"ownerTeammate",
	"currentComboCards",
	"currentComboRank",
	"cardsShed",
	"bombUsed",
	"breakBomb",
	"opponentMin",
	"teammateMin",
	"landlordProgress",
	"farmerProgress",
	"passCount",
	"beforeCount",
	"unknownHigher",
	"unknownJokers",
	"unknownTwos",
	"unknownBombPotential",
	"isControl",
	"unknownTotal",
	"lateGame",
	"nearFinish",
	"quickFinish",
	"keepsBomb",
	"bombStrengthUsed",
	"controlsOwn",
	"straightPotential",
	"opponentsAtOne",
	"opponentsAtTwo",
	"teammatesAtOne",
	"ownerCount",
	"nextIsOpponent",
	"shrinkRatio",
	"unknownHigherRatio",
	"moveIsStraight",
	"moveIsPlane",
	"moveIsKingBomb",
	"afterHasBomb",
	"handHighRatio",
]


static func count_bombs(counts: Array) -> int:
	var total := 0
	for rank in range(3, 16):
		if int(counts[rank]) >= 4:
			total += 1
	if int(counts[16]) + int(counts[17]) >= 2:
		total += 1
	return total


static func min_count(players: Array) -> int:
	if players.is_empty():
		return 25
	var best := 999
	for player in players:
		best = mini(best, int(player["count"]))
	return best


static func _has_combo(combo) -> bool:
	return combo != null and combo is Dictionary and not combo.is_empty()


static func extract_features_fast(
	observation: Dictionary,
	after_hand: Array,
	move: Dictionary,
	after_moves: int,
	after_counts = null,
	before_counts = null
) -> Array:
	var after: Array = after_counts if after_counts != null else Evaluate.counts_from_cards(after_hand)
	var before: Array = before_counts if before_counts != null \
		else Evaluate.counts_from_cards(observation["hand"])
	var break_bomb := maxi(0, count_bombs(before) - count_bombs(after))

	var players: Array = observation["players"]
	var role: String = observation["role"]
	var seat := int(observation["seat"])
	var last_seat = observation.get("lastPlaySeat")
	var owner = null
	if last_seat != null:
		owner = players[int(last_seat)]

	var opponents: Array = []
	var teammates: Array = []
	for player in players:
		var alive: bool = not bool(player["finished"]) and int(player["count"]) > 0
		if player["role"] != role and alive:
			opponents.append(player)
		if int(player["seat"]) != seat and player["role"] == role and alive:
			teammates.append(player)

	var combo = observation.get("currentCombo")
	var has_combo := _has_combo(combo)
	var singles := 0
	var pairs := 0
	var triples := 0
	var high := int(after[15]) + int(after[16]) + int(after[17])
	for rank in range(3, 16):
		var count := int(after[rank])
		if count == 1:
			singles += 1
		elif count == 2:
			pairs += 1
		elif count == 3:
			triples += 1

	# 记牌器/未知牌：只由“自己的手牌 + 已公开打出的牌”推导，不读取其它玩家手牌。
	var raw_deck = observation.get("deckCount")
	var deck_count: int = 3
	if raw_deck != null and int(raw_deck) > 0:
		deck_count = int(raw_deck)
	var played_counts: Dictionary = observation.get("playedCounts", {})
	var unknown: Array = []
	unknown.resize(18)
	unknown.fill(0)
	var unknown_total := 0
	for rank in range(3, 18):
		var total: int = deck_count if rank >= 16 else deck_count * 4
		unknown[rank] = maxi(0, total - int(before[rank]) - int(played_counts.get(rank, 0)))
		unknown_total += int(unknown[rank])

	var move_combo: Dictionary = move["combo"]
	var main_rank: int = int(move_combo.get("b", 0)) if move_combo.get("type") == "plane" \
		else int(Util.default(move_combo.get("mainRank"), 0))
	var unknown_higher := 0
	for rank in range(main_rank + 1, 18):
		unknown_higher += int(unknown[rank])
	var unknown_bomb_potential := 0
	for rank in range(3, 16):
		if int(unknown[rank]) >= 4:
			unknown_bomb_potential += 1
	if int(unknown[16]) + int(unknown[17]) >= 2:
		unknown_bomb_potential += 1
	var is_control := 1 if unknown_higher == 0 else 0

	var after_bombs := count_bombs(after)
	var before_bombs := count_bombs(before)
	var suffix: Array = []
	suffix.resize(19)
	suffix.fill(0)
	for rank in range(17, 2, -1):
		suffix[rank] = int(suffix[rank + 1]) + int(unknown[rank])
	var controls_own := 0
	for rank in range(3, 18):
		if int(before[rank]) > 0 and int(suffix[rank + 1]) == 0:
			controls_own += 1
	var straight_potential := 0
	var run_length := 0
	for rank in range(3, 15):
		if int(before[rank]) > 0:
			run_length += 1
		else:
			if run_length >= 5:
				straight_potential += 1
			run_length = 0
	if run_length >= 5:
		straight_potential += 1

	var bomb_used: bool = move_combo.get("type") == "bomb"
	var bomb_strength_used := 0
	if bomb_used:
		if move_combo.get("bombKind") == "king":
			bomb_strength_used = 2 * int(Util.default(move_combo.get("m"), 2)) + 1
		else:
			bomb_strength_used = int(Util.default(move_combo.get("n"), 4))

	var seat_count := int(Util.default(observation.get("playerCount"), 6))
	var next_seat = null
	for offset in range(1, seat_count + 1):
		var candidate := (seat + offset) % seat_count
		if candidate < players.size():
			var player: Dictionary = players[candidate]
			if not bool(player["finished"]) and int(player["count"]) > 0:
				next_seat = candidate
				break
	var next_is_opponent := 0
	if next_seat != null and players[int(next_seat)]["role"] != role:
		next_is_opponent = 1

	var opponent_counts: Array = []
	for player in opponents:
		opponent_counts.append(int(player["count"]))
	var teammates_at_one := 0
	for player in teammates:
		if int(player["count"]) == 1:
			teammates_at_one += 1

	var hand: Array = observation["hand"]
	var after_count := after_hand.size()
	var features: Array = []
	features.append(after_count / 37.0)
	features.append(after_moves / 12.0)
	features.append(after_bombs / 3.0)
	features.append(high / 6.0)
	features.append(singles / 6.0)
	features.append(pairs / 5.0)
	features.append(triples / 4.0)
	features.append(1.0 if role == "landlord" else 0.0)
	features.append(0.0 if has_combo else 1.0)
	features.append(1.0 if owner != null and owner["role"] == role else 0.0)
	features.append(float(int(combo.get("cardCount", 0))) / 10.0 if has_combo else 0.0)
	features.append(float(int(Util.default(combo.get("mainRank"), 0))) / 17.0 if has_combo else 0.0)
	features.append(move["cards"].size() / 8.0)
	features.append(1.0 if bomb_used else 0.0)
	features.append(break_bomb / 2.0)
	features.append(min_count(opponents) / 25.0)
	features.append(min_count(teammates) / 25.0)
	features.append(float(observation["landlordFinishedMarkers"]) / float(maxi(1, int(observation["landlordWinNeed"]))))
	features.append(float(observation["farmerFinishedCount"]) / float(maxi(1, int(observation["farmerWinNeed"]))))
	features.append(float(observation["passCount"]) / 5.0)
	features.append(hand.size() / 37.0)
	features.append(unknown_higher / 24.0)
	features.append((int(unknown[16]) + int(unknown[17])) / 6.0)
	features.append(int(unknown[15]) / 6.0)
	features.append(unknown_bomb_potential / 6.0)
	features.append(float(is_control))
	features.append(unknown_total / 150.0)
	features.append(1.0 if after_count <= 5 else 0.0)
	features.append(1.0 if after_moves <= 1 else 0.0)
	features.append(1.0 if after_moves <= 2 else 0.0)
	features.append(1.0 if before_bombs > 0 and after_bombs > 0 else 0.0)
	features.append(bomb_strength_used / 6.0)
	features.append(controls_own / 8.0)
	features.append(straight_potential / 3.0)
	features.append(opponent_counts.filter(func(count: int) -> bool: return count == 1).size() / 3.0)
	features.append(opponent_counts.filter(func(count: int) -> bool: return count <= 2).size() / 3.0)
	features.append(teammates_at_one / 3.0)
	features.append((int(owner["count"]) if owner != null else 0) / 25.0)
	features.append(float(next_is_opponent))
	features.append(after_count / float(maxi(1, hand.size())))
	features.append(unknown_higher / float(maxi(1, unknown_total)))
	features.append(1.0 if move_combo.get("type") == "straight" else 0.0)
	features.append(1.0 if move_combo.get("type") == "plane" else 0.0)
	features.append(1.0 if move_combo.get("type") == "bomb" and move_combo.get("bombKind") == "king" else 0.0)
	features.append(1.0 if after_bombs > 0 else 0.0)
	features.append(high / float(maxi(1, after_count)))
	return features


static func extract_features(observation: Dictionary, after_hand: Array, move: Dictionary) -> Array:
	var after_moves: int = Evaluate.hand_features(after_hand)["moves"]
	return extract_features_fast(observation, after_hand, move, after_moves)


static func sigmoid(value: float) -> float:
	if value >= 0.0:
		var exp_value := exp(-value)
		return 1.0 / (1.0 + exp_value)
	var positive := exp(value)
	return positive / (1.0 + positive)


static func predict(model: Dictionary, features: Array) -> float:
	var value := float(Util.default(model.get("bias"), 0.0))
	var weights: Array = model.get("weights", [])
	for index in features.size():
		if index < weights.size():
			value += float(weights[index]) * float(features[index])
	return sigmoid(value)
