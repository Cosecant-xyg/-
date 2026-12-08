'use strict';

const fs = require('fs');
const path = require('path');

function sigmoid(value) {
  if (value >= 0) return 1 / (1 + Math.exp(-value));
  const exp = Math.exp(value);
  return exp / (1 + exp);
}

function relu(value) {
  return value > 0 ? value : 0;
}

function reluGradient(value) {
  return value > 0 ? 1 : 0;
}

function makeRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function rng() {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createModel({ inputSize = 64, hidden1 = 48, hidden2 = 24, seed = 20261208 } = {}) {
  const rng = makeRng(seed);
  const init = (size) => Array.from({ length: size }, () => (rng() - 0.5) * 0.2);
  const head = () => ({
    w3: Array.from({ length: hidden2 * 2 }, () => (rng() - 0.5) * Math.sqrt(2 / hidden2)),
    b3: init(2),
  });
  const heads = { landlord: head(), farmer: head() };
  return {
    featureVersion: 2,
    inputSize,
    hidden1,
    hidden2,
    w1: Array.from({ length: inputSize * hidden1 }, () => (rng() - 0.5) * Math.sqrt(2 / inputSize)),
    b1: init(hidden1),
    w2: Array.from({ length: hidden1 * hidden2 }, () => (rng() - 0.5) * Math.sqrt(2 / hidden1)),
    b2: init(hidden2),
    // 兼容旧文件：默认指向地主头；新文件优先使用 heads[role]。
    w3: heads.landlord.w3,
    b3: heads.landlord.b3,
    heads,
  };
}

function headFor(model, role) {
  const key = role === 'farmer' ? 'farmer' : 'landlord';
  if (model.heads && model.heads[key]) return model.heads[key];
  return { w3: model.w3, b3: model.b3 };
}

function forward(model, input, role = 'landlord') {
  const h1 = new Array(model.hidden1).fill(0);
  for (let j = 0; j < model.hidden1; j += 1) {
    let sum = model.b1[j];
    for (let i = 0; i < model.inputSize; i += 1) sum += input[i] * model.w1[i * model.hidden1 + j];
    h1[j] = relu(sum);
  }
  const h2 = new Array(model.hidden2).fill(0);
  for (let j = 0; j < model.hidden2; j += 1) {
    let sum = model.b2[j];
    for (let i = 0; i < model.hidden1; i += 1) sum += h1[i] * model.w2[i * model.hidden2 + j];
    h2[j] = relu(sum);
  }
  const head = headFor(model, role);
  const out = new Array(2).fill(0);
  for (let j = 0; j < 2; j += 1) {
    let sum = head.b3[j];
    for (let i = 0; i < model.hidden2; i += 1) sum += h2[i] * head.w3[i * 2 + j];
    out[j] = j === 0 ? sigmoid(sum) : Math.tanh(sum);
  }
  return { h1, h2, out, head };
}

function predict(model, input, role = 'landlord') {
  const { out } = forward(model, input, role);
  return { win: out[0], score: out[1] };
}

function trainSample(model, input, targetWin, targetScore, lr, l2, role = 'landlord') {
  const { h1, h2, out, head } = forward(model, input, role);
  // 输出 0：BCE；输出 1：MSE（tanh 目标在 -1~1）。
  const dOut0 = out[0] - targetWin;
  const dOut1 = (out[1] - targetScore) * (1 - out[1] * out[1]);
  const dH2 = new Array(model.hidden2).fill(0);
  for (let j = 0; j < 2; j += 1) {
    const delta = j === 0 ? dOut0 : dOut1;
    for (let i = 0; i < model.hidden2; i += 1) {
      dH2[i] += delta * head.w3[i * 2 + j];
      head.w3[i * 2 + j] -= lr * (delta * h2[i] + l2 * head.w3[i * 2 + j]);
    }
    head.b3[j] -= lr * delta;
  }
  const dH1 = new Array(model.hidden1).fill(0);
  for (let j = 0; j < model.hidden2; j += 1) {
    const delta = dH2[j] * reluGradient(h2[j]);
    for (let i = 0; i < model.hidden1; i += 1) {
      dH1[i] += delta * model.w2[i * model.hidden2 + j];
      model.w2[i * model.hidden2 + j] -= lr * (delta * h1[i] + l2 * model.w2[i * model.hidden2 + j]);
    }
    model.b2[j] -= lr * delta;
  }
  for (let j = 0; j < model.hidden1; j += 1) {
    const delta = dH1[j] * reluGradient(h1[j]);
    for (let i = 0; i < model.inputSize; i += 1) {
      model.w1[i * model.hidden1 + j] -= lr * (delta * input[i] + l2 * model.w1[i * model.hidden1 + j]);
    }
    model.b1[j] -= lr * delta;
  }
  return (out[0] - targetWin) ** 2 + (out[1] - targetScore) ** 2;
}

function trainEpoch(model, samples, { lr = 0.001, l2 = 0.00001 } = {}) {
  let loss = 0;
  for (const sample of samples) {
    loss += trainSample(
      model, sample.features, sample.win, sample.score, lr, l2, sample.role || 'landlord',
    );
  }
  return loss / Math.max(1, samples.length);
}

function saveModel(model, filePath = path.join(__dirname, 'weights-universal.json')) {
  fs.writeFileSync(filePath, JSON.stringify(model, null, 2), 'utf8');
}

function loadModel(filePath = path.join(__dirname, 'weights-universal.json')) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    return null;
  }
}

module.exports = {
  createModel,
  forward,
  predict,
  trainSample,
  trainEpoch,
  saveModel,
  loadModel,
};
