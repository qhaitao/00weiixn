---
name: post-to-wechat
triggers:
  zh: ["发布微信", "推送草稿", "发布文章"]
  en: ["publish wechat", "post to wechat"]
inputs:
  - name: dir
    type: string
    description: workspace 文章目录路径（需包含 publish.json + article-wechat.html）
    required: true
outputs:
  - name: publish_json
    type: file
    description: 更新 publish.json 的 publish.draft_media_id 字段
---

# post-to-wechat — 推送微信草稿箱

## 职责
组装 publish.json 数据 + article-wechat.html 正文，调用微信草稿接口推送至草稿箱。

## 接口
`POST /cgi-bin/draft/add` → 返回 `media_id`（草稿 ID）

## 前置条件
- [ ] publish.json 包含 cover.media_id
- [ ] article-wechat.html 中所有图片已替换为微信 URL
- [ ] meta.title / meta.author / meta.digest 已填写

## CLI 调用
```bash
bun engine/vendor/post-to-wechat/scripts/main.ts --dir workspace/YYYYMMDD主题
bun engine/vendor/post-to-wechat/scripts/main.ts --dir workspace/YYYYMMDD主题 --dry-run
```

## 错误处理
| 错误场景 | 处理策略 |
|----------|----------|
| publish.json 缺失必填字段 | 报错退出，列出缺失字段 |
| article-wechat.html 不存在 | 报错退出 |
| draft/add 失败 | 输出完整错误码，保留 HTML 供手动发布 |
