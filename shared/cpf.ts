// CPF no navegador: o mesmo cálculo de apps/backend/local/pec-identity.ts, para avisar antes do envio.
// O servidor continua sendo quem valida; esta cópia só evita uma ida e volta com dígitos errados.

/** Remove pontos, hífen e espaços, como o servidor faz. */
export function normalizeCpf(value: string) { return value.replace(/[.\-\s]/g, ""); }

/** Confere os dois dígitos verificadores e recusa sequências repetidas (000.000.000-00, 111…). */
export function validCpf(value: string) {
  const cpf = normalizeCpf(value);
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const size of [9, 10]) {
    const total = Array.from(cpf.slice(0, size)).reduce((sum, digit, index) => sum + Number(digit) * (size + 1 - index), 0);
    const digit = (total * 10 % 11) % 10;
    if (digit !== Number(cpf[size])) return false;
  }
  return true;
}

/** Máscara progressiva 000.000.000-00 a partir dos dígitos digitados; ignora o que não for dígito. */
export function formatCpf(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}
