extends RefCounted
## 手牌特征与“最少手数”估算：对应网页版 ai/evaluate.js。
## counts 是长度为 18 的数组，下标即点数（3~17）。

const Util = preload("res://scripts/core/util.gd")

const COUNT_SIZE := 18


static func empty_counts() -> Array:
	return Util.filled(COUNT_SIZE, 0)


static func counts_from_cards(cards: Array) -> Array:
	var counts := empty_counts()
	for card in cards:
		counts[card.rank] = int(counts[card.rank]) + 1
	return counts


static func subtract_cards(counts: Array, cards: Array) -> Array:
	var next: Array = counts.duplicate()
	for card in cards:
		next[card.rank] = int(next[card.rank]) - 1
	return next


static func count_cards(counts: Array) -> int:
	var total := 0
	for rank in range(3, 18):
		total += int(counts[rank])
	return total


## 粗略估计“按最优拆牌，至少还要出几手”。
## 先拆炸弹/王炸/飞机/顺子/连对，再按三张、对子、单张计数。
static func estimate_moves(input_counts: Array) -> int:
	var counts: Array = input_counts.duplicate()
	var moves := 0

	if int(counts[16]) + int(counts[17]) >= 2:
		moves += 1
		counts[16] = 0
		counts[17] = 0

	for rank in range(3, 16):
		if int(counts[rank]) >= 4:
			moves += 1
			counts[rank] = 0

	# 飞机：连续三张，长度 >=2
	var found_plane := true
	while found_plane:
		found_plane = false
		var best_start := -1
		var best_length := 0
		for start in range(3, 15):
			if int(counts[start]) < 3:
				continue
			var end := start
			while end <= 14 and int(counts[end]) >= 3:
				end += 1
			var length := end - start
			if length >= 2 and length > best_length:
				best_length = length
				best_start = start
		if best_length >= 2:
			for rank in range(best_start, best_start + best_length):
				counts[rank] = int(counts[rank]) - 3
			moves += 1
			found_plane = true

	# 顺子：连续单张，长度 >=5
	var found_straight := true
	while found_straight:
		found_straight = false
		var best_start := -1
		var best_length := 0
		for start in range(3, 15):
			if int(counts[start]) < 1:
				continue
			var end := start
			while end <= 14 and int(counts[end]) >= 1:
				end += 1
			var length := end - start
			if length >= 5 and length > best_length:
				best_length = length
				best_start = start
		if best_length >= 5:
			for rank in range(best_start, best_start + best_length):
				counts[rank] = int(counts[rank]) - 1
			moves += 1
			found_straight = true

	# 连对：连续对子，长度 >=3
	var found_pair_straight := true
	while found_pair_straight:
		found_pair_straight = false
		var best_start := -1
		var best_length := 0
		for start in range(3, 15):
			if int(counts[start]) < 2:
				continue
			var end := start
			while end <= 14 and int(counts[end]) >= 2:
				end += 1
			var length := end - start
			if length >= 3 and length > best_length:
				best_length = length
				best_start = start
		if best_length >= 3:
			for rank in range(best_start, best_start + best_length):
				counts[rank] = int(counts[rank]) - 2
			moves += 1
			found_pair_straight = true

	for rank in range(3, 16):
		while int(counts[rank]) >= 3:
			counts[rank] = int(counts[rank]) - 3
			moves += 1
		while int(counts[rank]) >= 2:
			counts[rank] = int(counts[rank]) - 2
			moves += 1
		moves += int(counts[rank])
		counts[rank] = 0

	# 单张王（如果还剩）
	moves += int(counts[16]) + int(counts[17])
	return moves


static func hand_features(cards: Array) -> Dictionary:
	var counts := counts_from_cards(cards)
	var bombs := 0
	for rank in range(3, 16):
		if int(counts[rank]) >= 4:
			bombs += 1
	if int(counts[16]) + int(counts[17]) >= 2:
		bombs += 1
	var singles := 0
	var pairs := 0
	var triples := 0
	for rank in range(3, 16):
		if int(counts[rank]) == 1:
			singles += 1
		elif int(counts[rank]) == 2:
			pairs += 1
		elif int(counts[rank]) == 3:
			triples += 1
	return {
		"total": cards.size(),
		"moves": estimate_moves(counts),
		"bombs": bombs,
		"highCards": int(counts[15]) + int(counts[16]) + int(counts[17]),
		"twos": int(counts[15]),
		"jokers": int(counts[16]) + int(counts[17]),
		"singles": singles,
		"pairs": pairs,
		"triples": triples,
	}
