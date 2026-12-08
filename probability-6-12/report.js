'use strict';

// 生成 Markdown 报告：报告-6至12人局炸弹概率.md
// 依赖 results.json（精确值）与 validation.json（蒙特卡洛校验）。

const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'results.json'), 'utf8'));
const validation = JSON.parse(fs.readFileSync(path.join(__dirname, 'validation.json'), 'utf8'));
const OUT = path.join(__dirname, '报告-6至12人局炸弹概率.md');

function fmtPct(p) {
  if (p === 0) return '0';
  if (!Number.isFinite(p)) return '—';
  const pct = p * 100;
  if (pct >= 99.99) {
    const deficit = 100 - pct;
    if (deficit < 1e-4) return '≈100%';
    const digits = Math.min(8, Math.max(2, Math.ceil(-Math.log10(deficit)) + 2));
    const s = (100 - deficit).toFixed(digits).replace(/(\.\d{2}\d*?)0+$/, '$1');
    return `${s}%`;
  }
  if (pct >= 1e-4) {
    let s = pct.toPrecision(4);
    if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return `${s}%`;
  }
  return `${pct.toExponential(2)}%`;
}

function fmtWeight(p) {
  return fmtPct(p);
}

function scenarioName(s) {
  if (s.key === 'farmer') return `农民${s.hand}`;
  const role = s.role === '普通地主' ? '普通' : s.role;
  return `${role}${s.hand}`;
}

function weightSuffix(config, s) {
  const sameRole = config.scenarios.filter((x) => x.role === s.role);
  return sameRole.length > 1 ? `(${fmtPct(s.roleShare)})` : '';
}

function roleHandShare(config, role) {
  return config.scenarios
    .filter((s) => s.role === role)
    .reduce((sum, s) => sum + s.handShare, 0);
}

function handList(config, role) {
  const items = config.scenarios.filter((s) => s.role === role);
  return items
    .map((s) => `${s.hand}${items.length > 1 ? ` (${fmtWeight(s.roleShare)})` : ''}`)
    .join(' / ');
}

function maxProb(row) {
  return Math.max(...Object.values(row.byScenario));
}

function starRowsFor(config) {
  return config.star.filter((row) => maxProb(row) >= 1e-10 || row.grade <= 8);
}

function kingRowsFor(config) {
  return config.king.filter((row) => maxProb(row) >= 1e-10 || row.grade <= 4);
}

function tableHeader(columns) {
  return [
    `| 牌型 | ${columns.join(' | ')} |`,
    `|---|${columns.map(() => '---:').join('|')}|`,
  ];
}

function getValidation(id) {
  return validation.configs.find((c) => c.id === id);
}

const lines = [];

lines.push('# 6~12 人局 · 初始手牌星炸 / 王炸概率报告');
lines.push('');
lines.push('**日期**：2026-12-08  ');
lines.push('**范围**：6、7、8、9、10、11、12 人局；配置按项目根目录《MFL多人斗地主-配置表.xlsx》的标准表。  ');
lines.push('**口径**：只统计**初始手牌**，不关心之后怎么出牌；星炸按“至少 k 张同点”，王炸按“至少 j 张王”。  ');
lines.push('**方法**：组合生成函数精确计算 + 20 万局/配置完整发牌模拟校验。');
lines.push('');
lines.push('> **结论先行**：在 3 副以上的局里，“4 星炸”已经不是稀有事件（农民也常超过 60%），真正需要分层看待的是 5 星及以上；独龙在 7~12 人局中大幅变多，2 独龙出现率从 6 人局的 16.1% 升到 10~12 人局的 39%~45%，3 独龙约 1%~3%，4 独龙约 0.05%~0.08%。');
lines.push('');

