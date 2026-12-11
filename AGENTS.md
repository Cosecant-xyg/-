# AGENTS.md — 项目总览与 Agent 操作手册

**项目根目录**：`E:\GAMES\Multiplayer_Fight_the_Landlord`  
**最近更新**：2026-12-11（Godot 4.3 全量移植 + AI 档 0/1/2：配对评估、PIMC 覆盖 10/8）
**阅读对象**：接手本项目的其它 AI agent / 开发者  
**维护要求**：本文件是“项目地图 + 操作说明 + 状态快照”，**每次增删文件、改规则、改协议、改训练结果、改 UI，都必须同步更新本文件**。

---

## 0. 当前状态速览

- 游戏：3~12 人多人斗地主（当前已实现 3/5/6/12 人），局域网 HTTP + SSE。
- 已实现模式：`classic3`、`five2`、`six3`（6 人 · 3 副 · 2 地主 · **26 张 / 地主组 3 张**，正式标准）、`six2`、`six3test`（6 人 · 3 副 · 2 地主 · 测试模式）、`twelve6`（12 人 · 6 副 · 4 地主 · **26 张 / 地主组 3 张**）；**7~11 人模式尚未实现**。`six3balance` 已删除，其配置并入标准 `six3`。
- 已实现规则：N 带 M（组数）、飞机（禁止部分带牌）、星炸/王炸序列内比较、跨序列“1 王 ≈ 2 星”、显式牌型声明、动态胜利、**边打边算计分**、**出完牌后最后一手继续接牌**。
- AI：6 人正式标准已由 25/6 改为 **26/3**，旧 6 人 AI 指标（价值模型、PIMC、基准胜率）均基于旧配置，**已作废，需在新标准下重测/重训**；**通用 AI 实验**（`AI_POLICY=universal`，默认关闭）：73 维模式/可变人数特征 + 48-24-2 共享 action-value 模型（地主/农民独立头）；**残局意识 v1**：6/12 人地主用 PIMC、12 人农民用临界 PIMC + 残局模型、6 人农民用 PIMC；300 局同种子下 6 人地主/农民各 +3.67pp、12 人地主 +3.67pp、12 人农民 +6.33pp；旧 12 人 25/6 配置指标（地主 88% / 农民 10%）也已作废。
- UI：v3 桌面一屏布局（1366×768 起），两侧栏加宽、中央计分榜（12 人两栏）、状态/计分行居中；右侧可折叠地主牌+可滚动历史；中央右上角调试入口（展开占右半区）；规则/历史对局弹窗；当前玩家/自己手牌高亮；历史含终局剩余牌并可导出 .txt；**手牌区新增 AI 建议自动选中、礼物投掷系统、历史胜率统计、计分表炸弹数**。
- 功能：调试者模式（仅看 AI 手牌，入口在中央区右上角、展开占中央右半区）；AI 托管（地主指定/选牌阶段起可开关，地主指定/选组/首家/出牌均可自动，3 秒预览，可取消）；**AI 推荐**（只给参考、不自动出牌，手牌区左侧显示；开关在 AI 托管旁）；**检视手牌**（手牌区右下角开关，三列显示各牌面数量，0 红、可炸绿）；**保持 AI 托管**（勾选后跨局保留，主机勾选时本局结束 5 秒自动开下一局）；**换座**（等待/局间，自助只能去空位，主机可交换任意座位）；**房间管理**（左上角，主机可踢人/删 AI/换座/补 AI/开始下一局）；**中途加入**（`ended` 阶段有空位时可加入）；计分榜弹窗；2AI 地主按各自手牌的偏好分配；1 真人+1AI 真人优先；主机退出强制关房；规则/历史对局弹窗；当前玩家高亮；**测试模式**（创建时勾选，进入后不可退出，每局前主机可调农民手牌/地主胜场/农民胜场/地主牌可见）。
- 测试：`npm test` 全量通过（牌型、跨序列、AI 模拟器）。
- 工程状态：**已建立 git 仓库**（`main` 分支，首个提交 `c0a2826`，GitHub 远程）；重复副本已清理，文档集中在 `docs/`；`balance-2026-12-07/` 只保留报告、脚本与配置；对局记录不入库，统一放 `replays/` 并用其中的 `replay.js` 复原。
- 待办：7~11 人模式；7+ 多标记指定；不等地主牌组；结算/平衡；其余 P1 项。

---

## 1. 快速开始

### 1.1 启动游戏

**一键开服（推荐）**：双击仓库根目录的 `启动游戏.cmd`，默认在 **18080** 端口启动服务（8080 会被上海电信拦截），自动检测公网 IP，并打开 `http://localhost:18080/?shareBase=http://<公网IP>:18080/`。窗口会打印「本机访问」和「发给朋友」两个地址；朋友通过公网地址访问，前提是路由器已做端口转发（公网 18080 → 本机内网 IP:18080）。脚本会尝试自动添加 Windows 防火墙入站规则，失败时打印管理员命令。可选参数：`-Port 端口`、`-PublicIp 公网IP/域名`、`-Ip 内网地址`、`-NoBrowser`。进入页面后点「创建 / 加入」，再点右上角「复制邀请链接」发给朋友（链接自动使用公网地址，不会出现 localhost）。公网 IP 变化后需要把新地址重新发给朋友；长期使用可配置 DDNS（如腾讯云 DNSPod）。

手动方式：

```powershell
cd E:\GAMES\Multiplayer_Fight_the_Landlord\MFL-html-main
powershell -ExecutionPolicy Bypass -File .\start.ps1
# 默认 http://localhost:3000/
# 指定端口： .\start.ps1 -Port 3001
```

或：

```powershell
cd E:\GAMES\Multiplayer_Fight_the_Landlord\MFL-html-main
npm start
```

- 需要 Node.js ≥ 18。
- `start.ps1` 会检查 Node 版本、端口占用，并打印局域网地址。
- 创建房间时选择 3/5/6/12 人模式；勾选「测试模式」可创建 6 人 · 3 副 · 2 地主的参数测试房间（创建后不可退出）；加入已有房间会使用房间模式。
- 单人调试：进入房间后点“补齐模拟用户”，补齐后开始。

### 1.2 测试

```powershell
cd E:\GAMES\Multiplayer_Fight_the_Landlord\MFL-html-main
npm test
```

等价于：

```powershell
node test/combo-engine.test.js
node test/bomb-cross.test.js
node test/ai.test.js
node test/policy-regression.test.js
node test/pimc.test.js
node test/value.test.js
node test/mode-config.test.js
node test/scoring.test.js
node test/finish-trick.test.js
node test/seats.test.js
node test/autoplay.test.js
node test/twelve-mode.test.js
node test/universal-ai.test.js
node test/endgame.test.js
node test/decompose.test.js
node test/state-value.test.js
```

### 1.3 AI 训练/评估

```powershell
npm run ai:train   # 角色权重自博弈（探索；会重写 weights.json）
npm run ai:tune    # 队友过牌/威胁阈值/炸弹保留调参（最终策略，写 weights.json）
npm run ai:value    # 收集自博弈数据并训练地主/农民价值模型（写 value-model.json）
node ai/train-value-pimc.js --games=1000 --samples=3 --worlds=3  # 动作级软标签实验（不直接替换生产模型）
node ai/eval-modes.js --modes=six3,twelve6 --games=300 --profile=heuristic
node ai/eval-universal.js --modes=six3,twelve6 --games=100 --heuristicWeight=1
node ai/train-universal.js --modes=six3,twelve6 --games=200 --epochs=10
node ai/train-farmer.js --games=100 --epochs=4
node ai/eval-farmer-pimc.js --games=100 --maxCards=6 --worlds=3
node ai/tune-twelve-farmer.js --games=80 --passes=2
node ai/tune-twelve-balance.js --screenGames=60 --validateGames=300
node ai/benchmark.js --games=1000 # 可指定局数
npm run ai:endgame-six       # 6 人残局价值模型（10,000 局）
npm run ai:endgame-twelve    # 12 人残局价值模型（2000 局）
npm run ai:eval-endgame      # 6/12 残局策略同种子对照（300 局）
npm run ai:benchmark # 多批纯 AI 自博弈胜率统计（写 benchmark-result.json）
npm run ai:league   # random / single / default / trained-v2 两两联赛
node ai/eval-paired.js --mode=six3 --games=1000 --profile=heuristic --candidate=decompose
# 配对评估：同一副牌双方阵营对调；--candidate=none 应恒为 50.00%
node ai/eval-paired.js --mode=six3 --games=800 --profile=production --candidate=none --patch="landlord.pimcMaxCards=10,farmer.pimcMaxCards=8"
# 只改候选的权重字段（简化写法：role.key=value,...）
npm run ai:state-value   # 状态价值模型（PIMC 叶节点实验，默认不接入）
```

训练完成后需要**重启服务端**，`ai/agent.js` 才会重新加载 `weights.json` / `value-model.json`。

### 1.4 概率模拟

```powershell
npm run probability
# 或：node tools/bomb-probability.js 200000
```

输出标准局面下农民/普通地主/独龙三类手牌的星炸、王炸、王炸组成概率。

### 1.5 版本管理（git）

```powershell
cd E:\GAMES\Multiplayer_Fight_the_Landlord
git pull                 # 开工先拿同学改动
git add -A
git commit -m "说明"
git push
```

