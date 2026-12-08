#!/usr/bin/env node
/**
 * 斗地主历史对局复原工具
 * ---------------------------------------------------------------------------
 * 把游戏内“保存本局记录”导出的 .txt 变回结构化牌局信息：
 *   初始手牌、地主牌组、逐手出牌（含推断出的过牌）、每回合收牌、统计与校验。
 *
 * 用法（在本文件夹里）：
 *   replay.cmd                         列出本文件夹所有对局（摘要）
 *   replay.cmd <文件名>                完整复盘某一局
 *   node replay.js <文件名>            同上
 *   node replay.js --all               所有对局摘要
 *   node replay.js --json <文件名>     输出 JSON（便于二次处理）
 *   node replay.js --out report.txt <文件名>  报告写入文件
 *
 * 依赖：Node.js ≥ 18；牌型合法性校验复用 ../MFL-html-main/server.js。
 * 支持两种导出格式：
 *   v1（旧）：玩家——牌型：牌面   （无开局身份、无终局剩余牌，只能部分复原）
 *   v2（新）：玩家（身份）——牌型：牌面 + 开局身份 + 地主牌 + 剩余 + 终局剩余牌
 */
'use strict';

const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const REPO_ROOT = path.resolve(HERE, '..');

// ---------------------------------------------------------------------------
// 牌与模式
// ---------------------------------------------------------------------------
const SUIT_SYMBOL = { S: '♠', H: '♥', C: '♣', D: '♦' };
const SYMBOL_SUIT = { '♠': 'S', '♥': 'H', '♣': 'C', '♦': 'D' };
const RANK_TEXT = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王',
};
const TEXT_RANK = {
  3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10,
  J: 11, Q: 12, K: 13, A: 14, 2: 15,
};

// 与 MFL-html-main/server.js 的 GAME_MODES 保持一致（新增模式时同步这里）
const MODES = {
  classic3: { id: 'classic3', playerCount: 3, deckCount: 1, landlordSlots: 1, farmerHandCount: 17, landlordGroupSize: 3 },
  five2: { id: 'five2', playerCount: 5, deckCount: 2, landlordSlots: 2, farmerHandCount: 20, landlordGroupSize: 4 },
  six3: { id: 'six3', playerCount: 6, deckCount: 3, landlordSlots: 2, farmerHandCount: 25, landlordGroupSize: 6 },
  twelve6: {
    id: 'twelve6', playerCount: 12, deckCount: 6, landlordSlots: 4, farmerHandCount: 26,
    landlordGroupSize: 3,
  },
  six3balance: {
    id: 'six3balance', playerCount: 6, deckCount: 3, landlordSlots: 2, farmerHandCount: 26,
    landlordGroupSize: 3, balance: true,
  },
  six3test: {
    id: 'six3test', playerCount: 6, deckCount: 3, landlordSlots: 2, farmerHandCount: 25,
    landlordGroupSize: 6, testMode: true,
  },
  six2: { id: 'six2', playerCount: 6, deckCount: 2, landlordSlots: 2, farmerHandCount: 17, landlordGroupSize: 3 },
};

let engineCache;
function getEngine() {
  if (engineCache !== undefined) return engineCache;
  try {
    engineCache = require(path.join(REPO_ROOT, 'MFL-html-main', 'server.js'));
  } catch (err) {
    engineCache = null;
  }
  return engineCache;
}

// ---------------------------------------------------------------------------
// 解析
// ---------------------------------------------------------------------------
function parseCardToken(token) {
  const t = String(token || '').trim();
  if (!t) return null;
  if (t === '大王' || t === 'BJ') return { rank: 17, suit: 'BJ', display: '大王' };
  if (t === '小王' || t === 'SJ') return { rank: 16, suit: 'SJ', display: '小王' };
  let m = t.match(/^(10|[3-9JQKA2])([♠♥♣♦])$/);
  if (m) return { rank: TEXT_RANK[m[1]], suit: SYMBOL_SUIT[m[2]], display: RANK_TEXT[TEXT_RANK[m[1]]] + m[2] };
  m = t.match(/^(10|[3-9JQKA2])([SHDC])$/i);
  if (m) {
    const suit = m[2].toUpperCase();
    const rank = TEXT_RANK[m[1].toUpperCase()] || TEXT_RANK[m[1]];
    return { rank, suit, display: RANK_TEXT[rank] + SUIT_SYMBOL[suit] };
  }
  return null;
}

function parseCardList(text) {
  const tokens = String(text || '').trim().split(/\s+/).filter(Boolean);
  const cards = [];
  const bad = [];
  for (const token of tokens) {
    const card = parseCardToken(token);
    if (card) cards.push(card);
    else bad.push(token);
  }
  return { cards, bad };
}

