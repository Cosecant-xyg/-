'use strict';

const { listCombos } = require('../server.js');
const { generateMoves } = require('./movegen.js');
const { countsFromCards, subtractCards, estimateMoves } = require('./evaluate.js');
const { extractFeaturesFast, predict } = require('./value.js');
const { chooseEndgameAction } = require('./pimc.js');
const { buildCandidateMoves, planCount, finishPlanMoves } = require('./decompose.js');

const DEFAULT_WEIGHTS = {
  afterMoves: 12,
  cardsShed: 0.45,
  mainRank: 0.10,
  bomb: 24,
  highUsed: 1.5,
  breakBomb: 8,
  finish: 1000,
  teammatePass: 0,
  teammatePassMode: 0, // 0=队友出牌一律过；1=队友比自己牌少才过；2=不因队友而过
  threatThreshold: 2, // 对手剩多少张时进入“必须压/可炸”状态
  bombOwnerThreshold: 2, // 出牌者剩多少张时允许用炸
  bombOpponentThreshold: 2, // 任意对手剩多少张时允许用炸
  pimcMaxCards: 0, // 手牌 ≤N 时启用终局 PIMC；0=关闭
  pimcWorlds: 6, // 每个动作采样的对手手牌世界数
  pimcCandidates: 4, // PIMC 评估的候选动作数
  pimcMinGain: 0, // PIMC 结果必须超过启发式参考值的最小收益；0=不设门槛
  pimcCriticalOnly: false, // 仅在临近胜负/对手≤2张时启用 PIMC
  valueWeight: 0, // 价值模型权重；0 表示不用价值模型
  endgameValueWeight: 0, // 仅残局使用的价值模型权重
  endgameValueMaxCards: 8, // 残局价值模型启用上限
  control: 0, // 记牌器：无更大未知牌时的控制牌加分
  blockControl: 1, // 对手剩1~2张时，优先用记牌器判断“无更大未知牌”的控制牌封锁
};

function nextActiveSeat(observation, seat) {
  for (let offset = 1; offset <= observation.players.length; offset += 1) {
    const next = (seat + offset) % observation.players.length;
    if (!observation.players[next].finished && observation.players[next].count > 0) return next;
  }
  return null;
}

function countBombs(counts) {
  let total = 0;
  for (let rank = 3; rank <= 15; rank += 1) {
    if (counts[rank] >= 4) total += 1;
  }
  if (counts[16] + counts[17] >= 2) total += 1;
  return total;
}

function bombStrength(combo) {
  if (!combo || combo.type !== 'bomb') return 0;
  if (combo.bombKind === 'king') {
    const m = combo.m || combo.cardCount || 2;
    const big = combo.bigCount || 0;
    return 2 * m + (big >= Math.ceil(m / 2) ? 1.5 : 0.5);
  }
  return combo.n || combo.cardCount || 4;
}

function bombBreakCount(counts, move) {
  const after = subtractCards(counts, move.cards);
  return Math.max(0, countBombs(counts) - countBombs(after));
}

function hasOneCardOpponent(observation) {
  return observation.players.some(
    (player) => player.role !== observation.role && !player.finished && player.count === 1,
  );
}

function criticalEndgame(observation) {
  const opponents = observation.players.filter(
    (player) => player.role !== observation.role && !player.finished && player.count > 0,
  );
  const opponentMin = opponents.length ? Math.min(...opponents.map((player) => player.count)) : 99;
  if (opponentMin <= 2) return true;
  if (observation.role === 'farmer') {
    return observation.farmerWinNeed - observation.farmerFinishedCount <= 1;
  }
  return observation.landlordWinNeed - observation.landlordFinishedMarkers <= 1;
}

function mainRankOf(combo) {
  if (combo.type === 'plane') return combo.b;
  return combo.mainRank || 0;
}

function isBomb(move) {
  return move.combo.type === 'bomb';
}