// ---------------------------------------------------------------------------
// 0. 结论速览
// ---------------------------------------------------------------------------
lines.push('## 0. 结论速览');
lines.push('');
lines.push('1. **标准 6 人 · 3 副 · 2 标记**的数值与旧报告一致：农民 25 张的 4/5/6 星炸为 80.14% / 26.65% / 4.75%，普通地主 31 张为 97.79% / 57.16% / 15.36%，独龙 37 张为 99.97% / 85.46% / 35.73%。');
lines.push('2. **4 星炸是“底噪”，不是稀有牌**：3 副以上局里农民 36.0%~84.2%、普通地主 74.8%~98.5%、独龙 89.9%~≈100% 有 4 星（差异来自手牌 18~49 张）。把 4 星炸当成小概率事件来设计倍率，会整体偏高。');
lines.push('3. **5 星炸在多人局里也非常常见**：7~9 人农民 6%~18%、普通地主 22%~45%；10~12 人农民 12%~33%、普通地主 26%~65%。');
lines.push('4. **8 人局农民手牌最少（18 张）**，炸弹率反而低于 7 人农民（22 张）；“人数多”不等于“每人牌多”，看表时要按手牌张数理解。');
lines.push('5. **独龙出现率随标记数/人数上升**：6 人 2 标记约 16.1%；7~9 人 3 标记为 28.7%~35.8%；10~12 人 4 标记为 39.2%~44.8%。3 独龙 1.1%~3.2%，4 独龙 0.046%~0.075%。');
lines.push('6. **10~12 人可以同时出现两个独龙（2+2）**：10 人 2.51%、11 人 2.11%、12 人 1.80%，不是可以忽略的小概率。');
lines.push('7. **12 人 4 独龙（49 张）是最极端的局面**：6 星炸 92.53%、7 星 55.28%、8 星 20.62%、2 王 56.54%、3 王 26.66%、4 王 9.06%。');
lines.push('');

// ---------------------------------------------------------------------------
// 1. 口径
// ---------------------------------------------------------------------------
lines.push('## 1. 计算口径');
lines.push('');
lines.push('### 1.1 配置');
lines.push('');
lines.push('| 配置 | 人数 n | 副数 m | 地主标记 N | 总牌数 | 农民手牌 F | 地主牌池 G | 地主组 | 每组张数 |');
lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---|');
for (const c of data.configs) {
  lines.push(`| ${c.id} | ${c.players} | ${c.decks} | ${c.markers} | ${c.total} | ${c.farmerHand} | ${c.groupTotal} | ${c.markers} | ${c.groups.join(' / ')} |`);
}
lines.push('');
lines.push('6 人局在配置表里有两行：`six3`（3 副，当前标准局面）和 `six2`（2 副，备用）。本报告两行都算，分别标注。7 人和 11 人的地主牌组不等（3/3/2、5/4/4/4），按配置表原样使用。');
lines.push('');

lines.push('### 1.2 发牌与地主标记');
lines.push('');
lines.push('1. 每名玩家先拿 **F 张农民手牌**；余下 **G = 54m − nF** 张作为地主牌池，按配置表切成 **N 组**。');
lines.push('2. **N 个地主标记**等概率落在 **nF 个农民牌位置**中的 **N 个不同位置**。标记是“资格”，不是额外手牌。');
lines.push('3. 一名玩家拿到 **k 个标记**，就成为 **k 标记地主**，从 N 组地主牌里领取 **k 组**；其手牌为 **F + 所领各组张数之和**。');
lines.push('4. **2 个标记**的地主称为 **2 独龙**（可简称独龙）；3、4 个标记分别称 **3 独龙**、**4 独龙**。');
lines.push('5. **取组假设**：普通地主/多标记地主从 N 组中**随机**领取相应数量的组。这是“中性基准”；真实牌局里地主会挑更有利的组，因此实际炸弹率只会比本表**更高**，不会更低。');
lines.push('6. **统计的是标记落点**：本报告的 n 独龙按“标记发到谁手里”统计，不考虑之后把多余标记**指定/转给**别人的操作；如果转出，n 独龙会减少、普通地主会增加。');
lines.push('');
lines.push('> 对 7 人（3/3/2）和 11 人（5/4/4/4），同一角色会因拿到的组不同而有不同手牌张数。报告会把每种张数单独列一列，并在表头括号里给出该张数在该角色内的条件权重。');
lines.push('');

