'use strict';

const fs = require('fs');
const path = require('path');
const { playGame } = require('./simulator.js');
const { makePolicy, DEFAULT_WEIGHTS } = require('./policy.js');

const randomPolicy = {
  name: 'random',
  chooseAction(observation, rng = Math.random) {
    if (!observation.legalMoves.length) return { action: 'pass' };
    if (observation.currentCombo && rng() < 0.15) return { action: 'pass' };
    return {
      action: 'play',
      move: observation.legalMoves[Math.floor(rng() * observation.legalMoves.length)],
    };
  },
};

const singlePolicy = {
  name: 'single',
  chooseAction(observation) {
    if (!observation.currentCombo) {
      const single = observation.legalMoves
        .filter((move) => move.combo.type === 'single')
        .sort((a, b) => a.combo.mainRank - b.combo.mainRank)[0];
      return single ? { action: 'play', move: single } : { action: 'pass' };
    }
    if (observation.currentCombo.type !== 'single') return { action: 'pass' };
    const single = observation.legalMoves
      .filter((move) => move.combo.type === 'single')
      .sort((a, b) => a.combo.mainRank - b.combo.mainRank)[0];
    return single ? { action: 'play', move: single } : { action: 'pass' };
  },
};

function loadWeights() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'weights.json'), 'utf8'));
    return data.weights || data;
  } catch (error) {
    return { landlord: { ...DEFAULT_WEIGHTS }, farmer: { ...DEFAULT_WEIGHTS } };
  }
}

function loadValueModel() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'value-model.json'), 'utf8'));
    return data.models || data.model || data;
  } catch (error) {
    return null;
  }
}

function policyForCamp(agent, opponent, camp) {
  return (state, seat) => (state.roles[seat] === camp ? agent : opponent);
}

function evaluateMatchup(agent, opponent, camp, games, seedBase) {
  let wins = 0;
  let turns = 0;
  for (let index = 0; index < games; index += 1) {
    const result = playGame({
      seed: seedBase + index,
      policyFor: policyForCamp(agent, opponent, camp),
    });
    if (result.winnerCamp === camp) wins += 1;
    turns += result.turns;
  }
  return { winRate: wins / games, avgTurns: turns / games };
}

function main() {
  const games = Number(process.argv[2] || 200);
  const weights = loadWeights();
  const valueModel = loadValueModel();
  const agents = [
    { name: 'random', policy: randomPolicy },
    { name: 'single', policy: singlePolicy },
    { name: 'default', policy: makePolicy() },
    { name: 'trained-v2', policy: makePolicy(weights, valueModel) },
  ];

  const results = new Map();
  for (const agent of agents) {
    for (const opponent of agents) {
      if (agent.name === opponent.name) continue;
      const seedBase = 30000000 + agents.indexOf(agent) * 1000000 + agents.indexOf(opponent) * 100000;
      const asLandlord = evaluateMatchup(agent.policy, opponent.policy, 'landlord', games, seedBase);
      const asFarmer = evaluateMatchup(agent.policy, opponent.policy, 'farmer', games, seedBase + 50000);
      results.set(`${agent.name}|${opponent.name}`, { asLandlord, asFarmer });
    }
  }

  const rows = agents.map((agent) => {
    const opponents = agents.filter((item) => item.name !== agent.name);
    let landlordWR = 0;
    let farmerWR = 0;
    for (const opponent of opponents) {
      const result = results.get(`${agent.name}|${opponent.name}`);
      landlordWR += result.asLandlord.winRate;
      farmerWR += result.asFarmer.winRate;
    }
    landlordWR /= opponents.length;
    farmerWR /= opponents.length;
    return {
      agent: agent.name,
      landlordWR,
      farmerWR,
      overall: (landlordWR + farmerWR) / 2,
    };
  });

  console.log(`联赛：每个对阵 ${games} 局/阵营`);
  console.log('对阵明细（A 视角）:');
  for (const [key, value] of results.entries()) {
    console.log(
      `${key.padEnd(24)} 地主 ${(value.asLandlord.winRate * 100).toFixed(1)}%  `
      + `农民 ${(value.asFarmer.winRate * 100).toFixed(1)}%`,
    );
  }
  console.log('\n平均胜率:');
  console.table(rows.map((row) => ({
    agent: row.agent,
    landlord: `${(row.landlordWR * 100).toFixed(1)}%`,
    farmer: `${(row.farmerWR * 100).toFixed(1)}%`,
    overall: `${(row.overall * 100).toFixed(1)}%`,
  })));
}

if (require.main === module) main();

module.exports = {
  randomPolicy,
  singlePolicy,
  evaluateMatchup,
};
