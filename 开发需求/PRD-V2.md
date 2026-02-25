# PRD-V2：微信公众号 AI 写作系统

## 基于 Antigravity IDE 的全自动内容生产流水线

---

## 1. 项目概述

**目标**：在 Antigravity（Google AI IDE）中构建端到端的微信公众号文章生产系统，支持多种输入源，输出配图完整、格式规范、可直接发布的微信公众号文章。

**核心锁定**：

| 决策项 | 选定方案 | 理由 |
|--------|----------|------|
| 运行时 | **Bun + TypeScript** | Antigravity 原生生态，启动快，类型安全 |
| 生图后端 | **Gemini Web 逆向**（Browser自动化） | 无需 API Key，已有 Cookie 方案可复用 |
| YouTube 提取 | **notebooklm-mcp**（已安装） | notebook_create / notebook_get |
| 微信图片 | **自动上传素材库** | 先上传换 media_id/URL，再替换 HTML |

---

## 2. 系统架构

### 2.1 目录结构

```
项目根/
├── engine/                              # ── 应用层（静态逻辑，只含代码）──
│   ├── vendor/                          # Skills 真实实现（每个独立目录）
│   │   ├── input-processor/             # 多源输入识别与路由
│   │   ├── content-analyzer/            # 内容规整 + 深度解析
│   │   ├── article-writer/              # AI 文章生成
│   │   ├── image-gen/                   # 生图引擎（Gemini Web 逆向）
│   │   ├── wechat-upload/               # 微信素材上传（图片 → media_id）
│   │   ├── markdown-to-html/            # MD → 微信适配 HTML
│   │   └── post-to-wechat/              # 推送草稿箱
│   ├── skills/                          # Adapters 薄包装（可选）
│   ├── agents/                          # Sub-Agents 编排
│   ├── .env                             # 唯一配置真相源（禁止硬编码）
│   └── package.json
│
└── workspace/                           # ── 内容层（动态数据，只含内容）──
    └── YYYYMMDD_中文主题/               # 每篇文章独立目录
        ├── source/                      # 原始输入素材（只读）
        │   └── transcript.md            # YouTube 提取文字稿
        ├── draft.md                     # AI 生成草稿（待 review）
        ├── YYYYMMDD中文主题.md          # review 确认后的正式文章
        ├── YYYYMMDD中文主题.html        # 微信适配 HTML（含微信图片 URL）
        ├── publish.json                 # 发布配置 + 上传记录
        └── imgs/
            ├── cover.png                # 封面图（21:9，本地副本）
            └── 01-xxx.png               # 正文配图（16:9，本地副本）
```

### 2.2 架构原则

| 原则 | 说明 |
|------|------|
| **引擎/内容分离** | `engine/` 只含逻辑，`workspace/` 只含内容，严禁混用 |
| **单一配置源** | 所有密钥和变量统一在 `engine/.env`，禁止任何硬编码 |
| **项目自包含** | 每篇文章独立目录，包含完整生命周期资源，禁止跨目录引用 |
| **人工 Review 节点** | AI 生成 `draft.md` 后必须经用户确认，再进入配图/发布流程 |
| **图片本地备份** | 所有上传微信的图片，本地 `imgs/` 保留原始副本 |

---

## 3. Antigravity Skill 注册协议

每个 skill 目录结构必须满足：

```
engine/vendor/<skill-name>/
├── SKILL.md          # Agent 执行合约（触发词 + 工作流）
└── scripts/
    └── main.ts       # 统一 CLI 入口
```

### SKILL.md 格式规范

```yaml
---
name: skill-name
triggers:
  zh: ["触发词1", "触发词2"]
  en: ["trigger1", "trigger2"]
inputs:
  - name: input
    type: string
    required: true
outputs:
  - name: output_file
    type: file
---

# Skill 名称

## 职责
一句话说明

## 执行步骤
- [ ] 步骤1
- [ ] 步骤2

## CLI 调用
\`\`\`bash
npx -y bun engine/vendor/<skill-name>/scripts/main.ts [options]
\`\`\`

## 错误处理
| 错误 | 解决方案 |
|------|----------|
| xxx  | yyy      |
```

---

## 4. 输入源处理

### 4.1 输入类型矩阵

