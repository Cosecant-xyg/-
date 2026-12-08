'use strict';

const { GAME_MODES } = require('../server.js');
const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const weightData = require('./weights.json');

const MODE_ID = 'twelveBalance';
const TOTAL_CARDS = 324;
const PLAYER_COUNT = 12;
const LANDLORD_SLOTS = 4;
const FARMER_COUNT = 8;

function parseArgs(argv) {
  const args = {};
  for (const item of argv.slice(2)) {
    const match = item.match(/^--([^=]+)(?:=(.*))?$/);
    if (!match) continue;
    args[match[1]] = match[2] === undefined ? true : match[2];
  }
  return args;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function baseWeights() {
  const weights = clone(weightData.weights);
  for (const role of ['landlord', 'farmer']) {
    weights[role].valueWeight = 0;
    weights[role].pimcMaxCards = 0;
  }
  return weights;
}

function registerMode(config) {
  const groupSize = (TOTAL_CARDS - PLAYER_COUNT * config.farmerHandCount) / LANDLORD_SLOTS;
  if (groupSize < 1 || !Number.isInteger(groupSize)) {
    throw new Error(`农民手牌 ${config.farmerHandCount} 张无法均分地主牌`);
  }
  GAME_MODES[MODE_ID] = {
    ...GAME_MODES.twelve6,
    id: MODE_ID,
    name: `12 人平衡实验 F${config.farmerHandCount} L${config.landlordWinNeed} F${config.farmerWinNeed}`,
    farmerHandCount: config.farmerHandCount,
    landlordGroupSize: groupSize,
    landlordWinNeed: config.landlordWinNeed,
    farmerWinNeed: config.farmerWinNeed,
    landlordCardsVisible: config.landlordCardsVisible !== false,
  };
  return { groupSize };
}

function evaluate(config, games, seed) {
  const { groupSize } = registerMode(config);
  const weights = baseWeights();
  const policy = makePolicy(weights);
  let landlordWins = 0;
  let farmerWins = 0;
  let unfinished = 0;
  let turns = 0;
  for (let index = 0; index < games; index += 1) {
    const game = playGame({
      seed: seed + index * 23,
      modeId: MODE_ID,
      maxTurns: 5000,
      policyFor: () => policy,
    });
    turns += game.turns;
    if (game.winnerCamp === 'landlord') landlordWins += 1;
    else if (game.winnerCamp === 'farmer') farmerWins += 1;
    else unfinished += 1;
  }
  const finished = landlordWins + farmerWins;
  const landlordRate = finished ? landlordWins / finished : 0;
  const farmerRate = finished ? farmerWins / finished : 0;
  return {
    ...config,
    groupSize,
    games,
    landlordWins,
    farmerWins,
    unfinished,
    landlordRate,
    farmerRate,
    diff: Math.abs(landlordRate - farmerRate),
    avgTurns: finished ? turns / finished : 0,
  };
}

function candidates() {
  const list = [];
  for (const farmerHandCount of [24, 25, 26]) {
    for (const landlordWinNeed of [2, 3, 4]) {
      for (const farmerWinNeed of [3, 4, 5]) {
        for (const landlordCardsVisible of [true, false]) {
          list.push({ farmerHandCount, landlordWinNeed, farmerWinNeed, landlordCardsVisible });
        }
      }
    }
  }
  return list;
}

function main() {
  const args = parseArgs(process.argv);
  const screenGames = Math.max(20, Number(args.screenGames || 60));
  const validateGames = Math.max(100, Number(args.validateGames || 300));
  const seed = Number(args.seed || 98000000);
  const top = Math.max(1, Number(args.top || 8));
  const results = [];
  for (const config of candidates()) {
    const result = evaluate(config, screenGames, seed);
    results.push(result);
    console.log([
      `F${config.farmerHandCount}`,
      `L${config.landlordWinNeed}`,
      `F${config.farmerWinNeed}`,
      config.landlordCardsVisible ? 'visible' : 'hidden',
      `${(result.landlordRate * 100).toFixed(1)}/${(result.farmerRate * 100).toFixed(1)}`,
      `diff=${(result.diff * 100).toFixed(1)}`,
    ].join(' '));
  }
  results.sort((left, right) => left.diff - right.diff);
  const shortlist = results.slice(0, top);
  const validated = shortlist.map((item) => evaluate(item, validateGames, seed + 500000));
  validated.sort((left, right) => left.diff - right.diff);
  console.log('\n=== 前 8 个筛选结果（独立种子 300 局复验）===');
  for (const item of validated) {
    console.log([
      `F${item.farmerHandCount}`,
      `L${item.landlordWinNeed}`,
      `F${item.farmerWinNeed}`,
      item.landlordCardsVisible ? 'visible' : 'hidden',
      `group=${item.groupSize}`,
      `${(item.landlordRate * 100).toFixed(2)}/${(item.farmerRate * 100).toFixed(2)}`,
      `diff=${(item.diff * 100).toFixed(2)}`,
      `turns=${item.avgTurns.toFixed(1)}`,
    ].join(' '));
  }
  console.log(JSON.stringify({ screenGames, validateGames, shortlist, validated }, null, 2));
}

if (require.main === module) main();

module.exports = { evaluate, registerMode, candidates };
