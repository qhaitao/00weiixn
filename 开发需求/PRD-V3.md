# PRD-V3：微信公众号 AI 写作系统

## 基于 Antigravity IDE 的全自动内容生产流水线

---

## 1. 项目概述

**目标**：在 Antigravity（Google AI IDE）中构建端到端的微信公众号文章生产系统，支持多种输入源，输出配图完整、格式规范、可直接发布的微信公众号文章。

**核心锁定**：

| 决策项 | 选定方案 | 理由 |
|--------|----------|------|
| 运行时 | **Bun + TypeScript** | Antigravity 原生生态，启动快，类型安全 |
| 生图后端 | **Gemini Web 逆向**（Playwright 浏览器自动化） | 无需 API Key，Cookie 方案 |
| YouTube 提取 | **notebooklm-mcp**（已安装，⚠️ 需实施前验证接口） | notebook_create / notebook_get |
| 微信正文图 | **uploadimg 接口** → 返回 `url` | 替换 HTML 中 `<img src>` |
| 微信封面图 | **add_material 接口** → 返回 `media_id` | 写入 draft/add 的 thumb_media_id |

---

## 2. 系统架构

### 2.1 目录结构

```
项目根/
├── engine/                              # ── 应用层（静态逻辑，只含代码）──
│   ├── vendor/                          # Skills 真实实现（每个独立目录）
│   │   ├── input-processor/             # 多源输入识别与路由
│   │   ├── content-analyzer/            # 内容规整 + 深度解析（输出结构化 JSON）
│   │   ├── article-writer/              # AI 文章生成（消费 analysis.json）
│   │   ├── image-gen/                   # 生图引擎（Gemini Web 逆向）
│   │   ├── wechat-upload-content/       # 正文图上传 → 返回 url
│   │   ├── wechat-upload-cover/         # 封面图上传 → 返回 media_id
│   │   ├── markdown-to-html/            # MD → 微信适配内联样式 HTML
│   │   └── post-to-wechat/              # 组装 publish.json → 推送草稿箱
│   ├── skills/                          # Adapters 薄包装（可选）
│   ├── agents/                          # Sub-Agents 编排
│   ├── .env                             # 唯一配置真相源（禁止硬编码）
│   ├── .env.example                     # 模板，提交到 git
│   ├── .gitignore                       # 必须包含 .env、chrome-profile/
│   └── package.json
│
└── workspace/                           # ── 内容层（动态数据，只含内容）──
    └── YYYYMMDD中文主题/                # 每篇文章独立目录（命名见第 8 节）
        ├── source/                      # 原始输入素材（只读，禁止修改）
        │   ├── transcript.md            # YouTube 提取文字稿
        │   └── references.md           # 关键词搜索聚合内容
        ├── analysis.json                # content-analyzer 输出（结构化）
        ├── draft.md                     # article-writer 初稿（待 Review①）
        ├── article.md                   # Review① 确认后的正式文章
        ├── article.html                 # 含本地图片路径的 HTML（中间产物）
        ├── article-wechat.html          # 替换微信 URL 后的最终 HTML
        ├── publish.json                 # 发布配置（见第 7.3 节）
        └── imgs/
            ├── cover.png               # 封面图本地副本（21:9）
            └── 01-xxx.png              # 正文配图本地副本（16:9）
```

### 2.2 架构原则

| 原则 | 说明 |
|------|------|
| **引擎/内容分离** | `engine/` 只含逻辑，`workspace/` 只含内容，严禁混用 |
| **单一配置源** | 所有密钥和变量统一在 `engine/.env`，禁止任何硬编码 |
| **项目自包含** | 每篇文章独立目录，完整包含全生命周期资源，禁止跨目录引用 |
| **两次人工 Review** | ① 草稿确认后进入配图；② 配图确认后进入发布 |
| **图片本地备份** | 所有上传微信的图片，本地 `imgs/` 保留原始副本 |
| **接口分离** | 封面图 / 正文图走不同微信接口，返回值类型不同，严禁混用 |

---

## 3. Antigravity Skill 注册协议

### 3.1 每个 skill 目录结构

```
engine/vendor/<skill-name>/
├── SKILL.md          # Agent 执行合约（触发词 + 工作流 + 错误处理）
└── scripts/
    └── main.ts       # 统一 CLI 入口
```

### 3.2 SKILL.md 格式规范

