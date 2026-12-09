import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Check,
  ChevronRight,
  Heart,
  Home,
  MapPin,
  Menu,
  MessageCircle,
  PackageCheck,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Store,
  Truck,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { flushSync } from "react-dom";
import { LineTitle, useStoreMotion } from "./storeMotion";
import { swatchBackground } from "./productColors";
import TikTokProfile from "./TikTokProfile";
import { finishStoreLoading } from "./storeLoading";
import { CartDrawer, SharedOrder, type CartLine } from "./StoreOrder";
import ProductDetails from "./ProductDetails";
import { isModelPhoto, StorePhoto } from "./ProductPhoto";
import BulkUpload from "./BulkUpload";
import { categories, products, type Category, type Product } from "./data";
import { WHATSAPP_PHONE } from "./config";
import type { Promotion } from "./promotions";

type Mode = "retail" | "wholesale";
type CartItem = { productId: number; size: string; color: string; quantity: number };
type Cart = Record<string, CartItem>;
const heroPhotos = ["DSC01261", "DSC01273", "DSC01282", "DSC01404", "DSC01412", "DSC01423", "DSC01427"];
const brandLogoFiles: Record<string, string> = {
  "Levi's": "levis.svg",
  Superdry: "superdry.svg",
  BOSS: "boss.svg",
  "Carolina Herrera": "carolinaherrera.svg",
  Diesel: "diesel.svg",
  Columbia: "columbia.svg",
  "The North Face": "thenorthface.svg",
  Abercrombie: "abercrombie.svg",
};
const socialLinks = [
  { name: "Instagram", handle: "@almacen.501", href: "https://www.instagram.com/almacen.501/" },
  { name: "TikTok", handle: "@almacen501", href: "https://www.tiktok.com/@almacen501" },
  { name: "Facebook", handle: "Almacén 501", href: "https://www.facebook.com/profile.php?id=61585976413461" },
];
const slugify = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function brandText(text: string) {
  if (!text.includes("501")) return text;
  return text.replace(/\b501\.(?=\s|$)/g, "501").split(/(\b501\b)/g).map((part, i) =>
    part === "501" ? <span className="brand-ink" key={i}>501</span> : part
  );
}

function SocialLinks({ compact = false }: { compact?: boolean }) {
  return <div className={`social-links ${compact ? "social-links--compact" : ""}`}>
    {socialLinks.map(({ name, href }) => <a href={href} key={name} target="_blank" rel="noopener noreferrer" aria-label={`501 en ${name}`}>
      <span className="social-links__icon"><img src={`/${name.toLowerCase()}.svg`} alt="" width={compact ? 18 : 22} height={compact ? 18 : 22} /></span>
      {!compact && <span className="social-links__label"><strong>{name}</strong></span>}
    </a>)}
  </div>;
}

function BrandLogo({ name }: { name: string }) {
  const file = brandLogoFiles[name];
  return file
    ? <img className="brand-logo__image" src={`/brands/${file}`} alt="" loading="lazy" />
    : <span className="brand-logo__mark" aria-hidden="true">{brandText(name)}</span>;
}

type CategoryPanel = { name: Category; image: string; modelImage: boolean; count: number };

