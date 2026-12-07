'use strict';

const fs = require('fs');
const path = require('path');
const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const { extractFeatures, trainValueModel } = require('./value.js');
const { evaluateCandidates } = require('./pimc.js');

function loadWeights() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'weights.json'), 'utf8'));
    return data.weights || data;
  } catch (error) {
    return {};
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

function parseArgs() {
  const args = { games: 400, samples: 3, worlds: 3, seed: 20261211 };
  for (const arg of process.argv.slice(2)) {
    const match = /^--([^=]+)=(.+)$/.exec(arg);
    if (!match) continue;
    const value = Number(match[2]);
    if (Number.isFinite(value) && value > 0) args[match[1]] = value;
  }
  return args;
}

function main() {
  const args = parseArgs();
  const weights = loadWeights();
  const models = loadValueModel();
  const gamePolicy = makePolicy(weights, models, { pimc: false });
  const rolloutWeights = JSON.parse(JSON.stringify(weights));
  if (rolloutWeights.landlord) {
    rolloutWeights.landlord.valueWeight = 0;
    rolloutWeights.farmer.valueWeight = 0;
  } else {
    rolloutWeights.valueWeight = 0;
  }
  const rolloutPolicy = makePolicy(rolloutWeights, null, { pimc: false });
  const rowsByCamp = { landlord: [], farmer: [] };
  let games = 0;
  const start = Date.now();

  for (let seed = 1; seed <= args.games; seed += 1) {
    const result = playGame({
      seed: 55000000 + seed,
      policyFor: () => gamePolicy,
      onDecision: ({ observation, action }) => {
        if (observation.hand.length > 12) return;
        const legal = observation.legalMoves || [];
        if (legal.length < 2) return;

        const candidates = [];
        const seen = new Set();
        const add = (move) => {
          if (!move) return;
          const signature = `${move.combo.key}|${move.cards.map((card) => card.id).sort().join(',')}`;
          if (seen.has(signature)) return;
          seen.add(signature);
          candidates.push(move);
        };
        if (action && action.move) add(action.move);
        const rest = legal.filter((move) => move !== action.move);
        for (let index = rest.length - 1; index > 0; index -= 1) {
          const swap = Math.floor(Math.random() * (index + 1));
          const tmp = rest[index];
          rest[index] = rest[swap];
          rest[swap] = tmp;
        }
        for (const move of rest) {
          if (candidates.length >= args.samples) break;
          add(move);
        }
        if (candidates.length < 2) return;

        const evaluated = evaluateCandidates({
          observation,
          candidates,
          passAllowed: false,
          rolloutPolicy,
          worlds: args.worlds,
        });
        if (!evaluated) return;

        for (const item of evaluated.results) {
          const used = new Set(item.move.cards.map((card) => card.id));
          const afterHand = observation.hand.filter((card) => !used.has(card.id));
          rowsByCamp[observation.role].push({
            x: extractFeatures(observation, afterHand, item.move),
            y: (item.value + 1) / 2,
          });
        }
      },
    });
    if (result.winnerCamp) games += 1;
    if (seed % 10 === 0) {
      console.log(`进度: ${seed}/${args.games} 局, 样本 ${rowsByCamp.landlord.length + rowsByCamp.farmer.length}, ${Date.now() - start}ms`);
    }
  }

  const landlordFit = trainValueModel(rowsByCamp.landlord, { epochs: 20, batchSize: 256, learningRate: 0.3 });
  const farmerFit = trainValueModel(rowsByCamp.farmer, { epochs: 20, batchSize: 256, learningRate: 0.3 });
  const output = {
    trainedAt: new Date().toISOString(),
    labelMode: 'pimc-rollout',
    args,
    metrics: {
      games,
      all: rowsByCamp.landlord.length + rowsByCamp.farmer.length,
      landlord: landlordFit.metrics,
      farmer: farmerFit.metrics,
    },
    models: {
      landlord: landlordFit.model,
      farmer: farmerFit.model,
    },
    model: landlordFit.model,
  };
  const outputPath = path.join(__dirname, 'value-model.json');
  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), 'utf8');
  console.log('验证指标:', JSON.stringify(output.metrics, null, 2));
  console.log('已写入', outputPath);
}

if (require.main === module) main();