lines.push('### 1.3 为什么可以精确算');
lines.push('');
lines.push('从单名玩家的边际分布看，他的 H 张初始手牌就是**从整副牌中均匀抽 H 张**：标记位置只由发牌位置决定，与点数无关；随机取组也不改变“任意 H 张子集等概率”这一性质。因此可以对每只手牌用组合数精确计算，不需要依赖模拟。');
lines.push('');
lines.push('**星炸**（至少 k 张同点）：');
lines.push('');
lines.push('```text');
lines.push('P(星炸 ≥ k) = 1 − [x^H] ( Σ_{i=0}^{min(4m, k−1)} C(4m, i) x^i )^13 · (1+x)^{2m} / C(54m, H)');
lines.push('```');
lines.push('');
lines.push('**王炸**（至少 j 张王）：');
lines.push('');
lines.push('```text');
lines.push('P(王炸 ≥ j) = Σ_{t=j}^{2m} C(2m, t) · C(54m−2m, H−t) / C(54m, H)');
lines.push('```');
lines.push('');
lines.push('**标记分布**（某名指定玩家拿 k 个标记）：');
lines.push('');
lines.push('```text');
lines.push('P(k) = C(F, k) · C((n−1)F, N−k) / C(nF, N)');
lines.push('```');
lines.push('');
lines.push('**统计口径提醒**：星炸/王炸都是“至少”口径。手里有 7 张同点，会同时计入 4、5、6、7 星；同一手牌也可能同时满足多个等级，所以**同一列不能把各行相加**。');
lines.push('');

// ---------------------------------------------------------------------------
// 2. 配置总表
// ---------------------------------------------------------------------------
lines.push('## 2. 各配置的手牌张数与独龙出现率');
lines.push('');
lines.push('| 配置 | 农民 | 普通地主 | 2 独龙 | 3 独龙 | 4 独龙 | 有独龙（≥2 标记） |');
lines.push('|---|---:|---|---|---|---|---:|');
for (const c of data.configs) {
  const anyDragon = 1 - c.markerStats.noDragon;
  lines.push(`| ${c.id} | ${c.farmerHand} | ${handList(c, '普通地主')} | ${handList(c, '2独龙') || '—'} | ${handList(c, '3独龙') || '—'} | ${handList(c, '4独龙') || '—'} | ${fmtPct(anyDragon)} |`);
}
lines.push('');
lines.push('“有独龙”指一局中至少有一名玩家拿到 ≥2 个标记；它包含 2 独龙、3 独龙、4 独龙，不是只指 2 独龙。');
lines.push('');

// ---------------------------------------------------------------------------
// 3. 独龙概率
// ---------------------------------------------------------------------------
lines.push('## 3. n 独龙出现概率');
lines.push('');
lines.push('### 3.1 出现率');
lines.push('');
lines.push('| 配置 | 无独龙 | 有 2 独龙 | 有 3 独龙 | 有 4 独龙 | 平均地主人数 |');
lines.push('|---|---:|---:|---:|---:|---:|');
for (const c of data.configs) {
  const s = c.markerStats;
  lines.push(`| ${c.id} | ${fmtPct(s.noDragon)} | ${fmtPct(s.exists[2] || 0)} | ${s.exists[3] ? fmtPct(s.exists[3]) : '—'} | ${s.exists[4] ? fmtPct(s.exists[4]) : '—'} | ${s.expectedLandlords.toFixed(3)} |`);
}
lines.push('');
lines.push('“有 n 独龙”= 至少一名玩家**恰好**拿 n 个标记。不同 n 的事件互斥（同一个人不可能既恰好拿 2 个又恰好拿 3 个；N≤4 时也不会同时出现 2 独龙和 3 独龙），所以“无独龙 + 有 2 独龙 + 有 3 独龙 + 有 4 独龙”= 100%。“有 2 独龙”已经包含“两名都是 2 独龙”的 `2+2` 型态。');
lines.push('');