- Git 便携版：`E:\Tools\PortableGit`（已加入用户 PATH）；提交身份 `Wessex <wzqin@stu.pku.edu.cn>`。
- 远程：GitHub，远程名 `origin`，主分支 `main`；SSH 密钥 `C:\Users\阿法\.ssh\id_ed25519`。
- 完整流程、同步场景、冲突处理、救命命令见 `docs/GIT-协作指南.md`。
- 重复副本已清理；`.gitignore` 仍忽略 `* (1).*`，以后出现也不会进版本库。**只改主文件**。

---

## 2. 文件地图

### 2.1 根目录

| 路径 | 用途 | 备注 |
|---|---|---|
| `AGENTS.md` | 本文件：项目总览、文件地图、协议、训练与维护规则 | **每次改动同步更新** |
| `README.md` | 仓库首页：项目简介、启动/测试、目录结构、文档索引 | 面向同学与GitHub访客 |
| `NOTICE.md` | 开源声明与致谢：注明基于 summer581/ddz-html 框架二次开发 | 原项目无 LICENSE，版权归原作者 |
| `MFL多人斗地主-配置表.xlsx` | 用户编写的配置表：人数、副数、地主数、农民手牌、地主牌、胜利人数等 | 规则数据的源头；不要随意改 |
| `docs/规则基线-已确认.md` | **v3 权威规则基线**：玩法、胜利、炸弹、AI 相关结论 | 规则冲突时以此为准 |
| `docs/概率模拟-标准局面.md` | 标准局面星炸/王炸概率表、1 王≈2 星规则说明 | 概率与平衡参考 |
| `docs/AI训练-标准局面-v3.md` | **当前 AI v3 报告**：记牌器特征、角色模型、10000 局纯 AI 胜率 | AI 状态以此为准 |
| `docs/AI训练-通用局面-v1.md` | **通用 AI 方案与首轮结果**：通用模拟器、73 维特征、共享 action-value 模型、6/12 人基线与上线门槛 | 实验性，默认关闭 |
| `docs/平衡-12人配置实验.md` | **12 人平衡配置实验**：54 组配置筛选、300/1000 局验证、采纳 26 张/3 张地主组 | 规则配置依据 |
| `docs/AI实战复盘与训练建议-2026-12-07.md` | **实战复盘 + 训练方向**：12/16/20 三局（全程 AI 托管）暴露的 6 类缺陷（D1-D6）、修复方案、可验收指标、golden replay 用例 | 改 `ai/policy.js` 前先读 |
| `docs/GIT-协作指南.md` | git 新手手册：日常循环、同步场景、冲突处理、救命命令 | **协作流程以此为准** |
| `balance-2026-12-07/` | 平衡性配置实验包：报告、脚本与配置 | 结果 JSON 为生成物，不入库 |
| `replays/` | **历史对局复盘工具**：`replay.js` + `replay.cmd` + `README.md`；把游戏导出的 .txt 放进来即可复原手牌与逐手过程 | 记录 `.txt` 为个人数据，默认不入库（见 2.7） |
| `.gitignore` | 忽略 `node_modules`、`*.log`、`(1)` 重复副本等 | 副本不进版本库 |
| `.gitattributes` | 文本统一 `eol=lf`，图片/xlsx 视为二进制 | 避免跨平台换行差异 |
| `启动游戏.cmd` | **一键开服入口**：双击自动启动服务并打开局域网地址 | 关闭窗口停止服务 |
| `scripts/start-game.ps1` | 一键开服脚本：检查 Node、在 18080 启动/复用服务、自动检测公网 IP、尝试添加防火墙入站规则、打印公网/局域网地址并打开浏览器 | `-Port` 端口；`-PublicIp` 手动指定公网地址；`-Ip` 内网地址；`-NoBrowser` 只启动不打开 |
| `godot/` | **Godot 4.3 全量移植**：GDScript 服务器（ENet 联网）+ 桌面客户端（大厅/牌桌 UI），规则、AI、测试与网页版对齐 | 用 Godot 4.3 打开 `godot/project.godot`；测试：`godot --headless --path godot --script res://tests/run_tests.gd`（另有 `tests/run_net_tests.gd`、`tests/run_ui_tests.gd`） |

### 2.2 `MFL-html-main/` 服务端与前端

| 路径 | 用途 | 备注 |
|---|---|---|
| `MFL-html-main/server.js` | HTTP + SSE 服务端、牌型引擎、房间、机器人、动态胜利、结构化历史、调试/托管状态机 | **主服务端**；AI 通过 `createCombo` 等导出复用 |
| `MFL-html-main/public/index.html` | 页面结构：顶部玩家、左记牌板、中状态/出牌/计分、右地主牌/调试/历史、底部手牌 | UI v3 |
| `MFL-html-main/public/app.js` | 前端逻辑：加入、出牌、声明、胜利、炸弹动画、记牌板、历史、保存、轮次提示、调试面板、AI 托管 | 主前端 |
| `MFL-html-main/public/style.css` | 页面样式、声明面板、一屏布局、记牌板、历史滚动、调试面板、托管预览、轮次提示 | 主样式 |
| `MFL-html-main/game/scoring.js` | 边打边算计分：星炸/王炸倍率、顺子/连对/飞机/三带/四带/N带M 加分、出完奖励、胜负分配 | 纯函数，可单测 |
| `MFL-html-main/game/finish-trick.js` | 出完牌后最后一手接牌策略：是否保留、炸弹能否压、pass 计数、领出者 | 纯函数；`FINISH_TRICK_POLICY` 为开关 |
| `MFL-html-main/room/seats.js` | 座位纯函数：换到空位、交换、清空座位、同步玩家 seat | 不处理 SSE/广播 |
| `MFL-html-main/public/scoreboard.js` | 计分榜弹窗：局 × 玩家表格、胜局/胜率汇总 | 独立 modal |
| `MFL-html-main/public/room-admin.js` | 主机房间管理 / 自助换座弹窗 | 独立 modal |
| `MFL-html-main/start.ps1` | Windows 启动脚本（默认 3000） | 会检查 Node/端口/打印局域网地址 |
| `MFL-html-main/package.json` | 依赖/脚本（start/test/probability/AI） | 无第三方依赖 |
| `MFL-html-main/.gitignore` | 原项目忽略规则 | 没有 `.git` |

### 2.3 `MFL-html-main/config/`

| 路径 | 用途 |
|---|---|
| `config/bomb-rules.js` | **王炸-星炸跨序列规则唯一配置**；`KING_POWER_TIERS` 字典 + `kingPower`/`starPower`/`compareKingToStar` |

### 2.4 `MFL-html-main/ai/`（标准局面 AI）

| 路径 | 用途 | 关键接口/说明 |
|---|---|---|
| `ai/simulator.js` | 通用局面模拟器：`dealMode(seed, modeId)` 支持 3~12 人 / 不同副数与地主组；标准 6 人 `dealStandard` 兼容；发牌、标记、地主/独龙、动态胜利、`playGame` | `dealStandard` / `dealMode` / `observe` / `legalMoves` / `applyMove` / `applyPass` / `playGame` |
| `ai/universal-features.js` | 通用 73 维特征：模式描述、自己/队伍、对手聚合、公开牌、动作（含队友/上下家/最后一手归属） | `extractStateFeatures` / `extractActionFeatures` / `extractFeatures` |
| `ai/universal-model.js` | 纯 JS MLP（73→48→24→2）与训练；共享主干 + 地主/农民独立输出头 | `createModel` / `predict` / `trainEpoch` / `loadModel` |
| `ai/universal-policy.js` | 通用 action-value 选择，可融合启发式先验 | `chooseUniversalAction` |
| `ai/train-universal.js` | 6/12 人混合自博弈收集 + 训练 | 写 `weights-universal.json` |
| `ai/train-farmer.js` | 12 人农民专用样本收集与训练 | 正样本=启发式动作+前3动作，负样本=其它合法动作；实验性 |
| `ai/twelve-farmer-pimc.js` | 12 人农民终局 PIMC | 手牌 ≤ maxCards 时采样对手+启发式 rollout；实验性，未接入 agent |
| `ai/eval-farmer-pimc.js` | 12 人农民 PIMC/启发式同种子对比 | 输出农民胜率、残局决策数 |
| `ai/eval-modes.js` | 跨模式基线（heuristic/production/universal） | 读 6/12 人胜率、回合、耗时 |
| `ai/eval-universal.js` | 通用模型单侧 vs 启发式 | 地主/农民两侧分别评估 |
| `ai/tune-twelve-farmer.js` | 12 人农民参数坐标扫描 | 筛选+独立种子验证，防止过拟合 |
| `ai/tune-twelve-balance.js` | 12 人平衡配置扫描 | 农民手牌/胜负条件/地主牌可见；`GAME_MODES` 临时注册，不改生产配置 |
| `ai/movegen.js` | 从手牌生成合法出牌 | `generateMoves(hand)`；覆盖单/对/顺/连对/三带/四带/飞机/星炸/王炸；附件只取“最便宜”的一组，未穷举所有附件组合 |
| `ai/evaluate.js` | 手牌拆分/手数估计 | `countsFromCards` / `estimateMoves` / `handFeatures`；贪心估计，不是精确最小手数 |
| `ai/policy.js` | 启发式策略 + 终局规划 + 价值模型接入 | `DEFAULT_WEIGHTS` / `makePolicy` / `findFinishPlan`；团队规则、炸弹保留、两步收尾 |
| `ai/value.js` | 价值模型特征与逻辑回归 | **46 个特征**（含 6 个记牌器特征）；`extractFeatures`/`extractFeaturesFast`/`predict`/`trainValueModel` |
| `ai/train.js` | 角色权重自博弈（数值探索） | **会重写 `weights.json`，并丢失 `tune` 的阈值/价值权重字段**；一般只作探索，最终用 `tune` |
| `ai/tune-strategy.js` | 策略调参：队友过牌、威胁阈值、炸弹保留 | 写 `weights.json`；会保留已有 `valueWeight` 字段 |
| `ai/train-value.js` | 价值模型数据收集 + 地主/农民分开训练 | 写 `value-model.json`；不修改权重 |
| `ai/benchmark.js` | 多批纯 AI 自博弈胜率统计 | 写 `benchmark-result.json`，含 Wilson 置信区间 |
| `ai/benchmark-result.json` | 最近一次纯 AI 评估结果 | 当前 5×2000=10000 局 |
| `ai/agent.js` | 服务端机器人适配器 | 读取 `weights.json` + `value-model.json`；`AI_POLICY=universal` 时接入通用模型；`chooseBotAction` / `chooseBotGroup` |
| `ai/weights.json` | 最终角色权重 | 地主/农民分开；含 `valueWeight`/`blockControl` |
| `ai/value-model.json` | 地主/农民两个线性价值模型 | 46 特征；`models.landlord` / `models.farmer` |
| `ai/pimc.js` | 终局 PIMC / 动作评估 | 对手手牌采样 + 启发式 rollout；`chooseEndgameAction` / `evaluateCandidates` |
| `ai/train-value-pimc.js` | 动作级软标签实验 | 用 rollout 收益训练，结果未超过 v4，默认不替换 |
| `ai/train-endgame.js` | 残局自博弈采集 + 46 维价值模型训练 | 输出 `value-endgame-six.json` / `value-endgame-twelve.json` |
| `ai/eval-endgame.js` | 残局策略同种子对照评估 | `npm run ai:eval-endgame` |
| `ai/value-endgame-six.json` | 6 人残局价值模型 | 10,000 局 / 214,541 行 |
| `ai/value-endgame-twelve.json` | 12 人残局价值模型 | 2000 局 / 111,112 行 |
| `ai/decompose.js` | 手牌拆解：带牌贪心拆牌、残局 DFS、换带牌候选、残局收尾判断 | `greedyPlan` / `searchPlan` / `planCount` / `buildCandidateMoves` / `finishPlanMoves`；档 1 实验用，默认不参与决策 |
| `ai/eval-paired.js` | **配对评估**：同一副牌双方阵营对调，输出配对胜率与置信区间 | `npm run ai:eval-paired -- --mode=six3 --games=1000 --profile=heuristic --candidate=none`；`none` 应恒为 50.00% |
| `ai/state-value.js` | 26 维状态价值特征 + 逻辑回归（PIMC 叶节点实验） | `extractStateFeatures` / `predictState` / `trainStateModel`；默认不参与决策 |
| `ai/train-state-value.js` | 状态价值模型数据收集与训练 | 写 `state-value.json`；`npm run ai:state-value` |
| `ai/state-value.json` | 6/12 人状态价值模型 | 3000 局/模式；档 2 叶节点实验产物，未接入生产 |

