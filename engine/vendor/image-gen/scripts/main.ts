import { parseCli, log } from "../../../shared/cli";
import { readText, writeText, ensureDir, workspacePaths } from "../../../shared/fs";
import { env } from "../../../shared/env";
import { resolve, join } from "path";
import { GeminiClient, GeneratedImage, Model } from "./gemini-webapi/index.js";

interface ImageTask {
  filename: string;
  ratio: string;
  prompt: string;
}

interface ImageResult {
  filename: string;
  success: boolean;
  error?: string;
}

// ── 提示词构建 ──

function buildCoverPrompt(topic: string): string {
  return `A stunning wide cover image representing "${topic}", modern minimalist tech style, soft gradient background with blue and purple tones, clean professional composition, photorealistic, high quality, no text, no watermark, no logo`;
}

function buildContentPrompt(section: string, topic: string): string {
  return `An elegant illustration for "${section}" about ${topic}, modern flat design, soft ambient lighting, professional, high quality, no text, no watermark`;
}

function buildTasks(markdown: string, imgCount: number, topic: string): ImageTask[] {
  const tasks: ImageTask[] = [];

  // 封面图（必须，21:9）
  tasks.push({
    filename: "cover.png",
    ratio: "21:9",
    prompt: buildCoverPrompt(topic),
  });

  // 提取 H2 标题
  const headings = [...markdown.matchAll(/^## (.+)$/gm)].map((m) => m[1] ?? "");

  // 正文图（16:9）
  const placeholders = [...markdown.matchAll(/!\[.*?\]\(imgs\/.*?\)/g)];
  const count = Math.min(placeholders.length, imgCount);

  for (let i = 0; i < count; i++) {
    const sectionTitle = headings[i] ?? `第${i + 1}节`;
    tasks.push({
      filename: `${String(i + 1).padStart(2, "0")}-illustration.png`,
      ratio: "16:9",
      prompt: buildContentPrompt(sectionTitle, topic),
    });
  }

  return tasks;
}

// ── Cookie 初始化（含过期检测 + 自动刷新） ──

function resolveProfilePaths() {
  const rawProfilePath = env("GEMINI_PROFILE_PATH", "engine/.gemini-profile");
  const profileBase = resolve(
    rawProfilePath.startsWith("engine/") ? join("..", rawProfilePath) : rawProfilePath,
    "gemini-web"
  );
  return {
    cookiePath: join(profileBase, "cookies.json"),
    chromeDir: join(profileBase, "chrome-profile"),
  };
}

function isCookieStale(updatedAt: string): boolean {
  // Cookie 超过 20 小时视为过期（留 4 小时余量，有效期约 24 小时）
  const ageMs = Date.now() - new Date(updatedAt).getTime();
  return ageMs > 20 * 60 * 60 * 1000;
}

async function refreshCookies(profilePaths: { cookiePath: string; chromeDir: string }): Promise<void> {
  console.log("🔄 Cookie 已过期，尝试自动刷新...");
  // 调用旧项目的 login 工具（已验证可用）
  const oldEngineDir = resolve("..", "..", "00微信写作", "engine");
  const loginScript = join(oldEngineDir, "vendor", "danger-gemini-web", "scripts", "main.ts");

  const proc = Bun.spawn(
    ["bun", loginScript, "--login"],
    {
      cwd: oldEngineDir,
      env: {
        ...process.env,
        GEMINI_WEB_COOKIE_PATH: profilePaths.cookiePath,
        GEMINI_WEB_CHROME_PROFILE_DIR: profilePaths.chromeDir,
      },
      stdout: "pipe",
      stderr: "pipe",
    }
  );

  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    const errText = await new Response(proc.stderr).text();
    throw new Error(`自动刷新失败 (exit ${exitCode}): ${errText.trim()}`);
  }
  console.log("✅ Cookie 自动刷新成功");
}

async function initCookies(verbose: boolean): Promise<void> {
  const profilePaths = resolveProfilePaths();
  process.env.GEMINI_WEB_COOKIE_PATH = profilePaths.cookiePath;
  process.env.GEMINI_WEB_CHROME_PROFILE_DIR = profilePaths.chromeDir;

  const raw = JSON.parse(await readText(profilePaths.cookiePath) ?? "{}");
  const cookieMap: Record<string, string> = raw.cookieMap ?? {};

  // 检测过期，自动刷新
  if (!cookieMap["__Secure-1PSID"] || (raw.updatedAt && isCookieStale(raw.updatedAt))) {
    await refreshCookies(profilePaths);
    // 重新读取刷新后的 cookie
    const refreshed = JSON.parse(await readText(profilePaths.cookiePath) ?? "{}");
    Object.assign(cookieMap, refreshed.cookieMap ?? {});
  }

  const cookieStr = Object.entries(cookieMap).map(([k, v]) => `${k}=${v}`).join("; ");
  if (!cookieStr) throw new Error("cookieMap 为空，自动刷新后仍无效");

  process.env.GEMINI_COOKIE = cookieStr;
  log(verbose, `Cookie 注入成功（${Object.keys(cookieMap).length} 个字段，updatedAt: ${raw.updatedAt}）`);
}

// ── 单张图片生成（含重试 + 超时） ──

async function generateOne(
  client: GeminiClient,
  task: ImageTask,
  imgsDir: string,
  verbose: boolean
): Promise<ImageResult> {
  // 两次尝试：原始提示词 → 简化提示词
  const prompts = [
    task.prompt,
    task.prompt.split(",").slice(0, 3).join(",") + ", high quality, no text",
  ];

  for (let attempt = 0; attempt < prompts.length; attempt++) {
    const prompt = prompts[attempt]!;
    try {
      // 单次请求超时 60s
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("生图超时（60s）")), 60_000)
      );

      const genPromise = client.generate_content(prompt, null, Model.G_3_0_PRO);
      const out = await Promise.race([genPromise, timeoutPromise]);

      if (!out.images || out.images.length === 0) {
        throw new Error("未返回图片");
      }

      const img = out.images[0]!;
      if (img instanceof GeneratedImage) {
        await img.save(imgsDir, task.filename, undefined, false, false, true);
      } else {
        await img.save(imgsDir, task.filename, client.cookies, false, false);
      }

      return { filename: task.filename, success: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log(verbose, `   [${task.filename}] 第${attempt + 1}次失败: ${msg}`);

      // 证书错误：等待后重试
      if (msg.includes("certificate") || msg.includes("SSL")) {
        await Bun.sleep(5_000);
      } else if (attempt < prompts.length - 1) {
        await Bun.sleep(2_000);
      }
    }
  }

  return { filename: task.filename, success: false, error: "两次均失败" };
}

