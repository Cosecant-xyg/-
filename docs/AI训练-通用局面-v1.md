# 通用 AI：跨人数/副数/地主数方案与首轮结果

**状态**：实验性；默认不启用，`AI_POLICY=universal` 才走通用模型。  
**日期**：2026-12-08  
**相关代码**：`ai/simulator.js`、`ai/universal-features.js`、`ai/universal-model.js`、`ai/universal-policy.js`、`ai/train-universal.js`、`ai/eval-modes.js`、`ai/eval-universal.js`

---

## 1. 目标

不做“每个配置一个模型”，而是训练一个**模式条件化、可变人数**的共享 action-value 模型：

- 模式描述：人数、副数、地主名额、农民手牌、地主组数/组大小、胜利阈值、地主牌可见性；
- 自己/队伍/对手聚合特征，不依赖固定 6 个座位；
- 输入候选合法动作，输出胜率/得分，选择最佳动作；
- 先覆盖 `six3` + `twelve6`，再扩 5 人、6 人 2 副、7~11 人；
- 某个模式不够好时只做轻量微调，不复制整套模型。

---

## 2. 已完成

### 2.1 通用模拟器

`ai/simulator.js` 新增 `dealMode(seed, modeId)`：

- 从 `GAME_MODES` 读取人数、副数、地主名额、农民手牌、地主组大小；
- 支持 `classic3`、`five2`、`six2`、`six3`、`six3balance`、`twelve6`；
- 12 人局为 12 人 / 6 副 / 4 地主 / 农民 25 张 / 4 组×6；
- 标记牌从剩余牌随机落点，按落点映射到玩家；
- 动态胜利阈值；
- `dealStandard(seed, modeId)` 保留 6 人兼容入口；
- `observe` 增加 `modeId`、`playerCount`、`farmerHandCount`、`landlordGroupCount` 等字段；
- `playGame({ modeId })` 支持任意模式；12 人单局约 300~500 回合。

### 2.2 通用特征

`ai/universal-features.js`：73 维。

- 模式 10 维；
- 自己 10 维；
- 队伍 8 维；
- 对手聚合 18 维（最小/中位/最大/均值、低牌人数、标记、下家/上家、最后出牌者）；
- 公开牌 10 维；
- 动作 18 维（牌型、张数、主牌、炸弹、拆炸、剩余手数、出完、领出/过牌）。

对手不按固定座位展开，因此 3~12 人都能用同一套特征。

### 2.3 通用模型

`ai/universal-model.js`：

```text
73 → 48 ReLU → 24 ReLU → 2（共享主干 + 地主/农民独立输出头）
```

- 纯 JS 前向/反向传播，不新增依赖；
- 权重文件 `ai/weights-universal.json`；
- 训练脚本 `ai/train-universal.js`；
- 当前版本：动作级标签（行为动作正样本 + 同局面 2 个合法负样本），6 人 120 局 + 12 人 120 局；
- 124,197 样本 / 105,567 训练 / 18,630 验证；
- 8 epoch，动作偏好验证准确率 **91.58%**，MSE **0.0612**。
- 共享主干保存模式/人数/队伍/对手聚合特征；最后一层按地主/农民分头。
- V4 新增队友/上下家/最后一手归属特征：`nextIsTeammate`、`prevIsTeammate`、`lastIsTeammate`、`teamLow2`、`oppLow2`、`aTeammateLast`、`aTeammateLead`、`aPassToTeammate`、`aNextTeammate`。

### 2.4 策略与服务端接入

- `ai/universal-policy.js`：对合法动作逐个打分，取最高；可附加启发式先验；
- `ai/agent.js`：
  - `AI_POLICY=universal` 或 `AI_UNIVERSAL=1` 时启用；
  - 未启用/模型缺失/异常时回退现有启发式；
  - `modeWeights` 支持按模式覆盖（12 人当前临时关闭旧价值模型/PIMC）。
- `server.js`：
  - 4 地主/4 组的 AI 选组改为小规模全局分配，不再返回 `null` 后各自乱选；
  - 3~4 个 AI 地主都计算先手优势，不再只处理 2 个。

---

## 3. 基线（现有 6 人启发式）

`ai/eval-modes.js --games=300 --profile=heuristic --seed=81000000`

| 模式 | 地主胜率 | 农民胜率 | 平均回合 | 单局耗时 |
|---|---:|---:|---:|---:|
| six3 | 82.00% | 18.00% | 95.5 | 16.0ms |
| twelve6 | 77.33% | 22.67% | 368.2 | 65.4ms |

> 这是当前启发式在自身对局中的表现，不是“12 人专用 AI”的强度；12 人地主阵营结构强势，不能直接和 6 人横比。

---

## 4. 通用模型结果

`ai/eval-universal.js --games=100 --seed=92000000 --heuristicWeight=1`，通用模型只控制一侧，另一侧为现有启发式：