### 2.5 `MFL-html-main/test/`

| 路径 | 覆盖内容 |
|---|---|
| `test/combo-engine.test.js` | 牌型识别、N 带 M、飞机、炸弹、同点拆分、比较 |
| `test/bomb-cross.test.js` | 1 王≈2 星跨序列规则、王炸内部层级、无平局 |
| `test/ai.test.js` | 标准局面发牌、手牌数、胜利阈值、合法出牌生成、10 局自博弈、手牌评估 |
| `test/policy-regression.test.js` | 策略回归：终局 1 张封锁（G12-1/G20-1/P2-1）、不拆炸接小牌（G20-2）、弱炸优先（D3）、非紧迫不炸（D5-1） |
| `test/pimc.test.js` | 终局 PIMC：世界采样、合法出牌、同局面可复现、单次决策耗时上限 |
| `test/value.test.js` | 价值模型 46 维特征与权重匹配（地主/农民各一份） |
| `test/mode-config.test.js` | 模式配置：各模式发牌总数守恒、6 人标准 26/3、测试模式 23~26 张对应地主组 12/9/6/3、显式胜场阈值覆盖 |
| `test/scoring.test.js` | 边打边算计分：炸弹倍率、结构加分、出完奖励、胜败分配零和、四舍五入 |
| `test/finish-trick.test.js` | 出完牌接牌：pass 数、领出者、炸弹/王炸策略开关 |
| `test/seats.test.js` | 换座/交换/清空座位的纯函数 |
| `test/autoplay.test.js` | AI 托管阶段覆盖（含地主指定/独龙）与托管选座 |
| `test/twelve-mode.test.js` | 12 人模式配置、324 张发牌、4 组地主牌、4 标记与动态胜利 |
| `test/universal-ai.test.js` | 3~12 人通用发牌、73 维特征、通用模型动作合法、4 地主 AI 选组 |
| `test/endgame.test.js` | 6/12 人残局模型 46 维、模式权重、残局策略输出合法动作 |
| `test/decompose.test.js` | 拆牌：带牌贪心/DFS 覆盖完整且合法、候选去重与压牌过滤、残局收尾判断 |
| `test/state-value.test.js` | 状态价值特征维度/有限性、模型概率范围 |

### 2.6 `MFL-html-main/tools/`

| 路径 | 用途 |
|---|---|
| `tools/bomb-probability.js` | 标准局面完整发牌模拟：星炸/王炸/王炸组成概率 |

### 2.7 `replays/`（历史对局复盘）

| 路径 | 用途 |
|---|---|
| `replays/replay.js` | 复盘脚本：解析导出的 .txt → 复原各家初始手牌、地主牌组、逐手出牌（含推断过牌）、每回合收牌、统计与校验；复用 `../MFL-html-main/server.js` 校验牌型与压牌 |
| `replays/replay.cmd` | Windows 入口（自动 `chcp 65001` + 检查 Node），双击=所有对局摘要，拖入 txt=完整复盘 |
| `replays/README.md` | 用法、输出字段、支持格式与已知限制 |
| `replays/*.txt` | 游戏“保存本局记录”导出的对局。个人数据，`.gitignore` 已忽略；如需入库，删掉该忽略规则 |

用法（在 `replays/` 里）：

```powershell
.\replay.cmd                              # 所有对局摘要
.\replay.cmd 斗地主-XXXX-第1局-....txt    # 完整复盘
node replay.js --json  <文件>             # JSON 输出，便于二次处理
node replay.js --all --out report.txt     # 全部写进一个文件
```

要点：

- 复原算法：**初始手牌 = 该玩家的全部出牌 + 终局剩余牌**；出完的玩家没有“剩余”行，其初始手牌就是全部出牌。
- 支持两代导出格式：v2（含 `开局身份`/`地主牌`/`剩余`/`终局剩余手牌`）可完整复原并推断过牌；v1（只有 `玩家——牌型：牌面` + `已出完牌`）只能复原出完玩家的手牌，且无法推断座位顺序与过牌，脚本会明确标注“部分”。
- 校验：牌堆张数（按模式推 54×副数）、每种牌 ≤ 副数、手牌张数（农民/地主/独龙）、每手牌型合法且能压住、`剩余 N 张牌` 与终局剩余一致、胜负与动态胜利阈值一致，异常逐条列出。
- 模式表 `MODES` 与 `server.js` 的 `GAME_MODES` 手工同步；新增人数/副数模式时要一起改。

---

## 3. 配置表与模式

### 3.1 Excel 列含义

`MFL多人斗地主-配置表.xlsx` 的 `Sheet1`：

| 列 | 含义 |
|---|---|
| A `人数 n` | 玩家数 |
| B `牌副 m` | 牌堆副数 |
| C `地主数 N` | 地主名额数 |
| D `农民数 = n-N` | 农民数 |
| E `总牌数 = 54*m` | 162/216 等 |
| F `农民手牌数` | 每名农民初始手牌 |
| G `地主牌总数 = E - n*F` | 地主牌池 |
| H `每组地主牌数 = G/N` | 地主牌分组大小 |
| I `地主手牌数 = F + G/N` | 地主拿组后的手牌 |
| K `农民数:地主数` | 仅调参参考，**不参与游戏** |
| L `农民总手牌:地主总手牌` | 仅调参参考，**不参与游戏** |
| M `地主胜利所需人数 = ceil(C/2)` | 配置表参考值；实际用动态胜利 |
| N `农民胜利所需人数 = ceil(D/2)` | 配置表参考值；实际用动态胜利 |
| O `check` | 总牌数校验 |

> **K/L 只是用户调参用的派生列，不参与规则、计分或平衡；任何 agent 不得把它们写入游戏逻辑。**

### 3.2 代码中已实现的模式

`server.js` 的 `GAME_MODES`：

| 模式 id | 人数 | 副数 | 地主名额 | 农民手牌 | 每组地主牌 |
|---|---:|---:|---:|---:|---:|
| `classic3` | 3 | 1 | 1 | 17 | 3 |
| `five2` | 5 | 2 | 2 | 20 | 4 |
| `six3` | 6 | 3 | 2 | 26 | 3 |
| `six2` | 6 | 2 | 2 | 17 | 3 |
| `six3test` | 6 | 3 | 2 | 25（默认，可调 23~26） | 6（默认，随农民手牌变化） |
| `twelve6` | 12 | 6 | 4 | 26 | 3 |

> `six3` 是正式标准局面：农民 26 张、2 组地主牌各 3 张（地主 29 张）；`six3balance` 已删除，旧平衡配置并入标准模式。
>
> `six3test`：创建时勾选「测试模式」进入，**创建后不可退出**。每局开始前主机可设：农民手牌 23/24/25/26（地主组 12/9/6/3）、地主胜场 1/2 个名额、农民胜场 自动/2/3 人、地主牌 可见/隐藏。其它规则同标准模式。

