import { maxPhotoBytes, maxVideoBytes, maxVideoDuration } from "../shared/social";

type Box = { type: string; start: number; end: number };

async function read(file: Blob, start: number, end: number) {
  return new DataView(await file.slice(start, end).arrayBuffer());
}

function tag(bytes: DataView, offset: number) {
  return String.fromCharCode(...new Uint8Array(bytes.buffer, offset, 4));
}

async function* boxes(file: Blob, start: number, end: number, budget: { remaining: number }): AsyncGenerator<Box> {
  while (start + 8 <= end && budget.remaining > 0) {
    budget.remaining--;
    const bytes = await read(file, start, Math.min(start + 16, end));
    const type = tag(bytes, 4);
    let header = 8;
    let size = bytes.getUint32(0);
    if (size === 1) {
      if (bytes.byteLength < 16) return;
      size = Number(bytes.getBigUint64(8));
      header = 16;
    } else if (size === 0) {
      size = end - start;
    }
    if (size < header || start + size > end) return;
    yield { type, start: start + header, end: start + size };
    start += size;
  }
}

async function durationInSeconds(file: Blob, box: Box) {
  if (box.end - box.start < 20) return NaN;
  const bytes = await read(file, box.start, Math.min(box.start + 32, box.end));
  const version = bytes.getUint8(0);
  if (version > 1 || (version === 1 && bytes.byteLength < 32)) return NaN;
  const offset = version === 1 ? 20 : 12;
  const timescale = bytes.getUint32(offset);
  const duration = version === 1 ? Number(bytes.getBigUint64(offset + 4)) : bytes.getUint32(offset + 4);
  return duration / timescale;
}

async function videoDuration(file: Blob, movie: Box, budget: { remaining: number }) {
  let duration = NaN;
  let hasVideo = false;
  let longestTrack = 0;
  for await (const box of boxes(file, movie.start, movie.end, budget)) {
    if (box.type === "mvhd") duration = await durationInSeconds(file, box);
    if (box.type !== "trak") continue;
    for await (const media of boxes(file, box.start, box.end, budget)) {
      if (media.type !== "mdia") continue;
      let video = false;
      let trackDuration = NaN;
      for await (const child of boxes(file, media.start, media.end, budget)) {
        if (child.type === "hdlr" && child.end - child.start >= 12) {
          video = tag(await read(file, child.start + 8, child.start + 12), 0) === "vide";
        }
        if (child.type === "mdhd") trackDuration = await durationInSeconds(file, child);
      }
      if (video) {
        hasVideo = true;
        longestTrack = Math.max(longestTrack, trackDuration);
      }
    }
  }
  return hasVideo && budget.remaining > 0 ? Math.max(duration, longestTrack) : NaN;
}

export function sniffMediaType(bytes: DataView) {
  let photoType: string | undefined;
  if (bytes.getUint16(0) === 0xffd8 && bytes.getUint8(2) === 0xff) photoType = "image/jpeg";
  else if (bytes.getUint32(0) === 0x89504e47 && bytes.getUint32(4) === 0x0d0a1a0a) photoType = "image/png";
  else if (tag(bytes, 0) === "RIFF" && tag(bytes, 8) === "WEBP") photoType = "image/webp";
  else if (tag(bytes, 4) === "ftyp" && bytes.byteLength >= 12) {
    const brand = tag(bytes, 8);
    if (["heic", "heix", "hevc", "hevx"].includes(brand)) photoType = "image/heic";
    else if (["mif1", "msf1"].includes(brand)) photoType = "image/heif";
  }
  if (photoType) return photoType;
  return (tag(bytes, 4) === "ftyp" && tag(bytes, 8) !== "qt  ") ? "video/mp4" : "video/quicktime";
}

export async function inspectMedia(file: Blob) {
  if (file.size < 12 || file.size > maxVideoBytes) return null;
  const type = sniffMediaType(await read(file, 0, 12));
  if (type.startsWith("image/")) return file.size <= maxPhotoBytes ? { kind: "photo" as const, type } : null;

  // Read the container headers directly so a large video stays in Blob storage.
  const budget = { remaining: 2048 };
  let movie: Box | undefined;
  let hasMediaData = false;
  for await (const box of boxes(file, 0, file.size, budget)) {
    if (box.type === "moov") movie = box;
    if (box.type === "mdat") hasMediaData = true;
  }
  if (!movie || !hasMediaData) return null;
  const duration = await videoDuration(file, movie, budget);
  return duration > 0 && duration <= maxVideoDuration ? { kind: "video" as const, type, duration } : null;
}
