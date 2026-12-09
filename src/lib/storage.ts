// ============================================
// TASKLYN — Firebase Storage Helpers
// Real Storage upload/delete with deterministic
// paths and a safe fallback for legacy data URLs.
// ============================================

import {
  ref,
  uploadBytes,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
  type UploadTask,
} from "firebase/storage";
import { storage, auth } from "./firebase";
import { nanoid } from "nanoid";
import { createThumbnail, createImagePreview } from "./mediaThumbnails";

/**
 * Translate Firebase Storage errors into specific Spanish messages. Not every
 * failure is a permissions problem: auth, quota/billing, bucket configuration
 * and network errors are reported separately so they can be diagnosed.
 */
export function describeStorageError(error: unknown, fileName?: string): string {
  const code = (error as { code?: string })?.code || "";
  const status = (error as { status_?: number; customData?: { serverResponse?: string } })?.status_;
  const prefix = fileName ? `${fileName}: ` : "";
  // Diagnostic detail in the console (code + HTTP status + server response)
  console.error("[storage]", code, status, (error as { customData?: unknown })?.customData || error);
  switch (code) {
    case "storage/unauthenticated":
      return `${prefix}Tu sesión expiró. Vuelve a iniciar sesión e inténtalo de nuevo.`;
    case "storage/unauthorized":
      return auth.currentUser
        ? `${prefix}No tienes permiso para subir archivos aquí. Verifica que sigues siendo miembro de la lista o del equipo (el rol "Solo lectura" no puede subir archivos).`
        : `${prefix}Debes iniciar sesión para subir archivos.`;
    case "storage/quota-exceeded":
      return `${prefix}Se superó la cuota de almacenamiento del proyecto (revisa el plan de facturación de Firebase).`;
    case "storage/project-not-found":
    case "storage/bucket-not-found":
    case "storage/no-default-bucket":
      return `${prefix}El almacenamiento de archivos no está configurado correctamente (bucket no encontrado).`;
    case "storage/retry-limit-exceeded":
    case "storage/server-file-wrong-size":
      return `${prefix}Se perdió la conexión durante la subida. Inténtalo nuevamente.`;
    case "storage/canceled":
      return `${prefix}Subida cancelada.`;
    case "storage/invalid-checksum":
      return `${prefix}El archivo llegó dañado. Inténtalo nuevamente.`;
    default:
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return `${prefix}Sin conexión a internet. Inténtalo nuevamente cuando vuelvas a estar en línea.`;
      }
      if (status === 402) {
        return `${prefix}El proyecto de Firebase requiere un plan de facturación activo para almacenar archivos.`;
      }
      return `${prefix}No se pudo subir el archivo. Inténtalo nuevamente.`;
  }
}

/**
 * Pause / resume / cancel handle for one logical upload (the original file
 * plus its thumbnail and preview). Create it in the UI, pass it down to the
 * upload helpers, and call its methods from buttons. Actions issued before
 * the Storage task exists are applied as soon as it starts.
 */
export class UploadController {
  private tasks = new Set<UploadTask>();
  private pausedFlag = false;
  private cancelledFlag = false;
  private listeners = new Set<() => void>();

  /** Internal: called by the upload helpers for every Storage task. */
  attach(task: UploadTask): void {
    this.tasks.add(task);
    if (this.cancelledFlag) task.cancel();
    else if (this.pausedFlag) task.pause();
  }

  /** Internal: called when a Storage task settles. */
  detach(task: UploadTask): void {
    this.tasks.delete(task);
  }

  get paused(): boolean {
    return this.pausedFlag;
  }

  get cancelled(): boolean {
    return this.cancelledFlag;
  }

  pause(): void {
    if (this.cancelledFlag || this.pausedFlag) return;
    this.pausedFlag = true;
    this.tasks.forEach((t) => t.pause());
    this.emit();
  }

  resume(): void {
    if (this.cancelledFlag || !this.pausedFlag) return;
    this.pausedFlag = false;
    this.tasks.forEach((t) => t.resume());
    this.emit();
  }

