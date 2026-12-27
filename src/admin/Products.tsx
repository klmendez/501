import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, ImagePlus, Search } from "lucide-react";
import { categories, type Product } from "../data";
import { count, gaps, plain } from "./fields";

export type Filters = { query: string; category: string; gap: string };

export default function Products({ products, filters, onFilters, onEdit }: { products: Product[]; filters: Filters; onFilters: (filters: Filters) => void; onEdit: (product: Product) => void }) {
  const { query, category, gap } = filters;
  const matching = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    const test = gaps.find((item) => item.id === gap)?.test;
    return products.filter((product) => {
      const text = plain(`${product.name} ${product.reference} ${product.brand} ${product.colors.join(" ")}`);
      return words.every((word) => text.includes(word)) && (!test || test(product));
    });
  }, [products, query, gap]);
  const visible = category ? matching.filter((product) => product.category === category) : matching;
  const filtered = Boolean(query || category || gap);
  return <div className="adm-products">
    <div className="adm-head">
      <h1>Productos</h1>
      <div className="adm-actions">
        <Link to="/admin#categorias-caja" className="adm-btn">Categorías de caja</Link>
        <Link to="/admin#agregar" className="adm-btn adm-btn--primary"><ImagePlus size={18} />Agregar productos</Link>
      </div>
    </div>
    <div className="adm-filters">
      <label className="adm-search"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Buscar productos" placeholder="Buscar por nombre, referencia, marca o color" value={query} onChange={(event) => onFilters({ ...filters, query: event.target.value })} /></label>
      <select aria-label="Filtrar por datos pendientes" value={gap} onChange={(event) => onFilters({ ...filters, gap: event.target.value })}>
        <option value="">Con o sin pendientes</option>{gaps.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
    </div>
    <div className="adm-tabs" role="group" aria-label="Filtrar por categoría">{["", ...categories.map((item) => item.name)].map((name) => <button type="button" key={name} aria-pressed={category === name} onClick={() => onFilters({ ...filters, category: name })}>
      {name || "Todos"} <span>{name ? matching.filter((product) => product.category === name).length : matching.length}</span>
    </button>)}</div>
    <p className="adm-note" role="status">{count(visible.length, "prenda", "prendas")}{filtered && <> · <button type="button" className="adm-link" onClick={() => onFilters({ query: "", category: "", gap: "" })}>Quitar filtros</button></>}</p>
    {visible.length ? <ul className="adm-cash__people adm-products__list">{visible.map((product) => {
      const pending = gaps.filter((item) => item.id !== "fotos" && item.test(product));
      return <li key={product.reference}><button type="button" className="adm-cash__row adm-product-row" onClick={() => onEdit(product)}>
        <img src={product.image} alt="" loading="lazy" />
        <span><strong>{product.name}</strong>
          <small>{[product.reference, product.badge, ...pending.map((item) => item.short)].filter(Boolean).join(" · ")}</small>
        </span>
        <ChevronRight size={18} aria-hidden="true" />
      </button></li>;
    })}</ul> : <div className="adm-empty"><h2>{products.length ? "Ninguna prenda coincide" : "Aún no hay prendas"}</h2><p>{products.length ? "Prueba con otra palabra o quita los filtros." : "Sube fotos para crear las primeras."}</p></div>}
  </div>;
}