function parseModeText(text) {
  const raw = String(text || '').trim();
  const players = Number((raw.match(/(\d+)\s*人/) || [])[1]) || null;
  const decks = Number((raw.match(/(\d+)\s*副/) || [])[1]) || null;
  const markers = Number((raw.match(/(\d+)\s*地主/) || [])[1]) || null;
  let mode = null;
  if (players && decks) {
    // 测试模式的配置写在“模式”行里，先按详细配置解析；解析失败再按人数/副数匹配。
    const testMatch = raw.match(/测试模式：手牌(\d+)\/地主(\d+)\/农民(\d+)\/地主牌(可见|隐藏)/);
    if (testMatch) {
      const landlordSlots = markers || 2;
      const farmerHandCount = Number(testMatch[1]);
      mode = {
        id: 'six3test',
        playerCount: players,
        deckCount: decks,
        landlordSlots,
        farmerHandCount,
        landlordGroupSize: (54 * decks - players * farmerHandCount) / landlordSlots,
        landlordWinNeed: Number(testMatch[2]),
        farmerWinNeed: Number(testMatch[3]),
        landlordCardsVisible: testMatch[4] === '可见',
        testMode: true,
      };
      return { text: raw, players, decks, markers, mode };
    }
    // 平衡性调整模式与 six3 人数/副数完全相同，靠导出“模式”行里的“（平衡性调整）”区分。
    const wantsBalance = /平衡/.test(raw);
    const wantsTest = /测试模式/.test(raw);
    mode = Object.values(MODES).find((item) => item.playerCount === players && item.deckCount === decks
      && (markers === null || item.landlordSlots === markers)
      && Boolean(item.balance) === wantsBalance
      && Boolean(item.testMode) === wantsTest) || null;
  }
  return { text: raw, players, decks, markers, mode };
}

function parseReplay(text, file) {
  const parsed = {
    file,
    meta: { room: null, modeText: null, mode: null, round: null, exportedAt: null },
    setup: null,
    groups: [],
    aiNote: null,
    events: [],
    remaining: [],
    victory: null,
    settlement: null,
    unrecognized: [],
  };

  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  let inFinal = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line === '斗地主对局记录') continue;
    if (/^终局.*手牌[：:]?$/.test(line)) { inFinal = true; continue; }

    if (inFinal) {
      const m = line.match(/^(地主|农民)-(.+?)-剩余\s*(\d+)\s*张[：:](.*)$/);
      if (m) {
        const { cards, bad } = parseCardList(m[4]);
        parsed.remaining.push({ role: m[1], name: m[2], count: Number(m[3]), cards, bad });
        continue;
      }
      parsed.unrecognized.push(line);
      continue;
    }

    let m = line.match(/^房间[：:](.*)$/);
    if (m) { parsed.meta.room = m[1].trim(); continue; }
    m = line.match(/^模式[：:](.*)$/);
    if (m) {
      parsed.meta.modeText = m[1].trim();
      parsed.meta.mode = parseModeText(m[1]);
      continue;
    }
    m = line.match(/^局数[：:]第\s*(\d+)\s*局/);
    if (m) { parsed.meta.round = Number(m[1]); continue; }
    m = line.match(/^导出时间[：:](.*)$/);
    if (m) { parsed.meta.exportedAt = m[1].trim(); continue; }
    m = line.match(/^AI地主偏好[：:](.*)$/);
    if (m) { parsed.aiNote = m[1].trim(); continue; }
    m = line.match(/^结算[：:](.*)$/);
    if (m) { parsed.settlement = m[1].trim(); continue; }
    m = line.match(/^(地主|农民)阵营胜利(.*)$/);
    if (m) { parsed.victory = { camp: m[1], text: line }; continue; }

    m = line.match(/^开局身份[：:](.*)$/);
    if (m) {
      parsed.setup = [];
      for (const part of m[1].split('、')) {
        const seg = part.trim();
        if (!seg) continue;
        const pm = seg.match(/^(.+?)（(地主|农民)(?:×(\d+))?）$/);
        if (pm) {
          parsed.setup.push({
            name: pm[1].trim(),
            role: pm[2],
            entitlement: pm[2] === '地主' ? (pm[3] ? Number(pm[3]) : 1) : 0,
          });
        } else {
          parsed.setup.push({ name: seg, role: null, entitlement: null });
        }
      }
      continue;
    }

    m = line.match(/^地主牌[：:](.*)$/);
    if (m) {
      for (const part of m[1].split(/[；;]/)) {
        const seg = part.trim();
        if (!seg) continue;
        const gm = seg.match(/^(.+?)（(地主|农民)(?:×\d+)?）\s*第\s*(\d+)\s*组[：:](.*)$/);
        if (!gm) continue;
        const { cards, bad } = parseCardList(gm[4]);
        parsed.groups.push({ name: gm[1].trim(), role: gm[2], index: Number(gm[3]), cards, bad });
      }
      continue;
    }

    m = line.match(/^(地主|农民)-(.+?)-已出完牌$/);
    if (m) {
      parsed.events.push({ type: 'finish', role: m[1], name: m[2] });
      continue;
    }

    m = line.match(/^(.+?)（(地主|农民)）剩余\s*(\d+)\s*张牌$/);
    if (m) {
      parsed.events.push({ type: 'lowCards', name: m[1].trim(), role: m[2], count: Number(m[3]) });
      continue;
    }

    m = line.match(/^(.+?)（(地主|农民)）\s*[—]{2,}\s*(.+?)[：:](.*)$/);
    if (m) {
      const { cards, bad } = parseCardList(m[4]);
      parsed.events.push({ type: 'play', name: m[1].trim(), role: m[2], label: m[3].trim(), cards, bad });
      continue;
    }

    m = line.match(/^(.+?)\s*[—]{2,}\s*(.+?)[：:](.*)$/);
    if (m) {
      const { cards, bad } = parseCardList(m[3]);
      parsed.events.push({ type: 'play', name: m[1].trim(), role: null, label: m[2].trim(), cards, bad });
      continue;
    }

    parsed.unrecognized.push(line);
  }

  return parsed;
}