  cancel(): void {
    if (this.cancelledFlag) return;
    this.cancelledFlag = true;
    this.pausedFlag = false;
    this.tasks.forEach((t) => t.cancel());
    this.emit();
  }

  /** Throws a "canceled" error when the user cancelled (between steps). */
  throwIfCancelled(fileName?: string): void {
    if (this.cancelledFlag) throw new UploadCancelledError(fileName);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }
}

/** Raised when the user cancels an upload: not a failure to report. */
export class UploadCancelledError extends Error {
  readonly canceled = true;
  constructor(fileName?: string) {
    super(`${fileName ? `${fileName}: ` : ""}Subida cancelada.`);
    this.name = "UploadCancelledError";
  }
}

export function isUploadCancelled(error: unknown): boolean {
  return (
    error instanceof UploadCancelledError ||
    (error as { canceled?: boolean })?.canceled === true ||
    (error as { code?: string })?.code === "storage/canceled"
  );
}

/**
 * Run `worker` over `items` with at most `limit` in flight. Each worker
 * handles its own errors; the queue never stops early.
 */
export async function runUploadQueue<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const index = next++;
      await worker(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

/**
 * Resumable upload with progress; rejects with a translated Error. Large
 * files are sent in chunks by the SDK (which also retries on flaky
 * networks), so there is no size limit here and the UI never blocks.
 */
function resumableUpload(
  path: string,
  data: Blob,
  contentType: string,
  onProgress?: (progress: number) => void,
  fileName?: string,
  controller?: UploadController,
): Promise<string> {
  if (controller?.cancelled) return Promise.reject(new UploadCancelledError(fileName));
  const storageRef = ref(storage, path);
  const task = uploadBytesResumable(storageRef, data, {
    contentType,
    cacheControl: "private, max-age=31536000",
  });
  controller?.attach(task);
  return new Promise<string>((resolve, reject) => {
    task.on(
      "state_changed",
      (snap) => {
        if (onProgress && snap.totalBytes > 0) {
          onProgress((snap.bytesTransferred / snap.totalBytes) * 100);
        }
      },
      (error) => {
        controller?.detach(task);
        if ((error as { code?: string })?.code === "storage/canceled") {
          reject(new UploadCancelledError(fileName));
          return;
        }
        reject(new Error(describeStorageError(error, fileName)));
      },
      async () => {
        controller?.detach(task);
        try {
          resolve(await getDownloadURL(storageRef));
        } catch (error) {
          reject(new Error(describeStorageError(error, fileName)));
        }
      },
    );
  });
}

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
];

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".gif"];

// Task attachment allowed types
const ALLOWED_ATTACHMENT_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/avif",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
  "video/3gpp",
  "video/x-matroska",
  "video/x-msvideo",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.oasis.opendocument.text",
  "application/vnd.oasis.opendocument.spreadsheet",
  "application/rtf",
  "text/plain",
  "text/csv",
  "application/json",
  "application/zip",
  "application/x-zip-compressed",
  "application/x-rar-compressed",
];

const ALLOWED_ATTACHMENT_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".heic",
  ".heif",
  ".avif",
  ".mp4",
  ".mov",
  ".webm",
  ".m4v",
  ".3gp",
  ".mkv",
  ".avi",
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".odt",
  ".ods",
  ".rtf",
  ".txt",
  ".csv",
  ".json",
  ".zip",
  ".rar",
];

// Some devices (notably Android/iOS pickers) return files with an empty MIME
// type. Infer a safe type from the extension in that case.
const EXTENSION_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".m4v": "video/x-m4v",
  ".3gp": "video/3gpp",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx":
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx":
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".odt": "application/vnd.oasis.opendocument.text",
  ".ods": "application/vnd.oasis.opendocument.spreadsheet",
  ".rtf": "application/rtf",
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".json": "application/json",
  ".zip": "application/zip",
  ".rar": "application/x-rar-compressed",
};

function resolveAttachmentMime(file: File): string {
  if (file.type) return file.type.toLowerCase();
  const ext = `.${file.name.split(".").pop()?.toLowerCase() || ""}`;
  return EXTENSION_MIME[ext] || "";
}

