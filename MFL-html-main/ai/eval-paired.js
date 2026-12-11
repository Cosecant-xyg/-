'use strict';

// 配对评估：同一批牌、同一座位，候选策略与基线策略互换阵营各打一局。
// 这样牌力/座位差异在配对中抵消，方差远小于“跑两批不同牌”。
//
// 用法：
//   node ai/eval-paired.js --mode=six3 --games=600 --profile=production --candidate=both
//   node ai/eval-paired.js --mode=six3 --games=2000 --profile=heuristic --candidate=plan --json

const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const { loadWeights, loadValueModel, loadEndgameValueModel } = require('./agent.js');
const fs = require('fs');
const path = require('path');

function loadStateModels(modeId) {
  try {
    const file = path.join(__dirname, 'state-value.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data[modeId] ? data[modeId].models : null;
  } catch (error) {
    return null;
  }
}

function parseArgs(argv) {
  const args = {};
  for (const item of argv.slice(2)) {
    const match = item.match(/^--([^=]+)(?:=(.*))?$/);
    if (!match) continue;
    args[match[1]] = match[2] === undefined ? true : match[2];
  }
  return args;
}

function candidateOptions(name) {
  if (name === 'decompose') return { decompose: true };
  if (name === 'plan') return { planScoring: true };
  if (name === 'plan12') return { planScoring: true, planScoringMaxCards: 12 };
  if (name === 'tiebreak') return { planTieBreak: true };
  if (name === 'finish') return { planFinish: true };
  if (name === 'finish+decompose') return { planFinish: true, decompose: true };
  if (name === 'leaf') return { leafValueRequested: true };
  if (name === 'both' || name === 'decompose+plan') return { decompose: true, planScoring: true };
  if (name === 'both12') return { decompose: true, planScoring: true, planScoringMaxCards: 12 };
  if (name === 'none' || !name) return {};
  throw new Error(`unknown candidate: ${name}`);
}

function buildPolicy(modeId, profile, options, patch = null) {
  const weights = JSON.parse(JSON.stringify(loadWeights(modeId)));
  let valueModel = loadValueModel();
  let endgameValueModel = loadEndgameValueModel(modeId);
  if (profile === 'heuristic') {
    for (const role of ['landlord', 'farmer']) {
      weights[role].valueWeight = 0;
      weights[role].pimcMaxCards = 0;
      weights[role].endgameValueWeight = 0;
    }
    valueModel = null;
    endgameValueModel = null;
  }
  if (patch) {
    for (const role of ['landlord', 'farmer']) {
      if (patch[role]) weights[role] = { ...weights[role], ...patch[role] };
    }
  }
  return makePolicy(weights, valueModel, { endgameValueModel, ...options });
}

function evaluate({
  modeId = 'six3',
  games = 600,
  seed = 94000000,
  profile = 'production',
  candidate = 'both',
  patch = null,
  leafTurns = 20,
  leafCards = 24,
} = {}) {
  const options = candidateOptions(candidate);
  if (options.leafValueRequested) {
    delete options.leafValueRequested;
    options.pimcLeafModel = loadStateModels(modeId);
    options.pimcLeafMaxTurns = leafTurns;
    options.pimcLeafTotalCards = leafCards;
    if (!options.pimcLeafModel) throw new Error(`state-value.json 缺少 ${modeId} 模型`);
  }
  const candidatePolicy = buildPolicy(modeId, profile, options, patch);
  const baselinePolicy = buildPolicy(modeId, profile, {});
  const startedAt = Date.now();
  let candidateWins = 0;
  let asLandlordWins = 0;
  let asFarmerWins = 0;
  let unfinished = 0;
  const paired = [];
  let turns = 0;

  for (let index = 0; index < games; index += 1) {
    const dealSeed = seed + index;
    // A：候选当地主阵营
    const landlordGame = playGame({
      seed: dealSeed,
      modeId,
      maxTurns: 5000,
      policyFor: (state, seat) => (
        state.roles[seat] === 'landlord' ? candidatePolicy : baselinePolicy
      ),
    });
    // B：候选当农民阵营（同一副牌，阵营对调）
    const farmerGame = playGame({
      seed: dealSeed,
      modeId,
      maxTurns: 5000,
      policyFor: (state, seat) => (
        state.roles[seat] === 'farmer' ? candidatePolicy : baselinePolicy
      ),
    });
    turns += landlordGame.turns + farmerGame.turns;
    if (!landlordGame.winnerCamp || !farmerGame.winnerCamp) {
      unfinished += 1;
      continue;
    }
    const landlordWin = landlordGame.winnerCamp === 'landlord' ? 1 : 0;
    const farmerWin = farmerGame.winnerCamp === 'farmer' ? 1 : 0;
    asLandlordWins += landlordWin;
    asFarmerWins += farmerWin;
    const score = (landlordWin + farmerWin) / 2;
    paired.push(score);
    candidateWins += landlordWin + farmerWin;
  }

  const counted = paired.length;
  const rate = counted ? paired.reduce((sum, value) => sum + value, 0) / counted : 0;
  const variance = counted > 1
    ? paired.reduce((sum, value) => sum + (value - rate) ** 2, 0) / (counted - 1)
    : 0;
  const standardError = counted ? Math.sqrt(variance / counted) : 0;
  return {
    modeId,
    profile,
    candidate,
    games,
    counted,
    unfinished,
    seed,
    candidateRate: rate,
    asLandlordRate: counted ? asLandlordWins / counted : 0,
    asFarmerRate: counted ? asFarmerWins / counted : 0,
    standardError,
    ci95: [rate - 1.96 * standardError, rate + 1.96 * standardError],
    pairedScores: { winBoth: paired.filter((value) => value === 1).length, split: paired.filter((value) => value === 0.5).length, loseBoth: paired.filter((value) => value === 0).length },
    avgTurns: counted ? turns / (counted * 2) : 0,
    msPerPair: counted ? (Date.now() - startedAt) / counted : 0,
  };
}

function format(result) {
  const pct = (value) => `${(value * 100).toFixed(2)}%`;
  const [low, high] = result.ci95;
  return [
    `${result.modeId} ${result.profile} candidate=${result.candidate} deals=${result.games}`,
    `  候选胜率 ${pct(result.candidateRate)}  95%CI [${pct(low)}, ${pct(high)}]`,
    `  当地主 ${pct(result.asLandlordRate)}  当农民 ${pct(result.asFarmerRate)}`,
    `  配对：双赢 ${result.pairedScores.winBoth} / 一胜一负 ${result.pairedScores.split} / 双输 ${result.pairedScores.loseBoth}`,
    `  未完成 ${result.unfinished}  平均回合 ${result.avgTurns.toFixed(1)}  ${result.msPerPair.toFixed(0)}ms/对`,
  ].join('\n');
}

function main() {
  const args = parseArgs(process.argv);
  const modes = args.mode ? String(args.mode).split(',') : ['six3', 'twelve6'];
  const games = Math.max(1, Number(args.games || 600));
  const seed = Number(args.seed || 94000000);
  const profile = args.profile || 'production';
  const candidate = args.candidate || 'both';
  let patch = null;
  if (args.patch && args.patch !== true) {
    const raw = String(args.patch);
    if (raw.trim().startsWith('{')) {
      try {
        patch = JSON.parse(raw);
      } catch (error) {
        throw new Error(`--patch 不是合法 JSON: ${raw}`);
      }
    } else {
      // 简化写法：landlord.pimcWorlds=16,farmer.pimcWorlds=8
      patch = {};
      for (const item of raw.split(',')) {
        const match = item.match(/^([^.=]+)\.([^=]+)=(.+)$/);
        if (!match) throw new Error(`--patch 片段非法: ${item}`);
        const role = match[1].trim();
        const key = match[2].trim();
        const valueText = match[3].trim();
        let value = valueText;
        if (valueText === 'true') value = true;
        else if (valueText === 'false') value = false;
        else if (!Number.isNaN(Number(valueText))) value = Number(valueText);
        if (!patch[role]) patch[role] = {};
        patch[role][key] = value;
      }
    }
  }
  const results = modes.map((modeId) => evaluate({
    modeId,
    games,
    seed,
    profile,
    candidate,
    patch,
    leafTurns: Number(args.leafTurns || 20),
    leafCards: Number(args.leafCards || 24),
  }));
  if (args.json) console.log(JSON.stringify(results, null, 2));
  else results.forEach((result) => console.log(format(result)));
}

if (require.main === module) main();

module.exports = { evaluate, buildPolicy };