// ── 并发生图（控制并发数，避免被限速） ──

async function generateConcurrent(
  client: GeminiClient,
  tasks: ImageTask[],
  imgsDir: string,
  concurrency: number,
  verbose: boolean
): Promise<ImageResult[]> {
  const results: ImageResult[] = [];
  const queue = [...tasks];
  const running: Promise<void>[] = [];

  async function runOne(task: ImageTask): Promise<void> {
    console.log(`🎨 生成 ${task.filename} (${task.ratio})...`);
    const result = await generateOne(client, task, imgsDir, verbose);
    if (result.success) {
      console.log(`   ✅ ${task.filename}`);
    } else {
      console.error(`   ⚠️  跳过 ${task.filename}: ${result.error}`);
    }
    results.push(result);
  }

  // 封面图必须先生成（保证 media_id 顺序）
  const coverTask = queue.shift()!;
  await runOne(coverTask);

  // 正文图并发生成
  while (queue.length > 0) {
    while (running.length < concurrency && queue.length > 0) {
      const task = queue.shift()!;
      const p = runOne(task).then(() => {
        running.splice(running.indexOf(p), 1);
      });
      running.push(p);
    }
    await Promise.race(running);
  }

  // 等待所有剩余任务完成
  await Promise.all(running);

  return results;
}

// ── 替换占位符 ──

function replacePlaceholders(markdown: string, tasks: ImageTask[]): string {
  const contentTasks = tasks.filter((t) => t.filename !== "cover.png");
  let idx = 0;
  return markdown.replace(/!\[.*?\]\(imgs\/[^)]*\)/g, (match) => {
    // 只替换占位符，跳过已有真实路径
    if (!match.includes("placeholder") && !match.includes("配图")) return match;
    const task = contentTasks[idx++];
    return task ? `![配图](imgs/${task.filename})` : match;
  });
}

// ── 主函数 ──

async function main() {
  const args = parseCli();
  const { dir, verbose, dryRun } = args;
  const paths = workspacePaths(dir);

  const articleContent = await readText(paths.article);
  if (!articleContent) {
    console.error("错误：article.md 不存在，请先完成 Review①");
    process.exit(1);
  }

  await ensureDir(paths.imgs);

  const imgCount = parseInt(env("IMG_PER_ARTICLE", "3"));

  // 读取主题
  let topic = "AI文章";
  try {
    const analysis = JSON.parse((await readText(join(dir, "analysis.json"))) ?? "{}");
    if (analysis.topic) topic = analysis.topic;
  } catch { /* 使用默认 */ }

  const tasks = buildTasks(articleContent, imgCount, topic);
  console.log(`📋 生图任务: ${tasks.length} 张（1封面 + ${tasks.length - 1}正文图）`);

  if (dryRun) {
    tasks.forEach((t) => console.log(`   ${t.filename} (${t.ratio})`));
    return;
  }

  // 初始化 Cookie
  try {
    await initCookies(verbose);
  } catch (e) {
    console.error(`❌ Cookie 初始化失败: ${e instanceof Error ? e.message : e}`);
    console.error("   请先运行: bun vendor/image-gen/scripts/main.ts --login");
    process.exit(1);
  }

  // 启动客户端
  const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || null;
  const client = new GeminiClient(null, null, proxy);
  console.log("🚀 启动 Gemini Web 客户端...");
  await client.init({ verbose: false });

  // 并发生图（封面串行 + 正文图并发度 2）
  const CONCURRENCY = 2;
  let results: ImageResult[] = [];
  try {
    results = await generateConcurrent(client, tasks, paths.imgs, CONCURRENCY, verbose);
  } finally {
    await client.close();
  }

  // 替换占位符
  const successTasks = tasks.filter((t) =>
    results.find((r) => r.filename === t.filename && r.success)
  );
  if (successTasks.length > 1) {
    const updated = replacePlaceholders(articleContent, successTasks);
    await writeText(paths.article, updated);
    console.log("\n✅ article.md 已更新真实图片路径");
  }

  // 汇报
  const failed = results.filter((r) => !r.success);
  if (failed.length > 0) {
    console.log(`\n⚠️  ${failed.length} 张生成失败: ${failed.map((r) => r.filename).join(", ")}`);
  } else {
    console.log(`\n✅ 全部 ${tasks.length} 张图片生成完毕`);
  }

  console.log("\n⏸️  请 review imgs/ 目录后确认：[y] 继续发布  [跳过图片] 无图发布");
}

main().catch((err) => {
  console.error("❌ image-gen 执行失败:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
