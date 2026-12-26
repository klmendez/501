import type { Category, Gender, Product } from "../data";

export type ProductForm = {
  name: string;
  reference: string;
  brand: string;
  category: Category;
  gender: Gender;
  minimum: string;
  sizes: string[];
  colors: string[];
  description: string;
  badge: string;
};
export type FormErrors = Partial<Record<keyof ProductForm, string>>;

export const NO_BRAND = "Sin marca identificada";
export const badges = ["Nuevo", "Destacado", "Top ventas", "Exclusivo", "Pocas unidades"];
export const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export const count = (amount: number, one: string, many: string) => `${amount.toLocaleString("es-CO")} ${amount === 1 ? one : many}`;

export function formFromProduct(product: Product): ProductForm {
  const { name, reference, brand, category, gender, description } = product;
  return { name, reference, brand, category, gender, description, minimum: String(product.minimum), sizes: [...product.sizes], colors: [...product.colors], badge: product.badge || "" };
}

export function formPayload(form: ProductForm) {
  return { ...form, name: form.name.trim(), reference: form.reference.trim(), brand: form.brand.trim(), description: form.description.trim(), minimum: Math.max(1, Math.trunc(Number(form.minimum)) || 1) };
}

export function formErrors(form: ProductForm): FormErrors {
  const errors: FormErrors = {};
  if (!form.name.trim()) errors.name = "Escribe el nombre.";
  if (!form.reference.trim()) errors.reference = "Escribe la referencia.";
  else if (!/^[a-zA-Z0-9_-]{2,60}$/.test(form.reference.trim())) errors.reference = "Usa de 2 a 60 letras sin tilde, números o guiones.";
  if (!(Number(form.minimum) >= 1)) errors.minimum = "Debe ser 1 o más.";
  return errors;
}

const prefixes: Record<Category, string> = { Jeans: "JEA", Chaquetas: "CHA", Camisas: "CMS", Conjuntos: "CON", Buzos: "BUZ", Bermudas: "BER", Camisetas: "CAM" };
export function suggestReference(category: Category, used: Iterable<string>) {
  const prefix = `501-${prefixes[category]}-`;
  let last = 0;
  for (const reference of used) if (reference.startsWith(prefix)) last = Math.max(last, Number(reference.slice(prefix.length)) || 0);
  return `${prefix}${String(last + 1).padStart(3, "0")}`;
}

export const suggestedSizes = (category: Category) => ["Jeans", "Bermudas"].includes(category)
  ? ["28", "30", "32", "34", "36", "38"] : ["S", "M", "L", "XL", "XXL"];
export const suggestedColors = ["Negro", "Blanco", "Azul", "Azul oscuro", "Gris", "Beige", "Rojo", "Verde"];

// Datos que la tienda muestra "por confirmar" o que conviene completar.
export const gaps = [
  { id: "tallas", label: "Sin tallas confirmadas", short: "Sin tallas", test: (product: Product) => !product.sizes.length },
  { id: "marca", label: "Sin marca identificada", short: "Sin marca", test: (product: Product) => product.brand === NO_BRAND },
  { id: "fotos", label: "Con una sola foto", short: "Una foto", test: (product: Product) => (product.images?.length || 1) < 2 },
  { id: "descripcion", label: "Sin descripción", short: "Sin descripción", test: (product: Product) => !product.description?.trim() },
] as const;
export type GapId = (typeof gaps)[number]["id"];
