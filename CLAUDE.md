# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 常用命令

所有命令在 `engine/` 目录下执行，`--dir` 指向具体工作区目录：

```bash
# 完整发布流程（按顺序）
bun vendor/image-gen/scripts/main.ts          --dir ../workspace/YYYYMMDD主题
bun vendor/markdown-to-html/scripts/main.ts   --dir ../workspace/YYYYMMDD主题
bun vendor/wechat-upload-cover/scripts/main.ts  --dir ../workspace/YYYYMMDD主题
bun vendor/wechat-upload-content/scripts/main.ts --dir ../workspace/YYYYMMDD主题
bun vendor/post-to-wechat/scripts/main.ts     --dir ../workspace/YYYYMMDD主题

# 调试模式（不调用外部 API）
bun vendor/<skill>/scripts/main.ts --dir ../workspace/test --dry-run --verbose

# 获取 Gemini Cookie（首次或过期后）
bun vendor/image-gen/scripts/main.ts --login
```

`package.json` 中有脚本别名（`bun run imagegen`、`bun run html` 等），但需从项目根目录执行且不含 `--dir`，实际开发中直接调用路径更常用。

## 架构

### 分层结构

```
engine/
  shared/          # 跨 Skill 共享模块
    env.ts         # dotenv 加载（路径相对 import.meta.dir 固定为 engine/.env）
    fs.ts          # readText/writeText/readJson/writeJson/workspacePaths()
    cli.ts         # parseCli() 解析 --dir / --dry-run / --verbose / --input
    wechat-api.ts  # getAccessToken（缓存）/ uploadContentImage / uploadCoverImage / addDraft
  vendor/          # 8 个 Skills，每个含 SKILL.md（Agent 触发契约）+ scripts/main.ts
workspace/
  test/            # 测试工作区（进 git，含 .gitkeep）
  YYYYMMDD主题/   # 按日期命名（.gitignore 排除）
```

### 数据流与契约

1. **输入阶段**（Agent 触发）：`input-processor` 识别类型 → 写入 `source/`
2. **分析阶段**（Agent 触发）：`content-analyzer` 读 `source/` → 写 `analysis.json`
3. **写作阶段**（Agent 触发）：`article-writer` 读 `analysis.json` → 写 `draft.md`，并在文中插入 `![配图N](imgs/NN-illustration.png)` 占位符
4. ⏸️ **Review①**：用户审核 `draft.md`，确认后重命名/复制为 `article.md`
5. **生图**：`image-gen` 读 `article.md` 提取 H2 标题构建提示词 → 生成图片至 `imgs/`
6. ⏸️ **Review②**：用户审核图片
7. **排版**：`markdown-to-html` → `article.html`（内联 CSS，三套主题由 `ARTICLE_STYLE` 环境变量切换）
8. **上传**：`wechat-upload-cover` → `publish.json[cover.media_id]`；`wechat-upload-content` → 替换 HTML 中 img src 为微信 URL → `article-wechat.html`
9. **发布**：`post-to-wechat` 读 `publish.json` + `article-wechat.html` → 调用 `draft/add` API

### 关键设计决策

**两个微信上传接口不可混用**：
- 封面图：`/cgi-bin/material/add_material?type=image` → 返回 `media_id`（永久素材）
- 正文图：`/cgi-bin/media/uploadimg` → 返回 `url`（临时但足够用）

**`wechat-upload-content` 幂等性**：先检查 `publish.json` 中已有的 `wechat_url`，有效则复用跳过重传，避免重跑时浪费 API 调用。

**Gemini Cookie 管理**：`image-gen` 从 `engine/.gemini-profile/gemini-web/cookies.json` 读取 `cookieMap`，拼接为字符串注入 `GEMINI_COOKIE` 环境变量。超过 20 小时自动调用旧项目 `--login` 命令刷新。

**`workspacePaths(dir)`**：所有 Skill 通过此函数获取路径，修改路径约定只需改 `shared/fs.ts` 一处。

### Skill 开发规范

- 导入 shared 模块路径：`../../../shared/xxx`（vendor/skill/scripts/ 向上三级）
- 每个 Skill 必须：检查前置文件存在 → 报错退出（不静默失败）→ 支持 `--dry-run`
- SKILL.md frontmatter 定义 Agent 触发词（中英文）和 inputs/outputs 契约

## 外部依赖注意事项

- **微信 IP 白名单**：调用任何微信 API 前，服务器 IP 必须在公众号后台白名单中，否则报 `40164`
- **Gemini Web 逆向**：`vendor/image-gen/scripts/gemini-webapi/` 是从第三方项目拷贝的库，非 npm 包，随 Gemini 前端更新可能失效
- **notebooklm-mcp**：YouTube 视频提取依赖此 MCP Server，需单独安装配置