lines.push('### 3.2 特定玩家的标记数分布');
lines.push('');
lines.push('| 配置 | 0 标记（农民） | 1 标记 | 2 标记 | 3 标记 | 4 标记 |');
lines.push('|---|---:|---:|---:|---:|---:|');
for (const c of data.configs) {
  const p = c.markerStats.perPlayer;
  lines.push(`| ${c.id} | ${fmtPct(p[0])} | ${fmtPct(p[1] || 0)} | ${p[2] ? fmtPct(p[2]) : '—'} | ${p[3] ? fmtPct(p[3]) : '—'} | ${p[4] ? fmtPct(p[4]) : '—'} |`);
}
lines.push('');
lines.push('这是“随便挑一名玩家”的概率；乘人数 n 就是该类型玩家的期望人数。因为多名玩家可能同时拿标记，期望人数不能直接当作“至少一人”的概率——后者见 3.1。');
lines.push('');

lines.push('### 3.3 随机一手“地主手牌”的构成');
lines.push('');
lines.push('| 配置 | 普通地主 | 2 独龙 | 3 独龙 | 4 独龙 |');
lines.push('|---|---:|---:|---:|---:|');
for (const c of data.configs) {
  lines.push(`| ${c.id} | ${fmtPct(roleHandShare(c, '普通地主'))} | ${fmtPct(roleHandShare(c, '2独龙'))} | ${c.markers >= 3 ? fmtPct(roleHandShare(c, '3独龙')) : '—'} | ${c.markers >= 4 ? fmtPct(roleHandShare(c, '4独龙')) : '—'} |`);
}
lines.push('');
lines.push('这一张表回答的是“随便抽一手地主手牌，它属于哪类地主”。例如 6 人标准局里，地主手牌中约 91.24% 是普通地主、8.76% 是独龙；虽然独龙只出现在 16.11% 的局里，但一出现就占掉两手地主牌。');
lines.push('');

lines.push('### 3.4 标记分配型态');
lines.push('');
lines.push('| 配置 | 标记分配型态（概率） |');
lines.push('|---|---|');
for (const c of data.configs) {
  const text = c.markerStats.patterns
    .map((p) => `${p.pattern}: ${fmtPct(p.prob)}`)
    .join('；');
  lines.push(`| ${c.id} | ${text} |`);
}
lines.push('');
lines.push('型态 `2+1` 表示“一名 2 独龙 + 一名普通地主”；`2+2` 表示两名 2 独龙；`4` 表示一名 4 独龙独吞全部标记。');
lines.push('');

// ---------------------------------------------------------------------------
// 4. 各配置明细
// ---------------------------------------------------------------------------
lines.push('## 4. 各配置明细（星炸 + 王炸）');
lines.push('');
lines.push('每个配置先给“占全部手牌”的权重（一局 n 手牌，这一列的概率加起来为 1），再给星炸表和王炸表。表头括号里的百分比是该手牌张数在**同一角色内**的条件权重。');
lines.push('');
lines.push('读表示例：7 人局普通地主有 1/3 概率拿 2 张组（24 张，4 星 74.78%），2/3 概率拿 3 张组（25 张，4 星 80.14%）；加权后普通地主的 4 星为 78.36%。');
lines.push('');
lines.push('> 只列出“至少一个局面概率 ≥ 1e-8%”的等级；更高等级省略（均 < 1e-8%）。`≈100%` 表示 >99.9999%。');
lines.push('');

