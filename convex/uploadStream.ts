import { maxCaptionLength, maxPhotoBytes, maxUploadMetadataBytes, maxVideoBytes } from "../shared/social";
import { sniffMediaType } from "./media";

export async function readUpload(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  let buffered: Uint8Array = new Uint8Array();
  let size = 0;
  let tooLarge = false;

  async function pullPart() {
    const part = await reader.read();
    if (part.done) return null;
    size += part.value.byteLength;
    if (size > 4 + maxUploadMetadataBytes + maxVideoBytes) {
      tooLarge = true;
      await reader.cancel();
      throw new Error("Upload exceeds size limit.");
    }
    return part.value;
  }

  async function readExactly(length: number) {
    const result = new Uint8Array(length);
    for (let offset = 0; offset < result.length;) {
      if (!buffered.length) {
        const next = await pullPart();
        if (!next) throw new Error("Incomplete upload.");
        buffered = next;
      }
      const part = buffered.subarray(0, result.length - offset);
      result.set(part, offset);
      offset += part.length;
      buffered = buffered.subarray(part.length);
    }
    return result;
  }

  try {
    const prefix = await readExactly(4);
    const length = new DataView(prefix.buffer).getUint32(0);
    if (length > maxUploadMetadataBytes) throw new Error("Upload metadata exceeds size limit.");
    const metadata: unknown = JSON.parse(new TextDecoder().decode(await readExactly(length)));
    if (!metadata || typeof metadata !== "object" || !("caption" in metadata) ||
        typeof metadata.caption !== "string" || metadata.caption.trim().length > maxCaptionLength) {
      throw new Error("Invalid caption.");
    }
    const cover = "thumbnail" in metadata && typeof metadata.thumbnail === "string" ? metadata.thumbnail : undefined;
    const header = await readExactly(12);
    const type = sniffMediaType(new DataView(header.buffer));
    let fileSize = header.length + buffered.length;
    const maxSize = type.startsWith("image/") ? maxPhotoBytes : maxVideoBytes;
    if (fileSize > maxSize) throw new Error("Media file exceeds size limit.");
    const file = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(header);
        if (buffered.length) controller.enqueue(buffered);
        buffered = new Uint8Array();
      },
      async pull(controller) {
        const part = await pullPart();
        if (!part) {
          controller.close();
          return;
        }
        fileSize += part.byteLength;
        if (fileSize > maxSize) {
          tooLarge = true;
          await reader.cancel();
          controller.error(new Error("Media file exceeds size limit."));
          return;
        }
        controller.enqueue(part);
      },
      cancel: () => reader.cancel(),
    });
    return { file, caption: metadata.caption.trim(), cover, type, isTooLarge: () => tooLarge };
  } catch {
    await reader.cancel();
    return null;
  }
}
