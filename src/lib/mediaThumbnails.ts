// ============================================
// TASKLYN — Client-side thumbnails for attachments
// Small JPEGs (≤ 360 px) generated before upload so task cards never
// have to download original photos or videos.
// ============================================

const THUMB_MAX_SIDE = 360;
const THUMB_QUALITY = 0.72;
/** Viewer copy of big photos: sharp on any screen, a fraction of the bytes. */
const PREVIEW_MAX_SIDE = 2048;
const PREVIEW_QUALITY = 0.86;
/** Only photos bigger than this get a preview copy. */
const PREVIEW_MIN_BYTES = 1.5 * 1024 * 1024;

function canvasToJpeg(canvas: HTMLCanvasElement, quality = THUMB_QUALITY): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", quality));
}

function drawScaled(
  source: CanvasImageSource,
  w: number,
  h: number,
  maxSide = THUMB_MAX_SIDE,
): HTMLCanvasElement | null {
  if (!w || !h) return null;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Decode an image without freezing the page: createImageBitmap decodes off
 * the main thread (and honours EXIF orientation). Falls back to <img>.
 */
async function decodeImage(
  file: Blob,
): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void } | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // Fall through (e.g. HEIC on Chrome, old Safari)
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.decoding = "async";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode"));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    return null; // e.g. HEIC on browsers that cannot decode it
  }
}

async function resizeImage(file: Blob, maxSide: number, quality: number): Promise<Blob | null> {
  const decoded = await decodeImage(file);
  if (!decoded) return null;
  try {
    const canvas = drawScaled(decoded.source, decoded.width, decoded.height, maxSide);
    return canvas ? await canvasToJpeg(canvas, quality) : null;
  } finally {
    decoded.close();
  }
}

export async function createImageThumbnail(file: Blob): Promise<Blob | null> {
  return resizeImage(file, THUMB_MAX_SIDE, THUMB_QUALITY);
}

/**
 * Lighter JPEG of a large photo for the full-screen viewer. Returns null
 * when the original is already light (the viewer then uses it directly),
 * for GIFs (animation) or when the browser cannot decode the format.
 */
export async function createImagePreview(file: File): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  if (!file.type.startsWith("image/") || file.type === "image/gif") return null;
  if (file.size < PREVIEW_MIN_BYTES) return null;
  const blob = await resizeImage(file, PREVIEW_MAX_SIDE, PREVIEW_QUALITY);
  // Only worth keeping if it is clearly lighter than the original.
  return blob && blob.size < file.size * 0.8 ? blob : null;
}

export async function createVideoThumbnail(file: Blob, timeoutMs = 8000): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.crossOrigin = "anonymous";
  try {
    const frame = await new Promise<HTMLCanvasElement | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), timeoutMs);
      const done = (c: HTMLCanvasElement | null) => {
        clearTimeout(timer);
        resolve(c);
      };
      video.onloadedmetadata = () => {
        const t = Number.isFinite(video.duration) ? Math.min(1, video.duration * 0.1) : 0.1;
        video.currentTime = Math.max(0.05, t);
      };
      video.onseeked = () => done(drawScaled(video, video.videoWidth, video.videoHeight));
      video.onerror = () => done(null);
      video.src = url;
    });
    return frame ? await canvasToJpeg(frame) : null;
  } catch {
    return null;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Thumbnail for images and videos; null for documents or on failure. */
export async function createThumbnail(file: File): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  if (file.type.startsWith("image/")) {
    if (file.type === "image/gif") return null; // keep animation; small anyway
    return createImageThumbnail(file);
  }
  if (file.type.startsWith("video/")) return createVideoThumbnail(file);
  return null;
}
