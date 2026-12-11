extends RefCounted
## 启发式策略：对应网页版 ai/policy.js。

const Combo = preload("res://scripts/core/combo.gd")
const Util = preload("res://scripts/core/util.gd")
const Movegen = preload("res://scripts/ai/movegen.gd")
const Evaluate = preload("res://scripts/ai/evaluate.gd")
const Value = preload("res://scripts/ai/value.gd")

const DEFAULT_WEIGHTS: Dictionary = {
	"afterMoves": 12,
	"cardsShed": 0.45,
	"mainRank": 0.10,
	"bomb": 24,
	"highUsed": 1.5,
	"breakBomb": 8,
	"finish": 1000,
	"teammatePass": 0,
	"teammatePassMode": 0, # 0=队友出牌一律过；1=队友比自己牌少才过；2=不因队友而过
	"threatThreshold": 2, # 对手剩多少张时进入“必须压/可炸”状态
	"bombOwnerThreshold": 2, # 出牌者剩多少张时允许用炸
	"bombOpponentThreshold": 2, # 任意对手剩多少张时允许用炸
	"pimcMaxCards": 0, # 手牌 <=N 时启用终局 PIMC；0=关闭
	"pimcWorlds": 6, # 每个动作采样的对手手牌世界数
	"pimcCandidates": 4, # PIMC 评估的候选动作数
	"pimcMinGain": 0, # PIMC 结果必须超过启发式参考值的最小收益；0=不设门槛
	"pimcCriticalOnly": false, # 仅在临近胜负/对手<=2 张时启用 PIMC
	"valueWeight": 0, # 价值模型权重；0 表示不用价值模型
	"endgameValueWeight": 0, # 仅残局使用的价值模型权重
	"endgameValueMaxCards": 8, # 残局价值模型启用上限
	"control": 0, # 记牌器：无更大未知牌时的控制牌加分
	"blockControl": 1, # 对手剩 1~2 张时，优先用记牌器判断“无更大未知牌”的控制牌封锁
}


static func next_active_seat(observation: Dictionary, seat: int):
	var players: Array = observation["players"]
	for offset in range(1, players.size() + 1):
		var next := (seat + offset) % players.size()
		if not bool(players[next]["finished"]) and int(players[next]["count"]) > 0:
			return next
	return null


static func count_bombs(counts: Array) -> int:
	return Value.count_bombs(counts)


static func bomb_strength(combo) -> float:
	if combo == null or not (combo is Dictionary) or combo.is_empty():
		return 0.0
	if combo.get("type") != "bomb":
		return 0.0
	if combo.get("bombKind") == "king":
		var m := int(Util.default(combo.get("m"), Util.default(combo.get("cardCount"), 2)))
		var big := int(Util.default(combo.get("bigCount"), 0))
		return 2 * m + (1.5 if big >= int(ceil(m / 2.0)) else 0.5)
	return float(Util.default(combo.get("n"), Util.default(combo.get("cardCount"), 4)))


static func bomb_break_count(counts: Array, move: Dictionary) -> int:
	var after := Evaluate.subtract_cards(counts, move["cards"])
	return maxi(0, count_bombs(counts) - count_bombs(after))


static func has_one_card_opponent(observation: Dictionary) -> bool:
	for player in observation["players"]:
		if player["role"] != observation["role"] and not bool(player["finished"]) and int(player["count"]) == 1:
			return true
	return false


static func critical_endgame(observation: Dictionary) -> bool:
	var opponent_min := 99
	for player in observation["players"]:
		if player["role"] != observation["role"] and not bool(player["finished"]) and int(player["count"]) > 0:
			opponent_min = mini(opponent_min, int(player["count"]))
	if opponent_min <= 2:
		return true
	if observation["role"] == "farmer":
		return int(observation["farmerWinNeed"]) - int(observation["farmerFinishedCount"]) <= 1
	return int(observation["landlordWinNeed"]) - int(observation["landlordFinishedMarkers"]) <= 1


static func main_rank_of(combo: Dictionary) -> int:
	if combo.get("type") == "plane":
		return int(Util.default(combo.get("b"), 0))
	return int(Util.default(combo.get("mainRank"), 0))


static func is_bomb(move: Dictionary) -> bool:
	return move["combo"].get("type") == "bomb"


