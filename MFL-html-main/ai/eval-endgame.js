'use strict';

const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const { loadWeights, loadValueModel, loadEndgameValueModel } = require('./agent.js');

function parseArgs(argv) {
  const args = {};
  for (const item of argv.slice(2)) {
    const match = item.match(/^--([^=]+)(?:=(.*))?$/);
    if (!match) continue;
    args[match[1]] = match[2] === undefined ? true : match[2];
  }
  return args;
}

function disableEndgame(weights) {
  const copy = JSON.parse(JSON.stringify(weights));
  for (const role of ['landlord', 'farmer']) {
    copy[role].pimcMaxCards = 0;
    copy[role].endgameValueWeight = 0;
  }
  return copy;
}

function buildWeights(modeId, enabledRole) {
  const weights = JSON.parse(JSON.stringify(loadWeights(modeId)));
  for (const role of ['landlord', 'farmer']) {
    if (enabledRole !== 'both' && enabledRole !== role) {
      weights[role].pimcMaxCards = 0;
      weights[role].endgameValueWeight = 0;
    }
  }
  return weights;
}

function evaluate({ modeId = 'six3', role = 'both', games = 300, seed = 99110000, endgame = true } = {}) {
  const weights = endgame ? buildWeights(modeId, role) : disableEndgame(loadWeights(modeId));
  const policy = makePolicy(weights, loadValueModel(), {
    endgameValueModel: endgame ? loadEndgameValueModel(modeId) : null,
  });
  let landlordWins = 0;
  let farmerWins = 0;
  let unfinished = 0;
  const started = Date.now();
  for (let index = 0; index < games; index += 1) {
    const game = playGame({
      seed: seed + index,
      modeId,
      policyFor: () => policy,
      maxTurns: 5000,
    });
    if (game.winnerCamp === 'landlord') landlordWins += 1;
    else if (game.winnerCamp === 'farmer') farmerWins += 1;
    else unfinished += 1;
  }
  return {
    modeId,
    role,
    endgame,
    games,
    seed,
    landlordWins,
    farmerWins,
    unfinished,
    landlordRate: landlordWins / games,
    farmerRate: farmerWins / games,
    roleRate: role === 'landlord'
      ? landlordWins / games
      : (role === 'farmer' ? farmerWins / games : (landlordWins + farmerWins) / games),
    ms: Date.now() - started,
  };
}

function main() {
  const args = parseArgs(process.argv);
  const modes = args.modes ? String(args.modes).split(',') : ['six3', 'twelve6'];
  const games = Math.max(1, Number(args.games || 300));
  const seed = Number(args.seed || 99110000);
  const roles = args.role ? [String(args.role)] : ['landlord', 'farmer'];
  const results = [];
  for (const modeId of modes) {
    const baseline = evaluate({ modeId, role: 'both', games, seed, endgame: false });
    for (const role of roles) {
      const candidate = evaluate({ modeId, role, games, seed, endgame: true });
      const baseRole = role === 'landlord' ? baseline.landlordRate : baseline.farmerRate;
      const candidateRole = role === 'landlord' ? candidate.landlordRate : candidate.farmerRate;
      results.push({ modeId, role, baseline: baseRole, candidate: candidateRole, delta: candidateRole - baseRole, games, seed });
      console.log(`${modeId} ${role.padEnd(8)} base=${(baseRole * 100).toFixed(2)}% endgame=${(candidateRole * 100).toFixed(2)}% delta=${((candidateRole - baseRole) * 100).toFixed(2)}pp`);
    }
  }
  if (args.json) console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) main();

module.exports = { evaluate };
