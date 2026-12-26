import bundledProducts from "../../public/catalog-products.json" with { type: "json" };

export const staticProducts = bundledProducts;

export function catalogState(data) {
  if (Array.isArray(data)) return { products: data, deletedReferences: [] };
  return {
    products: Array.isArray(data?.products) ? data.products : [],
    deletedReferences: Array.isArray(data?.deletedReferences) ? data.deletedReferences : [],
  };
}

export function visibleProducts(data) {
  const { products, deletedReferences } = catalogState(data);
  const hidden = new Set(deletedReferences);
  const overridden = new Set(products.map((product) => product.reference));
  const shown = products.filter((product) => !hidden.has(product.reference));
  const byId = new Map(shown.map((product) => [product.id, product]));
  const placed = new Set();
  // Una prenda del catálogo incluido conserva su lugar al editarla, aunque cambie de referencia.
  const catalog = staticProducts.flatMap((product) => {
    const edited = byId.get(product.id);
    if (edited && (edited.reference === product.reference || hidden.has(product.reference))) {
      placed.add(edited);
      return [edited];
    }
    return hidden.has(product.reference) || overridden.has(product.reference) ? [] : [product];
  });
  return [...shown.filter((product) => !placed.has(product)), ...catalog];
}
