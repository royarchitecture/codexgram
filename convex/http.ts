import { httpRouter } from "convex/server";

import { maxUploadMetadataBytes, maxVideoBytes } from "../shared/social";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import { inspectMedia } from "./media";
import { validRequestId } from "./model";
import { readUpload } from "./uploadStream";

const http = httpRouter();
const maxThumbnailCharacters = 400_000;

function cors(request: Request) {
  return {
    "Access-Control-Allow-Origin": request.headers.get("Origin") ?? "*",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Range",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges",
    "Cache-Control": "private, no-store",
    "Vary": "Origin",
  };
}

function json(request: Request, body: object, status: number) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors(request), "Content-Type": "application/json" },
  });
}

const options = httpAction(async (_ctx, request) => new Response(null, { status: 204, headers: cors(request) }));

http.route({ path: "/posts/upload", method: "OPTIONS", handler: options });
http.route({
  path: "/posts/upload",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!(await ctx.auth.getUserIdentity())) return json(request, { error: "Sign in to submit a post." }, 401);
    const requestId = new URL(request.url).searchParams.get("id") ?? "";
    if (!validRequestId(requestId)) return json(request, { error: "Invalid submission." }, 400);
    const target = await ctx.runQuery(internal.posts.uploadTarget, { requestId }).catch(() => null);
    if (!target) return json(request, { error: "Choose a username before submitting." }, 403);
    if (target.existingId) return json(request, { id: target.existingId }, 200);

    const maxRequestBytes = 4 + maxUploadMetadataBytes + maxVideoBytes;
    if (Number(request.headers.get("Content-Length")) > maxRequestBytes) {
      return json(request, { error: "This file is too large." }, 413);
    }
    const parsed = request.body ? await readUpload(request.body) : null;
    if (!parsed) return json(request, { error: "Choose a photo or video and use a caption up to 500 characters." }, 400);
    const { file, caption, cover, type } = parsed;
    let mediaId: Id<"_storage"> | undefined;
    let thumbnailId: Id<"_storage"> | undefined;
    let created = false;
    try {
      const url = await ctx.storage.generateUploadUrl();
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": type }, body: file })
        .catch((error: unknown) => { if (parsed.isTooLarge()) return null; throw error; });
      if (parsed.isTooLarge()) return json(request, { error: "This file is too large." }, 413);
      if (!response?.ok) return json(request, { error: "Couldn’t store the media. Try again." }, 502);
      const { storageId } = await response.json() as { storageId: Id<"_storage"> };
      mediaId = storageId;
      const media = await ctx.runAction(internal.validateUpload.validate, { storageId });
      if (!media) {
        return json(request, { error: "Choose a JPEG, PNG, WebP, or HEIC/HEIF photo up to 10 MB, or an MP4 or MOV video up to 30 seconds and 25 MB." }, 400);
      }
      const thumbnail = media.kind === "video" && cover ? await decodeThumbnail(cover) : null;
      if (thumbnail) thumbnailId = await ctx.storage.store(thumbnail);
      const result = await ctx.runMutation(internal.posts.saveSubmission, {
        authorId: target.authorId,
        requestId, caption, mediaId, thumbnailId, kind: media.kind,
        duration: media.kind === "video" ? media.duration : undefined,
      });
      created = result.created;
      return json(request, { id: result.id }, created ? 201 : 200);
    } finally {
      if (!created) {
        if (mediaId) await ctx.storage.delete(mediaId);
        if (thumbnailId) await ctx.storage.delete(thumbnailId);
      }
    }
  }),
});

async function decodeThumbnail(encoded: string) {
  if (encoded.length > maxThumbnailCharacters) return null;
  try {
    const decoded = atob(encoded);
    const buffer = Uint8Array.from(decoded, (char) => char.charCodeAt(0));
    const thumbnail = new Blob([buffer], { type: "image/jpeg" });
    return (await inspectMedia(thumbnail))?.type === "image/jpeg" ? thumbnail : null;
  } catch {
    return null;
  }
}

http.route({ path: "/posts/media", method: "OPTIONS", handler: options });
http.route({
  path: "/posts/media",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const id = new URL(request.url).searchParams.get("id");
    const mediaId = id ? await ctx.runQuery(internal.posts.privateMedia, { id }) : null;
    const file = mediaId ? await ctx.storage.get(mediaId) : null;
    if (!file) return new Response(null, { status: 404, headers: cors(request) });

    const headers = { ...cors(request), "Content-Type": file.type, "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes" };
    const range = request.headers.get("Range");
    if (!range) return new Response(file, { headers });
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      const start = match[1] ? Number(match[1]) : Math.max(0, file.size - Number(match[2]));
      const end = match[1] && match[2] ? Math.min(Number(match[2]), file.size - 1) : file.size - 1;
      if (start <= end) return new Response(file.slice(start, end + 1), {
        status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${file.size}` },
      });
    }
    return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${file.size}` } });
  }),
});

export default http;
