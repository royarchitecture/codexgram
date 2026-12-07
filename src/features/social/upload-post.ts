import { randomUUID } from "expo-crypto";
import { File, FileMode, Paths, UploadType } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { ImagePickerAsset } from "expo-image-picker";
import { createVideoPlayer } from "expo-video";
import { Platform } from "react-native";

import { encodeUploadMetadata, maxPhotoBytes, maxVideoBytes, maxVideoDuration } from "../../../shared/social";

const siteUrl = process.env.EXPO_PUBLIC_CONVEX_SITE_URL;

export function validateMedia(asset: ImagePickerAsset) {
  const video = asset.type === "video";
  const size = asset.fileSize ?? asset.file?.size ?? (Platform.OS === "web" ? undefined : new File(asset.uri).size);
  if ((size !== undefined && (size <= 0 || size > (video ? maxVideoBytes : maxPhotoBytes))) ||
      (video && asset.duration !== null && asset.duration !== undefined && asset.duration > maxVideoDuration * 1000)) {
    throw new Error("Choose a photo up to 10 MB, or a video up to 30 seconds and 25 MB.");
  }
}

async function videoCover(uri: string) {
  const player = createVideoPlayer(null);
  try {
    await player.replaceAsync(uri);
    const [thumbnail] = await player.generateThumbnailsAsync(0, { maxWidth: 384, maxHeight: 384 });
    if (!thumbnail) return undefined;
    const context = ImageManipulator.manipulate(thumbnail);
    try {
      const image = await context.renderAsync();
      try {
        const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
        try {
          new File(saved.uri).delete();
        } catch {
          // The generated cover still has its in-memory bytes.
        }
        return saved.base64;
      } finally {
        image.release();
      }
    } finally {
      context.release();
      thumbnail.release();
    }
  } catch {
    return undefined;
  } finally {
    player.release();
  }
}

type Upload = {
  asset: ImagePickerAsset;
  caption: string;
  id: string;
  token: string;
  signal: AbortSignal;
  progress: (value: number) => void;
};

export async function uploadPost({ asset, caption, id, token, signal, progress }: Upload) {
  if (!siteUrl) throw new Error("The Convex site URL is missing from this build.");
  validateMedia(asset);
  const url = new URL("/posts/upload", siteUrl);
  url.searchParams.set("id", id);
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" };

  const response = Platform.OS === "web"
    ? await webUpload(url.href, asset, caption, headers, signal, progress)
    : await nativeUpload(url.href, asset, caption, headers, signal, progress);
  if (response.status >= 200 && response.status < 300) return;
  const fallback = response.status === 401 ? "Your session expired. Try submitting again." : "Couldn’t submit the post. Try again.";
  let message = fallback;
  try {
    const result = JSON.parse(response.body);
    if (typeof result.error === "string") message = result.error;
  } catch {
    // Network and platform errors may return a non-JSON response.
  }
  throw new Error(message);
}

async function nativeUpload(
  url: string, asset: ImagePickerAsset, caption: string, headers: Record<string, string>,
  signal: AbortSignal, progress: Upload["progress"],
) {
  const thumbnail = asset.type === "video" ? await videoCover(asset.uri) : undefined;
  if (signal.aborted) throw new Error("Upload canceled.");
  const payload = new File(Paths.cache, `codexgram-upload-${randomUUID()}.bin`);
  payload.create();
  try {
    const target = payload.open(FileMode.WriteOnly);
    try {
      await target.writeBytes(encodeUploadMetadata(caption, thumbnail));
      const source = new File(asset.uri).open(FileMode.ReadOnly);
      try {
        while (!signal.aborted) {
          const chunk = await source.readBytes(512 * 1024);
          if (!chunk.byteLength) break;
          await target.writeBytes(chunk);
        }
      } finally {
        source.close();
      }
    } finally {
      target.close();
    }
    if (signal.aborted) throw new Error("Upload canceled.");
    const task = payload.createUploadTask(url, {
      headers,
      uploadType: UploadType.BINARY_CONTENT,
      sessionType: "foreground",
      signal,
      onProgress: ({ bytesSent, totalBytes }) => {
        if (totalBytes > 0) progress(Math.min(1, bytesSent / totalBytes));
      },
    });
    return await task.uploadAsync();
  } finally {
    payload.delete();
  }
}

function webUpload(
  url: string, asset: ImagePickerAsset, caption: string, headers: Record<string, string>,
  signal: AbortSignal, progress: Upload["progress"],
) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    if (!asset.file || signal.aborted) {
      reject(new Error("Choose a photo or video again."));
      return;
    }
    const body = new Blob([encodeUploadMetadata(caption), asset.file], { type: "application/octet-stream" });
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    request.open("POST", url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.timeout = 120_000;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(event.loaded / event.total);
    };
    request.onload = () => resolve({ status: request.status, body: request.responseText });
    request.onerror = request.ontimeout = () => reject(new Error("Couldn’t upload. Check your connection and try again."));
    request.onabort = () => reject(new Error("Upload canceled."));
    request.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort);
    request.send(body);
  });
}
