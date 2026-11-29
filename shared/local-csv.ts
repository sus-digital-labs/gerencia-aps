export function csvCell(value: string | number | null | undefined) {
  const safe = typeof value === "number" ? String(value).replace(".", ",") : value ?? "";
  const escaped = typeof value === "string" && (/^[\r\n\t]/.test(safe) || /^[\s\uFEFF]*[=+@-]/.test(safe)) ? `'${safe}` : safe;
  return `"${escaped.replaceAll('"', '""')}"`;
}
