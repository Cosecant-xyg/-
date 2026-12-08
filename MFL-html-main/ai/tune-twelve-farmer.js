'use strict';

const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const weightData = require('./weights.json');

function parseArgs(argv) {
  const args = {};
  for (const item of argv.slice(2)) {
    const match = item.match(/^--([^=]+)(?:=(.*))?$/);
    if (!match) continue;
    args[match[1]] = match[2] === undefined ? true : match[2];
  }
  return args;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function baseWeights() {
  const weights = clone(weightData.weights);
  for (const role of ['landlord', 'farmer']) {
    weights[role].valueWeight = 0;
    weights[role].pimcMaxCards = 0;
  }
  return weights;
}

function evaluate({ games, seed, overrides = {} }) {
  const weights = baseWeights();
  Object.assign(weights.farmer, overrides);
  const landlordPolicy = makePolicy(weights);
  const farmerPolicy = makePolicy(weights);
  let farmerWins = 0;
  let landlordWins = 0;
  let unfinished = 0;
  let turns = 0;
  for (let index = 0; index < games; index += 1) {
    const game = playGame({
      seed: seed + index,
      modeId: 'twelve6',
      maxTurns: 5000,
      policyFor: (state, seat) => (state.roles[seat] === 'farmer' ? farmerPolicy : landlordPolicy),
    });
    turns += game.turns;
    if (game.winnerCamp === 'farmer') farmerWins += 1;
    else if (game.winnerCamp === 'landlord') landlordWins += 1;
    else unfinished += 1;
  }
  const finished = farmerWins + landlordWins;
  return {
    games,
    farmerWins,
    landlordWins,
    unfinished,
    farmerRate: finished ? farmerWins / finished : 0,
    avgTurns: finished ? turns / finished : 0,
  };
}

function search({ games, seed, passes }) {
  const dimensions = [
    ['teammatePassMode', [0, 1]],
    ['threatThreshold', [2, 3, 4, 5, 7]],
    ['breakBomb', [5, 10, 15, 20, 30]],
    ['bombOpponentThreshold', [1, 2, 3]],
    ['bombOwnerThreshold', [4, 7]],
    ['cardsShed', [0.2, 0.45, 0.7]],
  ];
  const current = {};
  let baseline = evaluate({ games, seed, overrides: current });
  console.log(`baseline farmer=${(baseline.farmerRate * 100).toFixed(2)}%`);
  const history = [];
  for (let pass = 0; pass < passes; pass += 1) {
    for (const [key, values] of dimensions) {
      let bestValue = current[key];
      let best = null;
      for (const value of values) {
        if (value === current[key]) continue;
        const candidate = { ...current, [key]: value };
        const result = evaluate({ games, seed, overrides: candidate });
        console.log(`pass ${pass + 1} ${key}=${value} farmer=${(result.farmerRate * 100).toFixed(2)}%`);
        if (!best || result.farmerRate > best.result.farmerRate) {
          best = { value, result };
        }
      }
      if (best && best.result.farmerRate > baseline.farmerRate) {
        current[key] = best.value;
        baseline = best.result;
        history.push({ key, value: best.value, farmerRate: best.result.farmerRate });
        console.log(`  -> keep ${key}=${best.value}`);
      }
    }
  }
  return { current, baseline, history };
}

function main() {
  const args = parseArgs(process.argv);
  const games = Math.max(20, Number(args.games || 100));
  const seed = Number(args.seed || 96000000);
  const passes = Math.max(1, Number(args.passes || 2));
  const result = search({ games, seed, passes });
  const validationSeed = seed + 100000;
  const validationBase = evaluate({ games: Math.max(300, games * 2), seed: validationSeed, overrides: {} });
  const validationBest = evaluate({
    games: Math.max(300, games * 2),
    seed: validationSeed,
    overrides: result.current,
  });
  const accepted = validationBest.farmerRate > validationBase.farmerRate;
  console.log(JSON.stringify({
    screening: result.current,
    screeningRate: result.baseline.farmerRate,
    validationBase,
    validationBest,
    accepted,
    deployed: accepted ? result.current : {},
    history: result.history,
  }, null, 2));
}

if (require.main === module) main();

module.exports = { evaluate };
