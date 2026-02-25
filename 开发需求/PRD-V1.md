# PRD-V1：微信公众号 AI 写作系统

## 基于 Antigravity IDE 的全自动内容生产流水线

---

## 1. 项目概述

**目标**：在 Antigravity（Google AI IDE）中构建一套端到端的微信公众号文章生产系统，支持多种输入源，输出配图完整、格式规范、可直接发布的微信公众号文章。

**核心能力**：

- 多源输入 → 深度解析 → AI 写作 → 自动配图 → 发布上链
- 引擎与内容严格隔离，变量统一管理
- 充分利用 Antigravity 原生模型（Gemini / Claude / GPT 用户可选）

---

## 2. 系统架构

### 2.1 目录结构

```
项目根/
├── engine/                          # ── 应用层（静态逻辑）──
│   ├── vendor/                      # Skills 真实实现
│   │   ├── input-processor/         # 多源输入处理器
│   │   ├── content-analyzer/        # 内容深度解析
│   │   ├── article-writer/          # AI 文章生成
│   │   ├── image-gen/               # 图片生成引擎
│   │   ├── markdown-to-html/        # MD → 微信适配 HTML
│   │   └── post-to-wechat/          # 微信公众号发布
│   ├── skills/                      # Adapters 薄包装层
│   ├── agents/                      # Sub-Agents 编排层
│   ├── .env                         # 唯一配置真相源
│   └── package.json
│
└── workspace/                       # ── 内容层（动态数据）──
    └── YYYYMMDD_中文主题/            # 每篇文章独立目录
        ├── source/                  # 原始输入素材
        ├── YYYYMMDD中文主题.md       # 生成文章（主文件）
        ├── YYYYMMDD中文主题.html     # 微信适配 HTML
        ├── publish.json             # 发布配置
        └── imgs/
            ├── cover.png            # 封面图（21:9）
            └── *.png                # 正文配图（16:9）
```

### 2.2 架构原则

| 原则                    | 说明                                                          |
| ----------------------- | ------------------------------------------------------------- |
| **引擎/内容分离** | `engine/` 只含逻辑，`workspace/` 只含内容，严禁混用       |
| **单一配置源**    | 所有 API Key 和环境变量统一在 `engine/.env`，禁止硬编码     |
| **项目自包含**    | 每篇文章在独立目录，完整包含 md / html / imgs，禁止跨目录引用 |
| **文档即合约**    | 每个 skill 的 `SKILL.md` 是 Agent 的可执行规范              |

---

## 3. 输入源处理规则

### 3.1 输入类型矩阵

| 输入类型                     | 处理方式                                     | 工具/MCP                                             |
| ---------------------------- | -------------------------------------------- | ---------------------------------------------------- |
| **YouTube 视频链接**   | 调用 notebooklm-mcp 提取文字，保存后深度解析 | `notebooklm-mcp`（notebook_create / notebook_get） |
| **普通网页 URL**       | 抓取页面内容 → 转 Markdown                  | `url-to-markdown` skill                            |
| **关键词 / 短文本**    | 网络搜索高质量文章 → 综合分析               | Web Search MCP + AI 综合                             |
| **本地 MD / TXT 文件** | 直接读取解析                                 | 原生文件读取                                         |
| **X / Twitter 链接**   | 逆向 API 提取内容                            | `x-to-markdown` skill（可选）                      |

### 3.2 YouTube 视频处理流程（详细）

```
YouTube URL
    ↓
notebooklm-mcp.notebook_create(url)
    ↓
notebooklm-mcp.notebook_get(notebook_id) → 提取文字稿
    ↓
保存至 workspace/YYYYMMDD_主题/source/transcript.md
    ↓
content-analyzer（内容规整 + 深度解析）
    ↓
article-writer（生成公众号文章）
```

### 3.3 关键词处理流程

