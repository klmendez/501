import type { Product } from "../data";
import type { Promotion } from "../promotions";

export type Catalog = { products: Product[]; version: string };
export type Campaigns = { promotions: Promotion[]; version: string | null };

export class AdminError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly references: string[] = [], readonly ids: string[] = []) {
    super(message);
  }
}

export async function adminRequest<T>(password: string, action: string, body?: Blob | object): Promise<T> {
  const upload = body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(`/.netlify/functions/admin?action=${action}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${password}`, ...(body && { "Content-Type": upload ? body.type : "application/json" }) },
      body: upload ? body : body && JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new AdminError("No hay conexión con la tienda. Revisa tu internet e inténtalo otra vez.", 0);
  }
  const text = await response.text();
  let data: { error?: string; code?: string; references?: string[]; ids?: string[] } | null = null;
  try { data = JSON.parse(text); } catch { /* El acceso responde en texto plano. */ }
  if (response.ok && data) return data as T;
  const plain = text.length < 200 && !text.includes("<") ? text : "";
  throw new AdminError(data?.error || plain || "La tienda no respondió como se esperaba. Inténtalo otra vez.", response.status, data?.code, data?.references, data?.ids);
}

export const errorText = (error: unknown) => error instanceof Error ? error.message : "Algo salió mal. Inténtalo otra vez.";

const MAX_BYTES = 3_000_000;
const acceptedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
export const acceptedPhotos = [...acceptedTypes].join(",");

export function splitPhotos(files: Iterable<File>) {
  const valid: File[] = [];
  const rejected: string[] = [];
  for (const file of files) {
    if (acceptedTypes.has(file.type) && file.size <= 15 * 1024 * 1024) valid.push(file);
    else rejected.push(file.name);
  }
  return { valid, rejected };
}

export async function optimizedImage(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch { throw new Error(`No se pudo abrir ${file.name}. El archivo puede estar dañado.`); }
    const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la imagen.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encode = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    // Safari no convierte a WebP y devuelve un PNG pesado: en ese caso se usa JPG.
    for (const [type, quality] of [["image/webp", 0.78], ["image/jpeg", 0.85], ["image/jpeg", 0.6]] as const) {
      const blob = await encode(type, quality);
      if (blob?.type === type && blob.size <= MAX_BYTES) return blob;
    }
    throw new Error(`${file.name} es demasiado grande para publicarla. Usa una imagen más pequeña.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadPhoto(password: string, file: File) {
  return adminRequest<{ id: string; url: string }>(password, "upload", await optimizedImage(file));
}