static func unseen_for_move(observation: Dictionary, move: Dictionary) -> Dictionary:
	var raw_deck = observation.get("deckCount")
	var deck_count: int = 3
	if raw_deck != null and int(raw_deck) > 0:
		deck_count = int(raw_deck)
	var played_counts: Dictionary = observation.get("playedCounts", {})
	var own_counts := Evaluate.counts_from_cards(observation["hand"])
	var main_rank := main_rank_of(move["combo"])
	var unknown_higher := 0
	var unknown_bombs := 0
	for rank in range(3, 18):
		var total: int = deck_count if rank >= 16 else deck_count * 4
		var unknown := maxi(0, total - int(own_counts[rank]) - int(played_counts.get(rank, 0)))
		if rank > main_rank:
			unknown_higher += unknown
		if rank <= 15 and unknown >= 4:
			unknown_bombs += 1
	var unknown_jokers := maxi(
		0,
		2 * deck_count - int(own_counts[16]) - int(own_counts[17])
		- int(played_counts.get(16, 0)) - int(played_counts.get(17, 0))
	)
	if unknown_jokers >= 2:
		unknown_bombs += 1
	return { "unknownHigher": unknown_higher, "unknownBombs": unknown_bombs }


static func score_move(move: Dictionary, context: Dictionary) -> float:
	var weights: Dictionary = context["weights"]
	var counts: Array = context["counts"]
	var after := Evaluate.subtract_cards(counts, move["cards"])
	var after_moves := Evaluate.estimate_moves(after)
	var cards_shed: int = move["cards"].size()
	var combo: Dictionary = move["combo"]
	var main_rank := main_rank_of(combo)
	var bomb := is_bomb(move)
	var high_used := 0
	for card in move["cards"]:
		if int(card.rank) >= 15:
			high_used += 1
	var break_bomb := maxi(0, count_bombs(counts) - count_bombs(after))
	var hand_length: int = context["handLength"]
	var finish: bool = cards_shed == hand_length
	var allow_bomb: bool = context["allowBomb"]
	var bomb_penalty := 0.0
	if bomb:
		bomb_penalty = (minf(float(weights.get("bomb", 0)), 4.0) + bomb_strength(combo) * 0.8) if allow_bomb \
			else (float(weights.get("bomb", 0)) + bomb_strength(combo) * 1.5)
	var break_penalty: float = break_bomb * float(weights.get("breakBomb", 0)) * (4.0 if hand_length <= 10 else 1.0)

	var score: float = after_moves * float(weights.get("afterMoves", 0)) \
		- cards_shed * float(weights.get("cardsShed", 0)) \
		+ main_rank * float(weights.get("mainRank", 0)) \
		+ bomb_penalty \
		+ high_used * float(weights.get("highUsed", 0)) \
		+ break_penalty

	if finish:
		score -= float(weights.get("finish", 0))
	var used: Dictionary = {}
	for card in move["cards"]:
		used[card.id] = true
	var remaining: Array = []
	for card in context["hand"]:
		if not used.has(card.id):
			remaining.append(card)
	if not finish and not remaining.is_empty() and hand_length <= 14:
		var combos := Combo.list_combos(remaining)
		for item in combos:
			if int(item["cardCount"]) == remaining.size():
				# 这一手打完，剩下正好是一手牌：两步收尾。
				score -= 200
				break

	var value_model = context.get("valueModel")
	var endgame_value_model = context.get("endgameValueModel")
	if value_model != null or endgame_value_model != null:
		var endgame: bool = hand_length <= int(weights.get("endgameValueMaxCards", 0))
		var value_weight: float = float(weights.get("endgameValueWeight", 0)) if endgame \
			else float(weights.get("valueWeight", 0))
		var model = endgame_value_model if (endgame and endgame_value_model != null) else value_model
		if model != null and value_weight > 0.0:
			var probability := Value.predict(
				model,
				Value.extract_features_fast(context["observation"], remaining, move, after_moves, after, counts)
			)
			score -= value_weight * probability

	if bool(context["isFollow"]) and bool(context["protect"]):
		score -= 2
	if bool(context["isLead"]):
		score += maxf(0.0, 17.0 - main_rank) * 0.01
	if float(weights.get("control", 0)) > 0.0 and not bomb:
		var opponent_min := 25
		for player in context["observation"]["players"]:
			if player["role"] != context["observation"]["role"] and not bool(player["finished"]) and int(player["count"]) > 0:
				opponent_min = mini(opponent_min, int(player["count"]))
		if hand_length <= 10 or opponent_min <= 2:
			var unseen := unseen_for_move(context["observation"], move)
			if int(unseen["unknownHigher"]) == 0:
				score -= float(weights.get("control", 0))
	return score


