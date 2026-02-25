import { mkdir, exists } from "fs/promises";
import { join, resolve } from "path";

/** 确保目录存在，不存在则递归创建 */
export async function ensureDir(dir: string): Promise<void> {
  if (!(await exists(dir))) {
    await mkdir(dir, { recursive: true });
  }
}

/** 读取文本文件，不存在返回 null */
export async function readText(path: string): Promise<string | null> {
  const file = Bun.file(path);
  if (!(await file.exists())) return null;
  return file.text();
}

/** 写入文本文件（自动创建父目录） */
export async function writeText(path: string, content: string): Promise<void> {
  const dir = resolve(path, "..");
  await ensureDir(dir);
  await Bun.write(path, content);
}

/** 读取 JSON 文件 */
export async function readJson<T = unknown>(path: string): Promise<T | null> {
  const text = await readText(path);
  if (!text) return null;
  return JSON.parse(text) as T;
}

/** 写入 JSON 文件 */
export async function writeJson(path: string, data: unknown): Promise<void> {
  await writeText(path, JSON.stringify(data, null, 2));
}

/** 获取工作目录下的标准路径 */
export function workspacePaths(dir: string) {
  return {
    source: join(dir, "source"),
    transcript: join(dir, "source", "transcript.md"),
    references: join(dir, "source", "references.md"),
    analysis: join(dir, "analysis.json"),
    draft: join(dir, "draft.md"),
    article: join(dir, "article.md"),
    articleHtml: join(dir, "article.html"),
    articleWechat: join(dir, "article-wechat.html"),
    publishJson: join(dir, "publish.json"),
    imgs: join(dir, "imgs"),
    cover: join(dir, "imgs", "cover.png"),
  };
}
