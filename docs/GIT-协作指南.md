# Git 协作指南（新手向）

> 适用：`E:\GAMES\Multiplayer_Fight_the_Landlord`，与同学通过 GitHub 同步代码。
> 你不需要理解 git 的全部，只需要记住第 4 节的 4 条命令。

---

## 1. git 到底在干什么

git 是**代码的版本存档系统**。它不改变你的文件，只是不断给项目拍快照：

| 概念 | 通俗解释 |
|---|---|
| 工作区 | 你现在能看见、能编辑的文件（`E:\GAMES\Multiplayer_Fight_the_Landlord`） |
| 暂存区 | 你挑出来「这次要存档」的改动 |
| 本地仓库（`.git`） | 存在你电脑上的历史存档，离线也能用 |
| 远程仓库（GitHub） | 云端那份，同学从这里拿你的代码 |
| 提交（commit） | 一次快照 + 一句说明。**存档点，随时可以回到这里** |
| 分支（branch） | 平行的开发线。`main` 是主线，默认待在这 |
| 推送（push） | 把本地提交上传到 GitHub |
| 拉取（pull） | 把 GitHub 上的新提交下载并合并到你本地 |

**最重要的一点**：只要提交过，文件就永远能找回。改崩了不用怕。

---

## 2. 你现在的环境（已配好）

| 项目 | 值 |
|---|---|
| Git 版本 | 2.56.1（便携版，装在 `E:\Tools\PortableGit`，已加入用户 PATH） |
| 提交身份 | `Cosecant-xyg <2537467156@qq.com>`（2026-12-08 起；更早提交为 `Wessex <wzqin@stu.pku.edu.cn>`） |
| 默认分支 | `main` |
| 首个提交 | `c0a2826` 初始提交，63 个文件 |
| SSH 密钥 | `C:\Users\阿法\.ssh\id_ed25519`（GitHub 认证用，已设为 git 的 ssh 客户端） |
| 忽略规则 | `.gitignore`：`node_modules`、`*.log`、以及所有 `(1)` 重复副本 |

> 便携版装在 `E:\Tools\PortableGit`，删掉这个文件夹就卸载了，不留注册表垃圾。
> 新开的 PowerShell 窗口里直接输 `git --version` 就能用。

---

## 3. 第一次：把代码推上 GitHub（只做一次）

### 3.1 在 GitHub 建一个**空**仓库

1. 打开 <https://github.com/new>
2. Repository name 随便填，例如 `MFL-landlord`
3. 选 **Private**（还没做完，别公开）
4. **不要**勾选 "Add a README file"、".gitignore"、"license" —— 勾了会多出一个提交，第一次推送会打架
5. 点 Create repository，复制页面上那条 `git@github.com:你的用户名/MFL-landlord.git` 形式的地址

### 3.2 把公钥贴到 GitHub

1. 打开 <https://github.com/settings/keys>
2. 点 **New SSH key**
3. Title 随便写（例如 `我的笔记本`），Key type 保持 `Authentication Key`
4. Key 一栏粘贴下面这一整行（这是**公钥**，可以公开，私钥在本地不动的）：

```
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGSLcXFcD087DHj9XDz01Rq+pysgGx0JzKYZG9Kz7FNT wzqin@stu.pku.edu.cn
```

5. 点 Add SSH key

验证（应显示 `Hi 你的用户名! You've successfully authenticated`）：

```powershell
ssh -T git@github.com
```

### 3.3 接上远程并推送

把下面的 `<仓库地址>` 换成 3.1 复制的那条（**不需要尖括号**）：

```powershell
cd E:\GAMES\Multiplayer_Fight_the_Landlord
git remote add origin <仓库地址>
git push -u origin main
```

成功后就结束了。以后只需要 `git push`，不用再带参数。

### 3.4 让同学拿到代码

把仓库链接发给同学，他执行：

```powershell
git clone <仓库地址>
cd MFL-landlord\MFL-html-main
npm test
.\start.ps1
```

---

## 4. 每天的工作循环（记住这 4 条）

```powershell
cd E:\GAMES\Multiplayer_Fight_the_Landlord

# ① 开工前：先拿同学的最新代码
git pull

# ② ……写代码……

# ③ 写完：看看自己改了哪些文件
git status
git diff                      # 看具体改了什么内容

# ④ 存档并上传
git add -A
git commit -m "修了 6 人局农民胜利阈值的判断"
git push
```

