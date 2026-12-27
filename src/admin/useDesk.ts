import { useSyncExternalStore } from "react";

// Pantallas con espacio para dos columnas. Por debajo de este ancho nada cambia.
const media = typeof window === "undefined" ? null : window.matchMedia("(min-width: 1100px)");
const watch = (update: () => void) => { media?.addEventListener("change", update); return () => media?.removeEventListener("change", update); };
export const useDesk = () => useSyncExternalStore(watch, () => Boolean(media?.matches), () => false);
