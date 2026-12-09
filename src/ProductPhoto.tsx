import { useState } from "react";
import type { Product } from "./data";

type ZoomLens = { x: number; y: number; width: number; height: number; left: number; top: number; size: number };

const LENS_SCALE = 2.5;

export function isModelPhoto(product: Product, src = product.image) {
  return /-modelo\.[a-z0-9]+(?:[?#]|$)/i.test(src)
    || (src === product.image && /^501-FOTO-/i.test(product.reference));
}

// Coordinates are percentages of the original photograph, independent of screen size.
type Crop = { top: number; left: number; width: number; height: number };

function garmentCrop(product: Product, src: string): Crop | undefined {
  if (product.category === "Conjuntos") return;
  if (product.category === "Camisetas" && /\/camisetas-diciembre\/[^/?]+-portada\.webp(?:[?#]|$)/i.test(src)) {
    return { top: 16, left: 2, width: 96, height: 70 };
  }
  if (!isModelPhoto(product, src)) return;
  if (product.category === "Jeans") return { top: 44, left: 27, width: 46, height: 47 };
  if (product.category === "Bermudas") return { top: 44, left: 27, width: 46, height: 25 };
  return { top: 13, left: 20, width: 60, height: 39 };
}

export function StorePhoto(props: React.ImgHTMLAttributes<HTMLImageElement>) {
  const [failed, setFailed] = useState(false);
  return failed
    ? <span className="photo-unavailable">Foto no disponible</span>
    : <img {...props} onError={() => setFailed(true)} />;
}

export function ProductImageZoom({ src, product, onOpen }: { src: string; product: Product; onOpen: () => void }) {
  const [lens, setLens] = useState<ZoomLens | null>(null);
  const [sourceRatio, setSourceRatio] = useState(1);
  const crop = garmentCrop(product, src);

  const renderPhoto = (alt: string) => {
    if (!crop) return <StorePhoto src={src} alt={alt} />;
    const ratio = sourceRatio * crop.width / crop.height;
    return <div className="garment-crop" style={{ aspectRatio: ratio, width: `min(100%, ${ratio * 100}cqh)` }}>
      <StorePhoto src={src} alt={alt}
        onLoad={({ currentTarget }) => setSourceRatio(currentTarget.naturalWidth / currentTarget.naturalHeight)}
        style={{
          width: `${10000 / crop.width}%`, height: `${10000 / crop.height}%`,
          left: `${-100 * crop.left / crop.width}%`, top: `${-100 * crop.top / crop.height}%`,
        }} />
    </div>;
  };

  const moveLens = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
    const size = Math.min(190, rect.width, rect.height);
    setLens({
      x, y, width: rect.width, height: rect.height, size,
      left: Math.max(0, Math.min(rect.width - size, x - size / 2)),
      top: Math.max(0, Math.min(rect.height - size, y - size / 2)),
    });
  };

  return (
    <div className="product-image-zoom" onPointerMove={moveLens} onPointerLeave={() => setLens(null)}>
      <div className="product-photo-frame" onClick={() => { if (window.matchMedia("(hover: none)").matches) onOpen(); }}>
        {renderPhoto(product.name)}
      </div>
      {lens && <div className="product-image-zoom__lens" aria-hidden="true" style={{ width: lens.size, height: lens.size, left: lens.left, top: lens.top }}>
        <div className="product-photo-frame" style={{ width: lens.width * LENS_SCALE, height: lens.height * LENS_SCALE, left: lens.x - lens.left - lens.x * LENS_SCALE, top: lens.y - lens.top - lens.y * LENS_SCALE }}>
          {renderPhoto("")}
        </div>
      </div>}
    </div>
  );
}