```yaml
---
name: skill-name
triggers:
  zh: ["触发词1", "触发词2"]
  en: ["trigger1", "trigger2"]
inputs:
  - name: source_dir
    type: string
    description: workspace 文章目录路径
    required: true
outputs:
  - name: output_file
    type: file
    description: 输出文件路径
---

# Skill 名称

## 职责
一句话说明（输入什么 → 输出什么）

## 前置条件
- [ ] 依赖的上游文件存在
- [ ] 必要的环境变量已配置

## 执行步骤
- [ ] 步骤1
- [ ] 步骤2

## CLI 调用
```bash
bun engine/vendor/<skill-name>/scripts/main.ts --dir workspace/YYYYMMDD主题
```

## 错误处理
| 错误场景 | 处理策略 |
|----------|----------|
| 输入文件不存在 | 报错退出，提示路径 |
| API 调用失败 | 重试 × N → 降级/报错 |
```

### 3.3 Skill CLI 统一规范

所有 skill 的 `main.ts` 必须支持以下参数：

```
--dir <path>      文章工作目录（必须）
--dry-run         执行逻辑但不产生副作用（发布/上传）
--verbose         输出详细日志
```

---

## 4. 输入源处理

### 4.1 输入类型矩阵

| 输入类型 | 识别方式 | 处理工具 | Fallback |
|----------|----------|----------|----------|
| YouTube URL | `youtube.com` / `youtu.be` 域名匹配 | notebooklm-mcp | 提示用户手动提供文字稿 |
| 普通网页 URL | `http/https` 且非 YouTube | Playwright 抓取正文 → MD | 提示用户粘贴正文 |
| 关键词/短文本 | 非 URL，长度 < 200 字 | Tavily Search → 批量抓取 → 聚合 | 直接基于关键词写作 |
| 本地 .md / .txt | 文件路径，扩展名匹配 | 直接读取 | — |

### 4.2 Pipeline 起点：确定主题名与创建目录

**所有输入类型均先执行此步骤**：

```
用户提供输入内容
    ↓
AI 从输入内容中提取 2-6 个汉字作为中文主题
（若无法提取，提示用户手动输入）
    ↓
⏸️ 展示主题名，用户确认或修改
    ↓
创建 workspace/YYYYMMDD中文主题/ 目录
创建 workspace/YYYYMMDD中文主题/source/ 目录
    ↓
[进入各输入类型的处理流程]
```

### 4.3 YouTube 处理流程

⚠️ **实施前必须验证**：notebooklm-mcp 是否真实支持 `notebook_create` 和 `notebook_get` 接口，以及是否能提取 YouTube 文字稿。验证失败则启用 Fallback。

```
YouTube URL
    ↓
notebooklm-mcp.notebook_create(url) → notebook_id
    ↓
notebooklm-mcp.notebook_get(notebook_id) → 文字稿文本
    ↓
⚠️ 长文字稿处理（> 8000 字）：
    按章节/时间戳分段 → 每段独立摘要 → 合并摘要
    ↓
保存 → source/transcript.md
```

### 4.4 关键词处理流程

```
关键词/短文本
    ↓
Tavily Search → 搜索 5-8 篇文章
过滤规则：优先知乎/公众号/行业媒体，正文 > 500 字
    ↓
Playwright → 批量抓取正文（与生图共用 Chrome，不同 context）
去重（URL 去重 + 内容相似度 > 0.8 去重）
    ↓
保存 → source/references.md（含来源 URL）
```

### 4.5 Chrome 实例共用策略

Playwright 在本项目中用于两处：网页抓取 + Gemini Web 生图。

| 用途 | Chrome Profile | 说明 |
|------|---------------|------|
| 网页抓取 | 临时 context（无状态） | 每次任务新建，用完销毁 |
| Gemini Web 生图 | 持久化 `engine/.gemini-profile/` | 保存登录状态，Cookie 持久化 |

两者共用同一个 Playwright 浏览器进程，但使用不同 context，互不干扰。

---

## 5. 内容生成

### 5.1 content-analyzer 输出契约

`content-analyzer` 的唯一输出是 `analysis.json`，供 `article-writer` 消费：