function unseenForMove(observation, move) {
  const deckCount = observation.deckCount || 3;
  const playedCounts = observation.playedCounts || {};
  const ownCounts = countsFromCards(observation.hand);
  const mainRank = move.combo.type === 'plane' ? move.combo.b : (move.combo.mainRank || 0);
  let unknownHigher = 0;
  let unknownBombs = 0;
  for (let rank = 3; rank <= 17; rank += 1) {
    const total = rank >= 16 ? deckCount : deckCount * 4;
    const unknown = Math.max(0, total - ownCounts[rank] - (playedCounts[rank] || 0));
    if (rank > mainRank) unknownHigher += unknown;
    if (rank <= 15 && unknown >= 4) unknownBombs += 1;
    if (rank >= 16) {
      // 王炸潜在威胁在下面统一按未知王总数判断。
    }
  }
  const unknownJokers = Math.max(0, 2 * deckCount - ownCounts[16] - ownCounts[17]
    - (playedCounts[16] || 0) - (playedCounts[17] || 0));
  if (unknownJokers >= 2) unknownBombs += 1;
  return { unknownHigher, unknownBombs };
}

function scoreMove(move, context) {
  const weights = context.weights;
  const counts = context.counts;
  const after = subtractCards(counts, move.cards);
  const usePlan = context.planScoring && context.handLength <= (context.planScoringMaxCards || 99);
  const afterMoves = usePlan ? planCount(after) : estimateMoves(after);
  const cardsShed = move.cards.length;
  const mainRank = mainRankOf(move.combo);
  const bomb = isBomb(move);
  const highUsed = move.cards.filter((card) => card.rank >= 15).length;
  const breakBomb = Math.max(0, countBombs(counts) - countBombs(after));
  const finish = move.cards.length === context.handLength;
  const bombPenalty = bomb
    ? (context.allowBomb
      ? Math.min(weights.bomb, 4) + bombStrength(move.combo) * 0.8
      : weights.bomb + bombStrength(move.combo) * 1.5)
    : 0;
  const breakPenalty = breakBomb * weights.breakBomb * (context.handLength <= 10 ? 4 : 1);

  let score = afterMoves * weights.afterMoves
    - cardsShed * weights.cardsShed
    + mainRank * weights.mainRank
    + bombPenalty
    + highUsed * weights.highUsed
    + breakPenalty;

  if (finish) score -= weights.finish;
  const used = new Set(move.cards.map((card) => card.id));
  const remaining = context.hand.filter((card) => !used.has(card.id));
  if (!finish && remaining.length > 0 && context.handLength <= 14) {
    const combos = listCombos(remaining);
    if (combos.some((combo) => combo.cardCount === remaining.length)) {
      // 这一手打完，剩下正好是一手牌：两步收尾。
      score -= 200;
    }
  }
  if (context.valueModel || context.endgameValueModel) {
    const endgame = context.handLength <= (weights.endgameValueMaxCards || 0);
    const valueWeight = endgame ? (weights.endgameValueWeight || 0) : (weights.valueWeight || 0);
    const model = endgame && context.endgameValueModel
      ? context.endgameValueModel
      : context.valueModel;
    if (model && valueWeight > 0) {
      const probability = predict(
        model,
        extractFeaturesFast(context.observation, remaining, move, afterMoves, after, counts),
      );
      score -= valueWeight * probability;
    }
  }
  if (context.isFollow && context.protect) score -= 2;
  if (context.isLead) score += Math.max(0, 17 - mainRank) * 0.01;
  if (weights.control > 0 && !bomb) {
    const opponents = context.observation.players.filter(
      (player) => player.role !== context.observation.role && !player.finished && player.count > 0,
    );
    const opponentMin = opponents.length ? Math.min(...opponents.map((player) => player.count)) : 25;
    if (context.handLength <= 10 || opponentMin <= 2) {
      const unseen = unseenForMove(context.observation, move);
      if (unseen.unknownHigher === 0) score -= weights.control;
    }
  }
  return score;
}

