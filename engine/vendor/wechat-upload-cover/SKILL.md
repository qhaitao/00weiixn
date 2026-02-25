---
name: wechat-upload-cover
triggers:
  zh: ["上传封面", "封面上传"]
  en: ["upload cover"]
inputs:
  - name: dir
    type: string
    description: workspace 文章目录路径（需包含 imgs/cover.png）
    required: true
outputs:
  - name: publish_json
    type: file
    description: 更新 publish.json 的 cover.media_id 字段
---

# wechat-upload-cover — 微信封面图上传

## 职责
将 imgs/cover.png 上传至微信永久素材库，获取 media_id，写入 publish.json。

## 接口
`POST /cgi-bin/material/add_material?type=image` → 返回 `media_id`

## CLI 调用
```bash
bun engine/vendor/wechat-upload-cover/scripts/main.ts --dir workspace/YYYYMMDD主题
```

## 错误处理
| 错误场景 | 处理策略 |
|----------|----------|
| cover.png 不存在 | 报错退出（封面为必须项） |
| 上传失败 | 重试 × 3 → 报错退出 |