```json
{
  "topic": "中文主题名",
  "source_type": "youtube | url | keyword | file",
  "source_url": "原始来源（可选）",
  "key_points": [
    "核心观点1（一句话）",
    "核心观点2（一句话）"
  ],
  "insights": [
    "深层洞见1（非共识视角）",
    "深层洞见2"
  ],
  "data_facts": [
    "具体数据/案例1",
    "具体数据/案例2"
  ],
  "suggested_structure": {
    "title": "建议标题",
    "sections": ["节1主题", "节2主题", "节3主题", "节4主题"]
  },
  "word_count_target": 2000,
  "references": ["来源URL1", "来源URL2"]
}
```

### 5.2 article-writer 输入/输出

- **输入**：`analysis.json`
- **输出**：`draft.md`（含完整文章结构，本地图片占位符 `![待配图](imgs/placeholder.png)`）
- **字数约束**：微信公众号正文上限 20000 字，目标 1500-3000 字

### 5.3 文章质量标准

| 维度 | 要求 |
|------|------|
| **有料** | 含具体数据、案例、方法论，非泛泛而谈 |
| **有用** | 读者读完有可操作的收获，有明确 takeaway |
| **有启发** | 提供非共识视角或反直觉洞见 |
| **有洞见** | 超越表面现象，触达问题本质或底层逻辑 |

### 5.4 文章结构模板

```markdown
# 标题（含核心关键词，吸引力强）

> 导读：一句话点明读者能获得什么

## 一、[核心问题/背景]

![待配图](imgs/placeholder.png)

## 二、[深度分析/洞见]

## 三、[方法论/案例]

![待配图](imgs/placeholder.png)

## 四、[实践建议]

---
*参考资料：[来源列表]*
```

### 5.5 模型选择

所有 AI 调用通过 Antigravity 内置模型，由 `DEFAULT_MODEL` 控制：

| 模型 | 适用场景 |
|------|----------|
| Claude | 主力：深度写作、内容分析、逻辑推理 |
| Gemini | 辅助：图片提示词生成、多模态分析 |
| GPT | 备选（DEFAULT_MODEL=gpt 时启用） |

### 5.6 Review① — 草稿确认（必须）

```
article-writer → 输出 draft.md
    ↓
⏸️ 暂停，展示草稿路径：
    "草稿已生成：workspace/YYYYMMDD主题/draft.md
     请 review 后输入：
     [y] 确认继续配图
     [修改意见文字] AI 按意见修改后再次等待确认"
    ↓
用户输入 y → draft.md 复制为 article.md → 进入配图
用户输入修改意见 → AI 修改 → 再次暂停
```

---

## 6. 图片生成

### 6.1 规格

| 类型 | 比例 | 数量 | 命名 | 微信接口 |
|------|------|------|------|----------|
| 封面图 | 21:9 | 1张（必须） | `cover.png` | `add_material` → `media_id` |
| 正文配图 | 16:9 | 2-4张 | `01-xxx.png` | `uploadimg` → `url` |

### 6.2 生图后端：Gemini Web 逆向

```
Playwright 启动持久化 Chrome（engine/.gemini-profile/）
    ↓
加载 Gemini Web（gemini.google.com）
验证 Cookie 有效性
    ↓
发送生图指令（英文提示词）
等待图片生成完成
    ↓
下载图片 → 保存至 imgs/
```

**Cookie 失效处理**：检测到未登录状态 → 暂停 → 提示用户手动登录 → 等待用户确认后继续。

### 6.3 生图流程

```
article.md（已 Review①）
    ↓
分析 Markdown，定位 [待配图] 占位符位置
    ↓
对每个占位符，基于上下文生成中文语义描述
    ↓
将中文描述翻译为英文提示词（格式见 6.4）
    ↓
Playwright → Gemini Web：
    先生成封面图（21:9，cover.png）
    再依次生成正文图（16:9，01-xxx.png...）
    ↓
compress-image（WebP 优化，降低上传耗时）
    ↓
将 article.md 中占位符替换为真实本地路径
```

### 6.4 提示词格式

```
[主体描述], [风格修饰], [光线/色调], [构图],
photorealistic, high quality, 8K, no text, no watermark, no logo

封面示例（21:9）：
"A futuristic AI workspace with multiple holographic screens,
 minimalist tech style, soft blue ambient lighting,
 ultra-wide panoramic composition, photorealistic,
 high quality, 8K, no text, no watermark"

正文示例（16:9）：
"Abstract visualization of data flow between AI agents,
 dark background with neon connections, top-down view,
 photorealistic, high quality, 8K, no text, no watermark"
```

### 6.5 Review② — 配图确认（必须）