data.configs.forEach((c, index) => {
  lines.push(`### 4.${index + 1} ${c.title}`);
  lines.push('');
  lines.push(`牌堆 **${c.total}** 张（${c.decks} 副：13 个点数 × ${c.copiesPerRank} 张 + ${c.jokers} 张王）；农民 **${c.farmerHand}** 张；地主牌池 **${c.groupTotal}** 张，分 **${c.markers}** 组（${c.groups.join(' / ')}）。`);
  lines.push('');

  const columns = c.scenarios;
  const names = columns.map((s) => `${scenarioName(s)}${weightSuffix(c, s)}`);

  lines.push(`| 星炸 | ${names.join(' | ')} |`);
  lines.push(`|---|${names.map(() => '---:').join('|')}|`);
  lines.push(`| 占全部手牌 | ${columns.map((s) => fmtPct(s.playerProb)).join(' | ')} |`);
  for (const row of starRowsFor(c)) {
    lines.push(`| ${row.grade} 星 | ${columns.map((s) => fmtPct(row.byScenario[s.key])).join(' | ')} |`);
  }
  lines.push('');
  lines.push(`| 王炸 | ${names.join(' | ')} |`);
  lines.push(`|---|${names.map(() => '---:').join('|')}|`);
  lines.push(`| 占全部手牌 | ${columns.map((s) => fmtPct(s.playerProb)).join(' | ')} |`);
  for (const row of kingRowsFor(c)) {
    lines.push(`| ${row.grade} 王 | ${columns.map((s) => fmtPct(row.byScenario[s.key])).join(' | ')} |`);
  }
  lines.push('');
});

// ---------------------------------------------------------------------------
// 5. 横向对比
// ---------------------------------------------------------------------------
lines.push('## 5. 横向对比');
lines.push('');
lines.push('下面的“普通地主 / n 独龙”都按各自的手牌张数条件权重加权，等价于“随机抽一手该角色的手牌”。');
lines.push('');

function summaryTable(title, getter) {
  lines.push(`### ${title}`);
  lines.push('');
  lines.push('| 配置 | 4 星 | 5 星 | 6 星 | 7 星 | 8 星 | 2 王 | 3 王 | 4 王 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const c of data.configs) {
    const cells = [];
    for (const grade of [4, 5, 6, 7, 8]) {
      const row = c.star.find((r) => r.grade === grade);
      cells.push(row ? fmtPct(getter(c, row)) : '—');
    }
    for (const j of [2, 3, 4]) {
      const row = c.king.find((r) => r.grade === j);
      cells.push(row ? fmtPct(getter(c, row)) : '—');
    }
    lines.push(`| ${c.id} | ${cells.join(' | ')} |`);
  }
  lines.push('');
}

summaryTable('5.1 农民', (c, row) => row.byScenario.farmer);
summaryTable('5.2 普通地主（随机取组加权）', (c, row) => row.byRole['普通地主']);
summaryTable('5.3 2 独龙（随机取组加权）', (c, row) => row.byRole['2独龙']);

lines.push('### 5.4 3 独龙 / 4 独龙');
lines.push('');
lines.push('| 配置 | 角色 | 4 星 | 5 星 | 6 星 | 7 星 | 2 王 | 3 王 | 4 王 |');
lines.push('|---|---|---:|---:|---:|---:|---:|---:|---:|');
for (const c of data.configs) {
  for (const role of ['3独龙', '4独龙']) {
    if (!c.roles.includes(role)) continue;
    const cells = [];
    for (const grade of [4, 5, 6, 7]) {
      cells.push(fmtPct(c.star.find((r) => r.grade === grade).byRole[role]));
    }
    for (const j of [2, 3, 4]) {
      cells.push(fmtPct(c.king.find((r) => r.grade === j).byRole[role]));
    }
    lines.push(`| ${c.id} | ${role} | ${cells.join(' | ')} |`);
  }
}
lines.push('');

