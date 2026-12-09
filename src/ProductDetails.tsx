import { useEffect, useRef, useState } from "react";
import { ArrowRight, Package, ShoppingBag, X, ZoomIn } from "lucide-react";
import type { Product } from "./data";
import { ProductImageZoom } from "./ProductPhoto";
import "./product-details.css";

import { swatchBackground, unknownSwatch } from "./productColors";

const actionHints = ["¿Tienes alguna duda sobre la prenda?", "¿Quieres agregarla al pedido y seguir comprando?", "¿Compras al por mayor?"];

function WhatsAppIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M20.8 11.7a8.8 8.8 0 0 1-13.1 7.7l-4.8 1.3 1.3-4.6a8.8 8.8 0 1 1 16.6-4.4Z" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
    <path d="M8.1 7.2c.3-.4.9-.6 1.2-.2l1.1 2.1c.2.4-.2.9-.7 1.4.7 1.4 1.9 2.6 3.5 3.2.5-.6.9-1.3 1.4-1.1l2 .9c.5.2.4.8.2 1.4-.4 1-1.4 1.6-2.5 1.4-3.6-.7-6.8-3.7-7.5-6.8-.2-.9.4-1.8 1.3-2.3Z" fill="currentColor" />
  </svg>;
}

type Props = {
  product: Product;
  inquiryUrl: (mode: "retail" | "wholesale", size: string, color: string) => string;
  onAdd: (size: string, color: string) => void;
  onZoom: (src: string) => void;
  onClose: () => void;
};

export default function ProductDetails({ product, inquiryUrl, onAdd, onZoom, onClose }: Props) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [previousPhoto, setPreviousPhoto] = useState<string | null>(null);
  const [size, setSize] = useState(product.sizes[0] ?? "");
  const [color, setColor] = useState(product.colors[0] ?? "");
  const [step, setStep] = useState(0);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = content.current?.querySelector(".product-action--guided");
    if (!target) return;
    let timer: number;
    const observer = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer);
      if (entry.intersectionRatio >= 0.8) {
        timer = window.setTimeout(() => setStep(step + 1), 3800);
      }
    }, { threshold: [0, 0.8] });
    observer.observe(target);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [step]);
  const hint = (index: number) => step === index && <span className="product-action-hint" aria-hidden="true">{actionHints[index]}</span>;
  const photos = product.images?.length ? product.images : [product.image];
  const photo = photos[photoIndex] ?? photos[0];
  const confirmedSizes = product.sizes.length > 0;
  const sizeChoices = confirmedSizes ? product.sizes : ["Jeans", "Bermudas"].includes(product.category)
    ? ["28", "30", "32", "34", "36", "38", "40"] : ["XS", "S", "M", "L", "XL", "XXL"];
  const description = (product.description || "").split(/(?<=\.)\s+/).filter(sentence =>
    sentence.replace(/\.$/, "").toLowerCase() !== product.name.toLowerCase()
    && !/^Color:\s/i.test(sentence) && sentence !== "Tallas, precio y disponibilidad por WhatsApp."
  ).join(" ");

  return <div className="overlay overlay--center" onMouseDown={onClose}>
    <article className="product-modal" role="dialog" aria-modal="true" aria-labelledby="product-title"
      onMouseDown={event => event.stopPropagation()}>
      <button autoFocus className="modal-close" onClick={onClose} aria-label="Cerrar ficha"><X size={18} /></button>
      <div className="product-modal__scroll">
        <div className="product-modal__gallery">
          <div className="product-modal__image">
            <ProductImageZoom key={photo} src={photo} product={product} onOpen={() => onZoom(photo)} />
            {previousPhoto && <div key={previousPhoto} aria-hidden="true" className="photo-crossfade" onAnimationEnd={() => setPreviousPhoto(null)}>
              <ProductImageZoom src={previousPhoto} product={product} onOpen={() => {}} />
            </div>}
            <button className="image-zoom-button" onClick={() => onZoom(photo)} aria-label="Ampliar fotografía"><ZoomIn size={18} /></button>
          </div>
          {photos.length > 1 && <div className="product-thumbnails" role="group" aria-label="Fotografías del producto">
            {photos.map((src, i) => <button key={src} aria-label={`Ver foto ${i + 1}`} aria-pressed={i === photoIndex} onClick={() => {
              if (i === photoIndex) return;
              setPreviousPhoto(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? null : photo);
              setPhotoIndex(i);
            }}>
              <img src={src} alt="" />
            </button>)}
          </div>}
        </div>
        <div className="product-modal__content" ref={content}>
          <header className="product-modal__heading">
            <p>{product.brand}</p>
            <h2 id="product-title">{product.name}</h2>
            <small>Ref. {product.reference}</small>
            {product.badge && <small>{product.badge}</small>}
          </header>
          <fieldset className="product-variants">
            <legend>Color <span key={color}>{color || "Por confirmar"}</span></legend>
            <div className="product-swatches">
              {product.colors.length ? product.colors.map(option =>
                <button key={option} type="button" aria-label={option} title={option} aria-pressed={color === option}
                  onClick={() => setColor(option)}><i style={{ background: swatchBackground(option) }} /></button>
              ) : <button disabled aria-label="Color por confirmar"><i style={{ background: unknownSwatch }} /></button>}
            </div>
          </fieldset>
          <fieldset className="product-variants">
            <legend>{confirmedSizes ? "Talla" : "Talla a consultar"}</legend>
            <div className="product-sizes">{sizeChoices.map(option =>
              <button key={option} type="button" aria-pressed={size === option} onClick={() => setSize(option)}>{option}</button>
            )}</div>
            {!confirmedSizes && <p>Disponibilidad por confirmar con el almacén.</p>}
          </fieldset>
          <div className="product-modal__actions">
            <a className={step === 0 ? "product-action--guided" : undefined} aria-description={actionHints[0]} href={inquiryUrl("retail", size, color)} target="_blank" rel="noreferrer">{hint(0)}<WhatsAppIcon />Consultar</a>
            <button className={step === 1 ? "product-action--guided" : undefined} aria-description={actionHints[1]} onClick={() => onAdd(size, color)}>{hint(1)}<ShoppingBag size={17} />Agregar</button>
          </div>
          <a className={`product-wholesale${step === 2 ? " product-action--guided" : ""}`} href={inquiryUrl("wholesale", size, color)} target="_blank" rel="noreferrer">
            {hint(2)}
            <Package size={20} /><span><strong>¿Compras al por mayor?</strong><small>Consulta nuestros precios especiales</small>
              {product.minimum > 1 && <small>Mínimo de {product.minimum} unidades</small>}
            </span><ArrowRight size={16} />
          </a>
          {description && <details className="product-description"><summary>Detalles de la prenda</summary><p>{description}</p></details>}
        </div>
      </div>
    </article>
  </div>;
}