**7/8/9/10/11 人没有实现**；未知 mode 会静默回退 `classic3`。12 人已实现为 `twelve6`；加其它模式时必须同时处理：不等地主牌组（7 人 3/3/2、11 人 5/4/4/4）、多标记指定流程、UI 选项、胜利动态值、测试。

### 3.3 标准局面

- 6 人 / 3 副 / 2 个地主标记。
- 农民 26 张；普通地主 29 张（26+3）；独龙地主 32 张（26+6）。
- 独龙出现率约 16.11%/局。
- `ai/` 旧训练/评估均基于 25/6 配置，新标准下需重测。

---

## 4. 规则实现速查

**权威规则**：`docs/规则基线-已确认.md`（v3）。下面只是索引。

### 4.1 牌型

- 单张、对子、顺子（≥5，3~A，不含 2/王）、连对（≥3 对，3~A）。
- N 带 M：`M=floor(N/2)` 组；类型 `none`/`single`/`pair`；同 N、主牌更大、类型相同才能压。
- 飞机：a 组连续三张；类型 `none`/`single`/`pair`；禁止部分带牌；同 a、b 更大、类型相同才能压。
- 星炸：n≥4 非王同点；同 n 比点数，n 不同大 n 压小 n。
- 王炸：m≥2 任意王；同 m 比大王数，m 不同大 m 压小 m。

### 4.2 跨序列 1 王≈2 星

`config/bomb-rules.js`：

```text
星炸战力 = 星数
n 王炸战力 = 2n + 0.5   （大王数 b < ceil(n/2)）
             2n + 1.5   （b >= ceil(n/2)）
```

等价于：

- n 王炸 > 2n 星炸；
- n 王炸 vs (2n+1) 星炸：b ≥ ceil(n/2) 时王炸胜；
- n 王炸 < (2n+2) 星炸。

**改跨序列规则只改这张字典/公式，不要改 `canBeat` 的其它分支。**

### 4.3 声明

- 前端选牌后 `/api/action` `preview`，服务端返回 `combos`（含 `key`、`label`、`beatsCurrent`）。
- `play` 请求体：`cardIds` + `declaredKey`。
- 唯一解释可自动；多解释必须声明，否则 400 返回可选项。
- 同点拆分：4 张 = 4星炸/四带零/三带一；5 张 = 5星炸/五带零/三带二；6 张 = 6星炸/六带零/四带二单。

### 4.4 动态胜利

在④发地主牌之后、⑤初次出牌之前计算：

- 地主：已出完地主的名额和 ≥ `ceil(总名额/2)`；
- 农民：已出完农民人数 ≥ `ceil(局内实际农民人数/2)`。
- 6 人局一人拿 2 个名额时，农民阈值是 **3**，不是配置表的 2；这是动态规则的结果。
- `six3test` 可显式把地主阈值设为 1 或 2、农民阈值设为 2 或 3，其余情况按动态规则。
- 字段：`landlordMarkerTotal`、`landlordWinNeed`、`farmerWinNeed`、`landlordFinishedMarkers`、`farmerFinishedCount`。

---

## 5. 服务端与协议

### 5.1 入口

- `MFL-html-main/server.js`：HTTP 服务器 + SSE；`server.listen` 仅在 `require.main === module` 时执行。
- 端口：`process.env.PORT` 或 3000。
- 静态文件：`public/index.html`、`public/app.js`、`public/style.css`。

### 5.2 HTTP 接口

| 方法/路径 | 作用 |
|---|---|
| `POST /api/join` | 加入/创建房间；body：`name`、`roomCode`、`playerId`、`mode`、`testMode`、`debug`（`testMode:true` 且创建新房间时强制 `six3test`） |
| `POST /api/leave` | 退出房间 |
| `POST /api/action` | 通用动作 |
| `GET /api/events` | SSE；query：`roomCode`、`playerId` |
| `GET /api/archives` | 按需拉取本房间已结束对局快照；query：`roomCode`、`playerId`；返回 `{ ok, archives }`；房间或玩家不存在返回 404 |

`/api/action` 的 `action`：

| action | 说明 |
|---|---|
| `start` | 开始对局（要求满员在线） |
| `bid` | 叫分（classic3） |
| `addBots` | 补齐模拟用户；`waiting` 或 `ended` 均可，删 AI 后可直接补回 |
| `assignLandlord` | 多标记玩家指定/保留名额 |
| `claimLandlordGroup` | 地主认领一组地主牌 |
| `selectFirstPlayer` | 地主决定首家 |
| `play` | 出牌；body：`cardIds`、`declaredKey` |
| `pass` | 不要 |
| `toggleAutoPlay` | 开/关人类玩家 AI 托管；body：`enabled`、可选 `keep` |
| `toggleKeepAutoPlay` | 开/关“保持 AI 托管”；body：`enabled`；允许在 `ended` 阶段取消自动开局 |
| `moveSeat` | 玩家自助换到空位；body：`targetSeat`；仅 `waiting/ended` |
| `adminMoveSeat` | 主机移动/交换座位；body：`fromSeat`、`targetSeat`、`swap`；仅 `waiting/ended` |
| `adminKick` | 主机踢出人类或删除 AI；body：`seat`；仅 `waiting/ended`；人类被移出后本房间禁止再用该 ID 加入 |
| `setTestConfig` | 测试模式主机修改下一局参数；body：`config`（`farmerHandCount`/`landlordWinNeed`/`farmerWinNeed`/`landlordCardsVisible`） |
| `restart` | 再来一局 |
| `chat` | 聊天 |
| `preview` | 预览选牌的合法解释；body：`cardIds` |
| `recommend` | 只计算当前玩家 AI 参考动作，不落子；出牌阶段返回出牌/不要，地主选组返回组，首家选择返回人选；返回 `recommendation`（`action`/`cards`/`combo`/`label`/`groupId`/`firstSeat`） |
| `gift` | 向同房其他玩家投掷礼物；body：`targetSeat`、`itemId`；服务端校验余额并转账，禁止负分 |
| `escapeClose` | 老板键：广播隐藏页面 |

SSE 事件：`state`、`left`、`hostLeft`、`kicked`、`escapeClose`、`gift`。

`state` 广播做了节流：首帧立即发送，`BROADCAST_INTERVAL_MS`（50ms）窗口内的后续变化合并成一次尾帧，最后一次状态一定会送达。`broadcastRoomEvent`（`gift` / `hostLeft` / `escapeClose` / `left`）不节流。

**gzip 压缩**：客户端带 `Accept-Encoding: gzip` 时，JSON 回复、静态文件和 SSE 都会压缩。SSE 每帧写完必须 `flush(Z_SYNC_FLUSH)`，否则 gzip 缓冲会把状态推送延后。小于 `GZIP_MIN_BYTES`（1024）的响应不压。

### 5.3 状态字段（`state`）

常用：`phase`、`round`、`viewerSeat`、`turnSeat`、`landlordSeats`、`landlordEntitlements`、`markerCounts`、`currentCombo`、`currentCards`、`lastPlaySeat`、`passCount`、`winnerSeat`、`settlement`、`players[]`、`yourHand[]`、`landlordGroups[]`、`victory` 相关字段。

UI v3 新增/依赖：

- `playedCounts`：按 rank 聚合的已出牌数量，左侧记牌板使用；服务端 `room.playedCards` 只留在内存里供 AI 观察，**不再随 `state` 下发**；
- `history[]`：`{ts, round, text, event?}`；`event.type` 为 `setup` / `aiPreference` / `play` / `lowCards` / `finish` / `victory`；
  - `setup`：`{players:[{seat,name,role,entitlement}], landlordGroups:[{groupId,index,seat,name,role,cards}]}`，在进入 playing 时记录；
  - `aiPreference`：`{preferences:[{seat,name,groups:[{groupId,index,score}],preferredGroupId,preferredGroupIndex,preferredScore}], assignment:[{groupId,index,seat,name}], reason}`；仅 2AI 地主时记录；
  - `play`：`{seat,name,role,comboLabel,cardText}`；
  - `lowCards`：`{seat,name,role,count}`，玩家剩余牌首次进入/变化到 1~2 张时记录；
  - `finish`：`{seat,name,role,position}`；
  - `victory`：`{camp,winnerSeat,name,unitScore}`；
