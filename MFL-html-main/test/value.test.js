'use strict';

const assert = require('assert');
const { FEATURE_NAMES } = require('../ai/value.js');
const data = require('../ai/value-model.json');

for (const role of ['landlord', 'farmer']) {
  const model = data.models[role];
  assert.ok(model, `缺少 ${role} 模型`);
  assert.deepStrictEqual(model.featureNames, FEATURE_NAMES, `${role} 特征名与代码不一致`);
  assert.strictEqual(model.weights.length, FEATURE_NAMES.length, `${role} 权重数量不匹配`);
  assert.ok(Number.isFinite(model.bias), `${role} bias 无效`);
}

console.log(`OK: 价值模型特征与权重匹配（${FEATURE_NAMES.length} 维，地主/农民各一份）`);
console.log('ALL VALUE MODEL TESTS PASSED');
