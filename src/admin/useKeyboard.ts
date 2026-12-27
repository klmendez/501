import { useEffect } from "react";

// En iPhone, el teclado empuja hacia arriba el menú fijo y deja un hueco debajo.
// Marca la página mientras el teclado está abierto para esconder el menú en ese momento.
export function useKeyboard() {
  useEffect(() => {
    const view = window.visualViewport;
    const root = document.documentElement;
    if (!view) return;
    const update = () => {
      const typing = document.activeElement?.matches("input, textarea, [contenteditable='true']");
      root.toggleAttribute("data-keyboard", Boolean(typing) && root.clientHeight - view.height * view.scale > 150);
    };
    view.addEventListener("resize", update);
    return () => { view.removeEventListener("resize", update); root.removeAttribute("data-keyboard"); };
  }, []);
}