- `history[]`：**增量下发**，每条带 `seq`。服务端按玩家游标（`room.historyCursors`）只发新增条目，只发当前 `round` 的事件；`historyReset: true` 表示全量重发（首次加入、SSE 重连、或游标落后于服务端保留窗口）。`historySeq` 是服务端最新序号。前端用 `mergeHistory()` 按 `seq` 去重排序后写回 `room.history`，换局时清空缓冲。服务端最多保留 300 条；历史面板只显示当前 `round` 的结构化事件，保存时导出当前局。
- `remainingHands[]`：仅 `phase === 'ended'` 时返回未出完玩家的 `{seat,name,role,cards}`；历史/导出追加剩余牌。
- `archiveCount`：本房间已结束对局数；**对局快照不随 `state` 下发**，历史对局弹窗与计分榜弹窗打开时用 `GET /api/archives` 按需拉取，缓存到前端 `state.archives`。快照含 `round`、`winnerCamp`、`settlement`、`players`、`events`、`remainingHands`。
- `hostId` / `isHost`：房间创建者；主机退出时服务端关闭房间并向其它人类发送 `hostLeft`，前端回到创建/加入页面。
- `debugHands[]`：仅 `viewer.isDebug` 时返回**其它 AI** 的 `{seat,name,role,cards}`；人类玩家手牌永不进入该字段。
- `canAutoPlay` / `yourAutoPlay` / `autoPlayPreview`：AI 托管状态；预览只发给开启托管的本人，包含 `action`（`play`/`pass`/`claimGroup`/`keepLandlordAssignment`/`firstPlayer`）、`cards`、`combo`、`groupId`、`groupIndex`、`firstSeat`、`label`、`deadline`、`remainingMs`。
- `canKeepAutoPlay` / `yourKeepAutoPlay`：保持托管；`yourKeepAutoPlay` 在本局结束后仍为 true，新一局自动恢复托管。
- `autoRestartAt`：主机开启保持托管后，本局结束的自动开局时间戳（毫秒）；0 表示无自动开局。
- `testMode` / `testConfig` / `canEditTestConfig` / `roundSettings`：测试模式房间标记、下一局参数、主机是否可改（仅 waiting/ended）、当前局实际参数（农民手牌/地主组/地主阈值/农民阈值/地主牌可见）。
- `canManageRoom` / `canSwitchSeat`：主机是否可打开房间管理（waiting/ended）；真人是否可自助换到空位。
- `roundScore`：本局实时总分（边打边算）；`settlement.poolScore` 为结算时取整后的总分。
- `players[].roundStartScore` / `roundDelta` / `cardsPlayed` / `finishBonus`：本局开始分、本局得分、打出牌数、出完奖励权重；座次变更后按 `playerId` 映射。
- `players[].bombsPlayed`：本局该座位打出的炸弹数；计分表昵称后显示 `💣 N`。
- `giftEvents`：最近礼物事件（`fromSeat`/`toSeat`/`itemId`/`price`）；礼物同时通过 SSE `gift` 事件广播，用于投掷动画。
- `players[].isDebug`：玩家是否调试者（仅用于显示/协议，不授予人类手牌权限）。

`currentCombo` 是 `publicCombo`：`type`、`bombKind`、`label`、`key`、`n`、`m`、`attachType`、`a`、`b`、`mainRank`、`cardCount` 等。

### 5.4 机器人

- 服务端机器人现在使用 `ai/agent.js`：
  - `chooseBotAction(room, seat)`：只读取自己手牌 + 公共信息；
  - `chooseBotGroup(room, seat)`：按手数估计选择地主牌组；
  - 懒加载，避免 `server.js` ↔ `ai/agent.js` 循环依赖。
- `room.playedCards` 记录已出牌，`buildState` 只暴露聚合后的 `playedCounts`（前端记牌板使用）；完整牌面数组只供 AI 观察，不下发客户端。
- 服务端 AI 使用 `weights.json` + `value-model.json`；更新模型后需重启服务端。
- 叫分仍是简单规则；首家选择支持 AI 按自己手牌计算优势（仅 2AI 并列时）。
- `BOT_ACTION_DELAY_MS = 0`：机器人出牌不再人为等待，轮到机器人立刻落子（仍是 `setTimeout`，不会阻塞事件循环）。这意味着人类玩家几乎不用等 AI 走完一圈，代价是中间出牌区一闪而过，只能从右侧历史记录回看。

### 5.5 桌面 UI v3（2026-12-07）

目标：1366×768 起整页不滚动；上侧玩家信息、下侧自己手牌保持；两翼加宽、中央收窄。

- **顶部**：`#opponents` 改为三行紧凑卡片（昵称 / 位置+身份 / 在线+AI），只保留昵称、位置、是否地主、是否在线、是否AI；不再显示分数、手牌数、标识牌和出完提示。12 人局在 **≥1024px** 排成 11 张单行，**<1024px** 回退 6+5 两行；昵称超长省略，完整昵称/最近聊天放在 `title` 中。
- **创建/加入页**：模式下拉只保留 `3人局`、`5人局`、`6人局`、`12人局`（不再显示 6 人 2 副）；选中模式后在模式下拉**方框右侧**显示“牌副 · 地主数”（房间码方框下方），不再在下方显示绿色模式提示；选择 12 人时禁用测试模式复选框；「测试模式」固定 6/3/2，创建后不可退出。
- **测试模式配置面板**：位于中央状态区下方，仅 `waiting/ended` 显示；主机可改 4 项（农民手牌 23~26、地主胜场 1/2、农民胜场 自动/2/3、地主牌 可见/隐藏），非主机只读；实时显示地主手牌/独龙手牌换算。对局中隐藏。
- **布局**：`grid-template-columns: minmax(230px,18%) minmax(0,1fr) minmax(320px,24%)`；左/右栏在宽屏按比例继续变宽，中央不再占满。
- **左侧**：`#cardCounter`，从上到下 `大王 → 小王 → 2 → A → … → 4 → 3`；每行“牌面 + 方块 + 已出/剩余”。
  - 普通牌总数 `4 × deckCount`（3 副=12），王总数 `deckCount`（3 副=3）。
  - 方块按已出数量点亮，宽度铺满牌面到计数之间；数据来自 `playedCounts`。
  - 已出完的牌 `已出/剩余` 显示为绿色。
- **中间**（状态/计分行居中）：
  - 三行状态：模式/局势；当前操作/地主；地主进度/农民进度；
  - 方框出牌区：固定高度 87px（有牌/无牌一致）；昵称+身份与牌型同在顶部一行，牌型居中；牌面区从该行底部 +6px 到出牌区底部 -6px，不随牌数改变外框高度；
  - 底分/倍率/结算同一行；现为“本局总分/倍率/结算”，总分随每次出牌实时更新；
  - 按座次得分榜：6 人单列；12 人两栏（先上到下、再左到右），昵称后无破折号，分数 ≥1000 用逗号分隔；剩余 ≤2 张标红；当前操作玩家行加高亮框，自己行加粗；地主昵称整体黄色，`·地主×N` 粗体（N≥2 才显示 ×N）；炸弹数 ≥3 时黄色；出完顺序显示为 `身份·第n出完`（身份农民/地主均为粗体，地主身份黄色，n 为阿拉伯数字），位于炸弹数左侧；
  - 地主牌在 `waiting/bidding/landlordAssignment/landlordCardSelection/firstPlayerSelection` 显示在中间；`playing/ended` 移到右侧；
  - 首家并列且至少 1 真人时，中央下部显示首家选择子区域。
- **右侧**：地主牌（打牌阶段）在上，可折叠（区域内右上角按钮）；历史记录在下，内部滚动。
  - 历史面板**增量渲染**：只追加新事件行，不每帧清空重建；换局或历史被重置时才整体重画。终局剩余牌行放在 `.history-tail`（`display: contents`）里整块重画。
  - 地主牌组内牌面从大到小排列。
  - 出牌：`昵称（身份）——牌型：牌面`；出完：`身份-昵称-已出完牌`；胜利：`x阵营胜利`；终局：`身份-昵称-剩余N张：牌面`。
  - 开局：`开局身份：...` + `地主牌：谁（身份）第几组：牌面`。
  - 2AI 地主：`AI地主偏好：昵称：第1组分数 / 第2组分数，偏好…；分配：…`。
  - 剩余 ≤2 张：`昵称（身份）剩余 N 张牌`（首次进入/变化时）。
  - 历史只显示当前 `round` 的 `event` 结构化记录；结束后“保存本局记录”下载 `.txt`。
- **调试**：入口在中央区域右上角，展开时占中央右半区，中央其它内容挤到左半区。
- **顶部按钮**：左上角“房间管理”（主机，waiting/ended）；右侧依次是“计分榜”“历史对局”“规则”“房间码/复制/退出”。
- **中央计分**：本局总分/倍率/结算一行；`ended` 时计分板显示 `本局开始分 + 本局得分 = 本局结束分`，得分绿正红负、结束分加粗并绿正红负。
- **计分榜弹窗**：局 × 玩家表格（第 2 列为“本局总分”，其后为每局 delta，绿正红负），顶部汇总胜局/胜率/总分；X、点弹窗外、Esc 关闭。
- **房间管理弹窗**：座位卡片（昵称/真人-AI/分数/在线），主机可换座/交换、踢人、删 AI、补 AI、开始下一局、复制邀请、取消自动开局；自助“换座”只列空位。
- **规则弹窗**：四栏（当前配置、发牌/首次出牌、出牌/压牌、胜利）；右键点弹窗外或右上角关闭。
- **历史对局弹窗**：按局分页，一页一局、内部滚动；右下角“导出本轮对局”。
- **轮到自己**：全屏大字“轮到你出牌”，2 秒后自动消失；开启 AI 托管时跳过该提示，直接显示 3 秒预览。
- **手牌头部信息列**：手牌区最左侧竖排“我的手牌 → AI托管 → AI建议 → 保持托管 → 已选择牌”，不再横向挤压手牌；AI 建议面板紧贴该列右侧；AI 托管预览条（“AI 已选牌”）紧贴 AI 建议右侧、同顶同高，不再占用中央纵向空间，牌型声明/出牌按钮随之上移；AI 建议与检视面板高 148px、顶边距手牌区顶边 6px、底边距手牌上边界 6px，不遮挡牌面；AI 建议覆盖出牌、地主选组、地主选择首家。
- **手牌检视**：手牌区右下角 `检视手牌：开/关`；打开后在手牌区右侧顶部三列显示大王/小王/2/A/K、Q/J/10/9/8、7/6/5/4/3 的数量，字号 12px，列间竖线分隔；数量 0 红色，普通牌 **≥4** / 王 **≥1** 绿色。
- **12 人计分**：中央计分表改为两栏，按“先上到下、再左到右”填充；固定 6 行等高、不出现纵向滚动条；昵称后不再有破折号；分数 ≥1000 用逗号每三位分隔。
- **高亮**：顶部当前玩家 seat 框、中央计分板当前行、轮到自己时手牌区边框高亮；自己计分行整体加粗。
- **AI 建议自动选中**：AI 建议标题行最右侧复选框，开启后新建议到达时自动选中建议手牌（仍只选牌，不自动出牌）；关闭 AI 建议时 AI 托管预览左移占位。
- **礼物系统**：手牌区右侧，手牌检视开启时位于检视左侧，检视关闭时占用检视位置；上半区选择其他玩家（含 AI），下半区选择礼物，底部投掷。礼物价格：臭鸡蛋 1、烂番茄 10、鲜花 100、白银 1,000、黄金 1,000,000、钻石 1,000,000,000；服务端校验余额并转账，禁止负分。投掷有全屏抛物线动画、双方分数浮动提示，臭鸡蛋/烂番茄额外破碎粒子特效。
- **历史统计**：历史对局弹窗底部中央显示地主胜率（胜局/总局数）与农民胜率（胜局/总局数），与上一局/下一局、导出按钮同一行。
- **炸弹数**：中央计分表每行昵称后显示本局炸弹数 `💣 N`，固定宽度右对齐。
- **SSE 新增事件**：`gift`，data 为礼物事件；`state` 增加 `players[].bombsPlayed`。

