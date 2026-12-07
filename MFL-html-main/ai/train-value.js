'use strict';

const fs = require('fs');
const path = require('path');
const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const { extractFeatures, trainValueModel } = require('./value.js');

function loadWeights() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'weights.json'), 'utf8'));
    return data.weights || data;
  } catch (error) {
    return {};
  }
}

function parseArgs() {
  const args = { games: 300, samples: 5, seed: 20261210 };
  for (const arg of process.argv.slice(2)) {
    const match = /^--([^=]+)=(.+)$/.exec(arg);
    if (!match) continue;
    const value = Number(match[2]);
    if (Number.isFinite(value)) args[match[1]] = value;
  }
  return args;
}

function main() {
  const args = parseArgs();
  const weights = loadWeights();
  const policy = makePolicy(weights, null, { pimc: false });
  const rows = [];
  const rowsByCamp = { landlord: [], farmer: [] };
  let games = 0;
  const start = Date.now();

  for (let seed = 1; seed <= args.games; seed += 1) {
    let gameRows = [];
    const result = playGame({
      seed: 50000000 + seed,
      policyFor: () => policy,
      onDecision: ({ observation, action }) => {
        const legal = observation.legalMoves || [];
        if (!legal.length) return;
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
        const shuffled = legal.slice();
        for (let index = shuffled.length - 1; index > 0; index -= 1) {
          const swap = Math.floor(Math.random() * (index + 1));
          [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
        }
        for (const move of shuffled) {
          if (candidates.length >= args.samples) break;
          add(move);
        }
        for (const move of candidates) {
          const used = new Set(move.cards.map((card) => card.id));
          const afterHand = observation.hand.filter((card) => !used.has(card.id));
          gameRows.push({
            x: extractFeatures(observation, afterHand, move),
            camp: observation.role,
          });
        }
      },
    });
    if (!result.winnerCamp) continue;
    for (const row of gameRows) {
      const target = {
        x: row.x,
        y: result.winnerCamp === row.camp ? 1 : 0,
      };
      rows.push(target);
      rowsByCamp[row.camp].push(target);
    }
    games += 1;
    if (seed % 25 === 0) {
      console.log(`进度: ${seed}/${args.games} 局, 样本 ${rows.length}, ${Date.now() - start}ms`);
    }
  }

  console.log(`收集完成: ${games} 局, ${rows.length} 条样本, ${Date.now() - start}ms`);
  const landlordFit = trainValueModel(rowsByCamp.landlord, { epochs: 20, batchSize: 256, learningRate: 0.3 });
  const farmerFit = trainValueModel(rowsByCamp.farmer, { epochs: 20, batchSize: 256, learningRate: 0.3 });
  const output = {
    trainedAt: new Date().toISOString(),
    args,
    metrics: {
      all: rows.length,
      landlord: landlordFit.metrics,
      farmer: farmerFit.metrics,
    },
    models: {
      landlord: landlordFit.model,
      farmer: farmerFit.model,
    },
    // 兼容旧读取方：默认给地主模型。
    model: landlordFit.model,
  };
  const outputPath = path.join(__dirname, 'value-model.json');
  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), 'utf8');
  console.log('验证指标:', output.metrics);
  console.log('已写入', outputPath);
}

if (require.main === module) main();
