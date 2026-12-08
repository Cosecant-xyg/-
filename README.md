# MFL 多人斗地主（Multiplayer_Fight_the_Landlord）

3~12 人多人斗地主（标准 6 人 / 3 副 / 2 地主 · 农民 26 张、地主组 3 张；另支持 12 人 / 6 副 / 4 地主 · 农民 26 张、地主组 3 张），Node.js 原生 HTTP + SSE，无第三方依赖。

- **已实现模式**：`classic3`（3 人 1 副）、`five2`（5 人 2 副）、`six3`（6 人 3 副 · 平衡标准）、`six2`（6 人 2 副）、`twelve6`（12 人 6 副 4 地主 · 平衡标准）
- **AI**：6 人平衡标准启发式 + 终局规划 + 记牌器特征 + 线性价值模型，已接入服务端机器人；12 人局复用现有 AI，未单独训练；旧 AI 指标基于 25/6 配置，已作废；通用 AI 实验见 `docs/AI训练-通用局面-v1.md`（默认关闭）
- **UI**：v3 桌面一屏布局（1366×768 起），记牌板 / 结构化历史 / AI 托管 / 调试者模式
- **未实现**：7~11 人模式

## 快速开始

需要 Node.js ≥ 18。

**一键开服（推荐）**：双击仓库根目录的 `启动游戏.cmd`，会自动启动服务端并用默认浏览器打开局域网地址。脚本会优先使用 Radmin VPN 地址（没有则用普通局域网地址），其它地址会一并显示，也可用 `-Ip 地址` 指定。启动时会自动把 `26.*` 加入系统代理绕过列表，避免 Clash 等代理把 Radmin 地址当成外网而返回 502（朋友那边也需在代理软件里加一次 `26.*`）。进入页面后点「创建 / 加入」，再点右上角「复制邀请链接」发给朋友（链接自带房间码）。关闭该窗口即可停止服务。若浏览器没有自动打开，手动复制窗口里的「发给朋友」地址即可。

手动方式：

```powershell
cd MFL-html-main
.\start.ps1            # 默认 http://localhost:3000/
# 指定端口： .\start.ps1 -Port 3001
```

或 `npm start`。创建房间时选 3/5/6/12 人模式；单人调试可在房间里点「补齐模拟用户」。

## 测试

```powershell
cd MFL-html-main
npm test
```

覆盖牌型引擎（`test/combo-engine.test.js`）、跨序列 1 王≈2 星（`test/bomb-cross.test.js`）、AI 模拟器（`test/ai.test.js`）。

## 目录结构

| 路径 | 内容 |
|---|---|
| `MFL-html-main/` | 服务端 + 前端 + AI + 测试（主程序） |
| `MFL-html-main/server.js` | HTTP/SSE 服务端、牌型引擎、房间与机器人 |
| `MFL-html-main/public/` | 页面、前端逻辑、样式 |
| `MFL-html-main/ai/` | 模拟器、策略、价值模型、训练与评估脚本 |
| `MFL-html-main/config/bomb-rules.js` | 王炸-星炸跨序列规则的唯一配置 |
| `docs/` | 规则、概率、AI、Git 协作文档 |
| `balance-2026-12-07/` | 平衡性配置实验包（独立脚本，不改主程序） |
| `MFL多人斗地主-配置表.xlsx` | 人数/副数/地主数等规则配置 |

## 文档

| 文档 | 说明 |
|---|---|
| `AGENTS.md` | 项目总览、文件地图、协议、维护规则（先读这个） |
| `NOTICE.md` | 开源声明与致谢：注明基于 summer581/ddz-html 框架二次开发 |
| `docs/规则基线-已确认.md` | **权威规则基线**，规则冲突时以此为准 |
| `docs/概率模拟-标准局面.md` | 星炸/王炸概率与平衡参考 |
| `docs/AI训练-标准局面-v3.md` | 当前 AI 指标与做法 |
| `docs/GIT-协作指南.md` | 怎么用 git 和同学同步代码（新手向） |

## 开源声明

本项目基于 [summer581/ddz-html](https://github.com/summer581/ddz-html) 的框架二次开发，原框架代码版权归原作者所有。完整声明与致谢见 [`NOTICE.md`](NOTICE.md)。

## 协作

代码用 git 管理，远端仓库在 GitHub。日常流程见 [`docs/GIT-协作指南.md`](docs/GIT-协作指南.md)。

改代码前请先读 `AGENTS.md`；改动后跑 `npm test`，并同步更新 `AGENTS.md` 里的事实性描述。
