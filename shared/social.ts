export const usernamePattern = /^[a-z0-9_]{3,24}$/;
export const maxCaptionLength = 500;
export const maxCommentLength = 500;
export const maxPhotoBytes = 10_000_000;
export const maxVideoBytes = 25_000_000;
export const maxVideoDuration = 30;
export const maxUploadMetadataBytes = 405_000;

export function encodeUploadMetadata(caption: string, thumbnail?: string) {
  const metadata = new TextEncoder().encode(JSON.stringify({ caption, thumbnail }));
  const prefix = new Uint8Array(4 + metadata.byteLength);
  new DataView(prefix.buffer).setUint32(0, metadata.byteLength);
  prefix.set(metadata, 4);
  return prefix;
}
