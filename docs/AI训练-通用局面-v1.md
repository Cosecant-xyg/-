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

`ai/universal-features.js`：64 维。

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
64 → 48 ReLU → 24 ReLU → 2（胜率 / 归一化得分）
```

- 纯 JS 前向/反向传播，不新增依赖；
- 权重文件 `ai/weights-universal.json`；
- 训练脚本 `ai/train-universal.js`；
- 首轮：6 人 200 局 + 12 人 200 局，82,341 训练样本 / 14,531 验证样本；
- 10 epoch，验证集胜率准确率 **79.85%**，win MSE **0.1519**。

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

## 4. 通用模型首轮结果

`ai/eval-universal.js --games=100 --seed=92000000 --heuristicWeight=1`，通用模型只控制一侧，另一侧为现有启发式：

| 模式 | 通用侧 | 胜率 | 结论 |
|---|---|---:|---|
| six3 | 地主 | 73.00% | 低于启发式基线 82.00% |
| six3 | 农民 | 14.00% | 低于启发式基线 18.00% |
| twelve6 | 地主 | 68.00% | 低于启发式基线 77.33% |
| twelve6 | 农民 | 9.00% | 明显低于启发式 22.67% |

**结论：首轮通用模型尚未达到上线门槛。**

原因：

- 动作级训练只用了“实际选择动作 + 最终胜负”标签，缺少反事实动作标签；
- 64 维特征/48-24 网络容量有限，首轮只有 400 局；
- 农民在 12 人 8 人团队中的协作信号更稀疏；
- 目前通用模型默认关闭，避免影响线上。

---

## 5. 下一步（按优先级）

1. **动作级标签增强**（最高优先）
   - 对每个状态记录启发式对全部合法动作的评分/排名；
   - 增加 pairwise ranking / behavior cloning 辅助损失；
   - 让通用模型先达到“不比启发式差”，再叠加胜负标签。

2. **扩大数据**
   - 6 人 1000 局 + 12 人 500 局起步；
   - 按模式/角色平衡采样，避免地主胜率标签偏置。

3. **模型升级**
   - 64 维 → 96~128 维；
   - 对手聚合保留，但增加“按角色/牌数排序的 token”或小型 attention；
   - 输出胜率 + 得分双头，得分按模式归一化。

4. **按模式微调**
   - 冻结共享主干，仅微调最后一层/模式 bias；
   - 先 12 人，再 5/6 人 2 副，最后 7~11 人。

5. **上线门槛**
   - 6 人相对现有策略不回退 >1pp；
   - 12 人相对现有策略 ≥ +5pp（或得分 ≥ +10%），95% CI 排除 0；
   - 非法动作 0，单步耗时 ≤2×；
   - 未达标保持 `AI_POLICY` 默认关闭。

---

## 6. 命令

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

## 7. 已知限制

- 首轮模型未达上线门槛，默认关闭。
- 通用模型目前只覆盖 6 人 + 12 人；5 人、6 人 2 副、7~11 人还需加入训练/验证。
- `ai/simulator.js` 的 7/11 人不等组仅预留 `landlordGroupSizes`，尚未接配置。
- 12 人 PIMC 代价高，通用模型推理阶段不走 PIMC；PIMC 仍只作为终局可选项。
