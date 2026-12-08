'use strict';

const fs = require('fs');
const path = require('path');
const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const { extractFeatures, trainValueModel } = require('./value.js');
const weightData = require('./weights.json');

function parseArgs() {
  const args = { modes: 'six3,twelve6', games: 500, samples: 4, seed: 20261211, maxCards: 8 };
  for (const item of process.argv.slice(2)) {
    const m = /^--([^=]+)=(.+)$/.exec(item);
    if (!m) continue;
    const n = Number(m[2]);
    if (Number.isFinite(n)) args[m[1]] = n;
    else args[m[1]] = m[2];
  }
  return args;
}

function main() {
  const args = parseArgs();
  const modes = String(args.modes).split(',').filter(Boolean);
  const weights = JSON.parse(JSON.stringify(weightData.weights));
  const productionTeacher = args.teacher === 'production';
  for (const role of ['landlord', 'farmer']) {
    if (!productionTeacher) weights[role].valueWeight = 0;
    weights[role].pimcMaxCards = 0;
    weights[role].endgameValueWeight = 0;
  }
  const policy = makePolicy(weights);
  const rowsByRole = { landlord: [], farmer: [] };
  const stats = { games: 0, decisions: 0, rows: 0 };
  const started = Date.now();

  for (const modeId of modes) {
    for (let index = 0; index < args.games; index += 1) {
      const gameRows = [];
      const result = playGame({
        seed: args.seed + index + (modeId === 'twelve6' ? 1000000 : 0),
        modeId,
        policyFor: () => policy,
        onDecision: ({ observation, action }) => {
          if (observation.hand.length > args.maxCards) return;
          const legal = observation.legalMoves || [];
          if (!legal.length) return;
          stats.decisions += 1;
          const candidates = [];
          const seen = new Set();
          const add = (move) => {
            if (!move) return;
            const sig = `${move.combo.key}|${move.cards.map((c) => c.id).sort().join(',')}`;
            if (seen.has(sig)) return;
            seen.add(sig);
            candidates.push(move);
          };
          if (action && action.move) add(action.move);
          const shuffled = legal.slice();
          for (let i = shuffled.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
          }
          for (const move of shuffled) {
            if (candidates.length >= args.samples) break;
            add(move);
          }
          for (const move of candidates) {
            const used = new Set(move.cards.map((c) => c.id));
            const afterHand = observation.hand.filter((c) => !used.has(c.id));
            gameRows.push({
              x: extractFeatures(observation, afterHand, move),
              role: observation.role,
            });
          }
        },
      });
      if (!result.winnerCamp) continue;
      for (const row of gameRows) {
        rowsByRole[row.role].push({
          x: row.x,
          y: result.winnerCamp === row.role ? 1 : 0,
        });
      }
      stats.games += 1;
      stats.rows += gameRows.length;
      if ((index + 1) % 100 === 0) {
        console.log(`${modeId} ${index + 1}/${args.games} games, rows=${stats.rows}, ${Date.now() - started}ms`);
      }
    }
  }

  const landlordFit = trainValueModel(rowsByRole.landlord, { epochs: 24, batchSize: 256, learningRate: 0.25 });
  const farmerFit = trainValueModel(rowsByRole.farmer, { epochs: 24, batchSize: 256, learningRate: 0.25 });
  const output = {
    trainedAt: new Date().toISOString(),
    args,
    stats,
    metrics: {
      landlord: landlordFit.metrics,
      farmer: farmerFit.metrics,
    },
    models: {
      landlord: landlordFit.model,
      farmer: farmerFit.model,
    },
  };
  const out = path.join(__dirname, String(args.out || 'value-endgame.json'));
  fs.writeFileSync(out, JSON.stringify(output, null, 2), 'utf8');
  console.log('saved', out, output.metrics, stats);
}

if (require.main === module) main();