```
关键词/短文本
    ↓
Web Search MCP → 搜索3-5篇高质量相关文章
    ↓
url-to-markdown → 批量抓取内容
    ↓
content-analyzer → 综合分析，提炼观点
    ↓
article-writer → 生成有洞见的公众号文章
```

---

## 4. 内容生成规范

### 4.1 文章质量标准

生成的文章必须满足：

- **有料**：包含具体数据、案例、方法论
- **有用**：读者读完有可操作的收获
- **有启发**：提供非共识视角或深层洞见
- **有洞见**：超越表面，触达问题本质

### 4.2 文章结构模板

```markdown
# 标题（吸引力强，含核心关键词）

> 导读：一句话点明文章价值

## 一、[核心问题/背景]
## 二、[深度分析/洞见]
## 三、[方法论/案例]
## 四、[实践建议]

---
*参考资料：[来源]*
```

### 4.3 模型选择策略

| 模型   | 适用场景                           |
| ------ | ---------------------------------- |
| Gemini | 图片生成提示词、多模态分析         |
| Claude | 深度写作、逻辑推理、内容分析       |
| GPT    | 备选，用户可在 `.env` 中配置偏好 |

优先使用 Antigravity 系统内置模型，模型选择通过 `engine/.env` 的 `DEFAULT_MODEL` 变量控制。

---

## 5. 图片生成规范

### 5.1 图片类型与规格

| 图片类型 | 比例 | 用途     | 命名                           |
| -------- | ---- | -------- | ------------------------------ |
| 封面图   | 21:9 | 文章头图 | `cover.png`                  |
| 正文配图 | 16:9 | 段落插图 | `01-xxx.png`、`02-xxx.png` |

### 5.2 配图生成流程

```
1. article-writer 输出 Markdown 文章
2. 分析文章结构，确定配图位置和数量
3. 为每张图生成中文描述 → 翻译为英文提示词
4. 调用 Gemini Web API（image-gen skill）批量生图
5. compress-image 压缩优化
6. 自动插入 Markdown 对应位置（相对路径）
7. 复制至 workspace/YYYYMMDD主题/imgs/
```

### 5.3 提示词生成规范

```
提示词结构：
[主体描述], [风格], [光线], [构图], [画质关键词]

示例：
"A minimalist workspace with open laptop showing code,
 clean modern style, soft natural lighting,
 centered composition, high quality, 8K"
```

---

## 6. 发布流程

### 6.1 MD → HTML 转换

- 使用 `markdown-to-html` skill
- 适配微信公众号样式（内联 CSS）
- 支持多主题：默认 / 优雅 / 简洁

### 6.2 微信发布

```
YYYYMMDD主题.html
    ↓
post-to-wechat skill
    ├── 方式A：微信公众号 API（推荐，需 AppID + AppSecret）
    └── 方式B：浏览器自动化（Playwright，备选）
    ↓
推送至微信草稿箱
```

---

## 7. 文件命名规范

| 对象       | 格式                                | 示例                          |
| ---------- | ----------------------------------- | ----------------------------- |
| 工作目录   | `YYYYMMDD_中文主题`（下划线分隔） | `20260223_多智能体协作`     |
| 输出文件夹 | `YYYYMMDD中文主题`（无分隔符）    | `20260223多智能体协作`      |
| Markdown   | `YYYYMMDD中文主题.md`             | `20260223多智能体协作.md`   |
| HTML       | `YYYYMMDD中文主题.html`           | `20260223多智能体协作.html` |
| 封面图     | `cover.png`                       | —                            |
| 正文图     | `序号-描述.png`（kebab-case）     | `01-agent-workflow.png`     |
| 同日多篇   | 追加两位序号                        | `20260223多智能体协作01`    |

---

## 8. 环境变量配置（engine/.env）

