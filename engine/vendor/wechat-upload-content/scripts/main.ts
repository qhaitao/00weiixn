import { parseCli } from "../../../shared/cli";
import { readText, writeText, readJson, writeJson, workspacePaths } from "../../../shared/fs";
import { uploadContentImage } from "../../../shared/wechat-api";
import { resolve } from "path";

interface ContentImage {
  local_path: string;
  wechat_url: string;
  uploaded_at: string;
}

interface PublishJson {
  meta: { title: string; author: string; digest: string; created_at: string };
  cover: { local_path: string; media_id: string; uploaded_at: string };
  content_images: ContentImage[];
  publish: { draft_media_id: string; published_at: string; status: string };
}

function extractImagePaths(html: string): string[] {
  const regex = /src="(imgs\/[^"]+)"/g;
  const paths: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    paths.push(match[1]);
  }
  return paths;
}

async function main() {
  const args = parseCli();
  const { dir, dryRun } = args;
  const paths = workspacePaths(dir);

  let html = await readText(paths.articleHtml);
  if (!html) {
    console.error("错误：article.html 不存在，请先运行 markdown-to-html");
    process.exit(1);
  }

  const imgPaths = extractImagePaths(html);
  console.log(`🔍 发现 ${imgPaths.length} 张正文图片`);

  if (imgPaths.length === 0) {
    await writeText(paths.articleWechat, html);
    console.log("✅ 无正文图片，article-wechat.html 直接复制");
    return;
  }

  const publish = (await readJson<PublishJson>(paths.publishJson)) || {
    meta: { title: "", author: "", digest: "", created_at: "" },
    cover: { local_path: "", media_id: "", uploaded_at: "" },
    content_images: [] as ContentImage[],
    publish: { draft_media_id: "", published_at: "", status: "pending" },
  };

  // 保留已有的 content_images 条目（含有效 wechat_url），避免重跑时丢失
  const existingMap = new Map<string, ContentImage>(
    publish.content_images.map((img) => [img.local_path, img])
  );
  publish.content_images = [];
  const failed: string[] = [];

  for (const imgPath of imgPaths) {
    const absPath = resolve(dir, imgPath);
    const existing = existingMap.get(imgPath);

    // 已有有效 URL，直接复用，跳过上传
    if (existing?.wechat_url) {
      console.log(`⏭️  复用已上传: ${imgPath}`);
      html = html.replace(`src="${imgPath}"`, `src="${existing.wechat_url}"`);
      publish.content_images.push(existing);
      continue;
    }

    console.log(`📤 上传: ${imgPath}`);

    if (dryRun) {
      const fakeUrl = `https://mmbiz.qpic.cn/dry-run/${imgPath}`;
      html = html.replace(`src="${imgPath}"`, `src="${fakeUrl}"`);
      publish.content_images.push({
        local_path: imgPath,
        wechat_url: fakeUrl,
        uploaded_at: new Date().toISOString(),
      });
      continue;
    }

    let wechatUrl = "";
    let lastErr: Error | null = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        wechatUrl = await uploadContentImage(absPath);
        break;
      } catch (err) {
        lastErr = err as Error;
        console.error(`   第 ${attempt} 次失败: ${lastErr.message}`);
        if (attempt < 3) await Bun.sleep(2000);
      }
    }

    if (wechatUrl) {
      html = html.replace(`src="${imgPath}"`, `src="${wechatUrl}"`);
      publish.content_images.push({
        local_path: imgPath,
        wechat_url: wechatUrl,
        uploaded_at: new Date().toISOString(),
      });
      console.log(`   ✅ 成功`);
    } else {
      failed.push(imgPath);
      // 保留原有条目（即使 wechat_url 为空），不丢失结构
      publish.content_images.push(existing ?? {
        local_path: imgPath,
        wechat_url: "",
        uploaded_at: "",
      });
      console.error(`   ⚠️  跳过（3次均失败）: ${lastErr?.message}`);
    }
  }

  await writeText(paths.articleWechat, html);
  await writeJson(paths.publishJson, publish);

  if (failed.length > 0) {
    console.log(`\n⚠️  ${failed.length} 张图片上传失败，需手动处理：`);
    failed.forEach((f) => console.log(`   - ${f}`));
  } else {
    console.log(`\n✅ 全部正文图上传成功，article-wechat.html 已生成`);
  }
}

main().catch((err) => {
  console.error("❌ wechat-upload-content 执行失败:", err.message);
  process.exit(1);
});
