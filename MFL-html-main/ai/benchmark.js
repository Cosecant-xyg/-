'use strict';

const fs = require('fs');
const path = require('path');
const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');

function loadJson(file) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, file), 'utf8'));
}

function wilson(wins, total, z = 1.96) {
  if (!total) return { low: 0, high: 0 };
  const p = wins / total;
  const denominator = 1 + (z * z) / total;
  const center = (p + (z * z) / (2 * total)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / denominator;
  return { low: Math.max(0, center - margin), high: Math.min(1, center + margin) };
}

function parseArgs() {
  const args = { batches: 5, games: 2000, seed: 70000000 };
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
  const weightsData = loadJson('weights.json');
  const valueData = loadJson('value-model.json');
  const weights = weightsData.weights || weightsData;
  const models = valueData.models || valueData.model || valueData;
  const policy = makePolicy(weights, models);
  const batches = [];
  const start = Date.now();

  for (let batch = 0; batch < args.batches; batch += 1) {
    const seedBase = args.seed + batch * 1000000;
    let landlord = 0;
    let farmer = 0;
    let draw = 0;
    let dragon = 0;
    let dragonLandlord = 0;
    let normal = 0;
    let normalLandlord = 0;
    let turns = 0;
    for (let index = 0; index < args.games; index += 1) {
      const result = playGame({ seed: seedBase + index, policyFor: () => policy });
      const isDragon = result.state.landlordSeats.length === 1;
      if (isDragon) dragon += 1;
      else normal += 1;
      if (result.winnerCamp === 'landlord') {
        landlord += 1;
        if (isDragon) dragonLandlord += 1;
        else normalLandlord += 1;
      } else if (result.winnerCamp === 'farmer') {
        farmer += 1;
      } else {
        draw += 1;
      }
      turns += result.turns;
    }
    const total = args.games;
    batches.push({
      batch: batch + 1,
      seedBase,
      games: total,
      landlord,
      farmer,
      draw,
      landlordRate: landlord / total,
      farmerRate: farmer / total,
      landlordCI: wilson(landlord, total),
      dragon,
      dragonRate: dragon / total,
      dragonLandlordRate: dragon ? dragonLandlord / dragon : 0,
      normal,
      normalLandlordRate: normal ? normalLandlord / normal : 0,
      avgTurns: turns / total,
    });
    console.log(
      `批次 ${batch + 1}/${args.batches}: 地主 ${(landlord / total * 100).toFixed(2)}% `
      + `农民 ${(farmer / total * 100).toFixed(2)}% `
      + `独龙 ${(dragon / total * 100).toFixed(2)}% `
      + `平均回合 ${(turns / total).toFixed(1)}`,
    );
  }

  const games = batches.reduce((sum, batch) => sum + batch.games, 0);
  const landlord = batches.reduce((sum, batch) => sum + batch.landlord, 0);
  const farmer = batches.reduce((sum, batch) => sum + batch.farmer, 0);
  const draw = batches.reduce((sum, batch) => sum + batch.draw, 0);
  const dragon = batches.reduce((sum, batch) => sum + batch.dragon, 0);
  const dragonLandlord = batches.reduce((sum, batch) => sum + Math.round(batch.dragonLandlordRate * batch.dragon), 0);
  const normal = games - dragon;
  const normalLandlord = landlord - dragonLandlord;
  const summary = {
    games,
    landlord,
    farmer,
    draw,
    landlordRate: landlord / games,
    farmerRate: farmer / games,
    landlordCI: wilson(landlord, games),
    farmerCI: wilson(farmer, games),
    dragon,
    dragonRate: dragon / games,
    dragonLandlordRate: dragon ? dragonLandlord / dragon : 0,
    normal,
    normalLandlordRate: normal ? normalLandlord / normal : 0,
    avgTurns: batches.reduce((sum, batch) => sum + batch.avgTurns * batch.games, 0) / games,
  };
  const output = {
    createdAt: new Date().toISOString(),
    args,
    weights: {
      landlord: weights.landlord,
      farmer: weights.farmer,
    },
    batches,
    summary,
    elapsedMs: Date.now() - start,
  };
  const outputPath = path.join(__dirname, 'benchmark-result.json');
  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), 'utf8');
  console.log('汇总:', JSON.stringify(summary, null, 2));
  console.log('已写入', outputPath);
}

if (require.main === module) main();