### 5.6 地主选牌 / 调试 / AI 托管

- **1 真人 + 1 AI 地主**：真人优先；AI 在 `currentBotTurnPlayer` 中等待任何真人地主选完，之后才拿剩余组。
- **2 真人地主**：并发抢组，先到先得（`claimLandlordGroup` 的 claimedBy 校验）。
- **2 AI 地主**：每个 AI **只用自己的手牌**分别评估两组牌（拿组后的预计手数归一化为总分 100 的偏好分），形成自己的偏好组；偏好不同各拿；偏好相同则偏好分高者拿，分数相同按“先出牌地主”规则（地主到下一地主之间农民数最多，另用座位号兜底）。不再同时用两个地主手牌算总手数。`aiPreference` 事件记录两组偏好分、偏好组、最终分配和 tie-break 原因。
- **调试者模式**：加入时 `debug:true`；`buildState` 只给该玩家返回其它 **AI** 的 `debugHands`；人类玩家手牌永不下发。入口在中央区右上角，展开占中央右半区；默认折叠。
- **AI 托管**：
  - `toggleAutoPlay {enabled}`；允许阶段 `landlordAssignment` / `landlordCardSelection` / `firstPlayerSelection` / `playing`。
  - 双地主标记落在同一名真人身上时，托管会直接选择“自己保留全部地主名额（独龙）”，再继续自动选两组地主牌，不会卡在指定地主阶段。
  - 开启后轮到本人时，服务端先给出 3 秒预览：地主选组显示组号/牌面，首家显示人选，出牌显示牌/牌型。
  - 3 秒后自动 `keepLandlordAssignment` / `claimGroup` / `selectFirstPlayer` / `play` / `pass`；玩家可取消或手动操作退出。
  - 每局 `makeRound` 清空普通托管；**保持托管**（`keepAutoPlaySeats`）跨局保留并在新一局重新挂回。
  - 主机勾选保持托管时，本局结束 5 秒后自动 `makeRound` 开下一局；取消保持托管、主机退出或人数不齐会取消自动开局。
  - 托管复用 `ai/agent.js` 的角色/手牌/公开记牌信息；测试模式隐藏地主牌时 AI 也随机选组。
- **主机退出**：`handleLeave` 检测 `room.hostId`，向其它人类广播 `hostLeft` 并关闭全部 SSE、删除房间；前端收到后回到创建/加入页面。
- **12 人局**：4 个地主、8 个农民；4 组地主牌各 3 张，农民先发 26 张（地主 29 张）；4 张标记按现有指定/保留流程分配；动态胜利为 2 个地主名额 / 4 名农民（标记合并时按实际人数）。AI 复用 6 人策略，不做 12 人专门训练。

---

## 6. AI 系统（标准局面）

### 6.1 数据流

```text
dealStandard
  → observe(public + own hand)
  → generateMoves
  → policy.chooseAction（评分/团队/终局/价值）
  → applyMove / applyPass
  → 动态胜利
```

### 6.2 AI 文件职责

| 文件 | 职责 |
|---|---|
| `simulator.js` | 完整标准对局；训练/联赛/测试共用 |
| `movegen.js` | 生成合法出牌；附件只取“最便宜”组，不是全枚举 |
| `evaluate.js` | 贪心手数估计；用于评分和组牌 |
| `policy.js` | 启发式评分、队友规则、终局 `findFinishPlan`、价值模型附加项、记牌器封锁 |
| `value.js` | 46 特征 + 逻辑回归（含未知牌/控制牌/潜在炸弹/终局/牌型） |
| `train.js` | 角色数值权重探索；会重写 `weights.json` |
| `tune-strategy.js` | 调 `teammatePassMode` / `threatThreshold`；保留 `valueWeight` |
| `train-value.js` | 3000 局自博弈收集，地主/农民分开训练 |
| `train-value-pimc.js` | 动作级软标签实验：终局 rollout 收益训练（未采用） |
| `benchmark.js` | 多批纯 AI 自博弈胜率与置信区间 |
| `league.js` | 4-agent 联赛 |
| `agent.js` | 服务端适配；加载角色权重/角色价值模型；通用模型开关 |
| `universal-features.js` / `universal-model.js` / `universal-policy.js` | 实验性通用 AI：73 维模式/可变人数特征、48-24-2 共享主干 + 地主/农民独立头、action-value 选择 |
| `train-universal.js` / `eval-modes.js` / `eval-universal.js` | 通用模型训练、跨模式基线、单侧对比 |

### 6.3 最终权重（`ai/weights.json`）

- 地主：`threatThreshold=2`、`bombOwnerThreshold=4`、`bombOpponentThreshold=1`、`teammatePassMode=0`、`breakBomb=30`、`valueWeight=40`、`blockControl=1`、`pimcMaxCards=8`、`pimcWorlds=6`、`pimcCandidates=4`；
- 农民：`threatThreshold=5`、`bombOwnerThreshold=7`、`bombOpponentThreshold=2`、`teammatePassMode=1`、`breakBomb=15`、`valueWeight=0`、`blockControl=1`、`pimcMaxCards=8`、`pimcWorlds=6`、`pimcCandidates=4`。
- 农民不使用价值模型（实测高权重会降胜率），使用记牌器 `blockControl` 封锁对手 1~2 张。
- **残局模式权重**（`modeWeights`）：
  - `six3` 地主：`pimcMaxCards=10`、`pimcWorlds=8`、`pimcCandidates=6`（保留 `valueWeight=40`）；
  - `six3` 农民：`pimcMaxCards=8`、`pimcWorlds=8`、`pimcCandidates=6`；
  - `twelve6` 地主：`valueWeight=0`、`pimcMaxCards=6`、`pimcWorlds=8`、`pimcCandidates=6`；
  - `twelve6` 农民：`pimcMaxCards=6`、`pimcWorlds=4`、`pimcCandidates=4`、`pimcCriticalOnly=true`、`endgameValueWeight=100`，使用 `value-endgame-twelve.json`。
  - 3/5 人局不覆盖这些字段，保持原策略。
  - **PIMC 世界采样已利用公开地主组牌**：未打出的组牌只分配给地主座位；测试模式隐藏地主牌时不使用该约束。

### 6.4 当前指标

> 6 人标准已改为 26/3、12 人已改为 26/3；以下 v3/v4/v5 指标均基于旧 25/6 配置，已作废，需在新配置下重测。新配置 300 局启发式基线：6 人 63.67/36.33、12 人 57.67/42.33（种子 99000000）。

**残局意识 v1（2026-12-09，同种子 300 局 / 99110000，单侧启用残局策略）：**

| 模式 | 阵营 | 基线 | 残局策略 | 变化 |
|---|---|---:|---:|---:|
| six3 | 地主 | 62.00% | 65.67% | +3.67pp |
| six3 | 农民 | 38.00% | 41.67% | +3.67pp |
| twelve6 | 地主 | 57.00% | 60.67% | +3.67pp |
| twelve6 | 农民 | 43.00% | 49.33% | +6.33pp |

- 6 人残局模型：10,000 局 / 214,541 行，作为实验产物保留；生产 6 人农民已改用 PIMC（+3.67pp，优于模型 +1.33pp）。
- 12 人残局模型：2000 局 / 111,112 行，用于 12 人农民临界残局。
- 详细报告：`docs/AI训练-残局-v1.md`；复现：`npm run ai:eval-endgame`。

