import type { Category } from "../data";
import type { SaleCategory, SalesBook } from "./sales";

const defaults: { id: string; name: string; catalog?: Category }[] = [
  { id: "camisetas", name: "Camisetas", catalog: "Camisetas" },
  { id: "jeans", name: "Jeans", catalog: "Jeans" },
  { id: "camisas", name: "Camisas", catalog: "Camisas" },
  { id: "buzos", name: "Buzos", catalog: "Buzos" },
  { id: "bermudas", name: "Mochos", catalog: "Bermudas" },
  { id: "chaquetas", name: "Chaquetas", catalog: "Chaquetas" },
  { id: "conjuntos", name: "Conjuntos", catalog: "Conjuntos" },
  { id: "gorras", name: "Gorras" },
  { id: "accesorios", name: "Accesorios" },
];

export type CashCategory = SaleCategory & { id: string; suggested: number; defaultImage: string; catalog?: Category };

export function cashCategories(book: SalesBook): CashCategory[] {
  return defaults.map(({ id, name, catalog }) => {
    const saved = book.categories?.[id];
    const defaultImage = `/caja/${id}.webp`;
    return { id, catalog, defaultImage, name: saved?.name ?? name, image: saved?.image || defaultImage, price: saved?.price ?? 0, suggested: saved?.price || book.categoryPrices?.[id] || 0 };
  });
}