// ---------------------------------------------------------------------------
// 6. 整局视角
// ---------------------------------------------------------------------------
lines.push('## 6. 整局视角：一局里至少有一手该牌型');
lines.push('');
lines.push('前面都是“单手概率”。如果关心“这局有没有炸弹”，看这张表。数值来自 20 万局/配置的完整发牌模拟（每局 n 手牌取并集），误差约 ±0.1 个百分点。');
lines.push('');
lines.push('| 配置 | 4 星 | 5 星 | 6 星 | 7 星 | 2 王 | 3 王 | 4 王 |');
lines.push('|---|---:|---:|---:|---:|---:|---:|---:|');
for (const c of data.configs) {
  const v = getValidation(c.id);
  const pick = (arr, key, grade) => {
    const row = arr.find((x) => x[key] === grade);
    return row ? fmtPct(row.mc) : '—';
  };
  lines.push(`| ${c.id} | ${pick(v.game.star, 'grade', 4)} | ${pick(v.game.star, 'grade', 5)} | ${pick(v.game.star, 'grade', 6)} | ${pick(v.game.star, 'grade', 7)} | ${pick(v.game.king, 'j', 2)} | ${pick(v.game.king, 'j', 3)} | ${pick(v.game.king, 'j', 4)} |`);
}
lines.push('');
lines.push('典型值：12 人局几乎必定出现 4 星（≈100%）、5 星 99.95%、6 星 82.31%、7 星 29.28%；2 王 99.99%、3 王 67.26%、4 王 15.15%。6 人 2 副局则明显“干净”得多：4 星 88.82%、5 星 22.91%、6 星 1.96%、2 王 70.97%、3 王 8.78%。');
lines.push('');

// ---------------------------------------------------------------------------
// 7. 王炸大王门槛
// ---------------------------------------------------------------------------
lines.push('## 7. 王炸的大王门槛（补充）');
lines.push('');
lines.push('按项目现行“1 王 ≈ 2 星”规则，n 王炸中大王数 b ≥ ceil(n/2) 时，它会压过 (2n+1) 星；否则只能压 2n 星。下表给出普通地主手里“达到高门槛”的概率，方便判断王炸的实际强度分布。');
lines.push('');
lines.push('| 配置 | 2 王总 | 2 王高门槛 | 3 王总 | 3 王高门槛 | 4 王总 | 4 王高门槛 |');
lines.push('|---|---:|---:|---:|---:|---:|---:|');
for (const c of data.configs) {
  const cells = [];
  for (const j of [2, 3, 4]) {
    const row = c.king.find((r) => r.grade === j);
    cells.push(fmtPct(row.byRole['普通地主']));
    cells.push(fmtPct(row.highByRole['普通地主']));
  }
  lines.push(`| ${c.id} | ${cells.join(' | ')} |`);
}
lines.push('');
lines.push('“高门槛”= 王总数 ≥ n 且大王数 ≥ ceil(n/2)。例如 6 人 3 副普通地主的 2 王炸总概率 32.30%，其中高门槛（至少 1 张大王）27.18%，低门槛（2 张小王）5.13%。');
lines.push('');