| 输入类型 | 识别方式 | 处理工具 | Fallback |
|----------|----------|----------|----------|
| YouTube URL | `youtube.com` / `youtu.be` 域名匹配 | notebooklm-mcp | 提示用户手动提供文字稿 |
| 普通网页 URL | `http/https` + 非 YouTube | Playwright 抓取 → MD | 提示用户复制粘贴正文 |
| 关键词/短文本 | 非 URL，长度 < 200字 | Web Search → 抓取3-5篇 → 综合 | 直接基于关键词写作 |
| 本地 .md 文件 | `.md` 扩展名 | 直接读取 | — |
| 本地 .txt 文件 | `.txt` 扩展名 | 直接读取 | — |

### 4.2 YouTube 处理流程

```
输入：YouTube URL
    ↓
notebooklm-mcp.notebook_create(url)  → 获取 notebook_id
    ↓
notebooklm-mcp.notebook_get(notebook_id)  → 提取文字稿
    ↓
保存 → workspace/YYYYMMDD_主题/source/transcript.md
    ↓
[进入 content-analyzer]
```

### 4.3 关键词处理流程

```
输入：关键词/短文本
    ↓
Web Search MCP → 搜索3-5篇高质量相关文章（过滤：优先知乎/公众号/行业媒体）
    ↓
Playwright → 批量抓取正文内容 → 去重 → 质量过滤（正文 > 500字）
    ↓
保存 → workspace/YYYYMMDD_主题/source/references.md
    ↓
[进入 content-analyzer]
```

---

## 5. 内容生成

### 5.1 文章质量标准

| 维度 | 要求 |
|------|------|
| **有料** | 含具体数据、案例、方法论，非泛泛而谈 |
| **有用** | 读者读完有可操作的收获，有明确 takeaway |
| **有启发** | 提供非共识视角或反直觉洞见 |
| **有洞见** | 超越表面现象，触达问题本质或底层逻辑 |

### 5.2 文章结构

```markdown
# 标题（含核心关键词，吸引力强）

> 导读：一句话点明读者能获得什么

## 一、[核心问题/背景]
## 二、[深度分析/洞见]
## 三、[方法论/案例]
## 四、[实践建议]

---
*参考资料：[来源列表]*
```

### 5.3 模型使用

所有 AI 调用均通过 Antigravity 内置模型，通过 `engine/.env` 的 `DEFAULT_MODEL` 控制：

| 模型 | 适用场景 |
|------|----------|
| Claude | 主力：深度写作、内容分析、逻辑推理 |
| Gemini | 辅助：多模态分析、图片提示词生成 |
| GPT | 备选：DEFAULT_MODEL=gpt 时启用 |

### 5.4 人工 Review 节点（必须）

```
article-writer → 输出 draft.md
    ↓
⏸️  暂停，提示用户：
    "草稿已生成：workspace/YYYYMMDD_主题/draft.md
     请 review 后输入 [确认继续] 或 [修改意见]"
    ↓
用户确认 → 将 draft.md 重命名为 YYYYMMDD中文主题.md
用户修改 → AI 按意见修改 → 再次暂停等待确认
    ↓
[进入配图流程]
```

> **设计原则**：AI 生成内容不得绕过人工确认直接发布，降低错误内容发出风险。

---

## 6. 图片生成

### 6.1 规格

| 类型 | 比例 | 生成数量 | 命名 |
|------|------|----------|------|
| 封面图 | 21:9 | 1张（必须） | `cover.png` |
| 正文配图 | 16:9 | 2-4张（按文章长度） | `01-xxx.png` |

### 6.2 生图后端：Gemini Web 逆向

```
使用 Playwright 控制 Chrome（持久化 chrome-profile）
通过 Cookie 认证 Gemini Web 界面
发送生图指令 → 下载生成图片
```

**Cookie 管理**：
- Cookie 存储于 `engine/.env` 的 `GEMINI_COOKIES` 变量（JSON 格式）
- 检测到 Cookie 失效时，暂停并提示用户重新登录刷新

### 6.3 生图流程

```
1. article-writer 完成并 review 确认后触发
2. 分析文章，确定配图位置（每个H2节前一张）
3. 为每张图生成中文语义描述
4. 翻译为英文提示词（格式见 6.4）
5. Playwright → Gemini Web → 下载图片 → 保存至 imgs/
6. 将图片路径（本地相对路径）插入 Markdown 对应位置
```

