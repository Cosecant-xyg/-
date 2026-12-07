'use strict';

const fs = require('fs');
const path = require('path');
const { playGame } = require('./simulator.js');
const { DEFAULT_WEIGHTS, makePolicy } = require('./policy.js');

const WEIGHT_KEYS = ['afterMoves', 'cardsShed', 'mainRank', 'bomb', 'highUsed', 'breakBomb'];
const LIMITS = {
  afterMoves: [4, 30],
  cardsShed: [0, 1.5],
  mainRank: [0, 0.6],
  bomb: [2, 80],
  highUsed: [0, 6],
  breakBomb: [0, 30],
};

function defaultRoleWeights() {
  return {
    landlord: { ...DEFAULT_WEIGHTS },
    farmer: { ...DEFAULT_WEIGHTS },
  };
}

const randomPolicy = {
  name: 'random',
  chooseAction(observation, rng = Math.random) {
    if (!observation.legalMoves.length) return { action: 'pass' };
    if (observation.currentCombo && rng() < 0.15) return { action: 'pass' };
    const move = observation.legalMoves[Math.floor(rng() * observation.legalMoves.length)];
    return { action: 'play', move };
  },
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function mutate(weights, sigma, rng) {
  const next = { ...weights };
  for (const key of WEIGHT_KEYS) {
    const [min, max] = LIMITS[key];
    const factor = 1 + (rng() * 2 - 1) * sigma;
    next[key] = clamp(weights[key] * factor, min, max);
  }
  return next;
}

function policyForCamp(candidateWeights, baselineWeights, candidateCamp) {
  const candidate = makePolicy(candidateWeights, null, { pimc: false });
  const baseline = makePolicy(baselineWeights, null, { pimc: false });
  return (state, seat) => (state.roles[seat] === candidateCamp ? candidate : baseline);
}

function evaluateCamp(candidateWeights, baselineWeights, camp, games, seedBase) {
  let wins = 0;
  let turns = 0;
  for (let index = 0; index < games; index += 1) {
    const result = playGame({
      seed: seedBase + index,
      policyFor: policyForCamp(candidateWeights, baselineWeights, camp),
    });
    if (result.winnerCamp === camp) wins += 1;
    turns += result.turns;
  }
  return {
    winRate: wins / games,
    avgTurns: turns / games,
  };
}

function evaluateBoth(candidateWeights, baselineWeights, games, seedBase) {
  const landlord = evaluateCamp(candidateWeights, baselineWeights, 'landlord', games, seedBase);
  const farmer = evaluateCamp(candidateWeights, baselineWeights, 'farmer', games, seedBase + 200000);
  return {
    landlordWR: landlord.winRate,
    farmerWR: farmer.winRate,
    landlordTurns: landlord.avgTurns,
    farmerTurns: farmer.avgTurns,
  };
}

function evaluateVsRandom(weights, games, seedBase) {
  let landlordWins = 0;
  let farmerWins = 0;
  for (let index = 0; index < games; index += 1) {
    const landlord = playGame({
      seed: seedBase + index,
      policyFor: (state, seat) => (
        state.roles[seat] === 'landlord' ? makePolicy(weights) : randomPolicy
      ),
    });
    if (landlord.winnerCamp === 'landlord') landlordWins += 1;

    const farmer = playGame({
      seed: seedBase + 200000 + index,
      policyFor: (state, seat) => (
        state.roles[seat] === 'farmer' ? makePolicy(weights) : randomPolicy
      ),
    });
    if (farmer.winnerCamp === 'farmer') farmerWins += 1;
  }
  return {
    landlordWR: landlordWins / games,
    farmerWR: farmerWins / games,
  };
}

function trainRole(role, args, rng) {
  const seedBase = role === 'landlord' ? 1000000 : 2000000;
  const defaults = defaultRoleWeights();
  const initialBaseline = evaluateCamp(defaults, defaults, role, args.games, seedBase);
  console.log(`[${role}] 默认 对 默认:`, initialBaseline);

  let bestWeights = { ...defaults[role] };
  let bestWinRate = initialBaseline.winRate;
  let bestScore = 0;

  for (let generation = 1; generation <= args.generations; generation += 1) {
    const generationSeed = seedBase + generation * 20000;
    const baseline = evaluateCamp(defaults, defaults, role, args.games, generationSeed);
    let generationBest = null;
    let generationBestRate = -Infinity;
    let generationBestScore = -Infinity;

    for (let mutant = 0; mutant < args.mutants; mutant += 1) {
      const weights = mutant === 0 ? { ...bestWeights } : mutate(bestWeights, 0.18, rng);
      const candidate = {
        ...defaults,
        [role]: weights,
      };
      const result = evaluateCamp(candidate, defaults, role, args.games, generationSeed);
      const score = result.winRate - baseline.winRate;
      if (score > generationBestScore) {
        generationBestScore = score;
        generationBestRate = result.winRate;
        generationBest = weights;
      }
      console.log(`[${role}] gen ${generation} mutant ${mutant}:`, result, 'score', score.toFixed(4));
    }

    if (generationBestScore > bestScore) {
      bestScore = generationBestScore;
      bestWinRate = generationBestRate;
      bestWeights = generationBest;
    }
    console.log(`[${role}] gen ${generation} best: WR=${bestWinRate.toFixed(4)} score=${bestScore.toFixed(4)}`);
  }

  return {
    weights: bestWeights,
    baselineWR: initialBaseline.winRate,
    bestWR: bestWinRate,
    score: bestScore,
  };
}

function parseArgs() {
  const args = { games: 120, generations: 5, mutants: 4, seed: 20261207 };
  for (const arg of process.argv.slice(2)) {
    const match = /^--([^=]+)=(.+)$/.exec(arg);
    if (!match) continue;
    const key = match[1];
    const value = Number(match[2]);
    if (Number.isFinite(value)) args[key] = value;
  }
  return args;
}

function main() {
  const args = parseArgs();
  let rngState = args.seed >>> 0;
  const rng = () => {
    rngState = (rngState + 0x6d2b79f5) | 0;
    let t = rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  console.log('训练参数:', args);
  const start = Date.now();
  const defaults = defaultRoleWeights();
  const baseline = evaluateBoth(defaults, defaults, args.games, 1000000);
  console.log('默认权重基线:', baseline);

  const landlord = trainRole('landlord', args, rng);
  const farmer = trainRole('farmer', args, rng);
  const best = {
    landlord: landlord.weights,
    farmer: farmer.weights,
  };

  const finalMetrics = evaluateBoth(best, defaults, Math.max(80, args.games), 3000000);
  const vsRandom = evaluateVsRandom(best, Math.max(60, Math.floor(args.games / 2)), 4000000);

  const output = {
    trainedAt: new Date().toISOString(),
    args,
    defaultWeights: defaults,
    weights: best,
    baseline: {
      ...baseline,
      landlordDefaultWR: landlord.baselineWR,
      farmerDefaultWR: farmer.baselineWR,
    },
    trained: {
      landlordWR: landlord.bestWR,
      farmerWR: farmer.bestWR,
      landlordScore: landlord.score,
      farmerScore: farmer.score,
      finalMetrics,
    },
    vsRandom,
    elapsedMs: Date.now() - start,
  };
  const outputPath = path.join(__dirname, 'weights.json');
  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), 'utf8');

  console.log('最佳地主权重:', best.landlord);
  console.log('最佳农民权重:', best.farmer);
  console.log('训练后对默认:', finalMetrics);
  console.log('对随机:', vsRandom);
  console.log('已写入', outputPath);
}

if (require.main === module) main();

module.exports = {
  randomPolicy,
  mutate,
  evaluateCamp,
  evaluateBoth,
  evaluateVsRandom,
};