`-m` 后面的说明写**做了什么、为什么**，别写 "update"、"修改" 这种。半年后你会感谢自己。

---

## 5. 和同学的同步场景

### 场景 A：同学推了新代码，我要拿下来

```powershell
git pull
```

### 场景 B：我写完了，要给同学

```powershell
git add -A
git commit -m "说明"
git push
```

### 场景 C：两人都改了（最常出事的地方）

**顺序永远是：先提交自己的，再拉，再推。**

```powershell
git add -A
git commit -m "说明"
git pull --rebase      # 把我的提交挪到同学的新提交之后
git push
```

如果 `git pull` 报 `Please commit your changes or stash them`，说明你还有没提交的改动——先 `git add -A && git commit -m "..."`，再 pull。

---

## 6. 遇到冲突（conflict）别慌

它长这样：

```
Auto-merging MFL-html-main/server.js
CONFLICT (content): Merge conflict in MFL-html-main/server.js
```

意思是**你和同学改了同一个文件的同一片区域**，git 不敢替你选。打开那个文件，会看到：

```js
<<<<<<< HEAD
const farmerWinNeed = 3;          // 你的版本
=======
const farmerWinNeed = Math.ceil(farmerCount / 2);   // 同学的版本
>>>>>>> origin/main
```

处理三步：

1. **手动删掉** `<<<<<<<`、`=======`、`>>>>>>>` 这三行标记
2. 把中间改成**你想要的最终代码**（可能要合并两边的意思）
3. 保存，然后：

```powershell
git add -A
git commit -m "合并：解决 server.js 胜利阈值冲突"
git push
```

**想反悔**：`git merge --abort`（或 `git rebase --abort`）可以退回冲突前的状态，什么都不丢。

**最好的策略是别让它发生**（见下一节）。

---

## 7. 两个人怎么分工才不打架

给两个人的建议，按优先级：

1. **按文件分工**：一人主改 `server.js`（规则/服务端），一人主改 `public/`（前端），`ai/` 谁改都先打个招呼。文件不重叠，基本不会冲突。
2. **动手前一定 `git pull`**，尤其是停下吃饭/睡觉回来之后。
3. **小步提交**：改完一个小功能就 commit，别攒一天。攒着提交，冲突范围会变大。
4. **大改动开分支**：

```powershell
git switch -c feat/seven-player     # 开一条自己的分支
# ...改代码、提交...
git push -u origin feat/seven-player  # 推上去
# 在 GitHub 上发 Pull Request，同学 review 后合并进 main
```

5. **`main` 永远要能跑**：合并前至少 `npm test` 通过。

---

## 8. 救命命令表

| 我想…… | 命令 |
|---|---|
| 看当前状态 | `git status` |
| 看改了什么内容 | `git diff` |
| 看提交历史（一行一条） | `git log --oneline -20` |
| 看某个文件的历史 | `git log --oneline -- MFL-html-main/server.js` |
| **改错了，放弃所有未提交的修改** | `git restore .`（危险：丢失未提交内容） |
| 放弃某一个文件的修改 | `git restore MFL-html-main/server.js` |
| 已经 `git add` 了想撤回暂存 | `git restore --staged .` |
| **误删了文件，想找回** | `git restore <文件名>` |
| **回到上一个提交的状态（丢弃全部未提交改动）** | `git reset --hard HEAD` |
| 提交信息写错了（还没推送） | `git commit --amend -m "新说明"` |
| 已经推送了才发现问题 | 别 `reset`，用 `git revert <提交号>` 生成一个「反向提交」 |
| 看看远程有哪些分支 | `git branch -r` |
| 我到底连的哪个远程仓库 | `git remote -v` |

> `reset --hard` 和 `restore .` 会**真的删掉你未提交的改动**。执行前先 `git status` 确认一遍。

---

## 9. 这个项目的特殊注意

