const swatches: Record<string, string> = {
  blanco: "#ffffff", negro: "#19191c", gris: "#98989b", "gris claro": "#ceced1", "gris oscuro": "#515158",
  azul: "#38649b", "azul marino": "#182c49", "azul oscuro": "#233952", "azul claro": "#98c0df",
  "azul rey": "#3156bc", "azul grisaceo": "#71859b", beige: "#d9c7ab", cafe: "#875c43", "cafe oscuro": "#503b32",
  rojo: "#c82438", vino: "#792437", berenjena: "#63394e", verde: "#327650", "verde oliva": "#727749",
  "verde agua": "#8ec9bc", "verde lima": "#adc84e", amarillo: "#e2bb48", naranja: "#df843c",
  rosado: "#dc97ab", rosa: "#dc97ab", morado: "#79598f", crema: "#f2e8cf",
};
export const unknownSwatch = "repeating-linear-gradient(135deg, #fff 0 4px, #d3d3d6 4px 5px)";

export function swatchBackground(label: string) {
  const parts = label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s*(?:[,/+]|\sy\s)\s*/);
  const colors = parts.map(part => swatches[part.trim()]);
  if (colors.some(color => !color)) return unknownSwatch;
  if (colors.length === 1) return colors[0];
  const stops = colors.map((color, i) => `${color} ${100 * i / colors.length}% ${100 * (i + 1) / colors.length}%`);
  return `linear-gradient(135deg, ${stops.join(", ")})`;
}