| 模式 | 通用侧 | 胜率 | 对比启发式基线 |
|---|---|---:|---:|
| six3 | 地主 | 82.00% | 0.00pp |
| six3 | 农民 | 14.00% | -4.00pp |
| twelve6 | 地主 | 88.00% | **+10.67pp** |
| twelve6 | 农民 | 10.00% | -12.67pp |

**结论：队友/上下家特征让 12 人地主侧达到 +10.67pp；12 人农民侧仍明显低于启发式，6 人农民也下降。当前只灰度 12 人地主，其它模式/角色继续启发式。**

当前部署策略：

- `AI_POLICY=universal` 只对 **12 人地主**启用通用模型；
- 12 人农民、6 人及其它模式继续走启发式；
- `AI_UNIVERSAL_ALL=1` 才强制所有模式/角色使用通用模型（实验用）。

原因：

- 12 人 4 地主阵营强势，动作偏好模型在“地主推进/收尾”上收益明显；
- 8 农民需要更强的团队协作/让牌逻辑，单个 action-value 分数不够；
- 6 人数据与 12 人共享主干，但 6 人地主/农民都略低于专用启发式；
- 当前只在 `AI_POLICY=universal` 显式启用时可复现，线上默认启发式。

---

## 5. 12 人农民启发式参数扫描

`ai/tune-twelve-farmer.js` 在 12 人局对农民参数做坐标扫描：

- 初始 80 局筛选：`threatThreshold=7`、`breakBomb=10`、`cardsShed=0.7` 看似从 20.0% 提升到 27.5%；
- 换独立种子 300 局验证：原配置农民 **18.3%**，筛选配置 **15.3%**；
- 结论：这是种子过拟合，**不部署**，12 人农民继续使用原参数。
- 其它单参数/组合在 300 局验证也没有稳定超过 18.3%。

> 12 人 4 地主 vs 8 农民的结构下，单纯调 `threatThreshold`/`breakBomb`/`cardsShed` 不够；需要团队协同策略或专用 farmer 训练，而不是继续扫参数。

### 5.1 团队让牌模式（未通过）

在 `policy.js` 中实验了 `teammatePassMode=2/3/4`：

- mode2：队友出牌时一律让牌，只有能直接出完才抢；
- mode3/4：队友手牌不超过自己 +2/+5 时也让牌。

300 局验证：

| 种子 | mode1（原） | mode2 | mode3 | mode4 |
|---|---:|---:|---:|---:|
| 96000000 | 21.3% | 17.7% | 17.7% | 17.7% |
| 96100000 | 18.3% | 19.3% | 17.7% | 18.0% |

没有稳定提升，mode2 在一个种子下降、另一个种子微升，判定不可上线；实验代码已回退，生产仍用 mode1。

---

## 6. 下一步（按优先级）

1. **按角色/模式微调**（最高优先）
   - 保留 12 人地主通用模型（已 +10.67pp）；
   - 单独对 12 人农民做最后层微调或专用 farmer head；
   - 6 人保持启发式 fallback，避免回归。

2. **扩大数据**
   - 6 人 1000 局 + 12 人 500 局起步；
   - 按模式/角色平衡采样，避免地主胜率标签偏置；
   - 农民局额外采样团队让牌/过牌场景。

3. **模型升级**
   - 73 维 → 96~128 维；
   - 对手聚合保留，但增加“按角色/牌数排序的 token”或小型 attention；
   - 输出胜率 + 得分双头，得分按模式归一化。

4. **按模式上线**
   - 12 人地主：达到 +5pp 且 CI 排除 0，可先灰度；
   - 12 人农民、6 人：未达标前继续走启发式。

5. **上线门槛**
   - 6 人相对现有策略不回退 >1pp；
   - 12 人相对现有策略 ≥ +5pp（或得分 ≥ +10%），95% CI 排除 0；
   - 非法动作 0，单步耗时 ≤2×；
   - 未达标保持 `AI_POLICY` 默认关闭。

---

## 7. 命令

```powershell
# 现有启发式跨模式基线
node ai/eval-modes.js --modes=six3,twelve6 --games=300 --profile=heuristic

# 通用模型：收集 + 训练
node ai/train-universal.js --modes=six3,twelve6 --games=200 --epochs=10

# 通用模型 vs 现有启发式
node ai/eval-universal.js --modes=six3,twelve6 --games=100 --heuristicWeight=1

# 服务端启用（需重启服务端）
$env:AI_POLICY='universal'; node server.js
```

---

## 8. 已知限制

- 首轮模型未达上线门槛，默认关闭。
- 通用模型目前只覆盖 6 人 + 12 人；5 人、6 人 2 副、7~11 人还需加入训练/验证。
- `ai/simulator.js` 的 7/11 人不等组仅预留 `landlordGroupSizes`，尚未接配置。
- 12 人 PIMC 代价高，通用模型推理阶段不走 PIMC；PIMC 仍只作为终局可选项。