### 6.4 提示词格式

```
[主体描述], [风格修饰], [光线], [构图], photorealistic/illustration,
high quality, 8K, no text, no watermark

封面示例：
"A futuristic AI workspace with multiple holographic screens,
 minimalist tech style, soft blue ambient lighting,
 wide panoramic composition, photorealistic, high quality, 8K,
 no text, no watermark"
```

---

## 7. 微信发布流程（关键补充）

### 7.1 完整发布子流程

```
YYYYMMDD中文主题.md（已 review）
    ↓
[markdown-to-html]
生成含本地图片路径的 HTML
    ↓
[wechat-upload] ← 关键步骤，V1 缺失
遍历 HTML 中所有 <img src="imgs/xxx.png">
    ↓ 对每张图：
    调用微信 API：POST /cgi-bin/media/uploadimg
    获取返回的微信图片 URL
    替换 HTML 中的本地路径 → 微信 URL
记录上传结果至 publish.json
    ↓
[post-to-wechat]
调用微信 API：POST /cgi-bin/draft/add
提交最终 HTML（所有图片已为微信 URL）
    ↓
微信草稿箱 ✅
```

> **为何必须这步**：微信公众号 HTML 不支持外部图片链接，
> 必须先将图片上传至微信素材库，使用微信返回的 `url` 字段替换后发布。

### 7.2 access_token 管理

```
每次发布前：
    GET /cgi-bin/token?grant_type=client_credential&appid=&secret=
    → 获取 access_token（有效期 7200s）
    → 缓存至内存，本次 pipeline 复用
    → 过期自动刷新
```

### 7.3 本地开发网络说明

微信公众号 API 调用无 IP 白名单限制（仅服务号部分接口需要），本地开发机可直接调用。
若遇到调用被拒，检查：AppID/Secret 是否正确，账号类型是否为订阅号/服务号。

---

## 8. 文件命名规范

| 对象 | 格式 | 示例 |
|------|------|------|
| 工作目录 | `YYYYMMDD_中文主题`（下划线） | `20260223_多智能体协作` |
| 输出文件夹 | `YYYYMMDD中文主题`（无分隔） | `20260223多智能体协作` |
| 草稿 | `draft.md` | — |
| 正式 Markdown | `YYYYMMDD中文主题.md` | `20260223多智能体协作.md` |
| HTML | `YYYYMMDD中文主题.html` | `20260223多智能体协作.html` |
| 发布配置 | `publish.json` | — |
| 封面图 | `cover.png` | — |
| 正文图 | `序号-kebab-desc.png` | `01-agent-workflow.png` |
| 同日多篇 | 追加两位序号 | `20260223多智能体协作01` |

---

## 9. 环境变量（engine/.env）

```env
# ── 模型 ──
DEFAULT_MODEL=claude              # claude | gemini | gpt

# ── 微信公众号 ──
WECHAT_APP_ID=wx...
WECHAT_APP_SECRET=...

# ── Gemini Web 逆向生图 ──
GEMINI_COOKIES={"cookie1":"value1",...}   # JSON 格式，从浏览器导出

# ── 搜索（关键词输入时用） ──
TAVILY_API_KEY=tvly-...

# ── 全局文章偏好 ──
ARTICLE_STYLE=default             # default | grace | simple
COVER_RATIO=21:9
CONTENT_IMG_RATIO=16:9
IMG_PER_ARTICLE=3                 # 正文配图数量
```

---

## 10. 完整 Pipeline

```
[用户输入]
    │
    ├─ YouTube URL  → notebooklm-mcp → transcript.md
    ├─ 网页 URL     → Playwright 抓取 → content.md
    ├─ 关键词       → Web Search → 批量抓取 → references.md
    └─ 本地文件     → 直接读取
    │
    ↓
[content-analyzer]
内容规整 + 深度解析 + 洞见提炼
    ↓
[article-writer]
生成 draft.md
    ↓
⏸️ 人工 Review（必须确认）
    ↓ 确认
重命名为 YYYYMMDD中文主题.md
    ↓
[image-gen]（Gemini Web 逆向）
生成封面（21:9）+ 正文图（16:9）→ 保存 imgs/
插入 Markdown 本地路径
    ↓
[markdown-to-html]
生成含本地路径的 HTML
    ↓
[wechat-upload]   ← V1 缺失的关键步骤
上传所有图片至微信素材库
替换 HTML 中本地路径 → 微信 URL
    ↓
[post-to-wechat]
推送至微信草稿箱
    ↓
✅ 完成
```