```
所有图片生成完毕，插入 article.md
    ↓
⏸️ 暂停，提示用户：
    "配图已生成，请查看：workspace/YYYYMMDD主题/imgs/
     article.md 已插入图片路径。
     输入：
     [y] 确认，进入发布流程
     [重新生成第N张] 指定重新生成某张图
     [跳过图片] 不含图片直接发布"
    ↓
用户确认 → 进入发布流程
```

---

## 7. 微信发布流程

### 7.1 两类图片接口对比（关键区分）

| 图片类型 | 接口 | 请求方式 | 返回关键字段 | 用途 |
|----------|------|----------|------------|------|
| 正文图 | `/cgi-bin/media/uploadimg` | POST multipart | `url` | 替换 HTML 中 `<img src>` |
| 封面图 | `/cgi-bin/material/add_material?type=image` | POST multipart | `media_id` | draft/add 的 `thumb_media_id` |

### 7.2 完整发布子流程

```
article.md（含本地图片路径，已 Review②）
    ↓
[markdown-to-html]
生成 article.html（内联 CSS，含本地 src 路径）
    ↓
[wechat-upload-cover]
上传 imgs/cover.png
→ POST /cgi-bin/material/add_material?type=image
→ 获取 media_id → 写入 publish.json
    ↓
[wechat-upload-content]
遍历 article.html 中所有 <img src="imgs/xxx.png">
→ 每张图 POST /cgi-bin/media/uploadimg
→ 获取 url → 替换 HTML 中对应 src
→ 记录映射关系至 publish.json
生成 article-wechat.html（所有 src 已为微信 URL）
    ↓
[post-to-wechat]
读取 publish.json（title/author/digest/thumb_media_id）
→ POST /cgi-bin/draft/add（请求体见 7.3）
→ 推送成功 → 记录 draft_media_id 至 publish.json
    ↓
微信草稿箱 ✅
```

### 7.3 publish.json 数据结构

```json
{
  "meta": {
    "title": "文章标题",
    "author": "作者名",
    "digest": "摘要（自动截取正文前 54 字）",
    "created_at": "2026-02-23T10:00:00Z"
  },
  "cover": {
    "local_path": "imgs/cover.png",
    "media_id": "微信返回的 media_id",
    "uploaded_at": "2026-02-23T10:05:00Z"
  },
  "content_images": [
    {
      "local_path": "imgs/01-xxx.png",
      "wechat_url": "https://mmbiz.qpic.cn/...",
      "uploaded_at": "2026-02-23T10:06:00Z"
    }
  ],
  "publish": {
    "draft_media_id": "微信返回的草稿 media_id",
    "published_at": "2026-02-23T10:10:00Z",
    "status": "draft | published"
  }
}
```

### 7.4 draft/add 请求体

```json
{
  "articles": [{
    "title": "{{publish.meta.title}}",
    "author": "{{publish.meta.author}}",
    "digest": "{{publish.meta.digest}}",
    "content": "{{article-wechat.html 全文}}",
    "thumb_media_id": "{{publish.cover.media_id}}",
    "need_open_comment": 0,
    "only_fans_can_comment": 0
  }]
}
```

### 7.5 access_token 管理

```
发布流程启动时：
→ GET /cgi-bin/token?grant_type=client_credential&appid=&secret=
→ 获取 access_token（有效期 7200s）
→ 缓存至内存，本次 pipeline 所有接口调用复用
→ 过期则自动刷新（所有接口统一经 token 管理模块，不分散处理）
```

### 7.6 微信内容限制

| 限制项 | 限制值 | 处理策略 |
|--------|--------|----------|
| 正文字符数 | 上限 20000 字 | article-writer 控制在 3000 字内，超限时警告 |
| 正文图片数 | 上限 100 张 | 本项目控制在 2-4 张，无需额外处理 |
| 封面图大小 | 上限 1MB | compress-image 压缩后上传 |
| digest 长度 | 上限 54 字 | 自动截取，超出截断 |

---

## 8. 文件命名规范

| 对象 | 格式 | 示例 |
|------|------|------|
| 工作目录 | `YYYYMMDD中文主题`（日期+主题，无分隔符） | `20260223多智能体协作` |
| 草稿 | `draft.md` | — |
| 正式 Markdown | `article.md` | — |
| 中间 HTML | `article.html` | — |
| 发布 HTML | `article-wechat.html` | — |
| 发布配置 | `publish.json` | — |
| 封面图 | `cover.png` | — |
| 正文图 | `序号-kebab-desc.png` | `01-agent-workflow.png` |
| 同日多篇 | 工作目录追加两位序号 | `20260223多智能体协作02` |

