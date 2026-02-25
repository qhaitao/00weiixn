import { parseCli, log } from "../../../shared/cli";
import { readJson, writeText, workspacePaths } from "../../../shared/fs";
import { env } from "../../../shared/env";
import { resolve } from "path";

interface Analysis {
  topic: string;
  source_type: string;
  key_points: string[];
  insights: string[];
  data_facts: string[];
  suggested_structure: {
    title: string;
    sections: string[];
  };
  word_count_target: number;
  references: string[];
}

async function main() {
  const args = parseCli();
  const { dir, verbose } = args;
  const paths = workspacePaths(dir);

  console.log("📖 读取 analysis.json...");
  const analysis = await readJson<Analysis>(paths.analysis);

  if (!analysis) {
    console.error("错误：analysis.json 不存在，请先运行 content-analyzer");
    process.exit(1);
  }

  if (!analysis.topic || analysis.key_points.length === 0) {
    console.error("错误：analysis.json 内容不完整，请重新执行 content-analyzer");
    process.exit(1);
  }

  log(verbose, "分析数据:", JSON.stringify(analysis, null, 2));

  const imgCount = parseInt(env("IMG_PER_ARTICLE", "3"));

  // 生成写作指令供 Agent 执行
  const prompt = [
    `## 文章写作指令`,
    ``,
    `请基于以下分析结果，生成一篇微信公众号文章草稿。`,
    ``,
    `### 文章要求`,
    `- 目标字数：${analysis.word_count_target} 字`,
    `- 微信公众号上限：20000 字（超出需警告）`,
    `- 风格：${env("ARTICLE_STYLE", "default")}`,
    `- 配图占位符：在每个 H2 节前插入 \`![待配图](imgs/placeholder.png)\``,
    `- 共需 ${imgCount} 个占位符（不含封面）`,
    ``,
    `### 文章结构`,
    `\`\`\`markdown`,
    `# ${analysis.suggested_structure.title}`,
    ``,
    `> 导读：一句话点明读者能获得什么`,
    ``,
    ...analysis.suggested_structure.sections.map(
      (s, i) => `## ${["一", "二", "三", "四", "五"][i] ?? i + 1}、${s}\n`
    ),
    `---`,
    `*参考资料：${analysis.references.map((r) => `[${r}](${r})`).join(" | ")}*`,
    `\`\`\``,
    ``,
    `### 质量标准`,
    `- **有料**：融入以下数据/案例：${analysis.data_facts.join("；")}`,
    `- **有用**：围绕核心观点展开：${analysis.key_points.join("；")}`,
    `- **有启发**：融入以下洞见：${analysis.insights.join("；")}`,
    `- **有洞见**：超越表面，触达问题本质`,
    ``,
    `### 输出`,
    `将完整文章写入: ${paths.draft}`,
  ].join("\n");

  const instructionPath = resolve(dir, "_write_instruction.md");
  await writeText(instructionPath, prompt);

  // 生成草稿模板
  const sections = analysis.suggested_structure.sections;
  const sectionLabels = ["一", "二", "三", "四", "五"];
  let draftTemplate = `# ${analysis.suggested_structure.title}\n\n`;
  draftTemplate += `> 导读：\n\n`;

  for (let i = 0; i < sections.length; i++) {
    if (i > 0 && i <= imgCount) {
      draftTemplate += `![待配图](imgs/placeholder.png)\n\n`;
    }
    draftTemplate += `## ${sectionLabels[i] ?? i + 1}、${sections[i]}\n\n`;
    draftTemplate += `<!-- 请在此展开论述 -->\n\n`;
  }

  draftTemplate += `---\n\n`;
  draftTemplate += `*参考资料：${analysis.references.join(" | ")}*\n`;

  await writeText(paths.draft, draftTemplate);

  console.log("📋 写作指令已生成，等待 Agent 执行 AI 写作");
  console.log(`   指令文件: ${instructionPath}`);
  console.log(`   草稿模板: ${paths.draft}`);
  console.log("");
  console.log("⏸️  草稿生成后，请 review draft.md：");
  console.log(`   [y] 确认 → 进入配图流程`);
  console.log(`   [修改意见] → AI 修改后重新等待确认`);
}

main().catch((err) => {
  console.error("❌ article-writer 执行失败:", err.message);
  process.exit(1);
});
