# dsh-grill-panel

[English](README.md) | 中文

[![ci](https://github.com/nixgnauhcuy/dsh-grill-panel/actions/workflows/ci.yml/badge.svg)](https://github.com/nixgnauhcuy/dsh-grill-panel/actions/workflows/ci.yml)

在 DSH 右侧栏里回答 **Grill Me** 的访谈：问题来自对话记录，选项变成可点击的控件，答案作为一条普通消息发回去——不用在输入框里打字，也不会碰你已经写了一半的草稿。

Skill 本身没有任何改动。`grill-me` 仍然调用 `grilling`，助手仍然把每一轮写进对话，你也仍然可以手动回答。

## 它做什么

- 监听已提交的会话事件。只有当 Skill 真的被调用过，一轮回答才算数——一次名为 `grilling`/`grill-me` 的 `skill` 工具调用，或者一条 `source.kind` 为 `skill-invocation` 的注入 `user/message`。一旦进入待答状态，该会话会一直保持（Grill Me 是跨多轮的访谈）；调用任何**其他** Skill 会解除待答状态。
- 从助手消息里解析这一轮的文法：`❓ **Qn** - **标题**` 形式的标题、`A:`/`A)`/`1.` 形式的选项，以及 `➡️` 开头的建议。只有选项列表明确无歧义时才会显示按钮；任何半匹配的内容都会原样留在对话里，当作普通文本。逐行排列的选项和整段的 `(A) … (B) … (C) …` 排列都支持；`Q8. …` 后面跟一行 `选项：a) …；b) …；c) …` 的写法也认（`推荐 a` 照常高亮）；全角标点（`Q1｜…` 的分隔符、`（A）`/`A）` 选项）和选项自带的「推荐」标记（`…【推荐】`）同样读得出来。没有 ❓ 的消息，只有当至少两题各自带两个以上选项时才整体成卡。
- 高亮 AI 推荐指向的选项（`先 A，B 次之` 会标记 A 和 B；`A > B > C` 这样的排序只标记第一项；`因为`/`由于` 之后的内容视为解释而不是推荐）。高亮从不预选——最终点哪个仍然由你决定。
- 侧栏标签的标题前会画一个问号图标：插件包为自己的类型注册了 `sidebar.right.pane.tab.title`，同一个图标也是引导胶囊的图标。没有这个插槽的宿主会退回纯文字标题。
- 当新的一轮在该会话可见时到达，或者你切回一个本客户端已经见过其轮次的会话时，自动打开右侧栏标签。历史回放和页面刷新永远不会弹出面板。
- 每次提交只发一条消息，例如：

  ```
  Grill Me answers:
  Q1. Transport for the new client: local socket
  Q2. Scope of the migration: deprecate in 0.4
  ```

  每题都能多选：选中的选项按选项顺序用 ` / ` 连接（`web / desktop`），由被问的 Agent 自己解释这个组合；自定义回答永远优先于过期的点选。

## 安装

这个包同时包含两半：一条 Host 行（`grillMe` 会话投影）和一个 Client 包（侧栏标签）。一个 profile 条目会同时挂载两者。

### 从本仓库安装（推荐）

```powershell
dsh plugin --profile desktop add github:nixgnauhcuy/dsh-grill-panel#<完整的 40 位 commit>
```

请固定完整的 commit SHA：DSH 只对 `git+https://…#<sha>` 形式的地址解析 git 安装的来源（可选 `path:<子目录>`），而且 git 安装的包需要手动升级。`lib/` 已提交进仓库，安装时不需要任何构建——这个包没有运行时依赖。

然后重启 DeepSeek Harness。卸载：

```powershell
dsh plugin --profile desktop remove dsh-grill-panel
```

### 从插件市场安装（发现页）

本仓库发布了自己的市场索引：

```
https://raw.githubusercontent.com/nixgnauhcuy/dsh-grill-panel/main/market/index.json
```

打开 **插件 → 发现 → 添加索引源**，粘贴上面的 URL，条目就会带着描述和版本列表出现。**安装**会固定到与上面 GitHub 安装相同的 commit；当索引里列出更新的版本时会出现**更新**。索引就是 `market/index.json`（format 1，由 `@deepseek-ai/dsh-plugin-market-index` 校验），`scripts/market.mjs` 从 `package.json` 和 git 重新生成它：

```powershell
node scripts/market.mjs           # 把当前版本以 HEAD 提交写入索引
node scripts/market.mjs --check   # 除非 HEAD 已在索引里，否则失败（CI 门禁）
```

发版门禁接受「tag 包含的、已被索引列出的提交」，所以顺序是：先提交代码，再运行
`node scripts/market.mjs`（它会固定那个提交），提交 `market/index.json`，最后打 tag。

### 从 Release 压缩包安装（不需要 Node，也不需要 git）

从 [Releases](https://github.com/nixgnauhcuy/dsh-grill-panel/releases) 下载 `dsh-grill-panel-<version>.zip`，解压，然后让随包的安装脚本指向目标 profile：

```powershell
node dsh-grill-panel/scripts/install.mjs --profile "$env:DSH_PROFILE_DIR"
```

`install.mjs` 会从 `DSH_PROFILE_DIR` 找到 profile，找不到就退回 `~/.dsh/profiles/<DSH_PROFILE 或 desktop>`；`--profile <目录>` 可以显式指定。它会把 `lib/`、`locale/`、`package.json`、`cordis.patch.yml`、`LICENSE`、README 和它自己复制进 `<profile>/node_modules/dsh-grill-panel`，然后把包名追加到该 profile `package.json` 的 `dsh.profile.bundles` 里。重复运行没有副作用；它从不修改 `dependencies`，因为这个包没有发布到 npm。

卸载：

```powershell
node dsh-grill-panel/scripts/install.mjs --uninstall
```

目标机器没有 Node？手工做安装脚本做的事：

- 把 `lib/`、`locale/`、`package.json`、`cordis.patch.yml` 和 `README.md` 复制到 `<profile>/node_modules/dsh-grill-panel/`；
- 把 `"dsh-grill-panel"` 追加到 `<profile>/package.json` 的 `dsh.profile.bundles`；
- 重启 DSH。

要求：DSH `>=0.2.2-rc.3 <0.3.0`（`engines.dsh` 中声明），并且存在 `@deepseek-ai/dsh-client-ui-sidebar-right` 包——它随桌面版一起发布。这个插件不需要权限，也不需要 API key。

### 开发与调试

```powershell
node scripts/build-client.mjs   # 生成 lib/（已提交，因为安装时不构建）
node --test "test/*.test.mjs"   # 39 项检查
node scripts/pack.mjs           # dist/dsh-grill-panel-<version>.zip
node scripts/market.mjs         # 给发现页用的 market/index.json
node scripts/install.mjs        # 安装到本地 profile，用于手动测试
```

## 它不会做什么

- 它从不修改 Skill 文件、agent 指令或已安装的包。
- 它从不把未进入待答状态的消息变成按钮，也从不从散文里臆造选项标签。
- 它从不写入输入框：答案通过会话的 conversation 作用域（`conversation.send`）发送，所以草稿、附件和队列都不受影响。
- 发送失败时，错误会显示在面板里并保留你的选择；不会有任何静默重试。

## 目录结构

| 路径 | 作用 |
| --- | --- |
| `src/index.js` | Host 插件：注册 `grillMe` 投影 |
| `src/shared/round.js` | 轮次文法与答案序列化（共享） |
| `src/shared/arming.js` | 从事件中提取的调用证据（共享） |
| `src/client/panel.js` | 侧栏标签主体，不使用 JSX 和 import |
| `scripts/build-client.mjs` | 复制 Host 部分并生成 `lib/client.js` |
| `scripts/install.mjs` | 把包复制进 profile 并注册 bundle |
| `scripts/pack.mjs` | 生成可分发的 zip 到 `dist/` |
| `scripts/market.mjs` | 重新生成 `market/index.json` 并对照 HEAD 校验 |
| `market/index.json` | 本仓库提供的插件市场索引 |
| `cordis.patch.yml` | 这个 bundle 插入的那一条 Host 行 |

`lib/` 是特意提交进仓库的：git 安装的 bundle 会被原样复制，所以构建产物必须在仓库里。Client 包是一个经典脚本，用 `window.__ModuleLoader__.load({ id, factory })` 自注册；工厂函数从 DSH 的模块表里取 `react`，加载时从不触碰 DOM。

## 已知限制

- 轮次识别基于文法而非语义：处于待答状态时，一段**引用**了 Grill Me 格式的回复也会被解析。这是「按会话而非按轮次进入待答状态」的既定取舍。
- 如果解析器无法证明某个问题的选项列表，它会以普通文本展示，而不是显示一个残缺的控件。
- 面板用 `queue` 模式发送，所以答案可能在 agent 还在跑该轮回复时就已经送达。

## 许可证

[MIT](LICENSE)