function CategoryAccordion({ items, onOpen }: { items: CategoryPanel[]; onOpen: (name: Category) => void }) {
  const [selected, setSelected] = useState<Category | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const swipe = useRef<number | null>(null);
  const ignoreClick = useRef(false);
  const selectedIndex = Math.max(0, items.findIndex(item => item.name === selected));
  const current = items[selectedIndex]?.name;
  const next = items[(selectedIndex + 1) % items.length]?.name;

  useEffect(() => {
    const element = rail.current;
    if (!element || !next || next === current) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hover = window.matchMedia("(hover: hover)");
    let timer: number;
    const observer = new IntersectionObserver(([entry]) => {
      window.clearInterval(timer);
      if (entry.isIntersecting) {
        timer = window.setInterval(() => {
          if (document.hidden || motion.matches || element.querySelector(":focus-visible, :active")) return;
          if (hover.matches && element.matches(":hover")) return;
          setSelected(next);
        }, 6000);
      }
    }, { threshold: 0.5 });
    observer.observe(element);
    return () => { observer.disconnect(); window.clearInterval(timer); };
  }, [current, next]);

  useLayoutEffect(() => {
    const element = rail.current;
    if (!element || element.scrollWidth <= element.clientWidth) return;
    const tab = element.querySelector<HTMLElement>('[aria-expanded="false"]');
    if (!tab) return;
    const step = parseFloat(getComputedStyle(tab).minWidth) + parseFloat(getComputedStyle(element).columnGap);
    element.scrollTo({ left: selectedIndex * step, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [selectedIndex]);

  return <div className="category-folds" ref={rail} role="group" aria-label="Categorías"
    onPointerDown={e => { ignoreClick.current = false; swipe.current = e.pointerType === "touch" ? e.clientX : null; }}
    onPointerCancel={() => { swipe.current = null; }}
    onPointerUp={e => {
      if (swipe.current === null || !items.length) return;
      const dx = e.clientX - swipe.current;
      swipe.current = null;
      if (Math.abs(dx) < 36) return;
      ignoreClick.current = true;
      setSelected(items[(selectedIndex + (dx < 0 ? 1 : -1) + items.length) % items.length].name);
    }}>
    {items.map(item => {
      const expanded = item.name === current;
      return <button key={item.name} className="category-fold" data-category={item.name}
        data-model={item.modelImage} aria-expanded={expanded}
        aria-label={expanded ? `Ver ${item.name}, ${item.count} ${item.count === 1 ? "referencia" : "referencias"}` : item.name}
        onClick={e => { if (!ignoreClick.current || !e.detail) expanded ? onOpen(item.name) : setSelected(item.name); }}>
        {expanded && <span className="category-fold__media"><img className="category-fold__photo" src={item.image} alt="" /></span>}
        <span className="category-fold__tab" aria-hidden="true"><Plus size={16} /><b>{item.name}</b></span>
        {expanded && <span className="category-fold__caption" aria-hidden="true">
          <strong>{item.name}</strong>
          <small>{item.count} {item.count === 1 ? "referencia" : "referencias"}</small>
        </span>}
      </button>;
    })}
  </div>;
}

function BrandCarousel({ brands, onOpen }: { brands: string[]; onOpen: (name: string) => void }) {
  const rail = useRef<HTMLDivElement>(null);
  const touchStart = useRef<number | null>(null);
  const swiped = useRef(false);
  const [slide, setSlide] = useState({ index: 0, previous: -1, direction: 1 });
  const count = brands.length;
  const advance = useCallback((direction: number) => {
    if (count < 2) return;
    setSlide(({ index }) => ({
      index: (index + direction + count) % count,
      previous: index % count,
      direction,
    }));
  }, [count]);

  useEffect(() => {
    const element = rail.current;
    if (!element || count < 2) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hover = window.matchMedia("(hover: hover)");
    let visible = false;
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    observer.observe(element);
    const timer = window.setInterval(() => {
      if (visible && !document.hidden && !reducedMotion.matches && !element.matches(":focus-within")
        && !(hover.matches && element.matches(":hover"))) advance(1);
    }, 4800);
    return () => { observer.disconnect(); window.clearInterval(timer); };
  }, [advance, count]);

  if (!count) return null;
  const current = brands[slide.index % count];
  const previous = brands[slide.previous];
  const renderLogo = (name: string, phase: string) =>
    <span className={`brand-strip__logo ${phase} brand-logo--${name.toLowerCase().replace(/[^a-z0-9]/g, "")}`}><BrandLogo name={name} /></span>;
  return <div className="brand-strip__rail" ref={rail}>
    {count > 1 && <button className="brand-strip__arrow brand-strip__arrow--previous" onClick={() => advance(-1)} aria-label="Marca anterior"><ChevronRight size={20} /></button>}
    <button className="brand-strip__window" aria-label={`Ver productos ${current}`}
      onPointerDown={(event) => {
        swiped.current = false;
        touchStart.current = event.pointerType === "touch" ? event.clientX : null;
      }}
      onPointerCancel={() => { touchStart.current = null; }}
      onPointerUp={(event) => {
        if (touchStart.current === null) return;
        const delta = event.clientX - touchStart.current;
        touchStart.current = null;
        if (Math.abs(delta) >= 36 && count > 1) {
          swiped.current = true;
          advance(delta < 0 ? 1 : -1);
        }
      }}
      onClick={(event) => { if (!swiped.current || event.detail === 0) onOpen(current); }}>
      <span className="brand-strip__stage" key={current} data-direction={slide.direction} aria-hidden="true">
        {previous && previous !== current && renderLogo(previous, "is-leaving")}
        {renderLogo(current, previous && previous !== current ? "is-entering" : "")}
      </span>
    </button>
    {count > 1 && <button className="brand-strip__arrow" onClick={() => advance(1)} aria-label="Marca siguiente"><ChevronRight size={20} /></button>}
  </div>;
}

function HeroSlide({ index, previous = false }: { index: number; previous?: boolean }) {
  const first = heroPhotos[index].toLowerCase();
  const second = heroPhotos[(index + 1) % heroPhotos.length].toLowerCase();
  return <div className={`hero__slide hero__slide--${previous ? "previous" : "current"}`} aria-hidden={previous}>
    <picture className="hero__photo hero__photo--first">
      <source media="(max-width: 760px)" srcSet={`/hero/${first}-mobile.webp`} />
      <img className="hero__image" src={`/hero/${first}.webp`} alt={previous ? "" : "Moda urbana de 501"} fetchPriority={index === 0 && !previous ? "high" : "auto"} />
    </picture>
    <div className="hero__photo hero__photo--second" style={{ backgroundImage: `url(/hero/${second}.webp)` }} />
  </div>;
}

const genders = ["Todos", "Mujer", "Hombre", "Unisex"];

const orderUpdates = ["Consulta por WhatsApp tus tallas y colores", "Pregunta por la disponibilidad de tu prenda", "Envíos a toda Colombia"];

function OrderStatus() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) setIndex(i => (i + 1) % orderUpdates.length); }, 4000);
    return () => window.clearInterval(timer);
  }, []);
  return <div className="order-status"><i aria-hidden="true" /><span key={index}>{orderUpdates[index]}</span></div>;
}

function whatsappLink(message: string) {
  return `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(message)}`;
}

function productLink(product: Product) {
  return `${window.location.origin}/catalogo?producto=${encodeURIComponent(product.reference)}`;
}

function variantText(product: Product, size: string, color: string) {
  const sizeText = size
    ? product.sizes.includes(size) ? `talla ${size}` : `talla solicitada ${size} (por confirmar)`
    : "talla por confirmar";
  return `${sizeText} · color ${color || "por confirmar"}`;
}

function productMessage(product: Product, mode: Mode, size: string, color: string) {
  const details = variantText(product, size, color);
  if (mode === "wholesale") return `Hola, soy mayorista y quiero saber el precio de este producto al por mayor: ${product.name} (ref. ${product.reference}), ${details}. ¿Me confirmas disponibilidad y pedido mínimo?\n${productLink(product)}`;
  return `Hola, quiero saber el precio de este producto: ${product.name} (ref. ${product.reference}), ${details}.\n${productLink(product)}`;
}

function App() {
  const { pathname } = useLocation();
  return /^\/admin\/?$/.test(pathname) ? <BulkUpload /> : <Storefront />;
}