// ---------------------------------------------------------------------------
// 复原
// ---------------------------------------------------------------------------
function buildSeats(parsed) {
  const order = [];
  const info = new Map();
  const remember = (name, role, entitlement) => {
    if (!name) return;
    if (!info.has(name)) { info.set(name, { name, role: role || null, entitlement: entitlement ?? null }); order.push(name); }
    const item = info.get(name);
    if (!item.role && role) item.role = role;
    if (item.entitlement === null && entitlement !== null && entitlement !== undefined) item.entitlement = entitlement;
  };

  if (parsed.setup && parsed.setup.length) {
    for (const p of parsed.setup) remember(p.name, p.role, p.entitlement);
    for (const e of parsed.events) if (e.type === 'play') remember(e.name, e.role, null);
    return {
      orderKnown: true,
      seats: order.map((name, seat) => ({
        seat,
        name,
        role: info.get(name).role,
        entitlement: info.get(name).entitlement,
      })),
    };
  }

  for (const e of parsed.events) {
    if (e.type === 'play') remember(e.name, e.role, null);
  }
  for (const e of parsed.events) {
    if (e.type === 'finish') {
      remember(e.name, e.role, null);
      const item = info.get(e.name);
      item.role = e.role;
    }
  }
  for (const r of parsed.remaining) remember(r.name, r.role, null);
  return {
    orderKnown: false,
    seats: order.map((name, seat) => ({
      seat,
      name,
      role: info.get(name).role,
      entitlement: info.get(name).entitlement,
    })),
  };
}

function keyOf(card) {
  return `${card.rank}|${card.suit}`;
}

function compareCards(a, b) {
  if (a.rank !== b.rank) return b.rank - a.rank;
  const order = { S: 0, H: 1, C: 2, D: 3, SJ: 8, BJ: 9 };
  return (order[a.suit] ?? 99) - (order[b.suit] ?? 99);
}

function handText(cards) {
  return cards.slice().sort(compareCards).map((c) => c.display).join(' ');
}

