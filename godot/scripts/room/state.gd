extends RefCounted
## 面向单个玩家的状态快照：对应网页版 server.js 的 buildState。
## 牌一律序列化成 Dictionary，方便直接经 ENet 发送给客户端。

const Cards = preload("res://scripts/core/cards.gd")
const Combo = preload("res://scripts/core/combo.gd")
const Room = preload("res://scripts/room/room.gd")
const Seats = preload("res://scripts/core/seats.gd")
const Util = preload("res://scripts/core/util.gd")

const INITIAL_SCORE := 100


static func auto_play_phase_allowed(room: Room, player) -> bool:
	return player != null and not player.get("isBot", false) and Room.AUTO_PLAY_PHASES.has(room.phase)


static func build_state(room: Room, viewer_id) -> Dictionary:
	var viewer_seat := room.seat_of(viewer_id)
	var mode: Dictionary = room.mode_of()
	var required_players := int(mode["playerCount"])
	var settlement = room.settlement
	var players: Array = []
	for seat in room.seats.size():
		var player_id = room.seats[seat]
		if player_id == null or player_id == "":
			players.append({ "seat": seat, "empty": true })
			continue
		var player = room.players.get(player_id)
		var settlement_seat := -1
		if settlement != null and settlement.get("playerIds") != null:
			settlement_seat = settlement["playerIds"].find(player_id)
		var participated := settlement_seat >= 0
		var score = player["score"] if (player != null and Util.is_number(player["score"])) else INITIAL_SCORE
		players.append({
			"seat": seat,
			"id": player_id,
			"name": str(player["name"]) if player != null else "未知玩家",
			"connected": bool(player.get("connected", false)) if player != null else false,
			"cardCount": room.hands[seat].size(),
			"bid": room.bids[seat],
			"isLandlord": room.is_landlord_seat(seat),
			"landlordEntitlement": int(room.landlordEntitlements[seat]),
			"pendingGroupPicks": room.pending_group_picks(seat),
			"markerCount": int(room.markerCounts[seat]),
			"finishedPosition": room.finishedOrder.find(seat) + 1 if room.finishedOrder.has(seat) else null,
			"isYou": player_id == viewer_id,
			"isBot": bool(player != null and player.get("isBot", false)),
			"isDebug": bool(player != null and player.get("isDebug", false)),
			"score": score,
			"roundStartScore": settlement["startScores"][settlement_seat] if participated else score,
			"roundDelta": settlement["deltas"][settlement_seat] if participated else null,
			"cardsPlayed": settlement["cardsPlayed"][settlement_seat] if participated else int(room.cardsPlayed[seat]),
			"bombsPlayed": int(room.bombsPlayed[seat]),
			"finishBonus": settlement["finishBonus"][settlement_seat] if participated else 0,
		})

	room.prune_chat_messages()
	var played_counts: Dictionary = {}
	for card in room.playedCards:
		played_counts[card.rank] = int(played_counts.get(card.rank, 0)) + 1

	var viewer_player = room.players.get(viewer_id) if viewer_id != null else null
	var is_debug_viewer := bool(viewer_player != null and viewer_player.get("isDebug", false))

	var remaining_hands: Array = []
	if room.phase == "ended":
		for seat in room.seats.size():
			var player_id = room.seats[seat]
			if player_id == null or player_id == "" or room.hands[seat].is_empty():
				continue
			var player = room.players.get(player_id)
			remaining_hands.append({
				"seat": seat,
				"name": str(player["name"]) if player != null else room.seat_player_name(seat),
				"role": "地主" if room.is_landlord_seat(seat) else "农民",
				"cards": Cards.cards_to_dicts(room.hands[seat]),
			})

	var debug_hands: Array = []
	if is_debug_viewer:
		for seat in room.seats.size():
			var player_id = room.seats[seat]
			if player_id == null or player_id == "" or seat == viewer_seat:
				continue
			var player = room.players.get(player_id)
			if player == null or not player.get("isBot", false):
				continue
			debug_hands.append({
				"seat": seat,
				"name": player["name"],
				"role": "地主" if room.is_landlord_seat(seat) else "农民",
				"cards": Cards.cards_to_dicts(room.hands[seat]),
			})

	var preview = null
	if room.autoPlayPreview != null and int(room.autoPlayPreview["seat"]) == viewer_seat:
		preview = {
			"seat": room.autoPlayPreview["seat"],
			"action": room.autoPlayPreview.get("action"),
			"groupId": room.autoPlayPreview.get("groupId"),
			"groupIndex": room.autoPlayPreview.get("groupIndex"),
			"firstSeat": room.autoPlayPreview.get("firstSeat"),
			"label": room.autoPlayPreview.get("label"),
			"cards": Cards.cards_to_dicts(room.autoPlayPreview.get("cards", [])),
			"combo": Combo.public_combo(room.autoPlayPreview.get("combo")),
			"deadline": room.autoPlayPreview.get("deadline"),
			"remainingMs": maxi(0, int(room.autoPlayPreview.get("deadline", 0)) - room.now_ms()),
		}

	var history: Dictionary = room.history_delta(viewer_id)

	return {
		"roomCode": room.code,
		"hostId": room.hostId,
		"isHost": viewer_id != null and room.hostId == viewer_id,
		"mode": {
			"id": mode["id"],
			"name": mode["name"],
			"playerCount": mode["playerCount"],
			"deckCount": mode["deckCount"],
			"landlordSlots": mode["landlordSlots"],
			"farmerHandCount": mode["farmerHandCount"],
			"landlordGroupSize": mode["landlordGroupSize"],
			"landlordWinNeed": mode.get("landlordWinNeed") if mode.get("landlordWinNeed") else null,
			"balance": bool(mode.get("balance", false)),
			"testMode": bool(mode.get("testMode", false)),
			"markerFlow": mode["markerFlow"],
		},
		"testMode": room.testMode,
		"testConfig": room.testConfig.duplicate() if room.testMode and room.testConfig != null else null,
		"canEditTestConfig": bool(room.testMode and viewer_id != null and room.hostId == viewer_id
			and (room.phase == "waiting" or room.phase == "ended")),
		"roundSettings": {
			"farmerHandCount": mode["farmerHandCount"],
			"landlordGroupSize": mode["landlordGroupSize"],
			"landlordWinNeed": room.landlordWinNeed if room.landlordWinNeed else (mode.get("landlordWinNeed") if mode.get("landlordWinNeed") else null),
			"farmerWinNeed": room.farmerWinNeed if room.farmerWinNeed else (mode.get("farmerWinNeed") if mode.get("farmerWinNeed") else null),
			"landlordCardsVisible": mode.get("landlordCardsVisible") != false,
		} if room.testMode else null,
		"phase": room.phase,
		"round": room.round,
		"viewerId": viewer_id,
		"viewerSeat": viewer_seat,
		"canStart": (room.phase == "waiting" or room.phase == "ended")
			and room.player_count() == required_players
			and room.connected_count() == required_players
			and (not room.testMode or room.hostId == viewer_id),
		"canRestart": room.phase == "ended"
			and room.player_count() == required_players
			and room.connected_count() == required_players
			and (not room.testMode or room.hostId == viewer_id),
		"canManageRoom": viewer_id != null and room.hostId == viewer_id
			and (room.phase == "waiting" or room.phase == "ended"),
		"canSwitchSeat": viewer_player != null and not viewer_player.get("isBot", false)
			and (room.phase == "waiting" or room.phase == "ended")
			and Seats.find_empty_seat(room) >= 0,
		"turnSeat": room.turnSeat,
		"bidTurnSeat": room.bidTurnSeat,
		"landlordSeat": room.landlordSeat,
		"landlordSeats": room.landlordSeats.duplicate(),
		"landlordEntitlements": room.landlordEntitlements.duplicate(),
		"markerCounts": room.markerCounts.duplicate(),
		"pendingAssignmentSeat": room.pendingAssignmentSeat,
		"firstPlayerCandidates": room.firstPlayerCandidates.duplicate(),
		"finishedSeats": room.finishedSeats.duplicate(),
		"finishedOrder": room.finishedOrder.duplicate(),
		"winnerSeat": room.winnerSeat,
		"baseScore": room.baseScore,
		"roundScore": room.roundScore,
		"multiplier": room.multiplier,
		"bombCount": room.bombCount,
		"landlordMarkerTotal": room.landlordMarkerTotal,
		"landlordWinNeed": room.landlordWinNeed,
		"farmerWinNeed": room.farmerWinNeed,
		"landlordFinishedMarkers": room.landlordFinishedMarkers,
		"farmerFinishedCount": room.farmerFinishedCount,
		"settlement": settlement,
		"passCount": room.passCount,
		"canAutoPlay": auto_play_phase_allowed(room, viewer_player),
		"canKeepAutoPlay": viewer_player != null and not viewer_player.get("isBot", false)
			and (auto_play_phase_allowed(room, viewer_player) or room.phase == "ended"),
		"yourAutoPlay": viewer_seat >= 0 and room.autoPlaySeats.has(viewer_seat),
		"yourKeepAutoPlay": viewer_seat >= 0 and room.keepAutoPlaySeats.has(viewer_seat),
		"autoPlayPreview": preview,
		"autoRestartAt": room.autoRestartAt,
		"bids": room.bids.duplicate(),
		"players": players,
		"yourHand": Cards.cards_to_dicts(room.hands[viewer_seat]) if viewer_seat >= 0 else [],
		"bottomCards": _cards_to_public(room.public_bottom_cards(viewer_seat)),
		"landlordGroups": _groups_to_public(room.public_landlord_groups(viewer_seat)),
		"currentCombo": Combo.public_combo(room.currentCombo),
		"currentCards": Cards.cards_to_dicts(room.currentCards),
		"playedCounts": played_counts,
		"remainingHands": remaining_hands,
		"debugHands": debug_hands,
		"lastPlaySeat": room.lastPlaySeat,
		"chatMessages": room.chatMessages.duplicate(),
		"history": history["entries"],
		"historyReset": history["reset"],
		"historySeq": room.historySeq,
		"archiveCount": room.roundArchives.size(),
	}


static func _cards_to_public(cards: Array) -> Array:
	var result: Array = []
	for card in cards:
		result.append(card if typeof(card) == TYPE_DICTIONARY else card.to_dict())
	return result


static func _groups_to_public(groups: Array) -> Array:
	var result: Array = []
	for group in groups:
		result.append({
			"id": group["id"],
			"claimedBy": group["claimedBy"],
			"cards": _cards_to_public(group["cards"]),
		})
	return result