```env
# ── 模型配置 ──
DEFAULT_MODEL=claude          # claude | gemini | gpt
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
GEMINI_API_KEY=AIza...

# ── 微信公众号 ──
WECHAT_APP_ID=wx...
WECHAT_APP_SECRET=...

# ── 图片生成 ──
IMAGE_GEN_BACKEND=gemini-web  # gemini-web | openai | dashscope
DASHSCOPE_API_KEY=sk-...

# ── NotebookLM MCP ──
NOTEBOOKLM_COOKIE=...         # YouTube 视频提取所需

# ── 搜索 ──
TAVILY_API_KEY=tvly-...       # 关键词搜索

# ── 全局偏好 ──
ARTICLE_STYLE=default         # default | grace | simple
COVER_RATIO=21:9
CONTENT_IMG_RATIO=16:9
```

---

## 9. Pipeline 总览

```
[输入源]
    │
    ├── YouTube URL → notebooklm-mcp → transcript.md
    ├── 网页 URL    → url-to-markdown → content.md
    ├── 关键词      → web-search → urls → url-to-markdown → content.md
    └── 本地文件    → 直接读取 → content.md
    │
    ↓
[content-analyzer] ← 内容规整 + 深度解析 + 洞见提炼
    ↓
[article-writer] ← AI 生成有料/有用/有启发/有洞见的公众号文章
    ↓
[配图流程]
    ├── 分析配图需求
    ├── 生成提示词
    ├── image-gen（封面 21:9 + 正文 16:9）
    ├── compress-image
    └── 插入 Markdown
    ↓
[markdown-to-html] ← 微信适配样式
    ↓
[post-to-wechat] ← API 或浏览器发布
    ↓
[微信草稿箱] ✅
```

---

## 10. Skills 清单

| Skill                | 职责                         | 依赖                            |
| -------------------- | ---------------------------- | ------------------------------- |
| `input-processor`  | 统一输入源识别与路由         | notebooklm-mcp、url-to-markdown |
| `content-analyzer` | 内容规整、深度解析、洞见提炼 | DEFAULT_MODEL                   |
| `article-writer`   | AI 生成高质量公众号文章      | DEFAULT_MODEL                   |
| `image-gen`        | 封面 + 正文图片生成          | GEMINI / OPENAI / DASHSCOPE     |
| `compress-image`   | 图片压缩优化                 | —                              |
| `markdown-to-html` | MD → 微信适配 HTML          | 主题配置                        |
| `post-to-wechat`   | 微信公众号发布               | WECHAT_APP_ID/SECRET            |

---

## 11. 错误处理

| 场景              | 处理策略                                      |
| ----------------- | --------------------------------------------- |
| YouTube 提取失败  | 提示用户手动提供文字稿，或尝试字幕抓取        |
| 网页无法抓取      | 切换备用抓取方式（Playwright 渲染后提取）     |
| 图片生成失败      | 重试3次 → 提示词简化重试 → 跳过配图继续流程 |
| 微信 API 认证失败 | 自动刷新 access_token → 失败则切换浏览器发布 |
| 模型调用超时      | 自动降级至备用模型                            |

---

## 12. 开发里程碑

| 阶段 | 交付物                                                          | 优先级       |
| ---- | --------------------------------------------------------------- | ------------ |
| P0   | `input-processor` + `article-writer` + `markdown-to-html` | 核心写作链路 |
| P0   | `post-to-wechat`（API 方式）                                  | 发布能力     |
| P1   | `image-gen`（封面 + 正文图）                                  | 视觉增强     |
| P1   | `content-analyzer`（深度解析）                                | 质量提升     |
| P2   | YouTube / X 专项解析                                            | 多源扩展     |
| P2   | 浏览器发布备选方案                                              | 容灾         |

---

## 13. 参考资源

- Baoyu Skills：https://github.com/JimLiu/baoyu-skills
- Antigravity Awesome Skills：https://github.com/sickn33/antigravity-awesome-skills
- Antigravity Skills 文档：https://antigravity.google/docs/skills
- Antigravity MCP 文档：https://antigravity.google/docs/mcp
