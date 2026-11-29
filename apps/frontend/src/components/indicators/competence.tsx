const shortMonths = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * Competência "AAAA-MM" no formato curto usado nas telas ("out/2025"), o mesmo mês que os filtros mostram por extenso.
 * Valores fora do padrão voltam como vieram.
 */
export function formatCompetence(value: string | null | undefined) {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  const month = match ? Number(match[2]) : 0;
  return match && month >= 1 && month <= 12 ? `${shortMonths[month - 1]}/${match[1]}` : value;
}