// Firestore documents have a ~1 MiB limit; keep data URLs well below it.
const MAX_DATA_URL_LENGTH = 750_000;

export interface UploadResult {
  url: string;
  storagePath?: string;
}

// --- Validation ----------------------------------------------------------

export interface ImageValidationOptions {
  maxSizeBytes?: number;
  allowedTypes?: string[];
}

/**
 * Validate and prepare image file for upload.
 * Checks MIME type and file size. Returns the file unchanged if valid.
 */
export async function prepareImageFile(
  file: File,
  options: ImageValidationOptions = {},
): Promise<File> {
  // No size cap by default: images are compressed before upload.
  const { maxSizeBytes, allowedTypes = ALLOWED_TYPES } = options;

  if (!file.type.startsWith("image/")) {
    throw new Error("Solo se permiten archivos de imagen");
  }

  if (!allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error(
      `Formato no soportado. Usa: ${allowedTypes
        .map((t) => t.replace("image/", ""))
        .join(", ")}`,
    );
  }

  if (file.size === 0) {
    throw new Error("El archivo está vacío");
  }

  if (maxSizeBytes && file.size > maxSizeBytes) {
    throw new Error(
      `La imagen es demasiado grande. Máximo ${(maxSizeBytes / 1024 / 1024).toFixed(0)} MB.`,
    );
  }

  return file;
}

function fileExtension(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  return ALLOWED_EXTENSIONS.includes(`.${ext}`) ? ext : "jpg";
}

function safeFileName(file: File): string {
  const base = file.name
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_.-]/g, "")
    .replace(/\.[^/.]+$/, "");
  const id = nanoid(10);
  return `${base || "img"}_${id}.${fileExtension(file.name)}`;
}

// --- Compression ---------------------------------------------------------

export function dataURLToFile(dataURL: string, fileName: string): File {
  const arr = dataURL.split(",");
  const mime = arr[0].match(/:(.*?);/)?.[1] || "image/jpeg";
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new File([u8arr], fileName, { type: mime });
}

async function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Compress an image to a JPEG Blob with a max longest side.
 * Returns a Blob, not a data URL, ready for Firebase Storage upload.
 */
export async function compressImageToBlob(
  file: File | Blob,
  maxSide = 1400,
  quality = 0.85,
): Promise<Blob> {
  const blob = file instanceof File ? file : new File([file], "img.jpg");
  if (!blob.type.startsWith("image/")) {
    throw new Error("Solo se permiten archivos de imagen");
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo leer la imagen"));
      el.src = objectUrl;
    });

    const scale = Math.min(
      1,
      maxSide / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo procesar la imagen");
    ctx.drawImage(img, 0, 0, w, h);

    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (!b) {
            reject(new Error("No se pudo comprimir la imagen"));
            return;
          }
          resolve(b);
        },
        "image/jpeg",
        quality,
      );
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Compress an image file into a JPEG data URL that fits inside a
 * Firestore document. Used only as a fallback when Firebase Storage
 * is unavailable (e.g. billing/plan not enabled).
 */
export async function fileToCompressedDataUrl(
  file: File | Blob,
  initialMaxSide = 1400,
  maxLength = MAX_DATA_URL_LENGTH,
): Promise<string> {
  const blob = file instanceof File ? file : new File([file], "img.jpg");
  if (!blob.type.startsWith("image/")) {
    throw new Error("Solo se permiten archivos de imagen");
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo leer la imagen"));
      el.src = objectUrl;
    });

    let maxSide = initialMaxSide;
    let quality = 0.72;

    for (let attempt = 0; attempt < 5; attempt++) {
      const scale = Math.min(
        1,
        maxSide / Math.max(img.naturalWidth, img.naturalHeight),
      );
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No se pudo procesar la imagen");
      ctx.drawImage(img, 0, 0, w, h);

      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length <= maxLength) return dataUrl;

      maxSide = Math.round(maxSide * 0.7);
      quality = Math.max(0.4, quality - 0.12);
    }

    throw new Error(
      "La imagen es demasiado pesada. Prueba con una más ligera.",
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// --- Core upload ---------------------------------------------------------

async function uploadToStorage(
  path: string,
  blob: Blob,
  contentType = "image/jpeg",
): Promise<string> {
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, blob, { contentType });
  return getDownloadURL(storageRef);
}