> **说明**：V2 工作目录用了下划线（`YYYYMMDD_中文主题`），V3 统一去掉下划线，与微信文件夹命名规范一致。

---

## 9. 环境变量（engine/.env）

```env
# ── 模型 ──
DEFAULT_MODEL=claude              # claude | gemini | gpt

# ── 微信公众号 ──
WECHAT_APP_ID=wx...
WECHAT_APP_SECRET=...
WECHAT_AUTHOR=作者名              # 写入 publish.json meta.author

# ── Gemini Web 逆向（生图） ──
# Cookie 通过持久化 chrome-profile 自动维护，无需手动填写
GEMINI_PROFILE_PATH=engine/.gemini-profile

# ── 搜索（关键词输入时用） ──
TAVILY_API_KEY=tvly-...

# ── 全局文章偏好 ──
ARTICLE_STYLE=default             # default | grace | simple
IMG_PER_ARTICLE=3                 # 正文配图数量（2-4）
ARTICLE_WORD_TARGET=2000          # 目标字数
```

**安全规范**：
- `engine/.env` 必须在 `engine/.gitignore` 中排除
- `engine/.gemini-profile/` 必须在 `engine/.gitignore` 中排除
- 提交仅包含 `engine/.env.example`（填写变量名，值留空）

---

## 10. 完整 Pipeline

```
⓪ 确定主题名 → 创建 workspace/YYYYMMDD主题/ 目录
    ↓
① [input-processor] 识别输入类型并路由
    ├─ YouTube URL  → notebooklm-mcp → source/transcript.md
    ├─ 网页 URL     → Playwright 抓取 → source/references.md
    ├─ 关键词       → Tavily Search → 批量抓取 → source/references.md
    └─ 本地文件     → 直接读取
    ↓
② [content-analyzer]
    输入：source/ 目录内容
    输出：analysis.json（结构化洞见）
    ↓
③ [article-writer]
    输入：analysis.json
    输出：draft.md（含占位符图片）
    ↓
⏸️ Review① 草稿确认
    ↓ 用户输入 y
复制为 article.md
    ↓
④ [image-gen]（Gemini Web 逆向）
    生成 cover.png（21:9）+ 正文图（16:9）
    compress-image 压缩
    替换 article.md 中的占位符为本地路径
    ↓
⏸️ Review② 配图确认
    ↓ 用户输入 y
⑤ [markdown-to-html]
    输出：article.html（含本地 src）
    ↓
⑥ [wechat-upload-cover]
    cover.png → media_id → 写入 publish.json
    ↓
⑦ [wechat-upload-content]
    正文图逐张上传 → url → 替换 article.html
    输出：article-wechat.html
    ↓
⑧ [post-to-wechat]
    读取 publish.json + article-wechat.html
    POST /cgi-bin/draft/add
    ↓
✅ 草稿进微信草稿箱，输出 draft_media_id
```

---

## 11. Skills 清单

| Skill | 输入 | 输出 | 关键依赖 |
|-------|------|------|----------|
| `input-processor` | 用户原始输入 | `source/` 目录文件 | notebooklm-mcp / Playwright / Tavily |
| `content-analyzer` | `source/` 目录 | `analysis.json` | DEFAULT_MODEL |
| `article-writer` | `analysis.json` | `draft.md` | DEFAULT_MODEL |
| `image-gen` | `article.md` | `imgs/*.png`，更新 `article.md` | Playwright + Gemini Web |
| `markdown-to-html` | `article.md` | `article.html` | ARTICLE_STYLE |
| `wechat-upload-cover` | `imgs/cover.png` | `publish.json`（media_id） | WECHAT_APP_ID/SECRET |
| `wechat-upload-content` | `article.html` | `article-wechat.html`，更新 `publish.json` | WECHAT_APP_ID/SECRET |
| `post-to-wechat` | `publish.json` + `article-wechat.html` | 更新 `publish.json`（draft_media_id） | WECHAT_APP_ID/SECRET |

---

## 12. 错误处理

