# 书源工坊

> 香色闺阁 XBS 书源可视化编辑器 · AI Agent 实测生成工坊

[![在线体验](https://img.shields.io/badge/在线体验-GitHub_Pages-111827?style=flat-square&logo=githubpages)](https://urzeye.github.io/shuyuan-lab/)
[![Release v0.3.0](https://img.shields.io/badge/Release-v0.3.0-059669?style=flat-square&logo=github)](https://github.com/urzeye/shuyuan-lab/releases/tag/v0.3.0)
[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB?style=flat-square)](LICENSE)
[![Fork](https://img.shields.io/badge/Fork-shuyuan--lab-181717?style=flat-square&logo=github)](https://github.com/urzeye/shuyuan-lab/fork)

<img src="assets/github-social.png" alt="书源工坊 · shuyuan-lab" width="100%" />

---

## 核心能力

在线版适合零门槛日常加解密与批量维护；本地运行可解锁 **后端真实 HTTP 测活代理**、**`.env` 可视化配置中心** 与 **AI Agent 实测生成**。

| 能力模块 | 在线版（GitHub Pages） | 本地运行完整版 |
| :--- | :--- | :--- |
| **XBS ↔ JSON 加解密与双向同步编辑** | ✅ 纯浏览器 XXTEA 加解密、CodeMirror 6 实时高亮/校验与单源编辑抽屉 | ✅ 完整支持 |
| **书源管理与批量操作** | ✅ 搜索筛选、新增/删除、启禁用、按「全部 / 仅启用」导出 JSON 或 `.xbs` | ✅ 完整支持 |
| **批量 / 单条有效性检测** | ⚠️ 仅支持浏览器直连探测（受 CORS 限制，无法获取真实 HTTP 状态码） | ✅ 本地后端 SSRF 安全代理，返回真实 HTTP 状态码与延迟，区分四态结果并一键禁用不可达 |
| **「系统设置」页与 `.env` 热联动** | ⚙️ 外观主题与浏览器测活参数 | ✅ 可视化读写项目根目录 `.env`、一键「测试连接」、除端口外免重启热生效 |
| **AI Agent 实测生成** | ❌ 纯静态站点不含后端与浏览器驱动 | ✅ 持久化浏览器真实采集、Cloudflare 过盾、XPath 实测证据链、断点续跑与一键导出 `.xbs` |
| **多主题与移动端适配** | ✅ 亮色 / 暗色 / 跟随系统三态切换，桌面与移动端响应式布局 | ✅ 完整支持 |
| **内置规则文档** | ✅ 内置《香色闺阁书源规则》完整文档与章节快速导航 | ✅ 完整支持 |

---

## 界面预览

### 书源管理与四态测活

表格集中管理全部书源，支持按状态与「可达 / 不可达 / 异常 / 跳过」四态检测结果筛选，展示真实 HTTP 状态码与延迟并支持一键禁用不可达书源。

<img src="assets/screenshot-sources.png" alt="书源管理与四态测活" width="100%" />

### 系统设置与 `.env` 热配置

内置 Anthropic 官方、DeepSeek 兼容与自定义预设，展示各字段来源（`.env` / 环境变量 / 默认值），API Key 脱敏保存并支持一键连通性测试。

<img src="assets/screenshot-settings.png" alt="系统设置与 .env 热配置" width="100%" />

### AI Agent 实测生成与 XPath 证据链

按「连接服务 → 加载 Skill → 浏览器采集过盾 → 生成规则 → 实测 XPath → 校验输出」全链路可视化推进，可展开逐条核对命中数与提取样本，并一键导入或导出 `.xbs`。

<img src="assets/screenshot-ai-generator.png" alt="AI Agent 实测生成与 XPath 证据链" width="100%" />

### 暗色主题与单源规则编辑抽屉

提供完整语义化暗色主题与 CodeMirror One Dark 高亮，点击任意书源即可在侧滑抽屉中精准编辑规则并实时校验 JSON 格式。

<img src="assets/screenshot-editor-drawer.png" alt="暗色主题与单源规则编辑抽屉" width="100%" />

---

## 快速开始

### 在线体验

直接访问 **[https://urzeye.github.io/shuyuan-lab/](https://urzeye.github.io/shuyuan-lab/)**，无需安装任何环境：

- 拖入本地 `.xbs` / `.json` 文件即可开始可视化编辑与导出；
- 首次访问空态可直接点击 **「载入示例书源」**，零门槛体验内置的 22 条真实书源；
- 所有 XXTEA 加解密与规则编辑均在本地浏览器内完成，**不会上传任何书源数据**。

## 本地运行

本地运行可同时启用 Web 工作台、SSRF 安全测活代理、`.env` 热配置中心与 AI Agent 实测书源生成。

### 环境要求

- **Node.js 20+** 与 **pnpm**
- **Google Chrome** 或 **Chromium**（若未安装 Chrome，可通过 Playwright 自动下载 Chromium）
- **Anthropic API Key** 或兼容 Anthropic Messages 协议的第三方接口（如 DeepSeek）

### 安装与启动

```bash
git clone https://github.com/urzeye/shuyuan-lab.git
cd shuyuan-lab
pnpm install

# 若本机未安装 Google Chrome，安装 Playwright Chromium 作为采集浏览器
pnpm exec playwright install chromium

# 开发模式（同时启动前端与本地 Agent 后端）
pnpm dev
```

启动后访问：

- **Web 工作台**：`http://127.0.0.1:5173`
- **本地 Agent API**：`http://127.0.0.1:3001`

如需单进程生产运行（后端直接托管编译后的前端静态产物与 API）：

```bash
pnpm build
pnpm start
# 访问 http://127.0.0.1:3001/shuyuan-lab/
```

### 通过「系统设置」配置 `.env`

无需手动创建或编辑 `.env` 文件。启动后打开左侧导航 **「系统设置」**：

1. 选择接口预设（**Anthropic 官方** / **DeepSeek 兼容** / **自定义**）并填入 `API Key`；
2. 按需调整模型名称、推理强度（`high` / `max`）及浏览器采集参数；
3. 点击 **「测试连接」** 校验凭据与接口连通性，保存后除服务端口外**免重启立即热生效**。

> [!TIP]
> 也可以先执行 `cp .env.example .env` 后手动编辑，界面会自动识别并标注每一项的配置来源（`来自 .env` / `系统环境变量` / `默认值`）。

### Claude Code 对话模式

如果你更习惯在终端直接与 AI 对话，可在安装 [Claude Code](https://docs.anthropic.com/en/docs/claude-code/overview) 并准备好 Chrome/Chromium（或已运行 `pnpm exec playwright install chromium`）及项目依赖后，在项目根目录启动对话：

```bash
pnpm install
claude
```

直接用自然语言发起任务（项目会自动加载 `.claude/skills/xbs-source-generator/`）：

> 帮我生成 www.example-books.com 的书源

如需指定测试书名：

> 帮我生成 www.example-books.com 的书源，测试书名用“斗罗大陆”

Agent 会自动完成真实浏览器采集、Cloudflare 过盾、全链路页面取证与离线 XPath 验证，并在 `.runtime/agent-tasks/<taskId>/` 下生成可导入的 `{sourceName}.json` 与加密后的 `{sourceName}.xbs`。

<details>
<summary>手动采集、XPath 验证与 XBS 编码 CLI（高级用法）</summary>

```bash
# 1. 浏览器实测采集首页 / 搜索 / 详情 / 目录 / 正文快照
node .claude/skills/xbs-source-generator/scripts/collect-site.mjs collect \
  --url 'https://www.example-books.com/' \
  --book '斗罗大陆' \
  --output '.runtime/manual/evidence.json'

# 2. 基于已采集快照批量验证 XPath（离线执行，一次启动浏览器完成全部检查）
node .claude/skills/xbs-source-generator/scripts/collect-site.mjs inspect \
  --evidence '.runtime/manual/evidence.json' \
  --checks-json '[{"rule":"searchBook.list","role":"search","xpath":"//ul[@class=\"book-list\"]/li"}]'

# 3. 将书源 JSON 编码为香色闺阁可导入的 .xbs 文件（导出到 .runtime/ 外需附加 --allow-external）
node .claude/skills/xbs-source-generator/scripts/xbs-encode.mjs \
  '.runtime/manual/source.json' \
  '.runtime/manual/source.xbs'
```

</details>

---

## 系统设置与环境变量

完整支持以下 9 项配置（与 [`.env.example`](.env.example) 及 `server/config-store.ts` 保持一致）。兼容 **Anthropic 官方接口** 以及 **DeepSeek**（`ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic`、`ANTHROPIC_MODEL=deepseek-chat`）等 Anthropic 协议兼容端点：

| 变量名 | 默认值 | 热生效 | 说明 |
| :--- | :--- | :---: | :--- |
| `ANTHROPIC_API_KEY` | *(空)* | ✅ | 模型接口密钥（AI 书源生成必填；支持 Anthropic 官方及兼容接口） |
| `ANTHROPIC_BASE_URL` | `https://api.anthropic.com` | ✅ | Anthropic 协议接口地址（如 DeepSeek 可设为 `https://api.deepseek.com/anthropic`） |
| `ANTHROPIC_MODEL` | `claude-sonnet-4-6` | ✅ | 生成书源所使用的模型名称（如 `deepseek-chat`） |
| `ANTHROPIC_REASONING_EFFORT` | `high` | ✅ | Agent 推理强度，可选 `high`（标准推荐）或 `max`（复杂反爬站） |
| `XBS_AGENT_HEADLESS` | `false` | ✅ | 是否启用浏览器无头模式；默认关闭（显示真实窗口）以提高 Cloudflare 过盾成功率 |
| `XBS_AGENT_BROWSER_CHANNEL` | *(空，自动检测)* | ✅ | 浏览器通道：留空按 Chrome → Playwright Chromium 自动选择，也可指定 `chrome` 或 `chromium` |
| `XBS_AGENT_EXTERNAL_DISCOVERY` | `false` | ✅ | 站内搜索失效时是否允许外部搜索兜底定位测试书页（仅用于详情页取证，绝不写入搜索规则） |
| `AGENT_PORT` | `3001` | 需重启 | 本地 Agent 后端与 API 监听端口（1024–65535） |
| `WEB_PORT` | `5173` | 需重启 | Vite 前端开发服务器端口（1024–65535，不可与 `AGENT_PORT` 相同） |

> [!NOTE]
> **本地安全说明**
> - API Key 仅以 `0600` 文件权限原子写入项目根目录 `.env`（已列入 `.gitignore`），前端仅展示脱敏掩码（如 `sk-ant-••••3f9a`），后端永不向前端回传明文；
> - 后端 API 仅绑定 `127.0.0.1` 回环地址，写操作强制校验本机 Origin；测活代理内置 DNS/私有网段拦截（防 SSRF），屏蔽敏感请求头并限制响应大小与重定向次数。

---

## AI Agent 生成流水线与 Cloudflare 过盾

生成能力由 [Claude Agent SDK](https://docs.anthropic.com/en/docs/claude-code/claude-agent-sdk) 驱动项目内置 Skill 完成，全部基于真实页面证据而非猜测：

1. **持久化浏览器采集**：按 `首页 → 搜索（含对照组校验防假搜索）→ 详情 → 目录 → 正文` 实测抓取快照，并自动识别站内编码（含 GBK 表单）；
2. **离线 XPath 实测与证据链**：批量运行 `inspect` 对每个关键 XPath 实测命中数与样本，列表子字段基于 `contextXpath` 逐项求值；
3. **严格校验与产物输出**：自动校验结构与安全约束、填充修改时间、持久化 `source.json` 并编码 `source.xbs`，异常中断的任务支持断点续跑。

<details>
<summary>查看内置 Skill 目录结构（<code>.claude/skills/xbs-source-generator/</code>）</summary>

```text
.claude/skills/xbs-source-generator/
├── SKILL.md
├── _meta.json
├── references/
│   ├── cloudflare.md
│   ├── example-source.json
│   ├── extraction.md
│   └── xbs-rules.md
├── scripts/
│   ├── cloudflare-browser.mjs
│   ├── collect-site.mjs
│   └── xbs-encode.mjs
└── assets/
    └── cf-turnstile-patcher/
        ├── README.md
        ├── manifest.json
        └── script.js
```

</details>

### Cloudflare 过盾与安全边界

- **按域名隔离持久化 Profile**：不同目标站点的浏览器状态互不污染，获取 `cf_clearance` 后自动刷新并复用同一会话；
- **多形态 Challenge 处理**：自动识别中英文 JS Challenge / Managed Challenge / Turnstile，内置 MV3 扩展（`cf-turnstile-patcher`）修正 CDP 鼠标坐标与 Shadow DOM 复选框几何信息；
- **严格产物边界承诺**：Cookie、Token、浏览器指纹与外部搜索兜底 URL **绝不会**写入生成的书源 JSON；遇到循环 Challenge、图片验证码或站点封禁时保留诊断快照与明确报错，不会将拦截页伪装成书源规则。

---

## 技术栈

Vue 3 · TypeScript · Vite · Pinia · CodeMirror 6 · Express 5 · SSE · `@anthropic-ai/claude-agent-sdk` · Playwright · CDP · XXTEA

## 参考文档

- [香色闺阁书源规则文档](香色闺阁书源规则.md)（基于真实 22 条书源示例与客户端配置整理）
- [UFOAlastor/xiangseguige](https://github.com/UFOAlastor/xiangseguige)

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=urzeye/shuyuan-lab&type=Date)](https://star-history.com/#urzeye/shuyuan-lab&Date)

## License

本项目基于 [MIT License](LICENSE) 开源。