// --- Profile photos ------------------------------------------------------

export async function uploadProfilePhoto(
  userId: string,
  file: File | Blob | Uint8Array,
  _fileName?: string,
): Promise<string> {
  const blob =
    file instanceof Uint8Array
      ? new Blob([file as unknown as BlobPart], { type: "image/jpeg" })
      : file;

  // Try Firebase Storage first. If the bucket is unavailable (e.g. 402
  // payment/billing) or any other error occurs, fall back to a compressed
  // data URL stored directly in Firestore so the app keeps working.
  try {
    const compressed = await compressImageToBlob(blob, 512, 0.88);
    const path = `users/${userId}/profile/avatar.jpg`;
    return await uploadToStorage(path, compressed, "image/jpeg");
  } catch (error) {
    console.warn(
      "[uploadProfilePhoto] Storage upload failed, falling back to data URL:",
      error,
    );
    return fileToCompressedDataUrl(blob, 512, MAX_DATA_URL_LENGTH);
  }
}

export async function deleteProfilePhoto(userId: string): Promise<void> {
  const storageRef = ref(storage, `users/${userId}/profile/avatar.jpg`);
  try {
    await deleteObject(storageRef);
  } catch (error) {
    // Object not found is OK — already deleted or was a data URL.
    console.warn("Failed to delete profile photo:", error);
  }
}

// --- Team photos ---------------------------------------------------------

export async function uploadTeamPhoto(
  teamId: string,
  file: File | Blob | Uint8Array,
): Promise<string> {
  const blob =
    file instanceof Uint8Array
      ? new Blob([file as unknown as BlobPart], { type: "image/jpeg" })
      : file;

  // Try Firebase Storage first, fall back to a compressed data URL if it fails.
  try {
    const compressed = await compressImageToBlob(blob, 800, 0.88);
    const path = `teams/${teamId}/photo/team-photo.jpg`;
    return await uploadToStorage(path, compressed, "image/jpeg");
  } catch (error) {
    console.warn(
      "[uploadTeamPhoto] Storage upload failed, falling back to data URL:",
      error,
    );
    return fileToCompressedDataUrl(blob, 800, MAX_DATA_URL_LENGTH);
  }
}

export async function deleteTeamPhoto(teamId: string): Promise<void> {
  const storageRef = ref(storage, `teams/${teamId}/photo/team-photo.jpg`);
  try {
    await deleteObject(storageRef);
  } catch (error) {
    console.warn("Failed to delete team photo:", error);
  }
}

// --- Background / list image library -------------------------------------

export async function uploadBackgroundImage(
  userId: string,
  file: File | Blob,
  _category?: string,
): Promise<UploadResult> {
  // Backgrounds can be larger but still need a sane cap.
  // Try Firebase Storage first, fall back to a compressed data URL if it fails.
  try {
    const compressed = await compressImageToBlob(file, 1920, 0.85);
    const fileName = safeFileName(
      file instanceof File ? file : new File([file], "background.jpg"),
    );
    const storagePath = `backgrounds/${userId}/${fileName}`;
    const url = await uploadToStorage(storagePath, compressed, "image/jpeg");
    return { url, storagePath };
  } catch (error) {
    console.warn(
      "[uploadBackgroundImage] Storage upload failed, falling back to data URL:",
      error,
    );
    const dataUrl = await fileToCompressedDataUrl(
      file,
      1400,
      MAX_DATA_URL_LENGTH,
    );
    return { url: dataUrl, storagePath: undefined };
  }
}

export async function deleteBackgroundImage(
  storagePath: string,
): Promise<void> {
  if (!storagePath || storagePath.startsWith("data:")) return;
  try {
    const storageRef = ref(storage, storagePath);
    await deleteObject(storageRef);
  } catch (error) {
    console.warn("Failed to delete background image from Storage:", error);
  }
}