static func pick_best(moves: Array, context: Dictionary, rng: Callable):
	if moves.is_empty():
		return null
	var best = null
	var best_score := INF
	for move in moves:
		var score := score_move(move, context) + float(rng.call()) * 1e-6
		if score < best_score:
			best_score = score
			best = move
	return best


## 终局规划：只解决“自己的手牌能否在 max_moves 手内出完”，不考虑对手压牌。
## state 为 { "nodes": int, "seen": Dictionary }，跨递归共享。
static func find_finish_plan(hand: Array, max_moves: int, state = null):
	if hand.is_empty():
		return []
	if state == null:
		state = { "nodes": 0, "seen": {} }
	if max_moves <= 0 or int(state["nodes"]) > 3000:
		return null
	var ids: Array = []
	for card in hand:
		ids.append(str(card.id))
	ids.sort()
	var signature := "%d|%s" % [max_moves, ",".join(ids)]
	if state["seen"].has(signature):
		return null
	state["seen"][signature] = true
	state["nodes"] = int(state["nodes"]) + 1

	var moves := Movegen.generate_moves(hand)
	Util.stable_sort(moves, func(a: Dictionary, b: Dictionary) -> int:
		var size_diff: int = b["cards"].size() - a["cards"].size()
		if size_diff != 0:
			return 1 if size_diff > 0 else -1
		return main_rank_of(a["combo"]) - main_rank_of(b["combo"]))
	for move in moves:
		var used: Dictionary = {}
		for card in move["cards"]:
			used[card.id] = true
		var remaining: Array = []
		for card in hand:
			if not used.has(card.id):
				remaining.append(card)
		var plan = find_finish_plan(remaining, max_moves - 1, state)
		if plan != null:
			var result: Array = [move]
			result.append_array(plan)
			return result
	return null


## 对手只剩 1 张时的领出：优先出对方压不住的牌，避免把最小的单张送出去。
static func choose_block_lead(observation: Dictionary, legal_moves: Array, context: Dictionary, rng: Callable):
	var non_bombs: Array = []
	for move in legal_moves:
		if not is_bomb(move):
			non_bombs.append(move)
	var pool: Array = non_bombs if not non_bombs.is_empty() else legal_moves
	var safe: Array = []
	for move in pool:
		if move["combo"].get("type") != "single" \
			or int(unseen_for_move(observation, move)["unknownHigher"]) == 0:
			safe.append(move)
	if not safe.is_empty():
		return pick_best(safe, context, rng)
	var singles: Array = []
	for move in pool:
		if move["combo"].get("type") == "single":
			singles.append(move)
	if not singles.is_empty():
		var sorted: Array = singles.duplicate()
		Util.stable_sort(sorted, func(a: Dictionary, b: Dictionary) -> int:
			return main_rank_of(b["combo"]) - main_rank_of(a["combo"]))
		return sorted[0]
	return pick_best(pool, context, rng)


