export type UploadPhoto = { id: string; file: File; preview: string; key: string };

const viewWords = /(?:^|[\s_-])(frente|frontal|front|espalda|atras|atrás|back|lado|lateral|detalle|detail|closeup|foto|photo|img|imagen|vista|view|0?[1-9]|\([0-9]+\))(?=$|[\s_-])/gi;
const generic = /^(jeans?|camisas?|chaquetas?|conjuntos?|buzos?|bermudas?|camisetas?|pantal[oó]n(es)?|productos?|image|descarga)$/;
const camera = /^(whatsapp|dsc|pxl|screenshot|captura|mvimg|vid)/;

// Nombre común de las fotos de una prenda: "chaqueta azul frente" y "chaqueta azul 2" comparten "chaqueta azul".
// No se agrupa por parecido visual: con el mismo modelo y fondo, une prendas distintas.
export function filenameKey(filename: string) {
  const stem = filename.normalize("NFC").replace(/\.[^.]+$/, "").toLowerCase().replace(/\s*(\([0-9]+\))$/, " $1");
  const key = stem.replace(viewWords, " ").replace(/[\s_-]+/g, " ").trim();
  return key.length >= 4 && /[a-záéíóúñ]/.test(key) && !generic.test(key) && !camera.test(key) ? key : "";
}

export async function readPhoto(file: File): Promise<UploadPhoto> {
  const preview = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = preview;
    await image.decode();
    return { id: crypto.randomUUID(), file, preview, key: filenameKey(file.name) };
  } catch (error) {
    URL.revokeObjectURL(preview);
    throw error;
  }
}
