'use strict';

const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const { chooseFarmerPimcAction } = require('./twelve-farmer-pimc.js');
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

function baseWeights() {
  const weights = JSON.parse(JSON.stringify(weightData.weights));
  for (const role of ['landlord', 'farmer']) {
    weights[role].valueWeight = 0;
    weights[role].pimcMaxCards = 0;
  }
  return weights;
}

function evaluate({ games, seed, maxCards = 6, worlds = 3, candidates = 3, usePimc = true }) {
  const weights = baseWeights();
  const landlord = makePolicy(weights);
  const farmer = makePolicy(weights);
  const farmerPimc = {
    chooseAction(observation) {
      const fallback = farmer.chooseAction(observation, Math.random);
      if (!usePimc) return fallback;
      if (observation.hand.length <= maxCards) decisions += 1;
      const action = chooseFarmerPimcAction(observation, farmer, { maxCards, worlds, candidates });
      return action || fallback;
    },
  };
  let farmerWins = 0;
  let landlordWins = 0;
  let unfinished = 0;
  let turns = 0;
  let decisions = 0;
  for (let index = 0; index < games; index += 1) {
    const game = playGame({
      seed: seed + index,
      modeId: 'twelve6',
      maxTurns: 5000,
      policyFor: (state, seat) => {
        if (state.roles[seat] !== 'farmer') return landlord;
        return farmerPimc;
      },
    });
    turns += game.turns;
    if (game.winnerCamp === 'farmer') farmerWins += 1;
    else if (game.winnerCamp === 'landlord') landlordWins += 1;
    else unfinished += 1;
  }
  const finished = farmerWins + landlordWins;
  return {
    games,
    maxCards,
    worlds,
    candidates,
    usePimc,
    farmerWins,
    landlordWins,
    unfinished,
    farmerRate: finished ? farmerWins / finished : 0,
    avgTurns: finished ? turns / finished : 0,
    endgameDecisions: decisions,
  };
}

function main() {
  const args = parseArgs(process.argv);
  const games = Math.max(1, Number(args.games || 40));
  const seed = Number(args.seed || 97000000);
  const maxCards = Math.max(2, Number(args.maxCards || 6));
  const worlds = Math.max(1, Number(args.worlds || 3));
  const candidates = Math.max(1, Number(args.candidates || 3));
  const base = evaluate({ games, seed, maxCards, worlds, candidates, usePimc: false });
  const pimc = evaluate({ games, seed, maxCards, worlds, candidates, usePimc: true });
  console.log(JSON.stringify({ base, pimc }, null, 2));
}

if (require.main === module) main();

module.exports = { evaluate };
