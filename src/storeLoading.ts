export function finishStoreLoading(brand: HTMLSpanElement | null) {
  const overlay = document.getElementById("store-loading");
  if (!overlay || overlay.dataset.ready) return;
  const wordmark = overlay.querySelector<HTMLElement>(".store-loading__wordmark");
  const root = document.getElementById("root");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  let timer: number;
  function finish() {
    events.abort();
    window.clearTimeout(timer);
    if (root) root.inert = false;
    brand?.classList.remove("brand__number--in-flight");
    overlay?.querySelector("audio")?.pause();
    overlay?.remove();
  }
  if (!brand || !wordmark || !wordmark.animate || motion.matches || document.hidden || !overlay.classList.contains("store-loading--intro")) {
    finish();
    return;
  }
  overlay.dataset.ready = "true";
  brand.classList.add("brand__number--in-flight");
  const options = { signal: events.signal, passive: true };
  motion.addEventListener("change", finish, options);
  document.addEventListener("visibilitychange", finish, options);

  const elapsed = performance.now() - Number(overlay.dataset.startedAt);
  timer = window.setTimeout(() => {
    const from = wordmark.getBoundingClientRect();
    const to = brand.getBoundingClientRect();
    if (!from.width || !from.height || !to.width || !to.height) {
      finish();
      return;
    }

    if (root) root.inert = false;
    overlay.setAttribute("aria-hidden", "true");
    overlay.classList.add("store-loading--leaving");
    for (const event of ["pointerdown", "keydown", "wheel", "resize", "scroll"] as const) {
      window.addEventListener(event, finish, options);
    }
    const animation = wordmark.animate([
      { transform: "translate(0, 0) scale(1)" },
      {
        transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})`,
      },
    ], { duration: 320, easing: "cubic-bezier(.42, 0, .22, 1)", fill: "forwards" });
    void animation.finished.then(finish, finish);
  }, Math.max(0, 2050 - elapsed));
}
