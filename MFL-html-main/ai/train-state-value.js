'use strict';

// 收集“任意时刻局面 → 本阵营最终胜负”样本，训练 state-value 模型。
// 数据来自纯启发式自博弈（PIMC 关闭），快且与落子分布接近。
//
// 用法：
//   node ai/train-state-value.js --modes=six3,twelve6 --games=3000 --out=state-value.json

const fs = require('fs');
const path = require('path');
const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const { extractStateFeatures, trainStateModel } = require('./state-value.js');

function parseArgs(argv) {
  const args = {};
  for (const item of argv.slice(2)) {
    const match = item.match(/^--([^=]+)(?:=(.*))?$/);
    if (!match) continue;
    args[match[1]] = match[2] === undefined ? true : match[2];
  }
  return args;
}

function heuristicWeights() {
  return {
    landlord: { valueWeight: 0, pimcMaxCards: 0, endgameValueWeight: 0 },
    farmer: { valueWeight: 0, pimcMaxCards: 0, endgameValueWeight: 0 },
  };
}

function collectMode(modeId, games, seed) {
  const policy = makePolicy(heuristicWeights(), null, { pimc: false });
  const rows = [];
  for (let game = 0; game < games; game += 1) {
    const gameIndex = game;
    const buffer = [];
    const result = playGame({
      seed: seed + game,
      modeId,
      maxTurns: 5000,
      policyFor: () => policy,
      onDecision: ({ observation }) => {
        buffer.push({
          x: extractStateFeatures(observation),
          role: observation.role,
        });
      },
    });
    if (!result.winnerCamp) continue;
    for (const row of buffer) {
      rows.push({
        x: row.x,
        role: row.role,
        y: row.role === result.winnerCamp ? 1 : 0,
        game: gameIndex,
      });
    }
  }
  return rows;
}

function trainMode(rows) {
  const byRole = { landlord: [], farmer: [] };
  for (const row of rows) byRole[row.role].push(row);
  const models = {};
  const metrics = {};
  for (const role of ['landlord', 'farmer']) {
    const roleRows = byRole[role];
    if (roleRows.length < 200) continue;
    // 按对局切分，避免同一局相邻决策泄漏
    const gameIds = [...new Set(roleRows.map((row) => row.game))];
    const splitGame = gameIds[Math.floor(gameIds.length * 0.85)];
    const trainRows = roleRows.filter((row) => row.game < splitGame);
    const testRows = roleRows.filter((row) => row.game >= splitGame);
    const trained = trainStateModel(trainRows, {
      trainRows,
      testRows,
      epochs: 30,
      learningRate: 0.08,
      l2: 0.001,
    });
    models[role] = trained.model;
    metrics[role] = trained.metrics;
  }
  return { models, metrics };
}

function main() {
  const args = parseArgs(process.argv);
  const modes = args.modes ? String(args.modes).split(',') : ['six3', 'twelve6'];
  const games = Math.max(100, Number(args.games || 3000));
  const seed = Number(args.seed || 96000000);
  const out = args.out || 'state-value.json';
  const output = {};
  for (const modeId of modes) {
    const startedAt = Date.now();
    const rows = collectMode(modeId, games, seed);
    const trained = trainMode(rows);
    output[modeId] = trained;
    const summary = Object.entries(trained.metrics)
      .map(([role, item]) => `${role} acc=${(item.accuracy * 100).toFixed(2)}% brier=${item.brier.toFixed(4)} rows=${item.rows}`)
      .join(' | ');
    console.log(`${modeId}: ${rows.length} rows  ${summary}  ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
  }
  output.trainedAt = new Date().toISOString();
  output.games = games;
  output.seed = seed;
  fs.writeFileSync(path.join(__dirname, out), JSON.stringify(output, null, 2));
  console.log(`written ${path.join(__dirname, out)}`);
}

if (require.main === module) main();

module.exports = { collectMode, trainMode };
