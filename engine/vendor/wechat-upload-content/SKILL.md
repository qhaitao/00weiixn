---
name: wechat-upload-content
triggers:
  zh: ["上传正文图", "正文图上传"]
  en: ["upload content images"]
inputs:
  - name: dir
    type: string
    description: workspace 文章目录路径（需包含 article.html）
    required: true
outputs:
  - name: article_wechat_html
    type: file
    description: article-wechat.html（图片路径已替换为微信 URL）
---

# wechat-upload-content — 微信正文图上传

## 职责
遍历 article.html 中所有本地图片，逐张上传至微信，替换为微信 URL，输出 article-wechat.html。

## 接口
`POST /cgi-bin/media/uploadimg` → 返回 `url`

## CLI 调用
```bash
bun engine/vendor/wechat-upload-content/scripts/main.ts --dir workspace/YYYYMMDD主题
```

## 错误处理
| 错误场景 | 处理策略 |
|----------|----------|
| article.html 不存在 | 报错退出 |
| 单张图上传失败 | 重试 × 3 → 记录至 publish.json，其余继续 |
