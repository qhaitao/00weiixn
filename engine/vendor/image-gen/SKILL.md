---
name: image-gen
triggers:
  zh: ["生成图片", "配图", "生图"]
  en: ["generate image", "image gen"]
inputs:
  - name: dir
    type: string
    description: workspace 文章目录路径（需包含 article.md）
    required: true
outputs:
  - name: images
    type: file
    description: imgs/ 目录下生成的图片
---

# image-gen — Gemini Web 逆向生图引擎

## 职责
基于 article.md 内容，通过 Gemini Web 逆向生成封面图（21:9）和正文配图（16:9），保存至 imgs/ 并替换 article.md 中的占位符。

## 前置条件
- [ ] article.md 已存在（Review① 已通过）
- [ ] Gemini Web 登录状态有效（chrome-profile 可用）

## 执行步骤
- [ ] 读取 article.md，定位图片占位符
- [ ] 为每个占位符生成中文描述 → 翻译英文提示词
- [ ] 先生成封面图（21:9）→ cover.png
- [ ] 再依次生成正文图（16:9）→ 01-xxx.png
- [ ] 替换 article.md 中占位符为本地路径
- [ ] 暂停等待用户 Review②

## CLI 调用
```bash
bun engine/vendor/image-gen/scripts/main.ts --dir workspace/YYYYMMDD主题
```

## 错误处理
| 错误场景 | 处理策略 |
|----------|----------|
| Gemini Cookie 失效 | 暂停，提示用户手动登录刷新 |
| 图片生成失败 | 简化提示词重试 × 2 → 跳过，继续，末尾汇报 |
| article.md 无占位符 | 仅生成封面图 |
