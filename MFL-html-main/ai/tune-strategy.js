'use strict';

const fs = require('fs');
const path = require('path');
const { evaluateCamp, evaluateBoth, evaluateVsRandom } = require('./train.js');
const { DEFAULT_WEIGHTS } = require('./policy.js');

function defaults() {
  return {
    landlord: { ...DEFAULT_WEIGHTS },
    farmer: { ...DEFAULT_WEIGHTS },
  };
}

function loadExistingWeights() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'weights.json'), 'utf8'));
    return data.weights || {};
  } catch (error) {
    return {};
  }
}

function parseArgs() {
  const args = { games: 200, seed: 20261208 };
  for (const arg of process.argv.slice(2)) {
    const match = /^--([^=]+)=(.+)$/.exec(arg);
    if (!match) continue;
    const value = Number(match[2]);
    if (Number.isFinite(value)) args[match[1]] = value;
  }
  return args;
}

function tuneRole(role, args) {
  const base = defaults();
  const seedBase = role === 'landlord' ? 11000000 : 12000000;
  const baseline = evaluateCamp(base, base, role, args.games, seedBase);
  const modes = role === 'landlord' ? [0] : [0, 1, 2];
  const thresholds = role === 'landlord' ? [1, 2, 3, 4] : [1, 2, 3, 4, 5];
  let best = {
    mode: 0,
    threshold: DEFAULT_WEIGHTS.threatThreshold,
    winRate: baseline.winRate,
    weights: { ...base[role] },
  };
  const results = [];

  for (const mode of modes) {
    for (const threshold of thresholds) {
      const weights = {
        ...base,
        [role]: {
          ...base[role],
          teammatePassMode: mode,
          threatThreshold: threshold,
        },
      };
      const result = evaluateCamp(weights, base, role, args.games, seedBase);
      results.push({ mode, threshold, winRate: result.winRate, avgTurns: result.avgTurns });
      if (result.winRate > best.winRate) {
        best = {
          mode,
          threshold,
          winRate: result.winRate,
          weights: { ...weights[role] },
        };
      }
    }
  }

  results.sort((a, b) => b.winRate - a.winRate);
  console.log(`[${role}] 默认 WR=${baseline.winRate.toFixed(4)}`);
  console.log(`[${role}] 前 5 组:`, results.slice(0, 5));
  return {
    role,
    baselineWR: baseline.winRate,
    bestWR: best.winRate,
    mode: best.mode,
    threshold: best.threshold,
    weights: best.weights,
  };
}

function main() {
  const args = parseArgs();
  console.log('策略调参:', args);
  const landlord = tuneRole('landlord', args);
  const farmer = tuneRole('farmer', args);
  const existing = loadExistingWeights();
  const weights = {
    // 保留已有字段（例如 valueWeight），再用调参结果覆盖策略字段。
    landlord: { ...existing.landlord, ...landlord.weights },
    farmer: { ...existing.farmer, ...farmer.weights },
  };
  const metrics = evaluateBoth(weights, defaults(), Math.max(200, args.games), 13000000);
  const vsRandom = evaluateVsRandom(weights, Math.max(100, Math.floor(args.games / 2)), 14000000);
  const output = {
    trainedAt: new Date().toISOString(),
    method: 'self-play rule tuning (teammatePassMode + threatThreshold)',
    args,
    weights,
    metrics: {
      baseline: {
        landlordWR: landlord.baselineWR,
        farmerWR: farmer.baselineWR,
      },
      tuned: {
        landlordWR: landlord.bestWR,
        farmerWR: farmer.bestWR,
      },
      final: metrics,
    },
    vsRandom,
  };
  const outputPath = path.join(__dirname, 'weights.json');
  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), 'utf8');
  console.log('地主:', { mode: landlord.mode, threshold: landlord.threshold, WR: landlord.bestWR });
  console.log('农民:', { mode: farmer.mode, threshold: farmer.threshold, WR: farmer.bestWR });
  console.log('最终对默认:', metrics);
  console.log('对随机:', vsRandom);
  console.log('已写入', outputPath);
}

if (require.main === module) main();

module.exports = { tuneRole };
