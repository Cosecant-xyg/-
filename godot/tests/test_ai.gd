extends RefCounted
## AI 层回归：发牌、自博弈、价值模型特征、策略与 PIMC。对应网页版 test/ai.test.js 等。

const Cards = preload("res://scripts/core/cards.gd")
const Util = preload("res://scripts/core/util.gd")
const Simulator = preload("res://scripts/ai/simulator.gd")
const HeuristicPolicy = preload("res://scripts/ai/heuristic_policy.gd")
const Policy = preload("res://scripts/ai/policy.gd")
const Value = preload("res://scripts/ai/value.gd")
const Pimc = preload("res://scripts/ai/pimc.gd")
const Agent = preload("res://scripts/ai/agent.gd")


static func title() -> String:
	return "AI 模拟器与策略"


static func run(t) -> bool:
	_deal(t)
	_self_play(t)
	_value_model(t)
	_policy(t)
	_pimc(t)
	_agent(t)
	return true


static func _deal(t) -> void:
	for seed_value in range(1, 21):
		var state := Simulator.deal_standard(seed_value)
		t.eq(state["hands"].size(), 6, "seed %d 6 名玩家" % seed_value)
		var total := 0
		for hand in state["hands"]:
			total += hand.size()
		t.eq(total, 162, "seed %d 手牌总数 162" % seed_value)
		var entitled := 0
		for count in state["entitlements"]:
			if int(count) > 0:
				entitled += 1
		t.eq(state["landlordSeats"].size(), entitled, "seed %d 地主数与标记数一致" % seed_value)
		var marker_total := 0
		for seat in state["landlordSeats"]:
			marker_total += int(state["entitlements"][int(seat)])
		t.eq(marker_total, 2, "seed %d 地主标记总数 2" % seed_value)
		t.eq(int(state["landlordWinNeed"]), 1, "seed %d 地主胜利阈值" % seed_value)
		t.eq(int(state["farmerWinNeed"]), int(ceil(float(state["farmerSeats"].size()) / 2.0)), "seed %d 农民胜利阈值" % seed_value)
		for seat in state["landlordSeats"]:
			var expected: int = 26 + (6 if int(state["entitlements"][int(seat)]) > 1 else 3)
			t.eq(state["hands"][int(seat)].size(), expected, "seed %d 地主手牌数" % seed_value)
		for seat in state["farmerSeats"]:
			t.eq(state["hands"][int(seat)].size(), 26, "seed %d 农民手牌数" % seed_value)


static func _self_play(t) -> void:
	var policy = HeuristicPolicy.make_policy()
	for seed_value in range(1, 6):
		var result := Simulator.play_game({ "seed": seed_value, "policyFor": func(_state, _seat): return policy })
		var camp = result["winnerCamp"]
		t.ok(camp == "landlord" or camp == "farmer", "seed %d 自博弈分出胜负（%s）" % [seed_value, str(camp)])
		t.ok(int(result["turns"]) > 0 and int(result["turns"]) < 2000, "seed %d 回合数 %d" % [seed_value, int(result["turns"])])
		t.ok(result["state"]["finishedOrder"].size() >= 1, "seed %d 有人出完" % seed_value)
		if camp == "landlord":
			t.ok(
				int(result["state"]["landlordFinishedMarkers"]) >= int(result["state"]["landlordWinNeed"]),
				"seed %d 地主达标" % seed_value
			)
		else:
			t.ok(
				int(result["state"]["farmerFinishedCount"]) >= int(result["state"]["farmerWinNeed"]),
				"seed %d 农民达标" % seed_value
			)


