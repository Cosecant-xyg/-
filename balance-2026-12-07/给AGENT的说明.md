# 给接手 Agent 的说明（平衡配置实验包）

**目录**：`balance-2026-12-07/`  
**状态**：本次所有新增/修改都只在这个子文件夹内；**主项目文件没有改动**。  
**用户目标**：6 人 / 3 副牌 / 2 地主标记，配置参数平衡到 **50% ≤ 地主胜率 < 60%**（略偏地主）。

---

## 1. 先看什么

1. `目标50-60-方案报告.md`：本轮结论、E1/E2/E3 对比、独龙极端问题；
2. `平衡性调整报告.md`：较早的 A/B 方案和参数影响；
3. `config-table.xlsx` / `config-table.csv`：A/B/现状对比；
4. `configs.json`：可直接读取的配置；
5. `方案C-验证结果.md`：方案 C（A 牌数 + 1 标记 + 2/3）为何不达标。

## 2. 本轮新增结论

目标区间内找到两组（仅可见性不同）：

```yaml
farmerHand: 26
landlordGroupSize: 3
landlordWinNeed: 2
farmerWinMode: split
farmerWinNormal: 3
farmerWinDragon: 5
showLandlordCards: true   # E1；E2 改为 false
```

3000 局同种子 AI 自博弈：

| 方案 | 地主 | 农民 | 达标 |
|---|---:|---:|---|
| E1 可见 | 50.30% | 49.70% | 是 |
| E2 不可见 | 50.63% | 49.37% | 是 |
| E3 边界（F25/普通2/独龙5/可见） | 49.23% | 50.77% | 差 0.77pp |

**重要**：E1/E2 的总体 50% 是因为普通局地主约 44%、独龙局地主约 82.9%；如果要求独龙也不极端，需要新增独龙专用参数/规则，不是这四个参数能同时满足的。

## 3. 主程序是否需要改

当前主项目还没有这些配置字段：

- `farmerHand` 与推导的 `landlordGroupSize`
- `landlordWinNeed=2`
- 普通/独龙分开的 `farmerWinNormal` / `farmerWinDragon`
- `showLandlordCards`

如果要上线，需要同学按配置表在 server/game mode 中接入；**不要直接把本文件夹脚本当成线上逻辑**，它们只是离线模拟。

## 4. 文件职责

| 文件 | 职责 |
|---|---|
| `sim-config.js` | 自定义配置模拟器，复用主项目牌型引擎/AI；读取主项目只读 |
| `run-final.js` | 复现 A/B/现状 3000 局 |
| `run-scheme-c.js` | 复现方案 C 3000 局 |
| `run-target-range.js` | 目标区间 E1/E2/E3 复核（若运行会写 `target-range-results.json`） |
| `scan-target-range.js` | 更宽的 50~60 目标扫描 |
| `build-table.py` | 生成 `config-table.xlsx` / csv / json |
| `target-range-results.json` | 目标区间结果（如脚本运行后生成） |

## 5. Git 同步建议

当前仓库在项目根目录，已有 `main` 和远程配置。建议：

```powershell
cd E:\GAMES\Multiplayer_Fight_the_Landlord
git status
git add balance-2026-12-07
git commit -m "add balance config experiments (50-60 target)"
git push
```

如果要给同学完整文件夹，直接把整个 `balance-2026-12-07/` 发过去即可；它不依赖主项目里的改动。

## 6. 注意

- 3000 局同种子结果，非真人；真人验收需要另测。
- E1/E2 平均回合约 130，现状约 99。
- E1/E2 独龙地主约 82.9%，普通地主约44%；总体达标但局型分化大。
- 不要把 `(1)` 副本或本文件夹的临时 JSON 当成主程序配置；主程序目前未接入这些字段。