| 场景 | 处理策略 |
|------|----------|
| notebooklm-mcp 接口不可用 | 暂停 → 提示用户手动粘贴文字稿至 source/transcript.md |
| notebooklm-mcp 超时 | 重试 × 2 → 触发上述 Fallback |
| 网页抓取失败 | Playwright JS 渲染重试 × 1 → 提示用户手动粘贴正文 |
| Gemini Cookie 失效 | 检测未登录状态 → 暂停 → 提示用户手动登录 → 用户确认后继续 |
| 图片生成失败 | 简化提示词重试 × 2 → 跳过该图，继续流程，末尾汇报未生成列表 |
| 封面图上传失败 | 重试 × 3 → 报错退出（封面为必须项，不可跳过） |
| 正文图上传失败 | 重试 × 3 → 记录至 publish.json，提示手动上传，其余正常继续 |
| access_token 过期 | 自动刷新，对上层透明 |
| draft/add 失败 | 输出完整微信错误码和说明（不静默失败），article-wechat.html 保留供手动发布 |
| 文章超过字数限制 | article-writer 阶段警告，不强制中断，由用户在 Review① 处理 |

---

## 13. 测试策略

每个 skill 独立可测，不依赖完整 pipeline：

```bash
# 各 skill 独立测试
bun engine/vendor/input-processor/scripts/main.ts --dir workspace/test --input "AI 写作"
bun engine/vendor/content-analyzer/scripts/main.ts --dir workspace/test
bun engine/vendor/article-writer/scripts/main.ts --dir workspace/test
bun engine/vendor/image-gen/scripts/main.ts --dir workspace/test --dry-run
bun engine/vendor/markdown-to-html/scripts/main.ts --dir workspace/test
bun engine/vendor/wechat-upload-cover/scripts/main.ts --dir workspace/test --dry-run
bun engine/vendor/wechat-upload-content/scripts/main.ts --dir workspace/test --dry-run
bun engine/vendor/post-to-wechat/scripts/main.ts --dir workspace/test --dry-run
```

**测试目录**：`workspace/test/` 常驻，包含预置的 source/ 和各阶段中间文件，用于 skill 单独调试。

---

## 14. 开发里程碑

| 阶段 | 交付物 | 验收标准 |
|------|--------|----------|
| **P0-A** | `input-processor` + `content-analyzer` + `article-writer` | 任意输入 → 生成 draft.md，analysis.json 结构正确 |
| **P0-B** | `markdown-to-html` + `post-to-wechat`（dry-run） | HTML 格式合法，draft/add 请求结构正确 |
| **P0-C** | `wechat-upload-cover` + `wechat-upload-content` + 正式发布 | 图片上传成功，草稿进草稿箱，图片正常显示 |
| **P1-A** | `image-gen`（Gemini Web 逆向） | 生成封面 + 正文图，本地保存，路径插入 article.md |
| **P1-B** | Review① + Review② 人工节点 | 两次确认流程正常工作，修改意见可循环处理 |
| **P2** | YouTube 专项解析优化 | 长文字稿分段摘要正确，1 小时视频可处理 |
| **P2** | 关键词搜索质量提升 | 去重和质量过滤生效，参考文章质量稳定 |

---

## 15. 安全与合规

| 项目 | 规范 |
|------|------|
| `.env` 保护 | 列入 `.gitignore`，仅本地存在 |
| Chrome Profile 保护 | `.gemini-profile/` 列入 `.gitignore` |
| 密钥轮换 | `WECHAT_APP_SECRET` 定期更换，`.env.example` 提示有效期 |
| Gemini Web 逆向风险 | 属于第三方服务逆向，存在被封禁风险，已知悉 |
| 内容合规 | 发布前经人工 Review，AI 生成内容责任在用户 |

---

## 16. 参考资源

- Baoyu Skills：https://github.com/JimLiu/baoyu-skills
- Antigravity Awesome Skills：https://github.com/sickn33/antigravity-awesome-skills
- Antigravity Skills 文档：https://antigravity.google/docs/skills
- Antigravity MCP 文档：https://antigravity.google/docs/mcp
- 微信草稿接口：https://developers.weixin.qq.com/doc/offiaccount/Draft_Box/Add_draft.html
- 微信素材上传（正文图）：https://developers.weixin.qq.com/doc/offiaccount/Asset_Management/New_temporary_materials.html
- 微信素材上传（封面图）：https://developers.weixin.qq.com/doc/offiaccount/Asset_Management/Adding_Permanent_Assets.html