static func _value_model(t) -> void:
	t.eq(Value.FEATURE_NAMES.size(), 46, "特征数 46")
	var state := Simulator.deal_standard(7)
	var seat := int(state["turnSeat"])
	var observation := Simulator.observe(state, seat)
	t.ok(not observation["legalMoves"].is_empty(), "首家有合法出牌")
	var move: Dictionary = observation["legalMoves"][0]
	var after: Array = []
	for card in observation["hand"]:
		var used := false
		for played in move["cards"]:
			if played.id == card.id:
				used = true
				break
		if not used:
			after.append(card)
	var features := Value.extract_features(observation, after, move)
	t.eq(features.size(), 46, "extract_features 输出 46 维")
	var finite := true
	for value in features:
		if is_nan(float(value)) or is_inf(float(value)):
			finite = false
	t.ok(finite, "特征值均为有限数")
	t.near(Value.sigmoid(0.0), 0.5, "sigmoid(0)=0.5")
	t.near(Value.predict({ "weights": [], "bias": 0.0 }, features), 0.5, "空权重模型预测 0.5")

	var model = Agent.load_value_model()
	t.ok(model != null, "加载 data/value-model.json")
	if model != null:
		var landlord_model = model.get("landlord")
		t.ok(landlord_model is Dictionary and landlord_model.has("weights"), "地主价值模型带权重")
		if landlord_model is Dictionary and landlord_model.has("weights"):
			t.eq(landlord_model["weights"].size(), 46, "模型权重维度与特征一致")
			var probability := Value.predict(landlord_model, features)
			t.ok(probability > 0.0 and probability < 1.0, "模型输出概率 %.4f" % probability)


static func _policy(t) -> void:
	var state := Simulator.deal_standard(11)
	var seat := int(state["turnSeat"])
	var observation := Simulator.observe(state, seat)
	var policy = HeuristicPolicy.make_policy()
	var scored: Array = policy.score_moves(observation)
	t.ok(scored.size() == observation["legalMoves"].size(), "score_moves 覆盖全部合法出牌")
	var action: Dictionary = policy.choose_action(observation)
	t.eq(action["action"], "play", "领出必须出牌")
	t.ok(action["move"] != null, "领出返回具体动作")

	# 让下一家先出牌，再验证跟牌分支不会返回非法动作。
	Simulator.apply_move(state, seat, observation["legalMoves"][0])
	var next_seat := int(state["turnSeat"])
	var next_observation := Simulator.observe(state, next_seat)
	var follow: Dictionary = policy.choose_action(next_observation)
	t.ok(follow["action"] == "pass" or follow["action"] == "play", "跟牌动作合法")
	if follow["action"] == "play":
		t.ok(follow["move"] != null, "跟牌返回具体动作")

	t.ok(Policy.find_finish_plan(Cards.create_deck(1).slice(0, 1), 1) != null, "单张可一手出完")
	var plan = Policy.find_finish_plan(Util.filled(0, null), 3)
	t.ok(plan is Array and plan.is_empty(), "空手牌计划为空")


static func _pimc(t) -> void:
	var state := Simulator.deal_standard(13)
	var seat := int(state["turnSeat"])
	var observation := Simulator.observe(state, seat)
	var unseen := Pimc.unseen_cards(observation)
	t.ok(unseen.size() > 0, "未知牌非空")
	var world = Pimc.build_world(observation, unseen, 12345)
	t.ok(world != null, "可采样对手手牌世界")
	if world != null:
		var total := 0
		for hand in world["hands"]:
			total += hand.size()
		t.eq(total, 162, "世界手牌总数守恒")

	var policy = HeuristicPolicy.make_policy()
	var candidates: Array = observation["legalMoves"].slice(0, 2)
	var evaluated = Pimc.evaluate_candidates({
		"observation": observation,
		"candidates": candidates,
		"passAllowed": false,
		"rolloutPolicy": policy,
		"worlds": 2,
	})
	t.ok(evaluated != null, "PIMC 可评估候选动作")
	if evaluated != null:
		t.eq(evaluated["results"].size(), candidates.size(), "PIMC 返回每个候选的收益")
		for item in evaluated["results"]:
			t.ok(float(item["value"]) >= -2.0 and float(item["value"]) <= 1.0, "收益落在 [-2,1]")


static func _agent(t) -> void:
	var weights: Dictionary = Agent.load_weights("six3")
	t.ok(weights.has("landlord") and weights.has("farmer"), "weights.json 含地主/农民权重")
	t.ok(weights["landlord"].has("afterMoves"), "地主权重含 afterMoves")
	var policy = Agent.get_policy("six3")
	t.ok(policy != null, "get_policy 返回策略对象")
	t.eq(Agent.load_endgame_value_model("twelve6") != null, true, "加载十二人残局模型")
