import { parseCli } from "../../../shared/cli";
import { readJson, writeJson, workspacePaths } from "../../../shared/fs";
import { uploadCoverImage } from "../../../shared/wechat-api";
import { exists } from "fs/promises";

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

  if (!(await exists(paths.cover))) {
    console.error("错误：imgs/cover.png 不存在，封面图为必须项");
    process.exit(1);
  }

  // 读取或初始化 publish.json
  let publish = await readJson<PublishJson>(paths.publishJson);
  if (!publish) {
    publish = {
      meta: { title: "", author: "", digest: "", created_at: new Date().toISOString() },
      cover: { local_path: "imgs/cover.png", media_id: "", uploaded_at: "" },
      content_images: [],
      publish: { draft_media_id: "", published_at: "", status: "pending" },
    };
  }

  if (dryRun) {
    console.log("🏃 dry-run 模式：跳过实际上传");
    publish.cover.media_id = "dry-run-media-id";
    publish.cover.uploaded_at = new Date().toISOString();
    await writeJson(paths.publishJson, publish);
    console.log("✅ publish.json 已更新（dry-run）");
    return;
  }

  console.log("📤 上传封面图至微信永久素材...");

  let mediaId = "";
  let lastErr: Error | null = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      mediaId = await uploadCoverImage(paths.cover);
      break;
    } catch (err) {
      lastErr = err as Error;
      console.error(`   第 ${attempt} 次上传失败: ${lastErr.message}`);
      if (attempt < 3) await Bun.sleep(2000);
    }
  }

  if (!mediaId) {
    console.error(`❌ 封面图上传失败（已重试 3 次）: ${lastErr?.message}`);
    process.exit(1);
  }

  publish.cover.media_id = mediaId;
  publish.cover.uploaded_at = new Date().toISOString();
  await writeJson(paths.publishJson, publish);

  console.log(`✅ 封面图上传成功`);
  console.log(`   media_id: ${mediaId}`);
}

main().catch((err) => {
  console.error("❌ wechat-upload-cover 执行失败:", err.message);
  process.exit(1);
});