1. **`(1)` 重复副本**：仓库里已不再保留重复副本；`.gitignore` 仍忽略 `* (1).*`，以后再出现也不会进版本库。**永远只改主文件**。
2. **`MFL多人斗地主-配置表.xlsx` 是二进制**，git 只能存新版本、没法显示改了哪几格。要改配置尽量说清楚改了哪一列，或者同时更新 `规则基线-已确认.md`。
3. **AI 训练脚本会重写 JSON**：`npm run ai:train` 会覆盖 `ai/weights.json`，`npm run ai:value` 会覆盖 `ai/value-model.json`。训练完记得提交，否则同学那边还是旧模型。更新模型后要**重启服务端**才生效。
4. **提交前跑 `npm test`**：三条测试全 PASS 才算改对了。
5. **改了规则/协议/文件结构，要同步更新 `AGENTS.md`**——它是给下一个接手的人（包括 AI）看的地图，项目里明确要求。
6. **别把 `node_modules` 提交进去**（本项目无第三方依赖，目前不会出现）。
7. **对局记录**：这类 `.txt` 是本地生成物，仓库不再保留；需要分享时单独发送，不要提交。

---

## 10. 可以直接发给同学的一段话

> 项目已经用 git 管起来了，初始提交在 `main`，第一个 commit 是 `c0a2826`。
> 仓库地址：（把你的 GitHub 地址填这里）
> 目录结构看 `README.md`，规则看 `docs/规则基线-已确认.md`，项目地图看 `AGENTS.md`。
> 启动：`cd MFL-html-main; .\start.ps1`；测试：`npm test`（需要 Node ≥ 18）。
> 我主要改 ______，你主要改 ______，改之前先 `git pull`。
---

## 11. 故障：push / fetch 报 “Connection was reset” 或 “Could not connect to server”

**不是授权问题，是网络问题。** 本机曾把 `github.com` 解析到 `20.205.243.166`，这个 IP 连不通；同一个域名解析到 `140.82.121.3` 就正常。

已经做好的修复（一次即可，全局生效）：

```powershell
git config --global http.curloptResolve "github.com:443:140.82.121.3"
```

它让 git 直接连这个 IP，绕过不可用的 DNS 解析。

**如果哪天又连不上**（GitHub 调整 IP），先测哪些 IP 能用：

```powershell
Test-NetConnection 140.82.121.3 -Port 443     # True = 可用
```

把能用的 IP 换进上面那条 `git config` 即可。

**另一种更耐久的方案：改用 SSH。** 本机 `github.com:22` 是通的，不受 443 阻断影响；需要先把公钥加到你的 GitHub 账号（Settings → SSH and GPG keys），再执行：

```powershell
git remote set-url origin git@github.com:Cosecant-xyg/-.git
```

## 12. 故障：push 卡住不动（`credential-helper-selector` 挂起）

**现象**：`git push` 发起后几十秒、几分钟都没有任何输出，也不报错。加 `GIT_TRACE=1` 能看到它停在：

```
run_command: 'git credential-helper-selector get'
```

**原因**：本机系统级配置是 `credential.helper=helper-selector`（Git for Windows 的凭据助手选择器），它会弹一个交互式选择框；在没有交互窗口的会话里就永远等下去。把 `credential.helperselector.selected` 设成 `wincred` 也不一定绕得过去。

**先确认凭据本身没坏**（直接问 wincred，不需要网络）：

```powershell
"protocol=https`nhost=github.com`n" | & "E:\Tools\PortableGit\ucrt64\libexec\git-core\git-credential-wincred.exe" get
# 能打印 username=WessexQin / password=... 说明凭据在
```

**绕过办法**：push 时显式清空 helper 列表，再直接指定 wincred 的可执行文件（已验证可用）：

```powershell
git -c credential.helper= `
    -c credential.helper="E:/Tools/PortableGit/ucrt64/libexec/git-core/git-credential-wincred.exe" `
    push -u origin <分支名>
```

想省事可以给这个仓库固定下来（注意第一条是清空系统级 helper）：

```powershell
git config --local --add credential.helper ""
git config --local --add credential.helper "E:/Tools/PortableGit/ucrt64/libexec/git-core/git-credential-wincred.exe"
```

**如果是 401 / 提示登录**，那才是凭据过期：打开“Windows 凭据管理器”，更新 `git:https://github.com` 那条（用 GitHub 的 Personal Access Token 当密码）。可以用 API 快速验证 token 是否有效：

```powershell
curl.exe -s -o NUL -w "%{http_code}" -u "WessexQin:<token>" https://api.github.com/user   # 200 = 有效
```
