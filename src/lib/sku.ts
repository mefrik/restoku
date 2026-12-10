const wordsFrom = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);

const prefixFromSku = (sku: string) => sku.trim().toUpperCase().replace(/-\d+$/, "");

export function generateSkuPrefix(name: string, existingSkus: Array<string | null | undefined> = []) {
  const words = wordsFrom(name);
  if (!words.length) return "ITEM";
  const firstInitial = words[0].slice(0, 1);
  const second = words[1] ?? words[0].slice(1);
  const usedPrefixes = new Set(existingSkus.filter((sku): sku is string => Boolean(sku)).map(prefixFromSku));
  const candidates = new Set<string>();
  const minimumLength = words[1] ? 2 : Math.min(3, second.length);
  for (let length = minimumLength; length <= second.length; length += 1) {
    candidates.add(`${firstInitial}${second.slice(0, length)}`);
  }
  let extended = `${firstInitial}${second}`;
  for (const word of words.slice(2)) {
    extended += word.slice(0, 1);
    candidates.add(extended);
  }
  for (const candidate of candidates) {
    if (!usedPrefixes.has(candidate)) return candidate;
  }
  let suffix = 2;
  while (usedPrefixes.has(`${extended}${suffix}`)) suffix += 1;
  return `${extended}${suffix}`;
}

export function makeMenuSku(prefix: string) {
  return `${prefix}-01`;
}

export function nextVariantSku(menuSku: string | null | undefined, variantSkus: Array<string | null | undefined>) {
  const prefix = menuSku ? prefixFromSku(menuSku) : "ITEM";
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escapedPrefix}-(\\d+)$`, "i");
  const max = variantSkus.reduce((highest, sku) => {
    const match = sku?.match(pattern);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 1);
  return `${prefix}-${String(max + 1).padStart(2, "0")}`;
}