---

## 11. Skills 清单

| Skill | 职责 | 技术实现 | 依赖 |
|-------|------|----------|------|
| `input-processor` | 识别输入类型，路由到对应处理器 | Bun TS | — |
| `content-analyzer` | 内容规整、深度解析、洞见提炼 | Bun TS + AI | DEFAULT_MODEL |
| `article-writer` | 生成高质量公众号文章 draft | Bun TS + AI | DEFAULT_MODEL |
| `image-gen` | Gemini Web 逆向生图 | Playwright + Bun TS | GEMINI_COOKIES |
| `wechat-upload` | 上传图片至微信素材库，返回 URL | Bun TS | WECHAT_APP_ID/SECRET |
| `markdown-to-html` | MD → 微信适配内联样式 HTML | Bun TS | ARTICLE_STYLE |
| `post-to-wechat` | 提交草稿至微信草稿箱 | Bun TS | WECHAT_APP_ID/SECRET |

---

## 12. 错误处理

| 场景 | 处理策略 |
|------|----------|
| notebooklm-mcp 超时 | 等待重试 × 2 → 提示用户手动提供文字稿 |
| 网页抓取失败 | Playwright JS 渲染重试 → 提示用户粘贴正文 |
| Gemini Cookie 失效 | 暂停 → 提示用户重新登录刷新 Cookie |
| 图片生成失败 | 简化提示词重试 × 2 → 跳过该图，继续流程，末尾汇报 |
| 微信图片上传失败 | 重试 × 3 → 失败则记录至 publish.json，提示手动上传 |
| access_token 过期 | 自动刷新，透明重试 |
| 微信推草稿失败 | 输出完整错误码和说明，不静默失败 |

---

## 13. 测试策略

每个 skill 必须可独立验证，不依赖完整 pipeline：

```bash
# 独立测试每个 skill
bun engine/vendor/input-processor/scripts/main.ts --input "关键词测试"
bun engine/vendor/article-writer/scripts/main.ts --source workspace/test/source/
bun engine/vendor/image-gen/scripts/main.ts --prompt "test prompt" --ratio 16:9
bun engine/vendor/wechat-upload/scripts/main.ts --img workspace/test/imgs/cover.png
bun engine/vendor/markdown-to-html/scripts/main.ts --md workspace/test/draft.md
bun engine/vendor/post-to-wechat/scripts/main.ts --html workspace/test/article.html --dry-run
```

`--dry-run` 模式：执行所有逻辑但不实际发布，用于验证发布链路。

---

## 14. 开发里程碑

| 阶段 | 交付物 | 验收标准 |
|------|--------|----------|
| **P0-A** | `input-processor` + `content-analyzer` + `article-writer` | 输入任意源 → 生成 draft.md |
| **P0-B** | `markdown-to-html` + `post-to-wechat`（--dry-run） | HTML 格式正确，草稿结构合法 |
| **P0-C** | `wechat-upload` + 正式发布 | 图片上传成功，草稿进草稿箱 |
| **P1-A** | `image-gen`（Gemini Web 逆向） | 生成封面 + 正文图，保存本地 |
| **P1-B** | 图片插入 Markdown + 上传替换路径 | 发布后图片正常显示 |
| **P2** | YouTube 专项解析优化 + 关键词搜索质量提升 | — |

---

## 15. 参考资源

- Baoyu Skills：https://github.com/JimLiu/baoyu-skills
- Antigravity Awesome Skills：https://github.com/sickn33/antigravity-awesome-skills
- Antigravity Skills 文档：https://antigravity.google/docs/skills
- Antigravity MCP 文档：https://antigravity.google/docs/mcp
- 微信草稿接口文档：https://developers.weixin.qq.com/doc/offiaccount/Draft_Box/Add_draft.html
- 微信素材上传接口：https://developers.weixin.qq.com/doc/offiaccount/Asset_Management/New_temporary_materials.html
