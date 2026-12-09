export type SelectionLine = { reference: string; quantity: number; size: string; color: string };

export function selectionLink(lines: SelectionLine[]) {
  const rows = lines.map(({ reference, quantity, size, color }) => [reference, quantity, size, color]);
  const bytes = new TextEncoder().encode(JSON.stringify(rows));
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join("");
  const payload = btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return `${window.location.origin}/pedido#${payload}`;
}

export function readSelection(hash: string): SelectionLine[] {
  try {
    const bytes = Uint8Array.from(atob(hash.slice(1).replaceAll("-", "+").replaceAll("_", "/")), character => character.charCodeAt(0));
    const rows: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(rows)) return [];
    return rows.flatMap(row => {
      if (!Array.isArray(row)) return [];
      const [reference, quantity, size, color] = row;
      if (typeof reference !== "string" || !reference.trim() || !Number.isSafeInteger(quantity) || quantity < 1
        || typeof size !== "string" || typeof color !== "string") return [];
      return [{ reference, quantity, size, color }];
    });
  } catch {
    return [];
  }
}