// ---------------------------------------------------------------------------
// 8. 观察与平衡提示
// ---------------------------------------------------------------------------
lines.push('## 8. 观察与平衡提示');
lines.push('');
lines.push('### 8.1 手牌张数比人数更重要');
lines.push('');
lines.push('- 8 人局农民只有 18 张，4 星炸 35.95%，反而低于 7 人局农民 22 张的 62.47%。原因是 8 人局每名农民少 4 张牌。');
lines.push('- 12 人局农民 25 张、6 副牌（每种点数 24 张），4 星炸 84.19%，高于 6 人 3 副农民 25 张的 80.14%——牌堆里同点副本更多，摸到 4 张同点的概率更高。');
lines.push('- 因此讨论“某人数局炸弹多不多”时，必须同时看 **F（农民手牌）** 和 **m（副数）**，不能只看人数。');
lines.push('');
lines.push('### 8.2 4 星炸应当被视为“基础牌型”');
lines.push('');
lines.push('- 6 人 3 副：农民 80.14%、普通地主 97.79%、独龙 99.97%。');
lines.push('- 10~12 人：普通地主 77%~99%，独龙 93%~≈100%。');
lines.push('- 若计分把每个 4 星炸都当成“大炸弹”翻倍，几乎每局都会触发多次；建议把 4 星与 5 星以上的倍率分开设计。');
lines.push('');
lines.push('### 8.3 5 星、6 星才是区分度所在');
lines.push('');
lines.push('- 6 人 3 副：5 星 26.65% / 57.16% / 85.46%，6 星 4.75% / 15.36% / 35.73%。');
lines.push('- 12 人 6 副：5 星 33.42% / 65.48% / 90.19%，6 星 7.66% / 22.49% / 46.97%（农民 / 普通 / 2 独龙）。');
lines.push('- 4 独龙（49 张）的 6 星 92.53%、7 星 55.28%、8 星 20.62%，基本是“人手多炸”的极端局面。');
lines.push('');
lines.push('### 8.4 独龙与多独龙');
lines.push('');
lines.push('- 7 人 3 标记的 2 独龙出现率 35.76%，已经超过 6 人 2 标记的 16.11%；3 独龙 1.81%。');
lines.push('- 10~12 人 4 标记：2 独龙 39.21%~44.81%，3 独龙 2.29%~3.17%，4 独龙 0.046%~0.075%。');
lines.push('- 10 人“2+2”（两名 2 独龙）2.51%、11 人 2.11%、12 人 1.80%；这会让一局里出现两个超大地主，平衡上需要单独考虑。');
lines.push('- 4 独龙虽然只有 0.05%~0.08%，但手牌 36~49 张，炸弹率接近饱和；如果出现，基本是碾压级。');
lines.push('');
lines.push('### 8.5 王炸');
lines.push('');
lines.push('- 2 王炸在 3 副以上局里很常见：6 人 3 副农民 23.20%、普通地主 32.30%、独龙 41.52%；12 人 6 副农民 23.46%、普通 32.14%、2 独龙 40.74%。');
lines.push('- 3 王炸：6 人 3 副 4.77% / 8.47% / 13.29%；12 人 6 副 5.62% / 9.64% / 14.62%。');
lines.push('- 4 王炸：6 人 3 副 0.55% / 1.27% / 2.49%；12 人 6 副 0.90% / 1.98% / 3.66%。');
lines.push('- 高门槛比例与 n 的奇偶有关：2 王只需 1 张大王，约 82%~85%；3 王需要 2 张大王，约 52%~55%；4 王只需 2 张大王，反而回升到约 75%~82%（6 人 2 副例外为 100%，因为该配置总共只有 2 大 2 小）。所以不能简单说“王炸越大越容易达标”。');
lines.push('');

