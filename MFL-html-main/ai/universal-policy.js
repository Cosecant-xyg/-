'use strict';

const { predict } = require('./universal-model.js');
const {
  extractStateFeatures, extractActionFeatures, ACTION_NAMES,
} = require('./universal-features.js');

/**
 * 通用 action-value 策略：对每个合法动作打分，取最高分。
 * 只负责“在合法动作里选”，不改变出牌规则；模型异常时由 agent 回退启发式。
 * 可传入启发式策略作为先验，避免小样本模型一上来就把已有强度打崩。
 */
function chooseUniversalAction(observation, legalMoves, model, options = {}) {
  if (!model || model.inputSize === undefined) return null;
  if (!Array.isArray(legalMoves) || !legalMoves.length) {
    return observation.currentCombo ? { action: 'pass' } : null;
  }
  const state = extractStateFeatures(observation);
  if (state.values.length + ACTION_NAMES.length !== model.inputSize) return null;

  let heuristicQuality = null;
  let passQuality = 0.5;
  if (options.heuristicPolicy && typeof options.heuristicPolicy.scoreMoves === 'function') {
    const scored = options.heuristicPolicy.scoreMoves(observation, legalMoves);
    if (scored.length === legalMoves.length) {
      const values = scored.map((item) => item.score);
      const min = Math.min(...values);
      const max = Math.max(...values);
      heuristicQuality = scored.map((item) => (
        max > min ? 1 - (item.score - min) / (max - min) : 0.5
      ));
    }
    const heuristicAction = options.heuristicAction
      || options.heuristicPolicy.chooseAction(observation, () => 0.5);
    // 启发式选择“过牌”时，给 pass 一个明确的高先验，避免通用模型
    // 在没把握时用炸弹/大牌硬接。
    passQuality = heuristicAction && heuristicAction.action === 'pass' ? 1 : 0;
  }

  const candidates = legalMoves.map((move, index) => ({
    action: 'play',
    move,
    heuristic: heuristicQuality ? heuristicQuality[index] : 0.5,
    heuristicChosen: Boolean(
      options.heuristicAction
      && options.heuristicAction.action === 'play'
      && options.heuristicAction.move
      && options.heuristicAction.move.cards.length === move.cards.length
      && options.heuristicAction.move.cards.every((card, cardIndex) => (
        card.id === move.cards[cardIndex].id
      )),
    ),
  }));
  if (observation.currentCombo) {
    candidates.push({
      action: 'pass',
      heuristic: passQuality,
      heuristicChosen: Boolean(options.heuristicAction && options.heuristicAction.action === 'pass'),
    });
  }
  const roleWeight = options.heuristicWeights && options.heuristicWeights[observation.role] !== undefined
    ? options.heuristicWeights[observation.role]
    : (options.heuristicWeight || 0);
  const chosenWeight = options.heuristicActionWeight || 0;
  let best = null;
  let bestValue = -Infinity;
  for (const candidate of candidates) {
    const actionFeatures = extractActionFeatures(observation, candidate, state);
    const features = state.values.concat(actionFeatures);
    const prediction = predict(model, features, observation.role);
    const value = prediction.win
      + (options.scoreWeight || 0.05) * prediction.score
      + roleWeight * candidate.heuristic
      + (candidate.heuristicChosen ? chosenWeight : 0);
    if (value > bestValue + 1e-9) {
      bestValue = value;
      best = { ...candidate, value };
    }
  }
  if (!best) return null;
  if (best.action === 'pass') return { action: 'pass' };
  return { action: 'play', move: best.move };
}

module.exports = { chooseUniversalAction };