function pickBest(moves, context, rng) {
  if (!moves.length) return null;
  // 精确拆牌评分较贵：先用旧估计粗排，只对前 12 个候选重算。
  if (context.planScoring) {
    const roughContext = { ...context, planScoring: false };
    const rough = moves
      .map((move) => ({ move, score: scoreMove(move, roughContext) + rng() * 1e-6 }))
      .sort((left, right) => left.score - right.score)
      .slice(0, 12);
    let best = rough[0].move;
    let bestScore = Infinity;
    for (const item of rough) {
      const score = scoreMove(item.move, context);
      if (score < bestScore) {
        bestScore = score;
        best = item.move;
      }
    }
    return best;
  }
  if (context.planTieBreak) {
    const scored = moves
      .map((move) => ({ move, score: scoreMove(move, context) + rng() * 1e-6 }))
      .sort((left, right) => left.score - right.score);
    const bestScore = scored[0].score;
    const near = scored.filter((item) => item.score <= bestScore + 3).slice(0, 10);
    let best = near[0].move;
    let bestCount = Infinity;
    for (const item of near) {
      const count = planCount(subtractCards(context.counts, item.move.cards));
      if (count < bestCount) {
        bestCount = count;
        best = item.move;
      }
    }
    return best;
  }
  let best = null;
  let bestScore = Infinity;
  for (const move of moves) {
    const score = scoreMove(move, context) + rng() * 1e-6;
    if (score < bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

// 终局规划：只解决“自己的手牌能否在 maxMoves 手内出完”，不考虑对手压牌。
// 用于手牌 <=10 的收尾，避免 AI 在两步/三步就能走完时乱拆牌。
function findFinishPlan(hand, maxMoves, state = { nodes: 0, seen: new Set() }) {
  if (!hand.length) return [];
  if (maxMoves <= 0 || state.nodes > 3000) return null;
  const signature = `${maxMoves}|${hand.map((card) => card.id).sort().join(',')}`;
  if (state.seen.has(signature)) return null;
  state.seen.add(signature);
  state.nodes += 1;

  const moves = generateMoves(hand)
    .sort((a, b) => (b.cards.length - a.cards.length) || (mainRankOf(a.combo) - mainRankOf(b.combo)));
  for (const move of moves) {
    const used = new Set(move.cards.map((card) => card.id));
    const remaining = hand.filter((card) => !used.has(card.id));
    const plan = findFinishPlan(remaining, maxMoves - 1, state);
    if (plan) return [move, ...plan];
  }
  return null;
}

// 对手只剩 1 张时的领出：优先出对方压不住的牌，避免把最小的单张送出去。
function chooseBlockLead(observation, legalMoves, context, rng) {
  const nonBombs = legalMoves.filter((move) => !isBomb(move));
  const pool = nonBombs.length ? nonBombs : legalMoves;
  const safe = pool.filter((move) => move.combo.type !== 'single'
    || unseenForMove(observation, move).unknownHigher === 0);
  if (safe.length) return pickBest(safe, context, rng);
  const singles = pool.filter((move) => move.combo.type === 'single');
  if (singles.length) {
    return singles.slice().sort((a, b) => b.combo.mainRank - a.combo.mainRank)[0];
  }
  return pickBest(pool, context, rng);
}

function chooseLead(observation, legalMoves, context, rng) {
  const nextSeat = nextActiveSeat(observation, observation.seat);
  const nextPlayer = nextSeat === null ? null : observation.players[nextSeat];
  if (nextPlayer) {
    const sameTeam = nextPlayer.role === observation.role;
    if (sameTeam && nextPlayer.count === 1) {
      const singles = legalMoves
        .filter((move) => move.combo.type === 'single')
        .sort((a, b) => a.combo.mainRank - b.combo.mainRank);
      if (singles.length) return singles[0];
    }
    if (sameTeam && nextPlayer.count === 2) {
      const pairs = legalMoves
        .filter((move) => move.combo.type === 'pair')
        .sort((a, b) => a.combo.mainRank - b.combo.mainRank);
      if (pairs.length) return pairs[0];
    }
    if (hasOneCardOpponent(observation)) {
      return chooseBlockLead(observation, legalMoves, context, rng);
    }
    if (!sameTeam && nextPlayer.count === 2) {
      const useControl = context.weights.blockControl !== 0;
      const pairs = legalMoves
        .filter((move) => move.combo.type === 'pair')
        .sort((a, b) => {
          if (useControl) {
            const controlA = unseenForMove(observation, a).unknownHigher === 0 ? 1 : 0;
            const controlB = unseenForMove(observation, b).unknownHigher === 0 ? 1 : 0;
            if (controlA !== controlB) return controlB - controlA;
          }
          return b.combo.mainRank - a.combo.mainRank;
        });
      if (pairs.length) return pairs[0];
    }
  }

  const nonBombs = legalMoves.filter((move) => !isBomb(move));
  let pool = nonBombs.length ? nonBombs : legalMoves;
  if (context.handLength <= 10) {
    const keepBombs = pool.filter((move) => bombBreakCount(context.counts, move) === 0);
    if (keepBombs.length) pool = keepBombs;
  }
  return pickBest(pool, context, rng);
}

function chooseFollow(observation, legalMoves, context, rng) {
  const ownerSeat = observation.lastPlaySeat;
  const owner = ownerSeat === null ? null : observation.players[ownerSeat];
  if (!owner) return null;

  const sameTeam = owner.role === observation.role;
  if (sameTeam) {
    const finishing = legalMoves.find((move) => move.cards.length === context.handLength);
    if (finishing) return finishing;
    const mode = context.weights.teammatePassMode || 0;
    if (mode === 0) return null;
    if (mode === 1 && owner.count <= context.handLength) return null;
  }

  const nextSeat = nextActiveSeat(observation, observation.seat);
  const nextPlayer = nextSeat === null ? null : observation.players[nextSeat];
  const ownerCount = sameTeam ? Infinity : owner.count;
  const opponentMin = Math.min(
    ...observation.players
      .filter((player) => player.role !== observation.role && !player.finished && player.count > 0)
      .map((player) => player.count),
  );
  const threatThreshold = context.weights.threatThreshold ?? 2;
  const bombOwnerThreshold = context.weights.bombOwnerThreshold ?? 2;
  const bombOpponentThreshold = context.weights.bombOpponentThreshold ?? 2;
  const threat = ownerCount <= threatThreshold || opponentMin <= threatThreshold;

  // 队友之间不炸；只考虑普通牌。
  const pool = sameTeam ? legalMoves.filter((move) => !isBomb(move)) : legalMoves;
  if (!pool.length) return null;

  // 队友只剩 1 张、当前对手不是迫近胜利时，让队友先接。
  if (!threat && nextPlayer && nextPlayer.role === observation.role && nextPlayer.count <= 1) {
    return null;
  }

  // 用炸只看出牌者是否快出完、或是否有对手只剩 1~2 张，不再“任一对手 ≤4 张”就炸。
  const bombAllowed = !sameTeam
    && (ownerCount <= bombOwnerThreshold || opponentMin <= bombOpponentThreshold);
  const nonBombs = pool.filter((move) => !isBomb(move));

  if (threat) {
    context.allowBomb = true;
    return pickBest(pool, context, rng);
  }

  if (nonBombs.length) {
    // 不为接小牌把四张拆成对/三张；残局或对手只剩 1 张时才允许。
    const keepBombs = nonBombs.filter((move) => bombBreakCount(context.counts, move) === 0);
    if (keepBombs.length) return pickBest(keepBombs, context, rng);
    const mustBreak = context.handLength <= 6 || opponentMin <= 1;
    if (mustBreak) return pickBest(nonBombs, context, rng);
    return null;
  }

  // 只剩炸弹可压：出牌者逼近或对手只剩 1~3 张时才炸，否则留炸。
  if (bombAllowed) {
    context.allowBomb = true;
    return pickBest(pool, context, rng);
  }
  return null;
}

class HeuristicPolicy {
  constructor(weights = {}, valueModel = null, options = {}) {
    if (weights && weights.landlord && weights.farmer) {
      this.weights = {
        landlord: { ...DEFAULT_WEIGHTS, ...weights.landlord },
        farmer: { ...DEFAULT_WEIGHTS, ...weights.farmer },
      };
    } else {
      this.weights = {
        landlord: { ...DEFAULT_WEIGHTS, ...weights },
        farmer: { ...DEFAULT_WEIGHTS, ...weights },
      };
    }
    this.valueModel = valueModel;
    if (valueModel && valueModel.landlord && valueModel.farmer) {
      this.valueModels = {
        landlord: valueModel.landlord,
        farmer: valueModel.farmer,
      };
    } else {
      this.valueModels = {
        landlord: valueModel || null,
        farmer: valueModel || null,
      };
    }
    const endgameValueModel = options.endgameValueModel || null;
    if (endgameValueModel && endgameValueModel.landlord && endgameValueModel.farmer) {
      this.endgameValueModels = {
        landlord: endgameValueModel.landlord,
        farmer: endgameValueModel.farmer,
      };
    } else {
      this.endgameValueModels = {
        landlord: endgameValueModel || null,
        farmer: endgameValueModel || null,
      };
    }
    this.name = 'heuristic';
    this.enablePimc = options.pimc !== false;
    this.decompose = Boolean(options.decompose);
    this.planScoring = Boolean(options.planScoring);
    this.planScoringMaxCards = options.planScoringMaxCards || 99;
    this.planTieBreak = Boolean(options.planTieBreak);
    this.planFinish = Boolean(options.planFinish);
    this.pimcLeafModel = options.pimcLeafModel || null;
    this.pimcLeafMaxTurns = options.pimcLeafMaxTurns || 20;
    this.pimcLeafTotalCards = options.pimcLeafTotalCards || 24;
    this.rolloutPolicy = null;
  }

  scoreMoves(observation, moves = observation.legalMoves || []) {
    if (!moves.length) return [];
    const roleWeights = this.weights[observation.role] || this.weights.landlord;
    const context = {
      weights: roleWeights,
      counts: countsFromCards(observation.hand),
      hand: observation.hand,
      handLength: observation.hand.length,
      isLead: !observation.currentCombo,
      isFollow: Boolean(observation.currentCombo),
      allowBomb: false,
      protect: false,
      observation,
      planScoring: this.planScoring,
      planScoringMaxCards: this.planScoringMaxCards,
      planTieBreak: this.planTieBreak,
      valueModel: this.valueModels[observation.role] || null,
      endgameValueModel: this.endgameValueModels?.[observation.role] || null,
    };
    return moves.map((move) => ({ move, score: scoreMove(move, context) }));
  }

  chooseAction(observation, rng = Math.random) {
    let legalMoves = observation.legalMoves || [];
    if (this.decompose && legalMoves.length) {
      const extended = buildCandidateMoves(observation);
      if (extended.length) legalMoves = extended;
    }
    if (!legalMoves.length) return { action: 'pass' };

    const finishing = legalMoves.find((move) => move.cards.length === observation.hand.length);
    if (finishing) return { action: 'play', move: finishing };

    const roleWeights = this.weights[observation.role] || this.weights.landlord;
    const context = {
      weights: roleWeights,
      counts: countsFromCards(observation.hand),
      hand: observation.hand,
      handLength: observation.hand.length,
      isLead: !observation.currentCombo,
      isFollow: Boolean(observation.currentCombo),
      allowBomb: false,
      protect: false,
      observation,
      planScoring: this.planScoring,
      planScoringMaxCards: this.planScoringMaxCards,
      planTieBreak: this.planTieBreak,
      valueModel: this.valueModels[observation.role] || null,
      endgameValueModel: this.endgameValueModels?.[observation.role] || null,
    };

    if (this.enablePimc
      && observation.hand.length <= (roleWeights.pimcMaxCards || 0)
      && legalMoves.length > 1
      && (!roleWeights.pimcCriticalOnly || criticalEndgame(observation))) {
      if (!this.rolloutPolicy) {
        this.rolloutPolicy = makePolicy(this.weights, this.valueModel, { pimc: false });
      }
      if (roleWeights.pimcRolloutTeammatePassMode !== undefined
        && observation.role === 'farmer') {
        this.rolloutPolicy.weights.farmer.teammatePassMode = roleWeights.pimcRolloutTeammatePassMode;
      }
      const bigHand = observation.hand.length >= (roleWeights.pimcBigHandMinCards || 11);
      let candidateCount = roleWeights.pimcCandidates || 4;
      if (bigHand && roleWeights.pimcBigHandCandidates) {
        candidateCount = roleWeights.pimcBigHandCandidates;
      }
      const rankedMoves = legalMoves
        .map((move) => ({ move, score: scoreMove(move, context) }))
        .sort((left, right) => left.score - right.score)
        .slice(0, candidateCount)
        .map((item) => item.move);
      const leafModel = this.pimcLeafModel && this.pimcLeafModel[observation.role]
        ? this.pimcLeafModel[observation.role]
        : this.pimcLeafModel;
      let pimcWorlds = roleWeights.pimcWorlds || 6;
      if (bigHand && roleWeights.pimcBigHandWorlds) {
        // 大牌手的 PIMC rollout 很长，按手牌数降世界数控制单次延迟。
        pimcWorlds = roleWeights.pimcBigHandWorlds;
      }
      const endgame = chooseEndgameAction({
        observation,
        candidates: rankedMoves,
        passAllowed: Boolean(observation.currentCombo),
        rolloutPolicy: this.rolloutPolicy,
        worlds: pimcWorlds,
        referenceMove: rankedMoves[0] || null,
        minGain: roleWeights.pimcMinGain || 0,
        leafValue: leafModel,
        leafMaxTurns: this.pimcLeafMaxTurns,
        leafTotalCards: this.pimcLeafTotalCards,
      });
      if (endgame) return endgame;
    }

    if (observation.hand.length <= 10
      && !observation.currentCombo
      && hasOneCardOpponent(observation)) {
      return { action: 'play', move: chooseBlockLead(observation, legalMoves, context, rng) };
    }

    if (observation.hand.length <= 10) {
      const finishPlanner = this.planFinish ? finishPlanMoves : findFinishPlan;
      const owner = observation.currentCombo && observation.lastPlaySeat !== null
        ? observation.players[observation.lastPlaySeat]
        : null;
      const canUsePlan = !observation.currentCombo || (owner && owner.role !== observation.role);
      if (canUsePlan) {
        if (!observation.currentCombo) {
          const plan = finishPlanner(observation.hand, 3);
          if (plan && plan.length > 1) return { action: 'play', move: plan[0] };
        } else {
          const planned = [];
          for (const move of legalMoves) {
            const used = new Set(move.cards.map((card) => card.id));
            const remaining = observation.hand.filter((card) => !used.has(card.id));
            if (finishPlanner(remaining, 2)) planned.push(move);
          }
          if (planned.length) return { action: 'play', move: pickBest(planned, context, rng) };
        }
      }
    }

    let move = null;
    if (!observation.currentCombo) {
      move = chooseLead(observation, legalMoves, context, rng);
    } else {
      move = chooseFollow(observation, legalMoves, context, rng);
    }
    if (!move) return { action: 'pass' };
    return { action: 'play', move };
  }
}

function makePolicy(weights, valueModel = null, options = {}) {
  return new HeuristicPolicy(weights, valueModel, options);
}

module.exports = {
  DEFAULT_WEIGHTS,
  HeuristicPolicy,
  makePolicy,
  scoreMove,
  nextActiveSeat,
  countBombs,
  mainRankOf,
};