function rankHistogram(cards) {
  const counts = new Map();
  for (const c of cards) counts.set(c.rank, (counts.get(c.rank) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[0] - a[0])
    .map(([rank, count]) => `${RANK_TEXT[rank]}×${count}`).join(' ');
}

function reconstruct(parsed) {
  const engine = getEngine();
  const mode = parsed.meta.mode.mode;
  const anomalies = [];
  const warnings = [];
  const checks = [];

  const seatInfo = buildSeats(parsed);
  const seats = seatInfo.seats;
  const seatByName = new Map(seats.map((s) => [s.name, s]));
  const unknownNames = new Set();
  for (const e of parsed.events) {
    if ((e.type === 'play' || e.type === 'finish' || e.type === 'lowCards') && !seatByName.has(e.name)) unknownNames.add(e.name);
  }

  // 1) 已出牌 / 终局剩余 / 初始手牌
  const playedByName = new Map();
  for (const e of parsed.events) {
    if (e.type !== 'play') continue;
    if (!playedByName.has(e.name)) playedByName.set(e.name, []);
    playedByName.get(e.name).push(...e.cards);
  }
  const remainByName = new Map();
  for (const r of parsed.remaining) remainByName.set(r.name, r.cards);
  const finishedNames = new Set(parsed.events.filter((e) => e.type === 'finish').map((e) => e.name));

  const hands = seats.map((s) => {
    const played = playedByName.get(s.name) || [];
    const remain = remainByName.get(s.name);
    // 出完的玩家不会出现在“终局剩余手牌”里，其手牌 = 已出牌，同样完整
    const known = Boolean(remain) || finishedNames.has(s.name);
    return {
      seat: s.seat,
      name: s.name,
      role: s.role,
      entitlement: s.entitlement,
      played,
      remaining: remain || [],
      initial: known ? [...played, ...(remain || [])] : null,
    };
  });
  const handByName = new Map(hands.map((h) => [h.name, h]));
  const fullyKnown = hands.every((h) => h.initial);
  const knownCount = hands.filter((h) => h.initial).length;

  // 2) 牌堆校验
  const deckCount = (mode && mode.deckCount) || parsed.meta.mode.decks || null;
  const deckCheck = { ok: null, expected: null, total: 0, bad: [], missing: [], note: '模式无法识别（缺“模式”行），跳过牌堆校验' };
  if (deckCount) {
    const universe = new Map();
    for (const h of hands) {
      const cards = h.initial || h.played;
      for (const c of cards) universe.set(keyOf(c), (universe.get(keyOf(c)) || 0) + 1);
    }
    deckCheck.total = [...universe.values()].reduce((a, b) => a + b, 0);
    deckCheck.expected = 54 * deckCount;
    for (const [k, v] of universe) if (v > deckCount) deckCheck.bad.push(`${k}×${v}`);
    if (fullyKnown) {
      for (let rank = 3; rank <= 15; rank += 1) {
        for (const suit of ['S', 'H', 'C', 'D']) {
          const k = `${rank}|${suit}`;
          if ((universe.get(k) || 0) !== deckCount) deckCheck.missing.push(`${RANK_TEXT[rank]}${SUIT_SYMBOL[suit]}×${universe.get(k) || 0}`);
        }
      }
      for (const joker of ['16|SJ', '17|BJ']) {
        if ((universe.get(joker) || 0) !== deckCount) deckCheck.missing.push(`${joker}×${universe.get(joker) || 0}`);
      }
      deckCheck.ok = deckCheck.total === deckCheck.expected && !deckCheck.bad.length && !deckCheck.missing.length;
    } else {
      deckCheck.ok = null;
      deckCheck.note = `只有 ${knownCount}/${hands.length} 家能完整复原（旧格式缺终局剩余牌），跳过整副牌完整性校验`;
    }
  }
  if (deckCheck.bad.length) anomalies.push(`同一张牌出现次数超过 ${deckCount} 副：${deckCheck.bad.join('、')}`);
  if (deckCheck.missing.length) anomalies.push(`与 ${deckCount} 副牌不符：${deckCheck.missing.join('、')}`);
  checks.push({ name: '牌堆', ok: deckCheck.ok, text: deckCheck.ok === true
    ? `${deckCheck.total} 张 = ${deckCount} 副，每种牌数量正确`
    : (deckCheck.ok === false
      ? `共 ${deckCheck.total} 张（应为 ${deckCheck.expected} 张）`
      : deckCheck.note) });

  // 3) 手牌张数校验
  const sizeRows = [];
  if (mode) {
    for (const h of hands) {
      const isLandlord = h.role === '地主' || (h.entitlement || 0) > 0;
      let expected = null;
      let expectedMax = null;
      if (isLandlord) {
        if (h.entitlement) {
          expected = mode.farmerHandCount + mode.landlordGroupSize * h.entitlement;
          expectedMax = expected;
        } else {
          // 旧格式不知道名额，允许 1 组或全部名额（普通地主 / 独龙）
          expected = mode.farmerHandCount + mode.landlordGroupSize;
          expectedMax = mode.farmerHandCount + mode.landlordGroupSize * mode.landlordSlots;
        }
      } else if (h.role) {
        expected = mode.farmerHandCount;
        expectedMax = mode.farmerHandCount;
      }
      const actual = h.initial ? h.initial.length : null;
      const ok = (expected === null || actual === null) ? null : (actual >= expected && actual <= expectedMax);
      sizeRows.push({ name: h.name, role: h.role, expected, expectedMax, actual, ok });
      if (ok === false) {
        const want = expected === expectedMax ? `${expected}` : `${expected}~${expectedMax}`;
        anomalies.push(`${h.name} 初始手牌 ${actual} 张，按模式应为 ${want} 张`);
      }
    }
  }

  // 4) 逐手模拟（含过牌与回合）
  const pools = hands.map((h) => (h.initial ? h.initial.slice() : h.played.slice()));
  const remainingCounts = hands.map((h) => (h.initial ? h.initial.length : null));
  const finished = new Set();
  const finishOrder = [];
  const plays = [];
  const tricks = [];
  const passCounts = hands.map(() => (seatInfo.orderKnown ? 0 : null));
  let currentCombo = null;
  let lastSeat = null;
  let trickNo = 0;
  let currentTrick = null;
  let playIndex = 0;

  const roleTag = (seat) => (hands[seat].role === '地主' ? '地主' : hands[seat].role === '农民' ? '农民' : '身份未知');
  const pushPass = (seat) => { if (passCounts[seat] !== null) passCounts[seat] += 1; };

  for (const ev of parsed.events) {
    if (ev.type === 'finish') {
      const seat = seatByName.get(ev.name)?.seat;
      if (seat === undefined) { unknownNames.add(ev.name); continue; }
      if (!finished.has(seat)) {
        finished.add(seat);
        finishOrder.push({ seat, name: ev.name, role: ev.role, position: finishOrder.length + 1 });
      }
      if (currentTrick && currentTrick.winner === null) currentTrick.winner = lastSeat;
      currentCombo = null;
      continue;
    }

    if (ev.type === 'lowCards') {
      const seat = seatByName.get(ev.name)?.seat;
      if (seat === undefined) continue;
      if (remainingCounts[seat] !== null && remainingCounts[seat] !== ev.count) {
        anomalies.push(`“${ev.name} 剩余 ${ev.count} 张”与复原出的剩余 ${remainingCounts[seat]} 张不符`);
      }
      continue;
    }

    // ---- 出牌 ----
    playIndex += 1;
    const seat = seatByName.get(ev.name)?.seat;
    if (seat === undefined) { unknownNames.add(ev.name); continue; }
    if (ev.bad && ev.bad.length) anomalies.push(`第 ${playIndex} 手有无法识别的牌：${ev.bad.join(' ')}`);
    if (!ev.cards.length) { anomalies.push(`第 ${playIndex} 手没有牌面`); continue; }

    // 手牌是否真的有这些牌
    const pool = pools[seat];
    const missing = [];
    for (const card of ev.cards) {
      const idx = pool.findIndex((c) => c.rank === card.rank && c.suit === card.suit);
      if (idx >= 0) pool.splice(idx, 1);
      else missing.push(card.display);
    }
    if (missing.length) anomalies.push(`${ev.name} 第 ${playIndex} 手出的牌不在其手牌里：${missing.join(' ')}`);

    const before = remainingCounts[seat];
    if (before !== null) remainingCounts[seat] = Math.max(0, before - ev.cards.length);
    const after = remainingCounts[seat];

    const combos = engine ? engine.listCombos(ev.cards.map((c, i) => ({ ...c, id: `p${playIndex}-${i}` }))) : [];
    const byLabel = combos.filter((c) => c.label === ev.label);
    if (combos.length && !byLabel.length) {
      warnings.push(`第 ${playIndex} 手记录为“${ev.label}”，引擎识别为 ${combos.map((c) => c.label).join(' / ')}`);
    }

    let kind;
    let passSeats = [];
    let endPasses = [];
    let usedCombo = byLabel[0] || combos[0] || null;

    if (!currentCombo) {
      kind = 'lead';
    } else if (seatInfo.orderKnown && seat === lastSeat) {
      // 其余人全不要，上一回合结束，这位玩家重新领出
      kind = 'lead';
      endPasses = seats.filter((s) => !finished.has(s.seat) && s.seat !== seat).map((s) => s.seat);
    } else {
      const beating = combos.filter((c) => engine && engine.canBeat(c, currentCombo));
      if (combos.length && !beating.length) {
        if (seatInfo.orderKnown) {
          anomalies.push(`第 ${playIndex} 手 ${ev.name} 的“${ev.label}”压不住上一手 ${currentCombo.label}`);
          kind = 'lead(异常)';
        } else {
          // 旧格式没有座位顺序，无法判断是“其余人过牌后换新回合”还是真的压不住，按领出处理
          kind = 'lead';
          currentCombo = null;
        }
      } else {
        kind = 'beat';
        if (engine && currentCombo) usedCombo = beating[0] || usedCombo;
        if (seatInfo.orderKnown && lastSeat !== null) {
          for (let step = 1; step < seats.length; step += 1) {
            const s = (lastSeat + step) % seats.length;
            if (s === seat) break;
            if (finished.has(s)) continue;
            passSeats.push(s);
          }
        }
      }
    }

    for (const s of passSeats) pushPass(s);
    for (const s of endPasses) pushPass(s);

    if (kind === 'lead' || kind === 'lead(异常)') {
      if (currentTrick) {
        if (currentTrick.winner === null) currentTrick.winner = lastSeat;
        currentTrick.passes.push(...endPasses);
      }
      trickNo += 1;
      currentTrick = { no: trickNo, leader: seat, winner: null, plays: [playIndex], passes: [] };
      tricks.push(currentTrick);
      currentCombo = null;
    } else if (currentTrick) {
      currentTrick.plays.push(playIndex);
      currentTrick.passes.push(...passSeats);
    }

    const play = {
      index: playIndex,
      trick: trickNo,
      seat,
      name: ev.name,
      role: hands[seat].role,
      kind,
      label: ev.label,
      cards: ev.cards.map((c) => c.display),
      count: ev.cards.length,
      before,
      after,
      passes: passSeats.map((s) => seats[s].name),
      comboLabel: usedCombo ? usedCombo.label : ev.label,
      trickWinner: null,
    };
    plays.push(play);

    currentCombo = usedCombo || (engine ? null : { label: ev.label });
    lastSeat = seat;

    if (after === 0) {
      finished.add(seat);
      finishOrder.push({ seat, name: ev.name, role: hands[seat].role, position: finishOrder.length + 1 });
      if (currentTrick) currentTrick.winner = seat;
      currentCombo = null;
      lastSeat = seat;
    }
  }

  if (currentTrick && currentTrick.winner === null) currentTrick.winner = lastSeat;

  // 5) 回合 → 每手标记“本回合收牌”
  for (const trick of tricks) {
    const lastPlay = plays.find((p) => p.index === trick.plays[trick.plays.length - 1]);
    if (lastPlay) lastPlay.trickWinner = trick.winner !== null && seats[trick.winner] ? seats[trick.winner].name : null;
  }

  // 6) 终局剩余核对
  for (const r of parsed.remaining) {
    const seat = seatByName.get(r.name)?.seat;
    if (seat === undefined) continue;
    if (remainingCounts[seat] !== null && remainingCounts[seat] !== r.count) {
      anomalies.push(`${r.name} 终局记录剩 ${r.count} 张，复原为 ${remainingCounts[seat]} 张`);
    }
  }

  // 7) 胜利条件与实际结果
  const landlordSeats = seats.filter((s) => (s.entitlement || 0) > 0 || s.role === '地主');
  const markerTotal = seats.reduce((sum, s) => sum + (s.entitlement || 0), 0);
  const farmerSeatCount = seats.length - landlordSeats.length;
  const landlordWinNeed = markerTotal
    ? ((mode && mode.landlordWinNeed) || Math.ceil(markerTotal / 2))
    : null;
  const farmerWinNeed = seats.length
    ? ((mode && mode.farmerWinNeed) || Math.ceil(farmerSeatCount / 2))
    : null;
  const landlordFinishedMarkers = finishOrder
    .filter((f) => landlordSeats.some((s) => s.seat === f.seat))
    .reduce((sum, f) => sum + (seats[f.seat].entitlement || 0), 0);
  const farmerFinishedCount = finishOrder.filter((f) => !landlordSeats.some((s) => s.seat === f.seat)).length;

  if (parsed.victory && landlordWinNeed !== null) {
    const expectedCamp = landlordFinishedMarkers >= landlordWinNeed ? '地主' : (farmerFinishedCount >= farmerWinNeed ? '农民' : null);
    if (expectedCamp && expectedCamp !== parsed.victory.camp) {
      anomalies.push(`记录写“${parsed.victory.camp}阵营胜利”，但按动态胜利规则应为“${expectedCamp}阵营胜利”`);
    }
    if (!expectedCamp) {
      anomalies.push(`记录写“${parsed.victory.camp}阵营胜利”，但双方都还没达到胜利条件`);
    }
  } else if (parsed.victory && landlordWinNeed === null) {
    warnings.push('旧格式没有开局身份/地主名额，无法校验胜利条件');
  }

  // 8) 统计
  const stats = hands.map((h) => {
    const mine = plays.filter((p) => p.seat === h.seat);
    const cardsOut = mine.reduce((sum, p) => sum + p.count, 0);
    return {
      seat: h.seat,
      name: h.name,
      role: h.role,
      plays: mine.length,
      cardsOut,
      avg: mine.length ? cardsOut / mine.length : 0,
      leads: mine.filter((p) => p.kind === 'lead' || p.kind === 'lead(异常)').length,
      passes: passCounts[h.seat],
      bombs: mine.filter((p) => /炸/.test(p.label)).length,
      remaining: remainingCounts[h.seat],
      initial: h.initial ? h.initial.length : null,
    };
  });

  // 9) 其它提示
  if (unknownNames.size) warnings.push(`记录里出现了未在开局身份中的玩家：${[...unknownNames].join('、')}`);
  if (parsed.unrecognized.length) warnings.push(`有 ${parsed.unrecognized.length} 行无法识别（可能来自新版导出字段，已忽略）`);
  if (!seatInfo.orderKnown) warnings.push('旧格式（无开局身份）：座位顺序未知，无法推断过牌，逐手“过牌”列为空');
  if (parsed.setup) {
    const mismatch = [];
    for (const g of parsed.groups) {
      const h = handByName.get(g.name);
      if (!h || !h.initial) continue;
      const pool = h.initial.map(keyOf);
      for (const c of g.cards) {
        const i = pool.indexOf(keyOf(c));
        if (i >= 0) pool.splice(i, 1);
        else mismatch.push(c.display);
      }
    }
    if (mismatch.length) anomalies.push(`地主牌组里有牌不在该地主初始手牌中：${mismatch.join(' ')}`);
  }

  return {
    parsed,
    mode,
    seats,
    orderKnown: seatInfo.orderKnown,
    hands,
    plays,
    tricks,
    stats,
    finishOrder,
    result: {
      victory: parsed.victory,
      settlement: parsed.settlement,
      landlordSeats: landlordSeats.map((s) => s.name),
      markerTotal,
      landlordWinNeed,
      farmerWinNeed,
      landlordFinishedMarkers,
      farmerFinishedCount,
      farmerSeatCount,
    },
    checks,
    deckCheck,
    sizeRows,
    anomalies,
    warnings,
    engineAvailable: Boolean(engine),
  };
}

// ---------------------------------------------------------------------------
// 输出
// ---------------------------------------------------------------------------
function strWidth(text) {
  let width = 0;
  for (const ch of String(text)) {
    width += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1;
  }
  return width;
}

function pad(text, width) {
  const s = String(text);
  return s + ' '.repeat(Math.max(0, width - strWidth(s)));
}

function printTable(rows, headers) {
  const all = [headers, ...rows];
  const widths = headers.map((_, i) => Math.max(...all.map((row) => strWidth(row[i] === undefined ? '' : row[i]))));
  const lines = all.map((row) => row.map((cell, i) => pad(cell === undefined ? '' : cell, widths[i])).join('  ').replace(/\s+$/, ''));
  return lines.join('\n');
}

function fmtRole(result, seat) {
  const seatInfo = result.seats[seat];
  const role = seatInfo.role || '未知';
  const entitlement = seatInfo.entitlement || 0;
  if (role === '地主' && entitlement > 1) return `地主×${entitlement}`;
  return role;
}

function formatReport(result) {
  const out = [];
  const { parsed } = result;
  const meta = parsed.meta;
  const rule = [];
  out.push('════════════════════════════════════════════════════════');
  out.push(`斗地主对局复盘：${path.basename(parsed.file)}`);
  out.push('════════════════════════════════════════════════════════');
  out.push(`房间 ${meta.room || '?'} ｜ 模式 ${meta.modeText || '?'}${result.mode ? `（${result.mode.id}）` : ''} ｜ 第 ${meta.round ?? '?'} 局 ｜ 导出 ${meta.exportedAt || '?'}`);
  out.push('');

  // 一、结果
  out.push('── 一、结果 ────────────────────────────────────────────');
  if (parsed.victory) out.push(`胜负：${parsed.victory.text}`);
  if (parsed.settlement) out.push(`结算：${parsed.settlement}`);
  const r = result.result;
  if (r.landlordWinNeed !== null && r.farmerWinNeed !== null) {
    out.push(`胜利条件（${result.mode && result.mode.landlordWinNeed ? '模式指定' : '代码动态规则'}）：地主需 ${r.landlordWinNeed} 个名额出完；农民需 ${r.farmerSeatCount} 人中 ${r.farmerWinNeed} 人出完`);
    out.push(`实际：地主出完 ${r.landlordFinishedMarkers} 个名额；农民出完 ${r.farmerFinishedCount} 人`);
  } else {
    out.push('胜利条件：旧格式缺少开局身份与地主名额，无法计算');
  }
  if (result.finishOrder.length) {
    out.push(`出完顺序：${result.finishOrder.map((f) => `${f.position}. ${f.name}（${f.role || '?'}）`).join(' → ')}`);
  }
  out.push('');

  // 二、校验
  out.push('── 二、校验 ────────────────────────────────────────────');
  const okMark = (v) => (v === true ? '✓' : v === false ? '✗' : '·');
  for (const check of result.checks) out.push(`${okMark(check.ok)} ${check.name}：${check.text}`);
  const sizeText = result.sizeRows.filter((s) => s.actual !== null)
    .map((s) => `${s.name} ${s.actual}${s.ok === false ? `（应 ${s.expected === s.expectedMax ? s.expected : `${s.expected}~${s.expectedMax}`}）` : ''}`)
    .join(' / ');
  const sizeOk = result.sizeRows.every((s) => s.ok !== false);
  if (sizeText) out.push(`${sizeOk ? '✓' : '✗'} 手牌张数：${sizeText}`);
  out.push(`${result.anomalies.length ? '✗' : '✓'} 逐手校验：出牌 ${result.plays.length} 手 / ${result.tricks.length} 个回合，异常 ${result.anomalies.length} 条`);
  if (!result.engineAvailable) out.push('· 未找到 ../MFL-html-main/server.js，已跳过牌型合法性校验');
  out.push('');

  // 三、初始手牌
  out.push('── 三、初始手牌（复原） ───────────────────────────────');
  const handRows = result.hands.map((h) => [
    String(h.seat),
    h.name,
    fmtRole(result, h.seat),
    h.initial ? String(h.initial.length) : `${h.played.length}+?`,
    h.initial ? handText(h.initial) : `${handText(h.played)}  …（旧格式无终局剩余，未复原）`,
  ]);
  out.push(printTable(handRows, ['座', '玩家', '身份', '张数', '手牌（从大到小）']));
  if (!result.orderKnown) out.push('（旧格式没有开局身份：座位号按首次出牌顺序编号，不是真实座次；“张数”里带 ? 表示缺终局剩余牌，未能完整复原）');
  out.push('');

  // 四、地主牌
  if (parsed.groups.length) {
    out.push('── 四、地主牌（开局翻开） ─────────────────────────────');
    for (const g of parsed.groups) {
      out.push(`第 ${g.index} 组 → ${g.name}（${g.role}）：${handText(g.cards)}`);
    }
    if (parsed.aiNote) out.push(`AI 选组：${parsed.aiNote}`);
    out.push('');
  }

  // 五、逐手过程
  out.push('── 五、逐手过程 ───────────────────────────────────────');
  const playRows = result.plays.map((p) => [
    String(p.trick),
    String(p.index),
    p.name,
    p.label,
    p.cards.join(' '),
    p.before === null ? '?' : `${p.before}→${p.after}`,
    p.trickWinner ? `收：${p.trickWinner}` : '',
    [
      p.kind === 'lead' ? '领出' : p.kind === 'beat' ? '压牌' : '领出(?)',
      p.passes.length ? `过：${p.passes.join('、')}` : '',
      p.after === 0 ? '出完！' : '',
    ].filter(Boolean).join(' '),
  ]);
  out.push(printTable(playRows, ['回合', '手', '出牌方', '牌型', '牌面', '剩余', '本回合收牌', '备注']));
  out.push('');

  // 六、统计
  out.push('── 六、统计 ───────────────────────────────────────────');
  const statRows = result.stats.map((s) => [
    s.name,
    fmtRole(result, s.seat),
    String(s.plays),
    String(s.cardsOut),
    s.avg ? s.avg.toFixed(2) : '-',
    String(s.leads),
    s.passes === null ? '?' : String(s.passes),
    s.bombs ? String(s.bombs) : '',
    s.remaining === null ? '?' : String(s.remaining),
  ]);
  out.push(printTable(statRows, ['玩家', '身份', '出牌手数', '出牌张数', '平均/手', '领出', '过牌', '炸弹', '剩余']));
  out.push('');

  // 七、异常与提示
  if (result.anomalies.length || result.warnings.length) {
    out.push('── 七、异常与提示 ─────────────────────────────────────');
    for (const a of result.anomalies) out.push(`✗ ${a}`);
    for (const w of result.warnings) out.push(`· ${w}`);
    out.push('');
  }

  return out.join('\n');
}

function formatSummary(result) {
  const { parsed } = result;
  const r = result.result;
  const resultText = parsed.victory ? parsed.victory.text.replace('阵营胜利', '胜') : '未知';
  const scoreText = r.landlordWinNeed === null
    ? ''
    : `农民${r.farmerFinishedCount}/${r.farmerWinNeed} 地主${r.landlordFinishedMarkers}/${r.landlordWinNeed}`;
  const complete = result.hands.every((h) => h.initial) ? '完整' : '部分';
  return [
    path.basename(parsed.file),
    `第${parsed.meta.round ?? '?'}局`,
    result.mode ? result.mode.id : (parsed.meta.modeText || '?'),
    resultText,
    scoreText,
    complete,
    `异常${result.anomalies.length}`,
  ].filter(Boolean).join('  ');
}

function toJson(result) {
  const { parsed } = result;
  return {
    file: parsed.file,
    meta: {
      room: parsed.meta.room,
      modeText: parsed.meta.modeText,
      modeId: result.mode ? result.mode.id : null,
      round: parsed.meta.round,
      exportedAt: parsed.meta.exportedAt,
    },
    victory: parsed.victory ? parsed.victory.camp : null,
    settlement: parsed.settlement,
    landlordGroups: parsed.groups.map((g) => ({
      index: g.index,
      owner: g.name,
      cards: g.cards.map((c) => c.display),
    })),
    victoryRules: {
      landlordWinNeed: result.result.landlordWinNeed,
      farmerWinNeed: result.result.farmerWinNeed,
      farmerSeatCount: result.result.farmerSeatCount,
      landlordFinishedMarkers: result.result.landlordFinishedMarkers,
      farmerFinishedCount: result.result.farmerFinishedCount,
    },
    seats: result.seats.map((s) => ({
      seat: s.seat,
      name: s.name,
      role: s.role,
      entitlement: s.entitlement,
      orderKnown: result.orderKnown,
    })),
    hands: result.hands.map((h) => ({
      seat: h.seat,
      name: h.name,
      role: h.role,
      initial: h.initial ? handText(h.initial).split(' ') : null,
      played: h.played.map((c) => c.display),
      remaining: h.remaining.map((c) => c.display),
      playedCount: h.played.length,
      initialCount: h.initial ? h.initial.length : null,
    })),
    plays: result.plays.map((p) => ({
      index: p.index,
      trick: p.trick,
      seat: p.seat,
      name: p.name,
      kind: p.kind,
      label: p.label,
      cards: p.cards,
      before: p.before,
      after: p.after,
      passes: p.passes,
      trickWinner: p.trickWinner,
    })),
    tricks: result.tricks.map((t) => ({
      no: t.no,
      leader: result.seats[t.leader] ? result.seats[t.leader].name : null,
      winner: t.winner !== null && result.seats[t.winner] ? result.seats[t.winner].name : null,
      passes: (t.passes || []).map((s) => result.seats[s].name),
      plays: t.plays,
    })),
    stats: result.stats,
    checks: result.checks,
    anomalies: result.anomalies,
    warnings: result.warnings,
  };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function listReplayFiles(dir) {
  return fs.readdirSync(dir)
    .filter((name) => /\.txt$/i.test(name))
    .map((name) => path.join(dir, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
}

function readReplay(file) {
  const text = fs.readFileSync(file, 'utf8');
  return reconstruct(parseReplay(text, path.resolve(file)));
}

function printHelp() {
  const lines = [
    '斗地主历史对局复原工具',
    '',
    '用法：',
    '  replay.cmd                          列出本文件夹所有对局（摘要）',
    '  replay.cmd <文件名>                 完整复盘某一局',
    '  node replay.js <文件>               同上',
    '  node replay.js --all                所有对局摘要',
    '  node replay.js --json <文件名>      JSON 输出',
    '  node replay.js --out <输出文件> <文件名>   报告写入文件',
    '',
    '把游戏“保存本局记录”导出的 .txt 放进本文件夹，然后运行上面的命令即可。',
  ];
  process.stdout.write(lines.join('\n') + '\n');
}

function main() {
  // 管道被提前关闭（例如 `| Select-Object -First 20`）时安静退出
  process.stdout.on('error', (err) => {
    if (err && err.code === 'EPIPE') process.exit(0);
    throw err;
  });
  const args = process.argv.slice(2);
  const opts = { all: false, json: false, out: null, files: [] };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') { printHelp(); return; }
    if (arg === '--all' || arg === '-a') { opts.all = true; continue; }
    if (arg === '--json' || arg === '-j') { opts.json = true; continue; }
    if (arg === '--out' || arg === '-o') { opts.out = args[++i]; continue; }
    opts.files.push(arg);
  }

  const resolveFile = (name) => {
    if (fs.existsSync(name) && fs.statSync(name).isFile()) return path.resolve(name);
    const local = path.join(HERE, name);
    if (fs.existsSync(local)) return local;
    return null;
  };

  let targets = [];
  for (const name of opts.files) {
    if (fs.existsSync(name) && fs.statSync(name).isDirectory()) {
      const found = listReplayFiles(name);
      if (!found.length) process.stderr.write(`目录里没有 .txt：${name}\n`);
      targets.push(...found);
      continue;
    }
    const resolved = resolveFile(name);
    if (!resolved) {
      process.stderr.write(`找不到文件：${name}\n`);
      process.exitCode = 2;
      return;
    }
    targets.push(resolved);
  }

  if (!targets.length) {
    targets = listReplayFiles(HERE);
    if (!targets.length) {
      process.stdout.write(`本文件夹还没有 .txt 对局记录。\n把游戏导出的记录放进：${HERE}\n`);
      return;
    }
  }

  const results = targets.map(readReplay);

  if (opts.json) {
    const payload = results.length === 1 ? toJson(results[0]) : results.map(toJson);
    const text = JSON.stringify(payload, null, 2);
    if (opts.out) {
      fs.writeFileSync(opts.out, text, 'utf8');
      process.stdout.write(`已写入 ${opts.out}\n`);
    } else {
      process.stdout.write(text + '\n');
    }
    return;
  }

  if (opts.all || (results.length > 1 && !opts.out)) {
    const headers = ['文件', '局数', '模式', '结果', '进度', '复原', '校验'];
    const tableRows = results.map((item) => {
      const parts = formatSummary(item).split(/\s{2,}/);
      while (parts.length < 7) parts.push('');
      return parts.slice(0, 7);
    });
    process.stdout.write(printTable(tableRows, headers) + '\n\n');
    process.stdout.write(`共 ${results.length} 局。查看某一局：replay.cmd <文件名>\n`);
    return;
  }

  const report = results.map(formatReport).join('\n\n');
  if (opts.out) {
    fs.writeFileSync(opts.out, report + '\n', 'utf8');
    process.stdout.write(`已写入 ${opts.out}\n`);
  } else {
    process.stdout.write(report + '\n');
  }
}

main();
