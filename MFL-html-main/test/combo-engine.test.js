const { listCombos, canBeat } = require('../server.js');

let seq = 0;
const card = (rank, suit = 'S') => ({ id: `t-${++seq}`, rank, suit, label: String(rank), display: String(rank) });
const cards = (spec) => spec.flatMap(([rank, n]) => Array.from({ length: n }, () => card(rank)));
const show = (spec) => spec.map(([r, n]) => `${r}x${n}`).join('+');
const names = (list) => list.map((c) => `${c.label}[${c.key}]`).join(' | ') || 'null';
const first = (spec, keyPrefix) => listCombos(cards(spec)).find((c) => c.key.startsWith(keyPrefix));
const expect = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; } else console.log('OK:', msg); };

function testList(label, spec) {
  const list = listCombos(cards(spec));
  console.log(`${label.padEnd(34)} ${show(spec).padEnd(30)} => ${names(list)}`);
  return list;
}

console.log('=== 4/5/6 张同点拆分 ===');
const l4 = testList('4个6', [[6, 4]]);
expect(l4.some((c) => c.key === 'star:4:6'), '4个6 有 4星炸');
expect(l4.some((c) => c.type === 'attachment' && c.n === 4 && c.attachType === 'none'), '4个6 有四带零');
expect(l4.some((c) => c.type === 'attachment' && c.n === 3 && c.attachType === 'single'), '4个6 有三带一');
expect(!l4.some((c) => c.type === 'attachment' && c.attachType === 'pair'), '4个6 没有带对');

const l5 = testList('5个6', [[6, 5]]);
expect(l5.some((c) => c.key === 'star:5:6'), '5个6 有 5星炸');
expect(l5.some((c) => c.type === 'attachment' && c.n === 5 && c.attachType === 'none'), '5个6 有五带零');
expect(l5.some((c) => c.type === 'attachment' && c.n === 3 && c.attachType === 'pair'), '5个6 有三带二');
expect(!l5.some((c) => c.type === 'attachment' && c.n === 4), '5个6 没有四带一');

const l6 = testList('6个6', [[6, 6]]);
expect(l6.some((c) => c.key === 'star:6:6'), '6个6 有 6星炸');
expect(l6.some((c) => c.type === 'attachment' && c.n === 6 && c.attachType === 'none'), '6个6 有六带零');
expect(l6.some((c) => c.type === 'attachment' && c.n === 4 && c.attachType === 'single'), '6个6 有四带二单');
expect(!l6.some((c) => c.type === 'attachment' && c.n === 4 && c.attachType === 'pair'), '6个6 没有四带二对');

console.log('\n=== N带M 合法/非法 ===');
testList('三带一', [[3, 3], [5, 1]]);
testList('三带二(对)', [[3, 3], [5, 2]]);
testList('三带二(两张不同单)', [[3, 3], [5, 1], [6, 1]]);
testList('四带二单', [[3, 4], [5, 1], [6, 1]]);
testList('四带二对', [[3, 4], [5, 2], [6, 2]]);
testList('四带一对(应非法)', [[3, 4], [5, 2]]);
testList('五带二单', [[3, 5], [5, 1], [6, 1]]);
testList('五带二对', [[3, 5], [5, 2], [6, 2]]);
testList('六带三对', [[3, 6], [4, 2], [5, 2], [6, 2]]);

console.log('\n=== 飞机 ===');
const pNone2 = testList('飞机 x2 不带', [[3, 3], [4, 3]]);
const pSingle2 = testList('飞机 x2 带2单', [[3, 3], [4, 3], [5, 1], [10, 1]]);
const pPartial = testList('飞机 x2 只带1单(非法)', [[3, 3], [4, 3], [5, 1]]);
const pPairLike = testList('飞机 x2 带一对(按带单?)', [[3, 3], [4, 3], [5, 2]]);
const pPair2 = testList('飞机 x2 带2对', [[3, 3], [4, 3], [5, 2], [10, 2]]);
const pNone3 = testList('飞机 x3 不带', [[3, 3], [4, 3], [5, 3]]);
const pSingle3 = testList('飞机 x3 带3单', [[3, 3], [4, 3], [5, 3], [6, 1], [7, 1], [8, 1]]);
const pPair3 = testList('飞机 x3 带3对', [[3, 3], [4, 3], [5, 3], [6, 2], [7, 2], [8, 2]]);
const pAmb = testList('333444555666', [[3, 3], [4, 3], [5, 3], [6, 3]]);
expect(pNone2.length === 1 && pNone2[0].key === 'plane:2:none:4', 'x2 不带 唯一');
expect(pSingle2.length === 1 && pSingle2[0].key === 'plane:2:single:4', 'x2 两单 合法');
expect(pPartial.length === 0, 'x2 只带1单 非法');
expect(pPairLike.length === 1 && pPairLike[0].attachType === 'single', 'x2 一对 按带单处理');
expect(pPair2.length === 1 && pPair2[0].attachType === 'pair', 'x2 两对 合法');
expect(pNone3.length === 1 && pNone3[0].key === 'plane:3:none:5', 'x3 不带 唯一');
expect(pSingle3.length === 1 && pSingle3[0].attachType === 'single', 'x3 三单 合法');
expect(pPair3.length === 1 && pPair3[0].attachType === 'pair', 'x3 三对 合法');
expect(pAmb.some((c) => c.key === 'plane:4:none:6'), '333444555666 有 x4 不带');
expect(pAmb.some((c) => c.key === 'plane:3:single:5'), '333444555666 有 x3 带3单');

