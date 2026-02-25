import { parseCli } from "../../../shared/cli";
import { readText, writeText, workspacePaths } from "../../../shared/fs";
import { env } from "../../../shared/env";
import { marked } from "marked";

// ── 微信内联样式 ──

const styles: Record<string, Record<string, string>> = {
  // 高级感主题：深色标题 + 金色强调 + 大行距
  default: {
    body: "font-family: 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', -apple-system, sans-serif; font-size: 16px; line-height: 1.9; color: #2d2d2d; padding: 0 4px; max-width: 677px; margin: 0 auto;",
    h1: "font-size: 26px; font-weight: 800; color: #111; margin: 32px 0 8px; text-align: center; letter-spacing: 0.02em; line-height: 1.4;",
    h2: "font-size: 18px; font-weight: 700; color: #111; margin: 36px 0 14px; padding: 10px 16px; background: linear-gradient(135deg, #f0f4ff 0%, #fafafa 100%); border-left: 4px solid #4f46e5; border-radius: 0 6px 6px 0;",
    p: "margin: 14px 0; text-align: justify; color: #3a3a3a;",
    blockquote: "margin: 20px 0; padding: 14px 20px; background: #fafafa; border-left: 3px solid #4f46e5; color: #555; font-size: 15px; border-radius: 0 8px 8px 0; font-style: italic;",
    img: "max-width: 100%; height: auto; border-radius: 10px; margin: 20px 0; display: block; box-shadow: 0 4px 20px rgba(0,0,0,0.08);",
    strong: "font-weight: 700; color: #111; background: linear-gradient(transparent 60%, #e8e4ff 60%);",
    em: "font-style: italic; color: #4f46e5;",
    hr: "border: none; border-top: 1px solid #ebebeb; margin: 32px 0;",
    ul: "margin: 14px 0; padding-left: 0; list-style: none;",
    ol: "margin: 14px 0; padding-left: 20px;",
    li: "margin: 10px 0; padding-left: 20px; position: relative;",
    a: "color: #4f46e5; text-decoration: none; border-bottom: 1px solid #c7d2fe;",
  },
  // 优雅杂志风：衬线字体 + 金色调
  grace: {
    body: "font-family: 'Georgia', 'Songti SC', 'STSong', serif; font-size: 17px; line-height: 2.1; color: #1a1a1a; padding: 0 4px; max-width: 677px; margin: 0 auto;",
    h1: "font-size: 28px; font-weight: 900; color: #0a0a0a; margin: 40px 0 12px; text-align: center; letter-spacing: 0.08em; line-height: 1.3;",
    h2: "font-size: 19px; font-weight: 700; color: #1a1a1a; margin: 40px 0 16px; padding-bottom: 10px; border-bottom: 2px solid #d4a843; display: inline-block; width: 100%;",
    p: "margin: 16px 0; text-align: justify; text-indent: 2em;",
    blockquote: "margin: 28px 4px; padding: 18px 24px; background: #fdf9f0; border-left: 3px solid #d4a843; color: #4a4a4a; font-size: 15.5px; border-radius: 0 6px 6px 0;",
    img: "max-width: 100%; height: auto; border-radius: 6px; margin: 28px auto; display: block; box-shadow: 0 6px 24px rgba(0,0,0,0.1);",
    strong: "font-weight: 700; color: #0a0a0a;",
    em: "font-style: italic; color: #8b6914;",
    hr: "border: none; margin: 36px auto; width: 40%; border-top: 1px solid #d4a843;",
    ul: "margin: 16px 0; padding-left: 24px;",
    ol: "margin: 16px 0; padding-left: 24px;",
    li: "margin: 10px 0;",
    a: "color: #8b6914; text-decoration: none; border-bottom: 1px dotted #d4a843;",
  },
  // 极简现代风：大字号 + 强对比
  simple: {
    body: "font-family: 'PingFang SC', 'Helvetica Neue', -apple-system, sans-serif; font-size: 16px; line-height: 1.85; color: #1a1a1a; padding: 0 4px; max-width: 677px; margin: 0 auto;",
    h1: "font-size: 24px; font-weight: 900; color: #000; margin: 28px 0 10px; text-align: center; letter-spacing: -0.01em;",
    h2: "font-size: 17px; font-weight: 800; color: #000; margin: 32px 0 12px; text-transform: none;",
    p: "margin: 12px 0; color: #222;",
    blockquote: "margin: 16px 0; padding: 10px 16px; background: #f2f2f7; border-left: 3px solid #000; color: #555; font-size: 15px;",
    img: "max-width: 100%; height: auto; margin: 16px 0; display: block; border-radius: 4px;",
    strong: "font-weight: 800; color: #000;",
    em: "font-style: italic;",
    hr: "border: none; border-top: 2px solid #000; margin: 24px 0; width: 32px;",
    ul: "margin: 12px 0; padding-left: 20px;",
    ol: "margin: 12px 0; padding-left: 20px;",
    li: "margin: 6px 0;",
    a: "color: #000; text-decoration: underline;",
  },
};

function injectStyles(html: string, styleName: string): string {
  const s = styles[styleName] || styles.default;

  let result = html;

  // 包裹 body
  result = `<section style="${s.body}">${result}</section>`;

  // 注入内联样式
  const tagMap: [RegExp, string][] = [
    [/<h1>/g, `<h1 style="${s.h1}">`],
    [/<h2>/g, `<h2 style="${s.h2}">`],
    [/<p>/g, `<p style="${s.p}">`],
    [/<blockquote>/g, `<blockquote style="${s.blockquote}">`],
    [/<img /g, `<img style="${s.img}" `],
    [/<strong>/g, `<strong style="${s.strong}">`],
    [/<em>/g, `<em style="${s.em}">`],
    [/<hr>/g, `<hr style="${s.hr}">`],
    [/<hr\/>/g, `<hr style="${s.hr}"/>`],
    [/<ul>/g, `<ul style="${s.ul}">`],
    [/<ol>/g, `<ol style="${s.ol}">`],
    [/<li>/g, `<li style="${s.li}">`],
    [/<a /g, `<a style="${s.a}" `],
  ];

  for (const [regex, replacement] of tagMap) {
    result = result.replace(regex, replacement);
  }

  return result;
}

async function main() {
  const args = parseCli();
  const { dir } = args;
  const paths = workspacePaths(dir);

  const markdown = await readText(paths.article);
  if (!markdown) {
    console.error("错误：article.md 不存在，请先完成 Review①");
    process.exit(1);
  }

  console.log("🔄 Markdown → HTML 转换中...");

  const rawHtml = await marked(markdown);
  const styleName = env("ARTICLE_STYLE", "default");
  const styledHtml = injectStyles(rawHtml, styleName);

  await writeText(paths.articleHtml, styledHtml);

  console.log(`✅ HTML 已生成: ${paths.articleHtml}`);
  console.log(`   主题样式: ${styleName}`);
}

main().catch((err) => {
  console.error("❌ markdown-to-html 执行失败:", err.message);
  process.exit(1);
});
