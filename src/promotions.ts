import type { Product } from "./data";

export type Promotion = {
  id: string;
  title: string;
  label: string;
  description: string;
  productReference: string;
  placement: "banner" | "destacado";
  active: boolean;
};

export const FEATURED_LIMIT = 3;

// Única regla de qué campañas se ven: la usan la portada y el administrador.
export function visiblePromotions(promotions: Promotion[], products: Product[]) {
  const items = promotions.filter((promotion) => promotion.active).flatMap((promotion) => {
    const product = products.find((item) => item.reference === promotion.productReference);
    return product ? [{ promotion, product }] : [];
  });
  return {
    banner: items.find((item) => item.promotion.placement === "banner"),
    featured: items.filter((item) => item.promotion.placement === "destacado").slice(0, FEATURED_LIMIT),
  };
}