console.log('\n=== 飞机/带牌比较 ===');
const compare = (a, b, label, expected) => {
  const result = canBeat(a, b);
  expect(result === expected, `${label} => ${result} (期望 ${expected})`);
};
compare(first([[5, 3], [6, 3]], 'plane:2:none'), first([[3, 3], [4, 3]], 'plane:2:none'), '飞机 666 压 444', true);
compare(first([[3, 3], [4, 3]], 'plane:2:none'), first([[5, 3], [6, 3]], 'plane:2:none'), '飞机 444 压 666', false);
compare(first([[5, 3], [6, 3], [7, 1], [8, 1]], 'plane:2:single'), first([[3, 3], [4, 3], [5, 1], [6, 1]], 'plane:2:single'), '飞机带单 666 压 444', true);
compare(first([[5, 3], [6, 3], [7, 2], [8, 2]], 'plane:2:pair'), first([[3, 3], [4, 3], [5, 1], [6, 1]], 'plane:2:single'), '飞机带对 压 带单', false);
compare(first([[3, 3], [4, 3], [5, 3]], 'plane:3:none'), first([[3, 3], [4, 3]], 'plane:2:none'), '飞机 a3 压 a2', false);

console.log('\n=== 炸弹 ===');
compare(first([[7, 4]], 'star:4'), first([[6, 4]], 'star:4'), '4星7 压 4星6', true);
compare(first([[3, 4]], 'star:4'), first([[6, 4]], 'star:4'), '4星3 压 4星6', false);
compare(first([[3, 6]], 'star:6'), first([[14, 4]], 'star:4'), '6星3 压 4星A', true);
compare(first([[14, 4]], 'star:4'), first([[3, 6]], 'star:6'), '4星A 压 6星3', false);
compare(first([[17, 2]], 'king:2:2'), first([[16, 1], [17, 1]], 'king:2:1'), '2大王 压 1大1小', true);
compare(first([[16, 1], [17, 1]], 'king:2:1'), first([[16, 2]], 'king:2:0'), '1大1小 压 2小王', true);
compare(first([[16, 2]], 'king:2:0'), first([[16, 1], [17, 1]], 'king:2:1'), '2小王 压 1大1小', false);
compare(first([[17, 2], [16, 1]], 'king:3:2'), first([[17, 2]], 'king:2:2'), '3王 压 2王', true);
compare(first([[16, 1], [17, 1]], 'king:2'), first([[14, 4]], 'star:4'), '王炸 压 4星炸', true);
compare(first([[14, 4]], 'star:4'), first([[16, 1], [17, 1]], 'king:2'), '4星炸 压 王炸', false);
compare(first([[14, 4]], 'star:4'), first([[3, 4], [5, 1], [6, 1]], 'attach:4:single'), '炸弹 压 四带二单', true);

console.log('\n=== N带M 比较 ===');
compare(first([[4, 4], [5, 1], [6, 1]], 'attach:4:single'), first([[3, 4], [5, 1], [6, 1]], 'attach:4:single'), '四带二单 主牌4 压 3', true);
compare(first([[3, 4], [5, 2], [6, 2]], 'attach:4:pair'), first([[3, 4], [5, 1], [6, 1]], 'attach:4:single'), '四带二对 压 四带二单', false);
compare(first([[3, 4], [5, 1], [6, 1]], 'attach:4:single'), first([[3, 4], [5, 2], [6, 2]], 'attach:4:pair'), '四带二单 压 四带二对', false);
compare(first([[5, 3], [6, 1]], 'attach:3:single'), first([[4, 3], [5, 2]], 'attach:3:pair'), '三带一 压 三带二', false);
compare(first([[4, 3], [5, 2]], 'attach:3:pair'), first([[3, 3]], 'attach:3:none'), '三带二 压 三张', false);
compare(first([[4, 3], [5, 2]], 'attach:3:pair'), first([[5, 4], [6, 1], [7, 1]], 'attach:4:single'), '三带二 压 四带二单', false);

console.log('\n=== 经典牌型 & 王对子 ===');
const jokerPair = listCombos(cards([[16, 2]]));
console.log('2小王 =>', names(jokerPair));
expect(jokerPair.length === 1 && jokerPair[0].type === 'bomb' && jokerPair[0].bombKind === 'king', '2小王 只做 2王炸，不做对子');
testList('顺子 34567', [[3, 1], [4, 1], [5, 1], [6, 1], [7, 1]]);
testList('连对 334455', [[3, 2], [4, 2], [5, 2]]);
testList('顺子含2', [[11, 1], [12, 1], [13, 1], [14, 1], [15, 1]]);

console.log('\n=== 同点降N比较 ===');
compare(first([[5, 4]], 'attach:3:single'), first([[4, 3], [6, 1]], 'attach:3:single'), '4个5声明三带一 压 三带一主4', true);
compare(first([[5, 4]], 'attach:4:none'), first([[4, 4]], 'attach:4:none'), '四带零5 压 四带零4', true);
compare(first([[5, 4]], 'attach:4:none'), first([[4, 4], [5, 1], [6, 1]], 'attach:4:single'), '四带零 vs 四带二单', false);

console.log(process.exitCode ? '\nSOME TESTS FAILED' : '\nALL TESTS PASSED');
