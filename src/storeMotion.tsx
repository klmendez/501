import { Fragment, useEffect, type RefObject } from "react";
import "./store-motion.css";

export function LineTitle({ text }: { text: string }) {
  return <span className="line-title">{text.split(" ").map((word, i) =>
    <Fragment key={i}>{i > 0 && " "}<span>{word}</span></Fragment>
  )}</span>;
}

export function useStoreMotion(ref: RefObject<HTMLElement | null>, page: string, status: string) {
  useEffect(() => {
    const main = ref.current;
    if (!main) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const selector = "section:not(.hero), .product-card, .line-title, .home-editorial__image img";
    const observer = new IntersectionObserver(entries => {
      let cardIndex = 0;
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        const el = target as HTMLElement;
        el.dataset.seen = "true";
        delete el.dataset.revealPending;
        if (motion.matches) continue;
        if (el.matches(".line-title")) {
          const words = Array.from(el.children) as HTMLElement[];
          words.forEach((word, i) => word.animate([
            { opacity: 0, transform: "translate(-.55em, -.7em) rotate(-3deg)", clipPath: "inset(0 100% 0 0)" },
            { opacity: 1, transform: "none", clipPath: "inset(0)" },
          ], { duration: 480, delay: Math.min(6, i) * 46, easing: "cubic-bezier(.16,.85,.3,1)", fill: "backwards" }));
        } else if (el.matches("img")) {
          el.animate([{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0)" }], { duration: 500, easing: "cubic-bezier(.2,.7,.3,1)" });
        } else {
          const card = el.matches(".product-card");
          el.animate([{ opacity: 0, transform: "translateY(32px)" }, { opacity: 1, transform: "none" }],
            { duration: card ? 440 : 480, delay: card ? (cardIndex++ % 4) * 65 : 0, easing: "ease-out", fill: "backwards" });
        }
      }
    }, { rootMargin: "0px 0px -16% 0px" });
    function observe(el: Element) {
      if (el.hasAttribute("data-seen")) return;
      (el as HTMLElement).dataset.revealPending = "true";
      observer.observe(el);
    }
    function watch(el: Element) {
      if (el.matches(selector)) observe(el);
      el.querySelectorAll(selector).forEach(observe);
    }
    watch(main);
    const changes = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) if (node instanceof Element) watch(node);
    });
    changes.observe(main, { childList: true, subtree: true });
    const header = main.previousElementSibling;
    const editorial = main.querySelector<HTMLElement>(".home-editorial__image");
    let frame = 0;
    function update() {
      frame = 0;
      if (window.scrollY > 75 || window.scrollY < 30) header?.classList.toggle("is-compact", window.scrollY > 75);
      if (editorial && !motion.matches) {
        const rect = editorial.getBoundingClientRect();
        if (rect.top < innerHeight && rect.bottom > 0) editorial.style.setProperty("--drift", `${8 * (1 - 2 * rect.bottom / (innerHeight + rect.height))}px`);
      }
    }
    const scroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", scroll, { passive: true });
    return () => { window.removeEventListener("scroll", scroll); cancelAnimationFrame(frame); changes.disconnect(); observer.disconnect(); };
  }, [ref, page, status]);
}
