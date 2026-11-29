// Paleta da barra de estilos da Deda: só as cores do Saúde Brasil 360 (tokens de index.css), com o nome de cada token.
// A identidade é obrigatória (PRODUCT.md): um pedido de cor fora da paleta não seria aprovado, então não é oferecido.
// O valor gravado é o hexadecimal do tema claro, que é o formato aceito pela fila de pedidos.

export type TokenColor = { token: string; label: string; hex: string };
export const TOKEN_COLORS: readonly TokenColor[] = [
  { token: "primary", label: "Azul institucional", hex: "#183EFF" },
  { token: "sb360-surface-blue", label: "Azul profundo", hex: "#415AA7" },
  { token: "accent", label: "Lavado azul", hex: "#EEF2FF" },
  { token: "foreground", label: "Tinta", hex: "#231F20" },
  { token: "muted-foreground", label: "Tinta muda", hex: "#475569" },
  { token: "card", label: "Superfície", hex: "#FFFFFF" },
  { token: "background", label: "Página", hex: "#F7F9FC" },
  { token: "muted", label: "Superfície muda", hex: "#F1F5F9" },
  { token: "status-ok", label: "Verde situação", hex: "#44B549" },
  { token: "status-ok-text", label: "Verde de texto", hex: "#1F7A24" },
  { token: "status-warn", label: "Amarelo situação", hex: "#FDCE07" },
  { token: "status-warn-text", label: "Âmbar de texto", hex: "#8A6200" },
  { token: "status-danger", label: "Vermelho situação", hex: "#EC1E24" },
  { token: "destructive-text", label: "Vermelho de texto", hex: "#C8181D" },
];
export const tokenColor = (hex: string) => TOKEN_COLORS.find(item => item.hex === hex.toUpperCase()) ?? null;

export function ColorPicker({ title, value, onChange }: { title: string; value: string; onChange: (hex: string) => void }) {
  const current = tokenColor(value);
  return <div className="deda-color-picker">
    <div className="deda-color-title"><span className="deda-swatch-dot" style={{ background: value }} aria-hidden="true" />
      <span>{title}<small>{current ? current.label : `Atual fora da paleta (${value})`}</small></span></div>
    <div className="deda-swatches" role="group" aria-label={`${title}: cores do Saúde Brasil 360`}>
      {TOKEN_COLORS.map(item => <button key={item.token} type="button" className="deda-swatch" data-token={item.token} aria-pressed={current?.token === item.token}
        title={`--${item.token} · ${item.hex}`} onClick={() => onChange(item.hex)}>
        <span className="deda-swatch-dot" style={{ background: item.hex }} aria-hidden="true" /><span>{item.label}</span></button>)}
    </div>
  </div>;
}
