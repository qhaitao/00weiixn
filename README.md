# 微信公众号 AI 写作系统

基于 Antigravity IDE 构建的多智能体内容生产流水线。输入一个话题/URL/YouTube 视频，自动完成内容分析、文章写作、AI 配图、HTML 排版，一键推送至微信公众号草稿箱。

## 架构

```
输入（关键词 / URL / YouTube）
  └─ input-processor        # 识别输入类型，生成采集指令
  └─ content-analyzer       # 深度分析，输出 analysis.json
  └─ article-writer         # 消费分析结果，生成文章草稿
  └─ image-gen              # Gemini Web 逆向生图（封面 + 正文图）
  └─ markdown-to-html       # Markdown → 带内联样式的 HTML（3套主题）
  └─ wechat-upload-cover    # 上传封面图 → 获取 media_id
  └─ wechat-upload-content  # 上传正文图 → 替换 HTML 中的图片路径
  └─ post-to-wechat         # 组装 publish.json → 推送草稿箱
```

## 快速开始

### 1. 环境准备

```bash
# 需要 Bun >= 1.0
curl -fsSL https://bun.sh/install | bash

cd engine
cp .env.example .env
# 编辑 .env，填入微信公众号 AppID / AppSecret
```

### 2. 微信后台配置

登录 [微信公众号后台](https://mp.weixin.qq.com) → 设置与开发 → 基本配置：

- **IP白名单**：添加运行本项目的服务器 IP
- **AppID / AppSecret**：填入 `engine/.env`

### 3. 获取 Gemini Cookie（生图用）

```bash
cd engine
bun vendor/image-gen/scripts/main.ts --login
# 会打开 Chrome，扫码登录 Google 账号后自动保存 Cookie
```

Cookie 保存在 `engine/.gemini-profile/`，有效期约 24 小时，过期后自动刷新。

### 4. 创建工作区并运行

```bash
# 新建一个工作区目录（建议按日期命名）
mkdir workspace/20260225topic

# Step 1：输入处理（在 Antigravity IDE 中触发 input-processor Skill）
# Step 2：内容分析（触发 content-analyzer Skill）
# Step 3：文章写作（触发 article-writer Skill）

# Step 4：生图
cd engine
bun vendor/image-gen/scripts/main.ts --dir ../workspace/20260225topic

# ⏸️ Review 图片：检查 workspace/20260225topic/imgs/ 目录

# Step 5：HTML 排版
bun vendor/markdown-to-html/scripts/main.ts --dir ../workspace/20260225topic

# Step 6：上传封面图
bun vendor/wechat-upload-cover/scripts/main.ts --dir ../workspace/20260225topic

# Step 7：上传正文图
bun vendor/wechat-upload-content/scripts/main.ts --dir ../workspace/20260225topic

# Step 8：推送草稿箱
bun vendor/post-to-wechat/scripts/main.ts --dir ../workspace/20260225topic
```

## 工作区结构

```
workspace/
└── 20260225topic/          # 按日期+话题命名（不进 git）
    ├── source/             # 原始素材（transcript.md、references.md）
    ├── analysis.json       # 结构化分析结果（Agent 生成）
    ├── draft.md            # 文章初稿（Agent 生成）
    ├── article.md          # Review① 后的定稿
    ├── article.html        # 带内联样式的 HTML
    ├── article-wechat.html # 替换为微信图片 URL 后的最终 HTML
    ├── publish.json        # 发布元数据（media_id、wechat_url 等）
    └── imgs/               # 生成的图片
        ├── cover.png       # 封面图（21:9）
        └── 01-illustration.png ...
```

## 环境变量说明

| 变量 | 必填 | 说明 |
|------|------|------|
| `WECHAT_APP_ID` | ✅ | 微信公众号 AppID |
| `WECHAT_APP_SECRET` | ✅ | 微信公众号 AppSecret |
| `WECHAT_AUTHOR` | | 文章作者名，默认空 |
| `GEMINI_PROFILE_PATH` | | Gemini Cookie 存储路径，默认 `engine/.gemini-profile` |
| `ARTICLE_STYLE` | | HTML 主题：`default`/`grace`/`simple`，默认 `default` |
| `IMG_PER_ARTICLE` | | 正文配图数量，默认 `5` |
| `ARTICLE_WORD_TARGET` | | 目标字数，默认 `2000` |
| `TAVILY_API_KEY` | | 关键词输入时的搜索 API Key |

## 常见问题

**Q: 推送时报 `40164 invalid ip`**
A: 当前服务器 IP 不在微信白名单。登录公众号后台 → 设置与开发 → 基本配置 → IP白名单，添加后重试。

**Q: 生图失败 / Cookie 过期**
A: 重新运行 `bun vendor/image-gen/scripts/main.ts --login` 刷新 Cookie。系统会在 Cookie 超过 20 小时后自动触发刷新。

**Q: 封面图 media_id 报错**
A: 微信测试账号的永久素材有数量限制。可在公众号后台素材管理中删除旧素材后重新上传。
