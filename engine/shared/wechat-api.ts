import { env } from "./env";

let cachedToken: { token: string; expiresAt: number } | null = null;

/** 获取微信 access_token（自动缓存和刷新） */
export async function getAccessToken(): Promise<string> {
  const now = Date.now();

  if (cachedToken && cachedToken.expiresAt > now + 60_000) {
    return cachedToken.token;
  }

  const appId = env("WECHAT_APP_ID");
  const appSecret = env("WECHAT_APP_SECRET");
  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${appId}&secret=${appSecret}`;

  const res = await fetch(url);
  const data = (await res.json()) as { access_token?: string; expires_in?: number; errcode?: number; errmsg?: string };

  if (data.errcode) {
    const msg = `${data.errcode} ${data.errmsg}`;
    if (data.errcode === 40164) {
      throw new Error(
        `微信 API 调用被拒绝（IP 白名单限制）：${msg}\n` +
        `  → 解决方法：登录微信公众号后台 → 设置与开发 → 基本配置 → IP白名单，添加当前服务器 IP`
      );
    }
    throw new Error(`微信获取 access_token 失败: ${msg}`);
  }

  cachedToken = {
    token: data.access_token!,
    expiresAt: now + (data.expires_in! - 60) * 1000,
  };

  return cachedToken.token;
}

/** 从路径提取文件名 */
function basename(p: string): string {
  return p.replace(/\\/g, "/").split("/").pop() ?? "image.png";
}

/** 上传正文图片至微信（返回 URL，用于替换 HTML 中的 img src） */
export async function uploadContentImage(imagePath: string): Promise<string> {
  const token = await getAccessToken();
  const url = `https://api.weixin.qq.com/cgi-bin/media/uploadimg?access_token=${token}`;

  const file = Bun.file(imagePath);
  const formData = new FormData();
  formData.append("media", file, basename(imagePath));

  const res = await fetch(url, { method: "POST", body: formData });
  const data = (await res.json()) as { url?: string; errcode?: number; errmsg?: string };

  if (data.errcode) {
    throw new Error(`正文图上传失败 [${imagePath}]: ${data.errcode} ${data.errmsg}`);
  }

  return data.url!;
}

/** 上传封面图至微信永久素材（返回 media_id，用于 draft/add 的 thumb_media_id） */
export async function uploadCoverImage(imagePath: string): Promise<string> {
  const token = await getAccessToken();
  const url = `https://api.weixin.qq.com/cgi-bin/material/add_material?access_token=${token}&type=image`;

  const file = Bun.file(imagePath);
  const formData = new FormData();
  formData.append("media", file, basename(imagePath));

  const res = await fetch(url, { method: "POST", body: formData });
  const data = (await res.json()) as { media_id?: string; errcode?: number; errmsg?: string };

  if (data.errcode) {
    throw new Error(`封面图上传失败 [${imagePath}]: ${data.errcode} ${data.errmsg}`);
  }

  return data.media_id!;
}

/** 提交草稿至微信草稿箱 */
export async function addDraft(article: {
  title: string;
  author: string;
  digest: string;
  content: string;
  thumb_media_id: string;
}): Promise<string> {
  const token = await getAccessToken();
  const url = `https://api.weixin.qq.com/cgi-bin/draft/add?access_token=${token}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      articles: [
        {
          title: article.title,
          author: article.author,
          digest: article.digest,
          content: article.content,
          thumb_media_id: article.thumb_media_id,
          need_open_comment: 0,
          only_fans_can_comment: 0,
        },
      ],
    }),
  });

  const data = (await res.json()) as { media_id?: string; errcode?: number; errmsg?: string };

  if (data.errcode) {
    throw new Error(`推送草稿失败: ${data.errcode} ${data.errmsg}`);
  }

  return data.media_id!;
}
