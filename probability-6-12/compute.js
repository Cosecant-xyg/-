'use strict';

const fs = require('fs');
const path = require('path');
const { computeAll } = require('./lib.js');

const data = computeAll();
const outPath = path.join(__dirname, 'results.json');
fs.writeFileSync(outPath, JSON.stringify(data, null, 2), 'utf8');

console.log(`已写入 ${outPath}`);
for (const config of data.configs) {
  const d2 = config.markerStats.exists[2] || 0;
  const d3 = config.markerStats.exists[3] || 0;
  const d4 = config.markerStats.exists[4] || 0;
  console.log(
    `${config.title}: 2独龙 ${(d2 * 100).toFixed(3)}%`
    + (config.markers >= 3 ? ` / 3独龙 ${(d3 * 100).toFixed(3)}%` : '')
    + (config.markers >= 4 ? ` / 4独龙 ${(d4 * 100).toFixed(3)}%` : ''),
  );
}
