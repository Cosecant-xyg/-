'use strict';

const { chooseEndgameAction } = require('./pimc.js');

function shouldUseFarmerPimc(observation, options = {}) {
  if (observation.modeId !== 'twelve6') return false;
  if (observation.role !== 'farmer') return false;
  const maxCards = options.maxCards === undefined ? 6 : options.maxCards;
  return observation.hand.length > 0 && observation.hand.length <= maxCards;
}

function candidateMoves(observation, policy, limit = 3) {
  if (!policy || typeof policy.scoreMoves !== 'function') {
    return (observation.legalMoves || []).slice(0, limit);
  }
  return policy.scoreMoves(observation, observation.legalMoves || [])
    .sort((left, right) => left.score - right.score)
    .slice(0, limit)
    .map((item) => item.move);
}

/**
 * 12 人农民终局 PIMC：只在自己手牌较少时启用。
 * 通过公开信息采样其他 11 家手牌，再用启发式 rollout 评估候选动作。
 */
function chooseFarmerPimcAction(observation, policy, options = {}) {
  if (!shouldUseFarmerPimc(observation, options)) return null;
  const candidates = candidateMoves(observation, policy, options.candidates || 3);
  if (!candidates.length && !observation.currentCombo) return null;
  return chooseEndgameAction({
    observation,
    candidates,
    passAllowed: Boolean(observation.currentCombo),
    rolloutPolicy: policy,
    worlds: options.worlds || 3,
  });
}

module.exports = { shouldUseFarmerPimc, chooseFarmerPimcAction, candidateMoves };