// --- Task attachments -----------------------------------------------------

export interface AttachmentValidationOptions {
  maxSizeBytes?: number;
  allowedTypes?: string[];
}

/**
 * Validate and prepare attachment file for upload.
 * Checks MIME type and file size. Returns the file unchanged if valid.
 */
export async function prepareAttachmentFile(
  file: File,
  options: AttachmentValidationOptions = {},
): Promise<File> {
  // No artificial size limit: uploads are resumable and chunked, so only
  // the infrastructure's own limits apply. Callers may still pass one.
  const { maxSizeBytes, allowedTypes = ALLOWED_ATTACHMENT_TYPES } = options;

  if (file.size === 0) {
    throw new Error("El archivo está vacío");
  }

  if (maxSizeBytes && file.size > maxSizeBytes) {
    throw new Error(
      `El archivo es demasiado grande. Máximo ${(maxSizeBytes / 1024 / 1024).toFixed(0)} MB.`,
    );
  }

  const mime = resolveAttachmentMime(file);
  if (!mime) {
    throw new Error(
      "No se pudo determinar el tipo de archivo. Usa un formato compatible (imagen, video o documento).",
    );
  }

  if (!allowedTypes.includes(mime)) {
    throw new Error(
      `Formato no soportado. Usa imágenes, videos o documentos (PDF, Word, Excel, PowerPoint, texto, CSV o ZIP).`,
    );
  }

  // Re-tag the file with the resolved MIME so Storage stores the right
  // Content-Type even when the picker left it empty.
  const prepared =
    file.type === mime
      ? file
      : new File([file], file.name, { type: mime, lastModified: file.lastModified });

  return prepared;
}

function attachmentFileExtension(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  return ALLOWED_ATTACHMENT_EXTENSIONS.includes(`.${ext}`) ? ext : "bin";
}

function safeAttachmentFileName(file: File): string {
  const base = file.name
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_.-]/g, "")
    .replace(/\.[^/.]+$/, "");
  const id = nanoid(10);
  return `${base || "file"}_${id}.${attachmentFileExtension(file.name)}`;
}

export function getAttachmentCategory(file: File): "image" | "video" | "file" {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  return "file";
}

export interface TaskAttachmentUploadResult {
  url: string;
  storagePath: string;
  category: "image" | "video" | "file";
  /** MIME type actually stored (resolved from the extension when empty). */
  contentType: string;
  thumbUrl?: string;
  thumbStoragePath?: string;
  /** Lighter copy of big photos for on-screen viewing (original untouched). */
  previewUrl?: string;
  previewStoragePath?: string;
}

interface DerivedMedia {
  thumbUrl?: string;
  thumbStoragePath?: string;
  previewUrl?: string;
  previewStoragePath?: string;
}

/**
 * Best-effort thumbnail (cards) and preview (viewer) for an image or video.
 * The original file is never modified. Failures are swallowed: the
 * attachment is still valid without them.
 */
async function uploadDerivedMedia(
  folder: string,
  baseName: string,
  file: File,
  controller?: UploadController,
): Promise<DerivedMedia> {
  const out: DerivedMedia = {};
  if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) return out;
  try {
    const thumb = await createThumbnail(file);
    if (thumb) {
      const path = `${folder}/${baseName}_thumb.jpg`;
      out.thumbUrl = await resumableUpload(path, thumb, "image/jpeg", undefined, undefined, controller);
      out.thumbStoragePath = path;
    }
  } catch (error) {
    if (isUploadCancelled(error)) throw error;
    console.warn("[upload] Thumbnail skipped:", error);
  }
  try {
    const preview = await createImagePreview(file);
    if (preview) {
      const path = `${folder}/${baseName}_preview.jpg`;
      out.previewUrl = await resumableUpload(path, preview, "image/jpeg", undefined, undefined, controller);
      out.previewStoragePath = path;
    }
  } catch (error) {
    if (isUploadCancelled(error)) throw error;
    console.warn("[upload] Preview skipped:", error);
  }
  return out;
}