static func choose_lead(observation: Dictionary, legal_moves: Array, context: Dictionary, rng: Callable):
	var next_seat = next_active_seat(observation, int(observation["seat"]))
	var next_player = observation["players"][int(next_seat)] if next_seat != null else null
	if next_player != null:
		var same_team: bool = next_player["role"] == observation["role"]
		if same_team and int(next_player["count"]) == 1:
			var singles: Array = []
			for move in legal_moves:
				if move["combo"].get("type") == "single":
					singles.append(move)
			if not singles.is_empty():
				Util.stable_sort(singles, func(a: Dictionary, b: Dictionary) -> int:
					return main_rank_of(a["combo"]) - main_rank_of(b["combo"]))
				return singles[0]
		if same_team and int(next_player["count"]) == 2:
			var pairs: Array = []
			for move in legal_moves:
				if move["combo"].get("type") == "pair":
					pairs.append(move)
			if not pairs.is_empty():
				Util.stable_sort(pairs, func(a: Dictionary, b: Dictionary) -> int:
					return main_rank_of(a["combo"]) - main_rank_of(b["combo"]))
				return pairs[0]
		if has_one_card_opponent(observation):
			return choose_block_lead(observation, legal_moves, context, rng)
		if not same_team and int(next_player["count"]) == 2:
			var use_control: bool = float(context["weights"].get("blockControl", 1)) != 0.0
			var block_pairs: Array = []
			for move in legal_moves:
				if move["combo"].get("type") == "pair":
					block_pairs.append(move)
			if not block_pairs.is_empty():
				Util.stable_sort(block_pairs, func(a: Dictionary, b: Dictionary) -> int:
					if use_control:
						var control_a := 1 if int(unseen_for_move(observation, a)["unknownHigher"]) == 0 else 0
						var control_b := 1 if int(unseen_for_move(observation, b)["unknownHigher"]) == 0 else 0
						if control_a != control_b:
							return control_b - control_a
					return main_rank_of(b["combo"]) - main_rank_of(a["combo"]))
				return block_pairs[0]

	var non_bombs: Array = []
	for move in legal_moves:
		if not is_bomb(move):
			non_bombs.append(move)
	var pool: Array = non_bombs if not non_bombs.is_empty() else legal_moves
	if int(context["handLength"]) <= 10:
		var keep_bombs: Array = []
		for move in pool:
			if bomb_break_count(context["counts"], move) == 0:
				keep_bombs.append(move)
		if not keep_bombs.is_empty():
			pool = keep_bombs
	return pick_best(pool, context, rng)


static func choose_follow(observation: Dictionary, legal_moves: Array, context: Dictionary, rng: Callable):
	var owner_seat = observation.get("lastPlaySeat")
	var owner = observation["players"][int(owner_seat)] if owner_seat != null else null
	if owner == null:
		return null

	var weights: Dictionary = context["weights"]
	var hand_length: int = context["handLength"]
	var same_team: bool = owner["role"] == observation["role"]
	if same_team:
		for move in legal_moves:
			if move["cards"].size() == hand_length:
				return move
		var mode := int(weights.get("teammatePassMode", 0))
		if mode == 0:
			return null
		if mode == 1 and int(owner["count"]) <= hand_length:
			return null

	var next_seat = next_active_seat(observation, int(observation["seat"]))
	var next_player = observation["players"][int(next_seat)] if next_seat != null else null
	var owner_count: float = INF if same_team else float(owner["count"])
	var opponent_min := 99
	for player in observation["players"]:
		if player["role"] != observation["role"] and not bool(player["finished"]) and int(player["count"]) > 0:
			opponent_min = mini(opponent_min, int(player["count"]))
	var threat_threshold := int(weights.get("threatThreshold", 2))
	var bomb_owner_threshold := int(weights.get("bombOwnerThreshold", 2))
	var bomb_opponent_threshold := int(weights.get("bombOpponentThreshold", 2))
	var threat: bool = owner_count <= threat_threshold or opponent_min <= threat_threshold

	# 队友之间不炸；只考虑普通牌。
	var pool: Array = []
	for move in legal_moves:
		if same_team and is_bomb(move):
			continue
		pool.append(move)
	if pool.is_empty():
		return null

	# 队友只剩 1 张、当前对手不是迫近胜利时，让队友先接。
	if not threat and next_player != null and next_player["role"] == observation["role"] \
		and int(next_player["count"]) <= 1:
		return null

	# 用炸只看出牌者是否快出完、或是否有对手只剩 1~2 张。
	var bomb_allowed: bool = not same_team \
		and (owner_count <= bomb_owner_threshold or opponent_min <= bomb_opponent_threshold)
	var non_bombs: Array = []
	for move in pool:
		if not is_bomb(move):
			non_bombs.append(move)

	if threat:
		context["allowBomb"] = true
		return pick_best(pool, context, rng)

	if not non_bombs.is_empty():
		# 不为接小牌把四张拆成对/三张；残局或对手只剩 1 张时才允许。
		var keep_bombs: Array = []
		for move in non_bombs:
			if bomb_break_count(context["counts"], move) == 0:
				keep_bombs.append(move)
		if not keep_bombs.is_empty():
			return pick_best(keep_bombs, context, rng)
		var must_break: bool = hand_length <= 6 or opponent_min <= 1
		if must_break:
			return pick_best(non_bombs, context, rng)
		return null

	# 只剩炸弹可压：出牌者逼近或对手只剩 1~3 张时才炸，否则留炸。
	if bomb_allowed:
		context["allowBomb"] = true
		return pick_best(pool, context, rng)
	return null