function Storefront() {
  const location = useLocation();
  const navigate = useNavigate();
  const [catalogProducts, setCatalogProducts] = useState<Product[]>(products);
  const [catalogStatus, setCatalogStatus] = useState<"loading" | "ready" | "error">("loading");
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [search, setSearch] = useState("");
  const [focusRequested, setFocusRequested] = useState(false);
  const [category, setCategory] = useState<"Todos" | Category>("Todos");
  const [brand, setBrand] = useState("Todas");
  const [gender, setGender] = useState("Todos");
  const [size, setSize] = useState("Todas");
  const [color, setColor] = useState("Todos");
  const [menuOpen, setMenuOpen] = useState(false);
  const [openNavMenu, setOpenNavMenu] = useState<"categorias" | "marcas" | null>(null);
  const [mobileNavSection, setMobileNavSection] = useState<"categorias" | "marcas" | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [cartPanel, setCartPanel] = useState<"preview" | "order" | null>(null);
  const [cartHint, setCartHint] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [zoomedProduct, setZoomedProduct] = useState<{ name: string; src: string } | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const zoomStageRef = useRef<HTMLDivElement>(null);
  const zoomAnchor = useRef({ x: 0.5, y: 0.5 });
  function changeZoom(next: number) {
    const stage = zoomStageRef.current;
    if (!stage) return;
    zoomAnchor.current = {
      x: (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth,
      y: (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight,
    };
    setZoomScale(next);
  }
  useLayoutEffect(() => {
    const stage = zoomStageRef.current;
    if (!stage) return;
    stage.scrollLeft = zoomAnchor.current.x * stage.scrollWidth - stage.clientWidth / 2;
    stage.scrollTop = zoomAnchor.current.y * stage.scrollHeight - stage.clientHeight / 2;
  }, [zoomScale, zoomedProduct]);
  const [favorites, setFavorites] = useState<Set<number>>(new Set());
  const [cart, setCart] = useState<Cart>({});
  const [toast, setToast] = useState("");
  const [heroSlide, setHeroSlide] = useState<{ index: number; previous: number | null }>({ index: 0, previous: null });
  const searchRef = useRef<HTMLInputElement>(null);
  const brands = useMemo(() => ["Todas", ...Array.from(new Set(catalogProducts.map((product) => product.brand)))], [catalogProducts]);
  const sizes = useMemo(() => ["Todas", ...Array.from(new Set(catalogProducts.flatMap((product) => product.sizes)))], [catalogProducts]);
  const colors = useMemo(() => ["Todos", ...Array.from(new Set(catalogProducts.flatMap((product) => product.colors)))], [catalogProducts]);
  const homeProducts: Product[] = [];
  for (const featuredCategory of ["Jeans", "Chaquetas", "Conjuntos", "Camisetas"] as Category[]) {
    const product = catalogProducts.find((item) => item.category === featuredCategory);
    if (product) homeProducts.push(product);
  }
  for (const product of catalogProducts) {
    if (homeProducts.length >= 4) break;
    if (!homeProducts.some((item) => item.reference === product.reference)) homeProducts.push(product);
  }
  const visibleCategories = categories.filter((item) => catalogProducts.some((product) => product.category === item.name)).map((item) => {
    const representative = catalogProducts.find((product) => product.reference === item.reference)
      ?? catalogProducts.find((product) => product.category === item.name);
    return { ...item, image: representative?.image ?? item.image, modelImage: representative ? isModelPhoto(representative) : true, count: catalogProducts.filter(product => product.category === item.name).length };
  });
  const featuredBrands = brands.slice(1).filter((item) => item !== "Sin marca identificada");
  const logoBrands = featuredBrands.filter((name) => name in brandLogoFiles);
  const carouselBrands = logoBrands.length > 0 ? logoBrands : featuredBrands;
  const campaignItems = promotions.filter((promotion) => promotion.active).map((promotion) => ({ promotion, product: catalogProducts.find((item) => item.reference === promotion.productReference) })).filter((item): item is { promotion: Promotion; product: Product } => Boolean(item.product));
  const bannerCampaign = campaignItems.find((item) => item.promotion.placement === "banner");
  const featuredCampaigns = campaignItems.filter((item) => item.promotion.placement === "destacado");
  const page = location.pathname === "/catalogo" ? "catalogo"
    : location.pathname === "/categorias" ? "categorias"
      : location.pathname.startsWith("/categorias/") ? "categoria"
        : location.pathname === "/marcas" ? "marcas"
          : location.pathname.startsWith("/marcas/") ? "marca"
            : location.pathname === "/pedido" ? "pedido"
            : location.pathname === "/contacto" ? "contacto"
              : "inicio";
  const routeCategory = page === "categoria" ? categories.find((item) => slugify(item.name) === location.pathname.split("/")[2]) : undefined;
  const routeBrand = page === "marca" ? featuredBrands.find((name) => slugify(name) === location.pathname.split("/")[2]) : undefined;
  useEffect(() => {
    if (page !== "inicio" || catalogStatus !== "ready" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setHeroSlide(({ index }) => ({
      index: (index + (window.matchMedia("(max-width: 760px)").matches ? 1 : 2)) % heroPhotos.length,
      previous: index,
    })), 5000);
    return () => window.clearInterval(timer);
  }, [page, catalogStatus]);

  useEffect(() => {
    if (page !== "inicio" || catalogStatus !== "ready") return;
    const mobile = window.matchMedia("(max-width: 760px)").matches;
    const nextIndex = (heroSlide.index + (mobile ? 1 : 2)) % heroPhotos.length;
    const upcoming = mobile ? [nextIndex] : [nextIndex, (nextIndex + 1) % heroPhotos.length];
    for (const index of upcoming) {
      const image = new Image();
      image.src = `/hero/${heroPhotos[index].toLowerCase()}${mobile ? "-mobile" : ""}.webp`;
    }
  }, [heroSlide.index, page, catalogStatus]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return catalogProducts.filter((product) => {
      const matchesSearch = !query || [product.name, product.brand, product.reference, product.category]
        .join(" ")
        .toLowerCase()
        .includes(query);
      if (page === "categoria") return matchesSearch && product.category === routeCategory?.name;
      if (page === "marca") return matchesSearch && product.brand === routeBrand;
      return matchesSearch
        && (category === "Todos" || product.category === category)
        && (brand === "Todas" || product.brand === brand)
        && (gender === "Todos" || product.gender === gender)
        && (size === "Todas" || product.sizes.includes(size))
        && (color === "Todos" || product.colors.includes(color));
    });
  }, [brand, catalogProducts, category, color, gender, page, routeBrand, routeCategory?.name, search, size]);

  useEffect(() => {
    let cancelled = false;
    let request: AbortController;
    const loadCatalog = async () => {
      for (const url of ["/.netlify/functions/catalog", "/catalog-products.json"]) {
        request = new AbortController();
        const timeout = window.setTimeout(() => request.abort(), 8000);
        try {
          const response = await fetch(url, { cache: "no-store", signal: request.signal });
          if (cancelled) return;
          if (!response.ok) continue;
          const uploaded = await response.json();
          if (cancelled) return;
          if (!Array.isArray(uploaded)) continue;
          const references = new Set(uploaded.map((product) => product.reference));
          setCatalogProducts([...uploaded, ...products.filter((product) => !references.has(product.reference))]);
          setCatalogStatus("ready");
          return;
        } catch {
          if (cancelled) return;
        } finally {
          window.clearTimeout(timeout);
        }
      }
      setCatalogStatus("error");
    };
    void loadCatalog();
    return () => { cancelled = true; request.abort(); };
  }, [catalogAttempt]);

  useEffect(() => {
    fetch("/.netlify/functions/promotions", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : [])
      .then((items: Promotion[]) => setPromotions(Array.isArray(items) ? items : []))
      .catch(() => {});
  }, []);

  const activeExtraFilters = [brand !== "Todas", gender !== "Todos", size !== "Todas", color !== "Todos"].filter(Boolean).length;

  const cartLines = useMemo(() => Object.entries(cart).flatMap(([key, item]): CartLine[] => {
    const product = catalogProducts.find(candidate => candidate.id === item.productId);
    return product ? [{ ...item, key, product, reference: product.reference, details: variantText(product, item.size, item.color) }] : [];
  }), [cart, catalogProducts]);
  const cartCount = cartLines.reduce((sum, item) => sum + item.quantity, 0);

  useEffect(() => {
    if (cartPanel !== "preview") return;
    const timer = window.setTimeout(() => {
      setCartPanel(null);
      setCartHint(true);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [cartPanel]);

  useEffect(() => {
    if (!cartHint) return;
    const timer = window.setTimeout(() => setCartHint(false), 5000);
    return () => window.clearTimeout(timer);
  }, [cartHint]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const isLocked = menuOpen || filtersOpen || Boolean(cartPanel) || Boolean(selectedProduct) || Boolean(zoomedProduct);
    document.body.style.overflow = isLocked ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [cartPanel, filtersOpen, menuOpen, selectedProduct, zoomedProduct]);

  useEffect(() => {
    if (!selectedProduct) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (zoomedProduct) setZoomedProduct(null);
      else setSelectedProduct(null);
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [selectedProduct, zoomedProduct]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    setMenuOpen(false);
    setOpenNavMenu(null);
  }, [location.pathname]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const reference = params.get("producto");
    const product = catalogProducts.find((item) => item.reference === reference);
    if (product) setSelectedProduct(product);
  }, [catalogProducts, location.search]);

  const goPage = (path: string) => { setOpenNavMenu(null); setMenuOpen(false); navigate(path); };
  const openCatalog = () => { setCategory("Todos"); setBrand("Todas"); setGender("Todos"); setSize("Todas"); setColor("Todos"); setSearch(""); goPage("/catalogo"); };
  const openCategory = (name: Category) => { setSearch(""); goPage(`/categorias/${slugify(name)}`); };
  const openBrand = (name: string) => { setSearch(""); goPage(`/marcas/${slugify(name)}`); };
  const goTo = (id: string) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const toggleFavorite = (id: number) => {
    setFavorites((current) => {
      const next = new Set(current);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  function openProduct(product: Product, source?: HTMLElement | null) {
    if (!source || !document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setSelectedProduct(product);
      return;
    }
    source.style.viewTransitionName = "opened-product";
    const transition = document.startViewTransition(() => {
      source.style.viewTransitionName = "";
      flushSync(() => setSelectedProduct(product));
    });
    void transition.finished.finally(() => { source.style.viewTransitionName = ""; });
  }

  const addToCart = (product: Product, size: string, color: string) => {
    if (product.sizes.length && !size) {
      setToast("Elige una talla");
      return;
    }
    const key = `${product.id}::${size}::${color}`;
    setCart((current) => ({
      ...current,
      [key]: current[key]
        ? { ...current[key], quantity: current[key].quantity + 1 }
        : { productId: product.id, size, color, quantity: 1 },
    }));
    setSelectedProduct(null);
    setCartHint(false);
    setCartPanel("preview");
  };

  const updateQuantity = (key: string, delta: number) => {
    setCart((current) => {
      const next = { ...current };
      const quantity = next[key].quantity + delta;
      if (quantity <= 0) delete next[key];
      else next[key] = { ...next[key], quantity };
      return next;
    });
  };

  const focusSearch = () => {
    setFocusRequested(true);
    goPage("/catalogo");
  };
  useEffect(() => {
    if (focusRequested && page === "catalogo" && catalogStatus === "ready") {
      searchRef.current?.focus();
      setFocusRequested(false);
    }
  }, [focusRequested, page, catalogStatus]);

  const mainRef = useRef<HTMLElement>(null);
  const brandNumberRef = useRef<HTMLSpanElement>(null);
  const isLoading = page !== "contacto" && catalogStatus === "loading";
  useStoreMotion(mainRef, page, catalogStatus);
  useLayoutEffect(() => {
    if (!isLoading) finishStoreLoading(brandNumberRef.current);
  }, [isLoading]);

  if (isLoading) {
    return <div className="store-loading" role="status" aria-label="Cargando catálogo 501"><span className="store-loading__wordmark" aria-hidden="true">501</span></div>;
  }

  return (
    <div className="site-shell">
      <div className="announcement">
        <span>Envíos a toda Colombia</span>
        <span className="announcement__dot" />
        <span>Atención por WhatsApp</span>
      </div>

      <header className="header">
        <div className="header__inner container">
          <button className="icon-button mobile-only" onClick={() => setMenuOpen(true)} aria-label="Abrir menú">
            <Menu size={23} />
          </button>
          <button className="brand" onClick={() => goPage("/")} aria-label="Ir al inicio">
            <span className="brand__number" ref={brandNumberRef}>501</span>
            <span className="brand__label">DENIM & STYLE</span>
          </button>

          <nav className="desktop-nav" aria-label="Navegación principal">
            <button className={page === "inicio" ? "active" : ""} onClick={() => goPage("/")}>Inicio</button>
            <div className="desktop-nav__group" onMouseEnter={() => setOpenNavMenu("categorias")} onMouseLeave={() => setOpenNavMenu(null)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpenNavMenu(null); }}>
              <button className={page === "categorias" || page === "categoria" ? "active" : ""} onClick={() => setOpenNavMenu(openNavMenu === "categorias" ? null : "categorias")} aria-expanded={openNavMenu === "categorias"}>Categorías</button>
              {openNavMenu === "categorias" && <div className="desktop-nav__submenu">
                <button onClick={() => goPage("/categorias")}>Todas</button>
                {visibleCategories.map((item) => <button key={item.name} onClick={() => openCategory(item.name)}>{item.name}<span>{catalogProducts.filter((product) => product.category === item.name).length}</span></button>)}
              </div>}
            </div>
            <div className="desktop-nav__group" onMouseEnter={() => setOpenNavMenu("marcas")} onMouseLeave={() => setOpenNavMenu(null)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpenNavMenu(null); }}>
              <button className={page === "marcas" || page === "marca" ? "active" : ""} onClick={() => setOpenNavMenu(openNavMenu === "marcas" ? null : "marcas")} aria-expanded={openNavMenu === "marcas"}>Marcas</button>
              {openNavMenu === "marcas" && <div className="desktop-nav__submenu desktop-nav__submenu--brands">
                <button onClick={() => goPage("/marcas")}>Todas</button>
                {featuredBrands.map((name) => <button key={name} onClick={() => openBrand(name)}>{brandText(name)}<span>{catalogProducts.filter((product) => product.brand === name).length}</span></button>)}
              </div>}
            </div>
            <button className={page === "catalogo" ? "active" : ""} onClick={openCatalog}>Catálogo</button>
            <button className={page === "contacto" ? "active" : ""} onClick={() => goPage("/contacto")}>Contacto</button>
          </nav>

          <div className="header__actions">
            <button className="icon-button mobile-only" onClick={focusSearch} aria-label="Buscar productos"><Search size={20} /></button>
            <button className="icon-button desktop-search" onClick={focusSearch} aria-label="Buscar">
              <Search size={20} />
            </button>
            <button className="icon-button favorite-header" onClick={() => { goPage("/catalogo"); setToast(`${favorites.size} favorito${favorites.size === 1 ? "" : "s"} guardado${favorites.size === 1 ? "" : "s"}`); }} aria-label="Favoritos">
              <Heart size={20} />
              {favorites.size > 0 && <span className="count-badge">{favorites.size}</span>}
            </button>
            <div className="cart-entry">
              <button className="cart-button" onClick={() => { setCartHint(false); setCartPanel("order"); }} aria-haspopup="dialog" aria-label={`Bolsa con ${cartCount} productos`}>
                <ShoppingBag size={20} />
                <span className="cart-button__label">Pedido</span>
                {cartCount > 0 && <span key={cartCount} className="count-badge">{cartCount}</span>}
              </button>
              {cartHint && <span className="cart-entry__hint" role="status">Desde aquí puedes seguir con tu compra.</span>}
            </div>
          </div>
        </div>
      </header>

      <main ref={mainRef} className={page === "inicio" ? "store-home" : undefined}>
        {page === "pedido" ? <SharedOrder hash={location.hash} products={catalogProducts} onCatalog={openCatalog} /> : page !== "contacto" && catalogStatus === "error" ? (
          <div className="empty-state" role="alert">
            <h1>No pudimos cargar el catálogo</h1>
            <button className="button" onClick={() => { setCatalogStatus("loading"); setCatalogAttempt((attempt) => attempt + 1); }}>Reintentar</button>
          </div>
        ) : <>
        {page === "inicio" && <>
        <section className="hero hero--home" id="inicio">
          {heroSlide.previous !== null && <HeroSlide index={heroSlide.previous} previous key={`previous-${heroSlide.previous}`} />}
          <HeroSlide index={heroSlide.index} key={`current-${heroSlide.index}`} />
          <div className="hero__shade" />
          <div className="hero__content container">
            <div className="hero__copy">
              <h1><span className="hero-title-line"><span>Denim para</span></span><span className="hero-title-line"><em>tu ritmo.</em></span></h1>
              <p>Jeans, camisetas y chaquetas. Descubre cómo quedan y mira cada detalle de la prenda.</p>
              <div className="hero__buttons">
                <button className="button" onClick={openCatalog}>
                  Catálogo
                </button>
                <button className="button" onClick={() => goPage("/categorias")}>
                  Categorías
                </button>
              </div>
              <div className="hero__proof">
                <span><Check size={15} /> Compra fácil</span>
                <span><Check size={15} /> Atención por WhatsApp</span>
              </div>
            </div>
          </div>
          <button className="hero__scroll" onClick={() => goTo("marcas")} aria-label="Ver marcas">
            Descubre
          </button>
        </section>

        <section className="brand-strip" id="marcas" aria-labelledby="home-brands-title">
          <div className="container brand-strip__inner">
            <div className="heading-actions">
              <h2 id="home-brands-title"><LineTitle text="Marcas" /></h2>
            </div>
            <BrandCarousel brands={carouselBrands} onOpen={openBrand} />
          </div>
        </section>

        <section className="section categories-section" id="categorias">
          <div className="container">
            <div className="section-heading heading-actions">
              <h2><LineTitle text="Compra por categoría" /></h2>
              <button className="heading-action" onClick={() => goPage("/categorias")} aria-label="Ver todas las categorías">Todas</button>
            </div>
            <CategoryAccordion items={visibleCategories} onOpen={openCategory} />
          </div>
        </section>

        <section className="section best-sellers-section">
          <div className="container">
            <div className="section-heading heading-actions">
              <h2><LineTitle text="Prendas para descubrir" /></h2>
              <button className="heading-action" onClick={openCatalog}>Catálogo</button>
            </div>
            <div className="home-products-grid">
              {homeProducts.map((product) => <ProductCard
                key={product.id}
                product={product}
                favorite={favorites.has(product.id)}
                onFavorite={() => toggleFavorite(product.id)}
                onOpen={source => openProduct(product, source)}
              />)}
            </div>
          </div>
        </section>

        {bannerCampaign && <section className="store-campaign-banner">
          <div className="container">
            <img src={bannerCampaign.product.image} alt="" loading="lazy" />
            <div>
              <h2><button className="product-open" aria-haspopup="dialog" onClick={() => openProduct(bannerCampaign.product)}>{brandText(bannerCampaign.promotion.title)}</button></h2>
              <p>{brandText([bannerCampaign.promotion.label, bannerCampaign.promotion.description || bannerCampaign.product.name].filter(Boolean).join(" · "))}</p>
            </div>
          </div>
        </section>}

        {featuredCampaigns.length > 0 && <section className="section store-campaign-featured">
          <div className="container">
            <div className="section-heading"><h2><LineTitle text="En primer plano" /></h2></div>
            <div className="store-campaign-featured__grid">{featuredCampaigns.slice(0, 3).map(({ promotion, product }) => (
              <button type="button" key={promotion.id} onClick={() => openProduct(product)}>
                <img src={product.image} alt="" loading="lazy" />
                <h3>{brandText(promotion.title)}</h3>
                <p>{brandText([promotion.label, promotion.description || product.name].filter(Boolean).join(" · "))}</p>
              </button>
            ))}</div>
          </div>
        </section>}

        <section className="home-editorial">
          <div className="container home-editorial__inner">
            <div className="home-editorial__image">
              <img src="/editorial/look-rojo.webp" alt="Modelo con camiseta roja sentada frente al almacén" loading="lazy" width="600" height="760" />
              <img src="/editorial/chaqueta-clara.webp" alt="Modelo con chaqueta clara abierta y pantalón oscuro" loading="lazy" width="600" height="760" />
            </div>
            <div className="home-editorial__copy">

              <h2><LineTitle text="Una prenda puede cambiar todo el look." /></h2>
              <p>Explora jeans, chaquetas, camisetas y conjuntos. Entra a cada categoría para encontrar solo las prendas que buscas.</p>
              <button className="button" onClick={() => goPage("/categorias")}>Categorías</button>
            </div>
          </div>
        </section>


        </>}

        {page === "categorias" && <section className="section directory-page">
          <div className="container">
            <div className="directory-page__heading"><h1>Categorías</h1><p>Elige la prenda que buscas y descubre sus referencias.</p></div>
            <div className="category-directory">{visibleCategories.map((item) => <button className="category-card" data-category={item.name} data-model={item.modelImage} key={item.name} onClick={() => openCategory(item.name)}>
              <span className="category-card__media"><img src={item.image} alt="" loading="lazy" /></span><div className="category-card__content"><h3>{item.name}</h3><small>{catalogProducts.filter((product) => product.category === item.name).length} referencias</small></div>
            </button>)}</div>
          </div>
        </section>}

        {page === "marcas" && <section className="section directory-page directory-page--brands">
          <div className="container">
            <div className="directory-page__heading"><h1>Marcas</h1><p>Entra a una marca para ver solamente sus prendas disponibles.</p></div>
            <div className="brand-directory">{featuredBrands.map((name) => <button className={`brand-logo brand-logo--${name.toLowerCase().replace(/[^a-z0-9]/g, "")}`} key={name} aria-label={`Ver productos ${name}`} onClick={() => openBrand(name)}><BrandLogo name={name} /></button>)}</div>
          </div>
        </section>}

        {(page === "catalogo" || page === "categoria" || page === "marca") && <section className="section catalog-section" id="catalogo">
          <div className="container">
            <div className="catalog-top">
              {(page === "categoria" || page === "marca") && <button className="catalog-back" onClick={() => goPage(page === "categoria" ? "/categorias" : "/marcas")} aria-label={page === "categoria" ? "Volver a categorías" : "Volver a marcas"}>Volver</button>}
              <div className="heading-actions">
                <h1>{page === "categoria" ? routeCategory?.name ?? "Categoría" : page === "marca" ? brandText(routeBrand ?? "Marca") : "Todas las prendas"}</h1>
                {page !== "catalogo" && <button className="heading-action" onClick={openCatalog}>Catálogo</button>}
              </div>
            </div>

            <div className="catalog-tools">
              <div className="search-box">
                <Search size={19} />
                <input aria-label="Buscar prenda, marca o referencia" ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar prendas" />
                {search && <button onClick={() => { setSearch(""); searchRef.current?.focus(); }} aria-label="Limpiar búsqueda"><X size={17} /></button>}
              </div>
              {page === "catalogo" && <button className="filter-trigger" onClick={() => setFiltersOpen(true)}>
                <SlidersHorizontal size={18} /> Filtros
                {activeExtraFilters > 0 && <span>({activeExtraFilters})</span>}
              </button>}
              {page === "catalogo" && <div className="desktop-filters">
                <select value={brand} onChange={(event) => setBrand(event.target.value)} aria-label="Filtrar por marca">
                  {brands.map((item) => <option key={item}>{item}</option>)}
                </select>
                <select value={gender} onChange={(event) => setGender(event.target.value)} aria-label="Filtrar por género">
                  {genders.map((item) => <option key={item}>{item}</option>)}
                </select>
              </div>}
            </div>

            {page !== "marca" && <div className="catalog-categories" role="group" aria-label="Categorías">
              {(["Todos", ...visibleCategories.map((item) => item.name)] as const).map((item) => (
                <button key={item} aria-pressed={page === "categoria" ? routeCategory?.name === item : category === item} onClick={() => item === "Todos" ? openCatalog() : page === "categoria" ? openCategory(item) : setCategory(item)}>{item}</button>
              ))}
            </div>}

            <div className="results-line">
              <span>{filteredProducts.length} productos</span>
            </div>

            {filteredProducts.length > 0 ? (
              <div className="product-grid">
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    favorite={favorites.has(product.id)}
                    onFavorite={() => toggleFavorite(product.id)}
                    onOpen={source => openProduct(product, source)}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <Search size={30} />
                <h3>No encontramos coincidencias</h3>
                <p>Prueba otra búsqueda o limpia los filtros.</p>
                <button className="button" onClick={() => { setSearch(""); setCategory("Todos"); setBrand("Todas"); setGender("Todos"); setSize("Todas"); setColor("Todos"); if (page !== "catalogo") openCatalog(); }}>Catálogo</button>
              </div>
            )}
          </div>
        </section>}

        {page === "inicio" && <section className="home-service">
          <div className="container home-service__inner">

            <h2><LineTitle text="Te ayudamos con tu pedido" /></h2>
            <OrderStatus />
          </div>
        </section>}

        {page === "inicio" && <section className="social-section">
          <div className="container social-section__inner">
            <TikTokProfile />
            <div className="social-section__intro">

              <h2><LineTitle text="Síguenos en redes" /></h2>
              <p>Encuentra novedades, videos y prendas recién llegadas en nuestros perfiles.</p>
            </div>
            <SocialLinks />
          </div>
        </section>}

        {page === "inicio" && <section className="store-location">
          <div className="container">
            <div className="location-copy">
              <MapPin aria-hidden="true" size={28} />
              <h2><LineTitle text="Visítanos en Almacén 501" /></h2>
              <address>Barrio Valencia<br />Popayán, Cauca</address>
              <a className="button" href="https://share.google/geZHyyEbkQSfzZf05" target="_blank" rel="noopener noreferrer">Ubicación</a>
            </div>
            <iframe className="location-map" title="Mapa de Almacén 501 en Popayán" loading="lazy" allowFullScreen
              referrerPolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?cid=1419208020676117105&amp;hl=es&amp;z=17&amp;output=embed" />
          </div>
        </section>}

        {(page === "inicio" || page === "contacto") && <section className="trust-strip">
          <div className="container trust-grid">
            <div><Truck /><span><strong>Envíos nacionales</strong><small>Seguimiento de tu pedido</small></span></div>
            <div><ShieldCheck /><span><strong>Compra acompañada</strong><small>Asesoría antes de pagar</small></span></div>
            <div><PackageCheck /><span><strong>Surtido constante</strong><small>Nuevas referencias cada semana</small></span></div>
          </div>
        </section>}

        {page === "contacto" && <section className="contact-page">
          <div className="container contact-page__grid">
            <div>

              <h1>Hablemos de<br />tu próximo pedido.</h1>
              <p>Cuéntanos qué prendas buscas y te ayudamos a confirmar tallas, colores y disponibilidad.</p>
              <div className="contact-address"><MapPin size={22} /><div><strong>Visítanos en <span className="brand-ink">501</span></strong><address>Carrera 12 # 6-06<br />Barrio Valencia</address></div></div>
            </div>
            <div className="contact-card">
              <MessageCircle size={32} />
              <div className="heading-actions">
                <h2><LineTitle text="Atención por WhatsApp" /></h2>
                <button className="heading-action" onClick={() => goPage("/catalogo")}>Catálogo</button>
              </div>
              <p>Lunes a sábado · 9:00 a. m. — 7:00 p. m.</p>
              <a className="button" href={whatsappLink("Hola, vengo del catálogo web de 501 y necesito asesoría.")} target="_blank" rel="noreferrer">Escribir</a>
            </div>
          </div>
        </section>}
        </>}
      </main>

      <footer className="footer" id="contacto">
        <div className="container footer__grid">
          <div>
            <div className="footer-brand"><span>501</span><small>DENIM & STYLE</small></div>
            <p>Moda urbana y atención cercana para elegir tus prendas desde el celular.</p>
            <SocialLinks compact />
          </div>
          <div className="footer-links">
            <strong>Explora</strong>
            <button onClick={openCatalog}>Catálogo</button>
            <button onClick={() => goPage("/categorias")}>Categorías</button>
            <button onClick={() => goPage("/marcas")}>Marcas</button>
          </div>
          <div className="footer-links">
            <strong>Ayuda</strong>
            <a href={whatsappLink("Hola, necesito ayuda con mi compra en 501")} target="_blank" rel="noreferrer">WhatsApp</a>
            <a href="#contacto">Envíos y pagos</a>
            <a href="#contacto">Cambios</a>
          </div>
          <div className="footer-contact">
            <strong>¿Te ayudamos?</strong>
            <p>Lunes a sábado<br />9:00 a. m. — 7:00 p. m.</p>
            <address>Carrera 12 # 6-06<br />Barrio Valencia</address>
            <a href={whatsappLink("Hola, vengo del catálogo web de 501 y necesito asesoría.")} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Escríbenos</a>
          </div>
        </div>
        <div className="container footer__bottom"><span>© 2026 <span className="brand-ink">501</span> Denim & Style</span><span>Hecho para comprar fácil.</span></div>
      </footer>

      <div className="akora-strip">
        <a href="https://api.whatsapp.com/send?phone=573148320587&text=Hola%2C%20vi%20el%20sitio%20web%20de%20501%20y%20me%20interesa%20una%20p%C3%A1gina%20con%20Akora" target="_blank" rel="noreferrer">Desarrollado por <strong>Akora</strong></a>
      </div>

      <a className="whatsapp-float" href={whatsappLink("Hola, vengo del catálogo web de 501")} target="_blank" rel="noreferrer" aria-label="Escribir por WhatsApp">
        <MessageCircle size={25} />
      </a>

      <nav className="bottom-nav" aria-label="Navegación móvil">
        <button className={page === "inicio" ? "active" : ""} onClick={() => goPage("/")}><Home size={20} /><span>Inicio</span></button>
        <button className={page === "categorias" || page === "categoria" ? "active" : ""} onClick={() => { setMobileNavSection("categorias"); setMenuOpen(true); }}><Store size={20} /><span>Categorías</span></button>
        <button className={page === "marcas" || page === "marca" ? "active" : ""} onClick={() => { setMobileNavSection("marcas"); setMenuOpen(true); }}><Sparkles size={20} /><span>Marcas</span></button>
        <button className={page === "catalogo" ? "active" : ""} onClick={openCatalog}><Search size={20} /><span>Catálogo</span></button>
        <a href={whatsappLink("Hola, vengo del catálogo web de 501")} target="_blank" rel="noreferrer"><MessageCircle size={20} /><span>WhatsApp</span></a>
      </nav>

      {menuOpen && (
        <div className="overlay" onMouseDown={() => setMenuOpen(false)}>
          <aside className="mobile-menu" onMouseDown={(event) => event.stopPropagation()}>
            <div className="drawer-head">
              <div className="footer-brand footer-brand--dark"><span>501</span><small>DENIM & STYLE</small></div>
              <button className="icon-button" onClick={() => setMenuOpen(false)} aria-label="Cerrar menú"><X /></button>
            </div>
            <div className="mobile-menu__links">
              <button onClick={() => goPage("/")}>Inicio</button>
              <button aria-expanded={mobileNavSection === "categorias"} onClick={() => setMobileNavSection(mobileNavSection === "categorias" ? null : "categorias")}>Categorías</button>
              {mobileNavSection === "categorias" && <div className="mobile-menu__submenu"><button onClick={() => goPage("/categorias")}>Todas</button>{visibleCategories.map((item) => <button key={item.name} onClick={() => openCategory(item.name)}>{item.name}</button>)}</div>}
              <button aria-expanded={mobileNavSection === "marcas"} onClick={() => setMobileNavSection(mobileNavSection === "marcas" ? null : "marcas")}>Marcas</button>
              {mobileNavSection === "marcas" && <div className="mobile-menu__submenu"><button onClick={() => goPage("/marcas")}>Todas</button>{featuredBrands.map((name) => <button key={name} onClick={() => openBrand(name)}>{brandText(name)}</button>)}</div>}
              <button onClick={openCatalog}>Catálogo</button>
              <button onClick={() => goPage("/contacto")}>Contacto</button>
            </div>
            <a className="button menu-whatsapp" href={whatsappLink("Hola, vengo del catálogo web de 501")} target="_blank" rel="noreferrer"><MessageCircle size={18} /> WhatsApp</a>
          </aside>
        </div>
      )}

      {filtersOpen && (
        <div className="overlay" onMouseDown={() => setFiltersOpen(false)}>
          <aside className="bottom-sheet" onMouseDown={(event) => event.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="drawer-head"><h3>Filtrar catálogo</h3><button className="icon-button" onClick={() => setFiltersOpen(false)} aria-label="Cerrar filtros"><X /></button></div>
            <FilterOptions brand={brand} gender={gender} size={size} color={color} brands={brands} sizes={sizes} colors={colors} onBrand={setBrand} onGender={setGender} onSize={setSize} onColor={setColor} />
            <div className="sheet-actions">
              <button className="button" onClick={() => { setBrand("Todas"); setGender("Todos"); setSize("Todas"); setColor("Todos"); }}>Limpiar</button>
              <button className="button" onClick={() => setFiltersOpen(false)} aria-label={`Aplicar filtros y ver ${filteredProducts.length} productos`}>Aplicar</button>
            </div>
          </aside>
        </div>
      )}

      {cartPanel && <CartDrawer lines={cartLines} preview={cartPanel === "preview"}
        onKeepOpen={() => { if (cartPanel === "preview") setCartPanel("order"); }}
        onClose={() => setCartPanel(null)}
        onCatalog={() => { setCartPanel(null); openCatalog(); }}
        onQuantityChange={updateQuantity}
      />}

      {selectedProduct && <ProductDetails key={selectedProduct.reference}
        product={selectedProduct}
        inquiryUrl={(mode, size, color) => whatsappLink(productMessage(selectedProduct, mode, size, color))}
        onAdd={(size, color) => addToCart(selectedProduct, size, color)}
        onZoom={src => { setZoomedProduct({ name: selectedProduct.name, src }); setZoomScale(1); }}
        onClose={() => setSelectedProduct(null)}
      />}

      {zoomedProduct && (
        <div className="zoom-viewer" onMouseDown={() => setZoomedProduct(null)}>
          <div className="zoom-viewer__toolbar" onMouseDown={(event) => event.stopPropagation()}>
            <span>{brandText(zoomedProduct.name)}</span>
            <div>
              <button disabled={zoomScale <= 1} onClick={() => changeZoom(zoomScale - .5)} aria-label="Alejar imagen"><ZoomOut /></button>
              <b>{Math.round(zoomScale * 100)}%</b>
              <button disabled={zoomScale >= 3} onClick={() => changeZoom(zoomScale + .5)} aria-label="Acercar imagen"><ZoomIn /></button>
              <button onClick={() => setZoomedProduct(null)} aria-label="Cerrar ampliación"><X /></button>
            </div>
          </div>
          <div className="zoom-viewer__stage" ref={zoomStageRef} onMouseDown={(event) => event.stopPropagation()}>
            <div className="zoom-viewer__canvas" style={{ width: `${zoomScale * 100}%`, height: `${zoomScale * 100}%` }}>
              <img src={zoomedProduct.src} alt={`Vista ampliada de ${zoomedProduct.name}`} />
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast"><Check size={17} /> <span>{brandText(toast)}</span></div>}
    </div>
  );
}

function ProductCard({ product, favorite, onFavorite, onOpen }: {
  product: Product;
  favorite: boolean;
  onFavorite: () => void;
  onOpen: (source: HTMLElement | null) => void;
}) {
  const imageRef = useRef<HTMLDivElement>(null);
  const modelPhoto = isModelPhoto(product);
  const imageFocus = modelPhoto
    ? product.category === "Jeans" ? "jeans"
      : product.category === "Bermudas" ? "bermudas"
        : product.category === "Conjuntos" ? "full"
          : "upper"
    : "product";

  return (
    <article className="product-card">
      <div className="product-card__image" ref={imageRef} data-focus={imageFocus}>
        <StorePhoto key={product.image} src={product.image} alt={`${product.name}, ${product.brand}, color ${product.colors.join(", ")}`} loading="lazy" />
        <button className={`favorite-button ${favorite ? "active" : ""}`} onClick={onFavorite} aria-pressed={favorite} aria-label="Guardar en favoritos"><Heart size={19} fill={favorite ? "currentColor" : "none"} /></button>
      </div>
      <div className="product-card__body">
        <small className="product-card__brand">{product.brand}</small>
        <h3>{product.name}</h3>
        <p className="product-card__details">{product.colors.join(" · ") || "Color por confirmar"}</p>
        <div className="product-card__foot">
          <span className="product-card__swatches" aria-hidden="true">{[...new Set(product.colors.flatMap(label => label.split(/,\s*/)))].map(color =>
            <i key={color} style={{ background: swatchBackground(color) }} />
          )}</span>
          <button className="product-open product-card__plus" aria-haspopup="dialog" aria-label={`Ver ${product.name}`} onClick={() => onOpen(imageRef.current)}><Plus size={14} /></button>
        </div>
      </div>
    </article>
  );
}

function FilterOptions({ brand, gender, size, color, brands, sizes, colors, onBrand, onGender, onSize, onColor }: {
  brand: string;
  gender: string;
  size: string;
  color: string;
  brands: string[];
  sizes: string[];
  colors: string[];
  onBrand: (value: string) => void;
  onGender: (value: string) => void;
  onSize: (value: string) => void;
  onColor: (value: string) => void;
}) {
  return <div className="filter-options">
    {[
      { label: "Marca", value: brand, options: brands, change: onBrand },
      { label: "Para", value: gender, options: genders, change: onGender },
      { label: "Talla", value: size, options: sizes, change: onSize },
      { label: "Color", value: color, options: colors, change: onColor },
    ].map(({ label, value, options, change }) => (
      <label key={label}>{label}
        <select value={value} onChange={(event) => change(event.target.value)}>
          {options.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
    ))}
  </div>;
}

export default App;
