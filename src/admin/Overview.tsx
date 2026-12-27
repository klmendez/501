import { Link } from "react-router-dom";
import { ArrowRight, ImagePlus } from "lucide-react";
import { categories, type Product } from "../data";
import { visiblePromotions, type Promotion } from "../promotions";
import { count, gaps } from "./fields";
import type { Filters } from "./Products";

export default function Overview({ products, promotions, onEdit, onFilter }: { products: Product[]; promotions: Promotion[]; onEdit: (product: Product) => void; onFilter: (filters: Filters) => void }) {
  const totals = categories.map(({ name }) => ({ name, total: products.filter((product) => product.category === name).length }));
  const largest = Math.max(1, ...totals.map((item) => item.total));
  const pending = gaps.map((gap) => ({ ...gap, total: products.filter(gap.test).length })).filter((gap) => gap.total);
  const { banner, featured } = visiblePromotions(promotions, products);
  const shown = [...(banner ? [{ ...banner, place: "Banner de portada" }] : []), ...featured.map((item) => ({ ...item, place: "Destacado" }))];
  return <>
    <div className="adm-head">
      <h1>{products.length ? `${count(products.length, "prenda", "prendas")} en la tienda` : "Tu tienda está vacía"}</h1>
      <Link to="/admin#agregar" className="adm-btn"><ImagePlus size={18} />Agregar productos</Link>
    </div>
    {products.length > 0 && <section aria-label="Primeras prendas del catálogo">
      <h2>Primeras prendas del catálogo</h2>
      <ul className="adm-cash__people adm-first-products">{products.slice(0, 5).map((product) => <li key={product.reference}>
        <button className="adm-cash__row adm-product-row" type="button" onClick={() => onEdit(product)} aria-label={`Editar ${product.name}`}>
          <img src={product.image} alt="" loading="lazy" /><span><strong>{product.name}</strong><small>{product.reference}</small></span><ArrowRight size={18} aria-hidden="true" />
        </button>
      </li>)}</ul>
    </section>}
    <div className="adm-columns">
      <section>
        <h2>Por completar</h2>
        {pending.length ? <ul className="adm-rows">{pending.map((gap) => <li key={gap.id}><Link to="/admin#productos" onClick={() => onFilter({ query: "", category: "", gap: gap.id })}>
          <strong>{gap.total}</strong><span>{gap.label}</span><ArrowRight size={18} />
        </Link></li>)}</ul> : <p className="adm-note">Todas las prendas tienen tallas, marca, descripción y varias fotos.</p>}
      </section>
      <section>
        <h2>Por categoría</h2>
        <ul className="adm-bars">{totals.map((item) => <li key={item.name}><Link to="/admin#productos" onClick={() => onFilter({ query: "", category: item.name, gap: "" })}>
          <span>{item.name}</span><i><b style={{ width: `${item.total / largest * 100}%` }} /></i><strong>{item.total}</strong>
        </Link></li>)}</ul>
      </section>
      <section>
        <h2>En la portada</h2>
        {shown.length ? <ul className="adm-rows adm-rows--photos">{shown.map(({ promotion, product, place }) => <li key={promotion.id}><Link to="/admin#promociones">
          <img src={product.image} alt="" /><span><b>{promotion.title}</b>{place}</span><ArrowRight size={18} />
        </Link></li>)}</ul> : <><p className="adm-note">No hay promociones visibles. Elige una prenda para darle un lugar en la portada.</p><Link to="/admin#promociones" className="adm-btn">Ir a promociones</Link></>}
      </section>
    </div>
  </>;
}