- v3 基线（未重测）：对默认策略地主 **86.35%**、农民 **27.85%**（2000 局/阵营）。
- 同种子配对（2000 局）：v3.2 对 v3.1，地主 82.30% / 农民 18.10%，两阵营均 **+0.40pp**。
- 纯 AI 自博弈 v3.2（5 批次 × 2000 = 10000 局）：地主 **82.19%**（95% CI 81.43~82.93），农民 **17.81%**。
- 独龙率 15.82%；独龙地主胜率 **85.34%**，普通双地主局地主胜率 **81.60%**；平均回合 96.57。
- v3.1：地主 81.61% / 农民 18.39%，独龙地主 85.46%，平均回合 95.62。
- v3：地主 78.73% / 农民 21.27%，独龙地主 74.25%，平均回合 98.74。
- v3.3 PIMC 配对（600 局×2，种子 80000000）：地主 83.33% / 农民 22.00%，两阵营均 **+5.33pp**（vs 纯启发式）。
- v3.3 自博弈 2000 局：地主 **80.25%**（95% CI 78.45~81.94），农民 19.75%；独龙地主 82.79%，普通双地主 79.79%，平均回合 95.39。自博弈跨版本不可直接比较，强度看配对。
- 性能：100 局自博弈纯启发式 1.18s → PIMC 30.5s（25.8×）；单次终局决策测试配置约 41ms，生产配置约 80~100ms。
- 价值模型 v4：46 维，3000 局 / 755,379 样本；地主准确率 **79.37%**、农民 **75.62%**（v3：76.40% / 70.50%）。
- v4 强度：启发式地主 v4 w40 81.38% vs v3 81.13%；PIMC 下 v4 77.33% vs v3 77.00%；农民权重仍为 0。
- 动作级标签实验（v5，PIMC rollout）：1000 局/23,387 样本；强度 80.00% vs v4 80.67%，未采用；详见 `docs/AI训练-标准局面-v3.md` 第 11 节。

**档 0 / 档 1 实验（2026-12-10，未采用）：**

- **档 0**：`ai/eval-paired.js` 配对评估——同一副牌候选/基线互换阵营各打一局，按每副牌得分统计；双方相同时恒为 50.00%（`--candidate=none` 已验证）。1000 副牌 95% CI 约 ±1.2pp，2000~3000 副才能主张 +1pp。
- **档 1**：`ai/decompose.js` 带牌拆牌 + 残局 DFS + 换带牌候选 + 拆牌收尾；策略开关 `decompose` / `planScoring` / `planTieBreak` / `planFinish` **默认全部关闭**。
- 结果（种子 94000000，1000 副牌，纯启发式，配对）：`six3` 最好 +0.90pp（tiebreak，CI 跨 0）；`twelve6` 最好 +0.30pp，其余为负；生产权重复核 `six3` 49.75%、`twelve6` 51.25%（均不显著）。
- 结论：**候选生成不是当前瓶颈**（拆牌只改变 1%~4% 的决策），评分函数对“保留控制牌”没有定价；下一步做档 2（PIMC 截断 rollout + 叶节点价值 / 世界采样 / 残局精确求解），不要继续扩大候选集。
- 详细报告：`docs/AI训练-档0档1-2026-12-10.md`。

**档 2：PIMC 搜索覆盖（2026-12-10，已采用）：**

- 6 人 `six3`：地主 `pimcMaxCards 8→10`、农民 `6→8`；配对 800 副 × 2 个独立种子分别 **+2.75pp / +1.69pp**（合并约 +2.2pp），95% CI 均不含 50%。
- 12 人 `twelve6` 扩到 8/8 无收益（50.13%，400 副，CI 48.0~52.2），保持原配置。
- 状态价值叶节点实验（`ai/state-value.js` + 截断 rollout）无收益（49.33%，600 副），默认关闭，不接入。
- 12 张地主覆盖单种子 600 副 55.42%，但只有一次测量，**未采用，待双种子复核**；11~12 张时单次决策有 ~620ms 尖峰。
- 延迟（6 人、10 张覆盖）：9~10 张决策平均 51ms / 最大 157ms；5~6 张平均 29ms / 最大 277ms。
- 详细报告：`docs/AI训练-档2-2026-12-10.md`。

### 6.5 AI 注意点

- AI **不能读取其它玩家手牌**；记牌器特征只由自己手牌 + 公开已出牌推导。
- 最终地主使用价值模型；农民价值权重 0，靠 `blockControl` 使用记牌器。
- 终局搜索只做自己手牌的 3 步规划；采样搜索实验未超过现策略，未接入。
- **残局意识 v1 已接入**：6/12 人地主用 PIMC，6 人农民用 PIMC，12 人农民用临界 PIMC + 残局模型；`endgameValueWeight` 只在手牌 ≤6 生效，3/5 人不受影响。PIMC 按公开信息采样，不读取其它玩家手牌；已把公开地主组牌约束到地主座位。
- 训练脚本会写 JSON；更新后重启服务端/重新加载 AI。
- **配对评估自检**：`ai/eval-paired.js --candidate=none` 必须输出 50.00%（同一副牌双方对调，策略相同则恰好一胜一负）；若不为 50%，说明评估脚本或策略有状态，先修脚本再谈强度。
- **档 1 实验开关**（`decompose` / `planScoring` / `planTieBreak` / `planFinish`）默认关闭，且实测无收益；没有新的配对证据前不要打开，也不要基于“拆牌更少手数”直接改 `weights.json`。
- **6 人 PIMC 覆盖**已扩到地主 10 / 农民 8（`modeWeights.six3`）；这是目前的强度来源之一，但 11~12 张会出现 ~0.6s 单次决策，若要再扩覆盖需先做按手牌数的时间预算。
- **状态价值叶节点**默认关闭；`pimcLeafModel` 为空时 PIMC 行为与原来完全一致。
- 标准局面地主明显强势；10000 局自博弈是后续平衡调整的基线。
- **已知策略缺陷（2026-12-07 实战复盘，D1-D6：终局排序、拆炸、炸弹平权、过牌不入评分、威胁判断、只看下家）与修复方案/验收指标见 `docs/AI实战复盘与训练建议-2026-12-07.md`；改 `policy.js` 前先读该文件第 3-6 节。v3.1 修复 D1-D4/D6，v3.2 修复 D5，v3.3 接入终局 PIMC，v3.4 训练价值模型 v4；动作级标签（v5）已实验但未采用（回归测试见 `test/policy-regression.test.js`、`test/pimc.test.js`、`test/value.test.js`）。**

---

## 7. 测试与验收

```powershell
cd E:\GAMES\Multiplayer_Fight_the_Landlord\MFL-html-main
npm test
```

预期：

- `combo-engine.test.js`：`ALL TESTS PASSED`
- `bomb-cross.test.js`：`ALL CROSS-RULE TESTS PASSED`
- `ai.test.js`：`ALL AI TESTS PASSED`
- `policy-regression.test.js`：`ALL POLICY REGRESSION TESTS PASSED`
- `pimc.test.js`：`ALL PIMC TESTS PASSED`
- `value.test.js`：`ALL VALUE MODEL TESTS PASSED`
- `mode-config.test.js`：`ALL MODE TESTS PASSED`
- `scoring.test.js`：`ALL SCORING TESTS PASSED`
- `finish-trick.test.js`：`ALL FINISH TRICK TESTS PASSED`
- `seats.test.js`：`ALL SEAT TESTS PASSED`
- `autoplay.test.js`：`ALL AUTOPLAY TESTS PASSED`
- `twelve-mode.test.js`：`ALL TWELVE MODE TESTS PASSED`
- `universal-ai.test.js`：`ALL UNIVERSAL AI TESTS PASSED`
- `endgame.test.js`：`ALL ENDGAME TESTS PASSED`
- `decompose.test.js`：`ALL DECOMPOSE TESTS PASSED`
- `state-value.test.js`：`ALL STATE VALUE TESTS PASSED`

如果改动涉及服务端，建议再跑一局 6 人标准局（1 真人 + 5 机器人）：

```powershell
$env:PORT='3999'; node server.js
# 另开客户端/脚本，加入 six3，addBots，start
```

**不要**在运行中的 GUI 端口（当前 runtime 是 `http://127.0.0.1:61469`）上启动替代服务器；测试用独立端口（如 3999）。

---

## 8. 环境与常见坑

1. **Windows PowerShell 的 `npm.ps1` 可能被禁止执行**：用 `npm.cmd`，或直接用 `node` 执行测试脚本。
2. **中文输出乱码**：PowerShell 先设 `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()`。
3. **没有第三方依赖**：`package.json` 无 dependencies；不要随意 `npm install` 引入大依赖。
4. **Node 版本 ≥18**：`start.ps1` 会检查。
5. **重复副本**：仓库内已无 `(1)` 副本；`.gitignore` 仍忽略该模式，**只改主文件**。
6. **已用 git**：改动前先 `git pull`；`main` 要保持 `npm test` 通过；误删文件用 `git restore` 找回。
7. **未知 mode 静默回退 classic3**：7~11 人未实现；请求 7 人模式会变成 3 人。
8. **6 人合并地主的农民阈值是 3**：动态规则；不是配置表的 2。
9. **K/L 列不参与游戏**：不要写进任何逻辑。
10. **`ai:train` 会重写 `weights.json`**：最终策略请用 `ai:tune`（会保留 `valueWeight`）；`ai:train` 只作探索。
11. **AI 模型/权重更新后重启服务端**：`agent.js` 只加载一次。
12. **声明 UI 依赖 `preview` + `declaredKey`**：不要绕过声明直接出同点多解释牌。
13. **`room.playedCards` 只在房间内存中**：没有持久化；AI 依赖它做公开信息，前端只拿得到聚合后的 `playedCounts`。
14. **4 星炸在 3 副牌中极常见**：炸弹倍率/平衡需谨慎。
15. **测试模式创建后不可退出**：`six3test` 是独立房间模式，没有关闭入口；主机退出会关闭房间。隐藏地主牌时 AI 也随机选组，不要用后台数据判断 UI。
16. **测试模式每局参数在 `makeRound` 时快照**：对局中改不了；改变只在下一局生效。`roundSettings` 是当前局实际值，`testConfig` 是下一局值。
17. **保持托管只有主机能触发自动下一局**：非主机勾选只保留自己的托管；主机取消/退出/人数不齐会取消 5 秒自动开局。
18. **git 传输**：本仓库 remote 已切到 `ssh://git@ssh.github.com:443/Cosecant-xyg/ddz.git`，SSH key 已注册，优先使用 SSH；HTTPS 的 `http.curloptResolve` 只在回退时使用。若 SSH 失败，可临时改回 HTTPS 并继续使用本地 `credential.helper=git-credential-wincred.exe`。正常推送应在数秒内完成；超过 20s 通常是 GitHub 连接问题，不是仓库大小。

