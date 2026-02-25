---
name: markdown-to-html
triggers:
  zh: ["转换HTML", "生成HTML", "markdown转html"]
  en: ["to html", "convert html"]
inputs:
  - name: dir
    type: string
    description: workspace 文章目录路径（需包含 article.md）
    required: true
outputs:
  - name: html
    type: file
    description: article.html 微信适配 HTML
---

# markdown-to-html — Markdown 转微信 HTML

## 职责
将 article.md 转换为微信公众号适配的内联样式 HTML。

## 前置条件
- [ ] article.md 已存在且包含正式内容

## 执行步骤
- [ ] 读取 article.md
- [ ] 解析 Markdown → HTML
- [ ] 注入微信适配的内联 CSS 样式
- [ ] 输出 article.html

## CLI 调用
```bash
bun engine/vendor/markdown-to-html/scripts/main.ts --dir workspace/YYYYMMDD主题
```

## 错误处理
| 错误场景 | 处理策略 |
|----------|----------|
| article.md 不存在 | 报错退出 |
| Markdown 解析失败 | 输出错误行号，报错退出 |