// ---------------------------------------------------------------------------
// 9. 校验
// ---------------------------------------------------------------------------
lines.push('## 9. 校验');
lines.push('');
lines.push('每个配置独立模拟 20 万局完整发牌：洗牌 → 切地主牌池 → 切地主组 → 发农民手牌 → 随机放标记 → 随机分配组 → 统计每手牌。与精确值逐点比较。');
lines.push('');
lines.push('| 配置 | 模拟局数 | 有效校验点 | max z | z>5 的点 |');
lines.push('|---|---:|---:|---:|---:|');
for (const c of data.configs) {
  const v = getValidation(c.id);
  const valid = v.rows.filter((r) => !r.lowSample).length;
  lines.push(`| ${c.id} | ${v.trials} | ${valid} | ${v.maxZ.toFixed(2)} | ${v.failures} |`);
}
lines.push('');
lines.push('所有配置的 max z 均小于 3.5，没有 z>5 的校验点；标记分布、无独龙率也与精确值一致。下表给出标准 6 人 3 副局的部分逐点对比：');
lines.push('');
lines.push('| 项目 | 精确值 | 模拟值 | 偏差 |');
lines.push('|---|---:|---:|---:|');
const six3v = getValidation('six3');
function validationRow(kind, grade, markerCount, hand, label) {
  const row = six3v.rows.find((r) => r.kind === kind && r.grade === grade && r.markerCount === markerCount && r.hand === hand);
  if (!row) return;
  const diff = (row.mc - row.exact) * 100;
  lines.push(`| ${label} | ${fmtPct(row.exact)} | ${fmtPct(row.mc)} | ${diff >= 0 ? '+' : ''}${diff.toFixed(3)} pp |`);
}
validationRow('star', 4, 0, 25, '农民 25：4 星');
validationRow('star', 5, 0, 25, '农民 25：5 星');
validationRow('star', 6, 0, 25, '农民 25：6 星');
validationRow('star', 4, 1, 31, '普通地主 31：4 星');
validationRow('star', 5, 1, 31, '普通地主 31：5 星');
validationRow('star', 4, 2, 37, '独龙 37：4 星');
validationRow('king', 2, 0, 25, '农民 25：2 王');
validationRow('king', 2, 1, 31, '普通地主 31：2 王');
validationRow('king', 2, 2, 37, '独龙 37：2 王');
validationRow('king', 3, 2, 37, '独龙 37：3 王');
lines.push('');
lines.push('完整逐点结果见 `validation.json`（每行含样本数、精确值、模拟值、z 值、样本是否过少标记）。');
lines.push('');

// ---------------------------------------------------------------------------
// 10. 复现
// ---------------------------------------------------------------------------
lines.push('## 10. 复现与文件');
lines.push('');
lines.push('```powershell');
lines.push('cd probability-6-12');
lines.push('node compute.js                 # 精确计算，写 results.json');
lines.push('node validate.js 200000         # 20 万局/配置模拟校验，写 validation.json');
lines.push('node report.js                  # 生成本报告');
lines.push('```');
lines.push('');
lines.push('| 文件 | 作用 |');
lines.push('|---|---|');
lines.push('| `lib.js` | 配置、精确组合计算、标记分布、局面权重 |');
lines.push('| `compute.js` | 计算全部配置并写 `results.json` |');
lines.push('| `validate.js` | 完整发牌模拟校验，写 `validation.json` |');
lines.push('| `report.js` | 读 `results.json` + `validation.json` 生成 Markdown 报告 |');
lines.push('| `results.json` | 全部精确概率（机器可读） |');
lines.push('| `validation.json` | 模拟校验逐点结果 |');
lines.push('| `报告-6至12人局炸弹概率.md` | 本报告 |');
lines.push('');

lines.push('## 附录：公式与符号');
lines.push('');
lines.push('- `n`：人数；`m`：副数；`N`：地主标记数；`F`：农民手牌张数；`G = 54m − nF`：地主牌池。');
lines.push('- `H`：单手手牌张数；普通地主 `H = F + 所领组张数`；k 独龙 `H = F + k 组张数之和`。');
lines.push('- 星炸“至少 k 张同点”：7 张同点同时算 4/5/6/7 星，不能跨行相加。');
lines.push('- 王炸“至少 j 张王”：手中有 5 张王同时算 2/3/4/5 王，不能跨行相加。');
lines.push('- “高门槛”：n 王炸中大王数 ≥ ceil(n/2)，对应 1 王≈2 星规则里压过 (2n+1) 星的那一档。');
lines.push('');

fs.writeFileSync(OUT, lines.join('\n'), 'utf8');
console.log(`已写入 ${OUT}，共 ${lines.length} 行`);
