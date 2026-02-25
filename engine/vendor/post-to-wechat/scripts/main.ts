import { parseCli } from "../../../shared/cli";
import { readText, readJson, writeJson, workspacePaths } from "../../../shared/fs";
import { addDraft } from "../../../shared/wechat-api";
import { env } from "../../../shared/env";

interface PublishJson {
  meta: { title: string; author: string; digest: string; created_at: string };
  cover: { local_path: string; media_id: string; uploaded_at: string };
  content_images: { local_path: string; wechat_url: string; uploaded_at: string }[];
  publish: { draft_media_id: string; published_at: string; status: string };
}

async function main() {
  const args = parseCli();
  const { dir, dryRun } = args;
  const paths = workspacePaths(dir);

  // 读取 publish.json
  const publish = await readJson<PublishJson>(paths.publishJson);
  if (!publish) {
    console.error("错误：publish.json 不存在，请先运行 wechat-upload-cover");
    process.exit(1);
  }

  // 验证必填字段
  const missing: string[] = [];
  if (!publish.meta.title) missing.push("meta.title");
  if (!publish.cover.media_id) missing.push("cover.media_id");

  // 自动填充可推断字段
  if (!publish.meta.author) {
    publish.meta.author = env("WECHAT_AUTHOR", "");
  }

  if (missing.length > 0) {
    console.error(`错误：publish.json 缺失必填字段: ${missing.join(", ")}`);
    console.error("请确保 content-analyzer 和 wechat-upload-cover 已正确执行");
    process.exit(1);
  }

  // 读取最终 HTML
  const htmlContent = await readText(paths.articleWechat);
  if (!htmlContent) {
    console.error("错误：article-wechat.html 不存在，请先运行 wechat-upload-content");
    process.exit(1);
  }

  // 自动生成摘要（截取正文前54字）
  if (!publish.meta.digest) {
    // 从 HTML 中提取纯文本
    const plainText = htmlContent.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    publish.meta.digest = plainText.slice(0, 54);
  }

  console.log("📋 发布信息：");
  console.log(`   标题: ${publish.meta.title}`);
  console.log(`   作者: ${publish.meta.author}`);
  console.log(`   摘要: ${publish.meta.digest}`);
  console.log(`   封面: ${publish.cover.media_id}`);
  console.log(`   正文图: ${publish.content_images.length} 张`);
  console.log(`   HTML 大小: ${htmlContent.length} 字符`);

  if (htmlContent.length > 20000) {
    console.warn(`⚠️  HTML 正文超过微信 20000 字符限制（当前 ${htmlContent.length}），可能被截断`);
  }

  if (dryRun) {
    console.log("\n🏃 dry-run 模式：跳过实际推送");
    publish.publish.draft_media_id = "dry-run-draft-media-id";
    publish.publish.status = "dry-run";
    await writeJson(paths.publishJson, publish);
    console.log("✅ publish.json 已更新（dry-run）");
    return;
  }

  console.log("\n📤 推送至微信草稿箱...");

  try {
    const draftMediaId = await addDraft({
      title: publish.meta.title,
      author: publish.meta.author,
      digest: publish.meta.digest,
      content: htmlContent,
      thumb_media_id: publish.cover.media_id,
    });

    publish.publish.draft_media_id = draftMediaId;
    publish.publish.published_at = new Date().toISOString();
    publish.publish.status = "draft";
    await writeJson(paths.publishJson, publish);

    console.log(`✅ 草稿推送成功！`);
    console.log(`   draft_media_id: ${draftMediaId}`);
    console.log(`   请登录微信公众号后台查看草稿箱`);
  } catch (err) {
    const error = err as Error;
    console.error(`❌ 推送失败: ${error.message}`);
    console.error(`   article-wechat.html 已保留，可手动复制发布`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("❌ post-to-wechat 执行失败:", err.message);
  process.exit(1);
});