---

## 9. 已知限制与待办

### 9.1 规则/模式

- 7~11 人模式未实现；7/11 人的不等地主牌组（3/3/2、5/4/4/4）待办。
- 12 人 4 组等牌已实现；一人拿多张标记时沿用现有逐次指定/保留流程，7~11 人扩展到不等组仍待办。
- 新计分：边打边算，星炸 ×n/2、王炸 ×n、顺子/连对/飞机/三带/四带/N带M 等非单张/对子牌型 +牌数；倍率与总分不封顶；胜方按“出牌数 + 出完奖励”，败方按“剩余牌数 + 1”分摊，零和。
- 出完牌后最后一手默认保留且可被正常压牌（含炸弹）；`FINISH_TRICK_POLICY.bombCanBeat` 可切换，若关闭则最后一手不可炸。
- 地主标记牌是否公开具体牌面、2 王附件等边界尚未最终定。

### 9.2 AI

- 价值模型是线性逻辑回归，v4 地主侧准确率约 79.4%、农民侧约 75.6%；农民最终未启用价值模型。
- v3.1 修复 D1-D4/D6，v3.2 修复 D5，v3.3 接入终局 PIMC，v3.4 训练价值模型 v4；动作级标签（v5）已实验但未采用，剩余：更多世界/混合标签。
- PIMC 的 rollout 仍是启发式策略，对手手牌只按张数均匀采样，未利用标记牌约束；终局单次决策约 80~100ms。
- 终局搜索只规划自己手牌，不做对手手牌采样/MCTS。
- 农民协作有提升但仍是简单规则；标准局面地主强势。
- 训练/验证有抽样波动；联赛 200 局/对阵，800 局验证。
- 5/6 其它模式可复用策略但未专门训练；12 人模式复用 6 人模型，未做 12 人训练。
- **通用 AI 实验**：`AI_POLICY=universal` 可启用 73 维共享 action-value 模型（共享主干 + 地主/农民独立输出头）；旧 12 人 25/6 配置的 88% / 10% 指标已作废；当前只对 12 人地主启用，其它模式/农民继续启发式；`AI_UNIVERSAL_ALL=1` 才全量实验。
- **专用 farmer 实验**：`ai/train-farmer.js` 单训 12 人农民模型，100 局验证动作偏好 88.08%，但对启发式 11% vs 基线 19%（种子 92000000），强候选只追平；不接入服务端，`weights.json` 未改。
- **12 人农民 PIMC 实验**：`ai/twelve-farmer-pimc.js` 在农民 ≤6 张时采样 3 个世界/3 个候选；100 局 20% vs 启发式 22%，未提升，不接入服务端。
- **档 1 拆牌/候选实验（2026-12-10）**：`ai/decompose.js` 的带牌拆牌、全附件候选、拆牌评分、拆牌收尾在配对 1000 副牌下均未达 +2pp，12 人还出现负收益（`both` 48.90%）；结论是候选生成不是瓶颈，开关默认关闭。详见 `docs/AI训练-档0档1-2026-12-10.md`。
- **档 2 PIMC 覆盖（2026-12-10，已采用）**：6 人 `six3` 地主 `pimcMaxCards` 8→10、农民 6→8，两个独立种子 +2.75pp / +1.69pp；12 人扩到 8/8 无收益，保持原配置。12 张地主覆盖单种子 55.42%，待双种子复核；11~12 张有 ~620ms 单次尖峰。详见 `docs/AI训练-档2-2026-12-10.md`。
- **状态价值叶节点（2026-12-10，未采用）**：`ai/state-value.js` 26 维状态模型 + PIMC 截断 rollout，配对 49.33%（600 副）无收益；模型保留为实验资产，默认不接入。
- **评估协议**：旧脚本多为“不同牌各跑一批”或“同种子对照”，分辨率有限；新实验统一用 `ai/eval-paired.js`（同副牌、阵营对调、配对 CI），1000 副约 ±1.2pp，2000~3000 副才能主张 +1pp。
- **2AI 地主选牌**：独立偏好分配，每个 AI 只用自己的手牌评估两组，不共享私有手牌；按预计手数归一化，偏好不同各拿，相同则高分者拿，同分按先出牌地主；仅支持当前 2 个地主/2 组牌。
- **1 真人+1AI** 真人优先时，AI 会一直等待真人选完；真人挂机不会超时接管。
- **调试者模式**只在加入房间时设置；中途切换需重新加入/刷新。
- **AI 托管**每局开始会清空普通托管；**保持托管**跨局保留，主机开启时结束 5 秒后自动开下一局；单次预览 3 秒；托管复用最终 AI（含记牌器特征/价值模型）。
- 调试面板展开占中央右半区，左侧内容变窄；折叠后恢复。
- 主机退出会删除房间，其他人类收到 `hostLeft` 并回到创建/加入页面。
- `roundArchives` 为房间内已结束对局快照，供历史对局弹窗逐页展示/导出；**不随 `state` 广播**，改由 `GET /api/archives` 按需拉取。
- `lowCards` 只在玩家剩余牌首次进入/变化到 1~2 张时记录一次，不在每次过牌重复；`setup` 只在进入 playing 时记录一次。
- 历史导出包含 `setup`、`play`（昵称+身份）、`lowCards`、`finish`、`victory` 和终局剩余牌。

### 9.3 工程

- git 已建立（`main` + GitHub 远程）；重复副本和对局记录已清理，文档收在 `docs/`。
- 没有 CI；测试靠 `npm test`。
- Excel 是二进制，修改需 openpyxl（不要手改 XML）。
- 新增 UI/托管/调试字段后更新 AGENTS.md；服务端改动后重启才加载新逻辑。

---

## 10. 维护协议（每次改动必做）

1. **改文件前先读本文件 + `docs/规则基线-已确认.md`**，确认规则与现状。
2. **改规则**：更新 `docs/规则基线-已确认.md`，必要时更新 `docs/概率模拟-标准局面.md`、`docs/AI训练-标准局面-v3.md`。
3. **改服务端/协议**：更新本文件第 4/5 节。
4. **改前端**：更新本文件第 5.5 节。
5. **改 AI**：更新 `docs/AI训练-标准局面-v3.md` 的指标/权重说明；同步 `ai/weights.json` / `value-model.json`（无副本）。
6. **增删文件**：更新本文件第 2 节文件地图。
7. **每次收尾**：运行 `npm test`；如有服务端改动，跑一局 6 人标准局；通过后 `git add -A && git commit -m "说明"` 并 `git push`（见 `docs/GIT-协作指南.md`）。
8. **更新本文件顶部“最近更新”时间**。

---

## 11. 推荐阅读顺序（新 agent）

1. 本文件 `AGENTS.md`
2. `docs/规则基线-已确认.md`（v3）
3. `MFL多人斗地主-配置表.xlsx`（只看结构；K/L 忽略）
4. `MFL-html-main/server.js`（先看 `GAME_MODES`、`listCombos`、`canBeat`、`finishPlayer`、`handleAction`）
5. `MFL-html-main/public/app.js`（声明面板、胜利进度、记牌板、历史、保存、轮次提示）
6. `docs/概率模拟-标准局面.md`（平衡背景）
7. `docs/AI训练-标准局面-v3.md` + `ai/`（AI 现状）
8. `test/*.js`（验收口径）

---

## 12. 模块化与代码组织（强制）

从 2026-12-08 起，新代码必须优先遵守以下规则；旧代码在改到相关区域时逐步迁移，不要求一次性重写。

- **单一职责**：一个文件只做一类事；牌型/计分/座位/接牌等纯规则不得依赖 HTTP、SSE、DOM。
- **依赖方向**：`game/`、`room/` 等领域模块不 require `server.js`；`server.js` 只做组装、协议和广播。
- **新功能先建模块**：禁止继续把新逻辑堆进 `server.js` / `app.js`；新增功能应放在 `game/`、`room/` 或独立前端脚本中。
- **纯函数优先**：计分、胜负、座位、接牌、分配等尽量写成可单测的纯函数；I/O 和随机数放在边界层。
- **禁止循环依赖**；共享常量放到模块导出，不在多处复制。
- **文件规模**：单文件超过约 800 行必须评估拆分；新增文件在 200 行以内为宜。
- **测试随模块走**：纯模块必须有对应 `test/*.test.js`；改规则/协议/UI 后跑 `npm test`。
- **每次增删模块更新本文件第 2 节文件地图和第 7 节测试清单**。

当前已拆出的模块：

- `game/scoring.js`：边打边算计分与分配
- `game/finish-trick.js`：出完牌后最后一手接牌策略
- `room/seats.js`：换座/交换/清空座位
- `public/scoreboard.js`、`public/room-admin.js`：独立弹窗 UI

建议后续继续按 `game/`（牌型、发牌、胜利）、`room/`（房间生命周期、管理）、`net/`（HTTP/SSE 协议）拆分；`server.js` 最终只保留启动和路由组装。

---

**最后提醒**：本项目的规则/协议/AI 状态都在快速演进。任何“我记得是这样”的判断都必须先回到本文件、规则基线和测试；**不要让 AGENTS.md 与实际代码脱节**。