/**
 * Upload a task attachment (image, video or document) to
 * tasks/{taskId}/attachments/{attachmentId}/. The metadata doc (status
 * "uploading") MUST already exist: Storage rules check it. Images and videos
 * also get a small thumbnail (cards) and, for big photos, a lighter preview
 * (viewer); the original is stored untouched.
 */
export async function uploadTaskAttachment(
  taskId: string,
  attachmentId: string,
  file: File,
  onProgress?: (progress: number) => void,
  controller?: UploadController,
): Promise<TaskAttachmentUploadResult> {
  const validatedFile = await prepareAttachmentFile(file);
  const category = getAttachmentCategory(validatedFile);
  const fileName = safeAttachmentFileName(validatedFile);
  // One folder per attachment: Storage rules authorise the upload through
  // the metadata doc tasks/{taskId}/attachments/{attachmentId}.
  const folder = `tasks/${taskId}/attachments/${attachmentId}`;
  const storagePath = `${folder}/${fileName}`;

  const url = await resumableUpload(
    storagePath,
    validatedFile,
    validatedFile.type,
    onProgress,
    file.name,
    controller,
  );

  let derived: DerivedMedia = {};
  try {
    derived = await uploadDerivedMedia(
      folder,
      fileName.replace(/\.[^.]+$/, ""),
      validatedFile,
      controller,
    );
  } catch (error) {
    // Cancelled after the original finished: remove what was uploaded.
    await deleteObject(ref(storage, storagePath)).catch(() => {});
    throw error;
  }

  return { url, storagePath, category, contentType: validatedFile.type, ...derived };
}

/**
 * Delete a task attachment from Firebase Storage.
 */
export async function deleteTaskAttachment(storagePath: string): Promise<void> {
  if (!storagePath || storagePath.startsWith("data:")) return;
  try {
    const storageRef = ref(storage, storagePath);
    await deleteObject(storageRef);
  } catch (error) {
    console.warn("Failed to delete task attachment from Storage:", error);
    throw error;
  }
}

// ============================================
// Technician Report Evidence
// ============================================

export interface ReportEvidenceUploadResult {
  url: string;
  storagePath: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  thumbUrl?: string;
  thumbStoragePath?: string;
  previewUrl?: string;
  previewStoragePath?: string;
}

/**
 * Upload technician report evidence (location photo or work evidence).
 * Images, videos and documents of any size (resumable, chunked upload).
 */
export async function uploadReportEvidence(
  reportId: string,
  evidenceType: "location_photo" | "work_evidence",
  file: File,
  onProgress?: (progress: number) => void,
  controller?: UploadController,
): Promise<ReportEvidenceUploadResult> {
  const validatedFile = await prepareAttachmentFile(file);

  const fileName = safeAttachmentFileName(validatedFile);
  // reports/{reportId}/... — the report document must exist first (rules
  // check that the uploader is its creator). Never mixed with task files.
  const folder = `reports/${reportId}/${evidenceType}`;
  const storagePath = `${folder}/${fileName}`;
  const url = await resumableUpload(
    storagePath,
    validatedFile,
    validatedFile.type,
    onProgress,
    file.name,
    controller,
  );
  let derived: DerivedMedia = {};
  try {
    derived = await uploadDerivedMedia(
      folder,
      fileName.replace(/\.[^.]+$/, ""),
      validatedFile,
      controller,
    );
  } catch (error) {
    await deleteObject(ref(storage, storagePath)).catch(() => {});
    throw error;
  }
  return {
    url,
    storagePath,
    fileName: validatedFile.name,
    fileType: validatedFile.type,
    fileSize: validatedFile.size,
    ...derived,
  };
}

/**
 * Delete technician report evidence from Firebase Storage.
 */
export async function deleteReportEvidence(storagePath: string): Promise<void> {
  if (!storagePath || storagePath.startsWith("data:")) return;
  try {
    const storageRef = ref(storage, storagePath);
    await deleteObject(storageRef);
  } catch (error) {
    console.warn("Failed to delete report evidence from Storage:", error);
    throw error;
  }
}
