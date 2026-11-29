// A seleção guarda somente a estrutura do componente. Nunca lê texto, valor de campo ou dados clínicos.
// Propriedades e limites são os mesmos que a fila de pedidos aceita no servidor; a prévia é reversível.
export type ComponentRef = { tag: string; selector: string };

export const STYLE_PROPS = ["color", "background-color", "font-size", "font-weight", "font-family", "text-align",
  "line-height", "padding", "margin", "border-radius", "gap"] as const;
export type StyleProperty = typeof STYLE_PROPS[number];
export type StyleEdit = Partial<Record<StyleProperty, string>>;
/** Formato dos pedidos gravados antes da barra de edição. */
export type LegacyEdit = { color?: string; background?: string; fontSize?: number; fontWeight?: string; text?: string };

export const styleLabels: Record<StyleProperty, string> = {
  color: "Cor do texto", "background-color": "Cor de fundo", "font-size": "Tamanho da fonte",
  "font-weight": "Peso da fonte", "font-family": "Fonte", "text-align": "Alinhamento", "line-height": "Entrelinha",
  padding: "Espaçamento interno", margin: "Margem", "border-radius": "Raio dos cantos", gap: "Espaço entre itens",
};
const valueLabels: Record<string, string> = { left: "esquerda", center: "centro", right: "direita", justify: "justificado",
  "sans-serif": "sem serifa", serif: "com serifa", monospace: "monoespaçada" };

const names: Record<string, string> = { button: "Botão", a: "Link", input: "Campo", select: "Campo", textarea: "Campo",
  h1: "Título", h2: "Título", h3: "Título", h4: "Título", h5: "Título", h6: "Título", p: "Texto", span: "Texto",
  strong: "Texto", small: "Texto", em: "Texto", b: "Texto", label: "Rótulo", img: "Imagem", table: "Tabela",
  thead: "Cabeçalho da tabela", tbody: "Corpo da tabela", tr: "Linha", th: "Coluna", td: "Célula", ul: "Lista", ol: "Lista",
  li: "Item", section: "Seção", article: "Cartão", div: "Área", main: "Área principal", aside: "Painel", nav: "Menu",
  header: "Cabeçalho", footer: "Rodapé", form: "Formulário" };
export function componentName(tag: string) { return names[tag] ?? "Componente"; }

const tagPattern = /^[a-z][a-z0-9-]{0,31}$/;
export function pickable(el: Element | null): el is HTMLElement {
  return el instanceof HTMLElement && tagPattern.test(el.tagName.toLowerCase())
    && !el.closest("[data-deda-root], [data-deda-picker], [data-sensitive], [data-private], script, style")
    && el !== document.body && el !== document.documentElement;
}
/** Ícones SVG pertencem ao controle HTML; selecioná-los nunca aciona esse controle. */
export function pickTarget(target: EventTarget | null): HTMLElement | null {
  let element = target instanceof Element ? target : null;
  while (element && !(element instanceof HTMLElement)) element = element.parentElement;
  return pickable(element) ? element : null;
}

/** Caminho por tag e posição, ancorado em body quando possível. Ignora id, aria-label e texto. */
export function componentRef(element: HTMLElement): ComponentRef {
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && parts.length < 12) {
    if (current === document.body) { parts.unshift("body"); break; }
    const tag = current.tagName.toLowerCase();
    if (!tagPattern.test(tag)) break;
    const parent: Element | null = current.parentElement;
    const siblings = parent ? Array.from(parent.children).filter(item => item.tagName === current!.tagName) : [];
    parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${siblings.indexOf(current) + 1})` : tag);
    current = parent;
  }
  return { tag: element.tagName.toLowerCase(), selector: parts.join(" > ") };
}
export function findComponent(ref: ComponentRef): HTMLElement | null {
  try {
    const element = document.querySelector(ref.selector);
    return pickable(element) && element.tagName.toLowerCase() === ref.tag ? element : null;
  } catch { return null; }
}

export function computedStyles(element: HTMLElement) {
  const computed = getComputedStyle(element);
  return Object.fromEntries(STYLE_PROPS.map(key => [key, computed.getPropertyValue(key).slice(0, 150)])) as Record<StyleProperty, string>;
}
export function hexColor(value: string | undefined, transparentAs = "#FFFFFF") {
  if (!value || value === "transparent" || /rgba\([^)]*,\s*0\s*\)/.test(value)) return transparentAs;
  const rgb = value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (rgb) return "#" + rgb.slice(1, 4).map(part => Number(part).toString(16).padStart(2, "0")).join("").toUpperCase();
  return /^#[\da-f]{6}$/i.test(value) ? value.toUpperCase() : transparentAs;
}

/** Raio de 200 px é a pílula da escala (o servidor aceita até 200 px). */
export const PILL_RADIUS = "200px";
const valueLabel = (key: StyleProperty, value: string) => key === "border-radius" && value === PILL_RADIUS ? "pílula" : valueLabels[value] ?? value;

export function editSummary(edit: StyleEdit | LegacyEdit) {
  const legacy = edit as LegacyEdit;
  if ("background" in legacy || "fontSize" in legacy || "text" in legacy || ("fontWeight" in legacy && !("font-weight" in edit))) {
    return [legacy.color && `texto ${legacy.color}`, legacy.background && `fundo ${legacy.background}`,
      legacy.fontSize && `tamanho ${legacy.fontSize}`, legacy.fontWeight && `peso ${legacy.fontWeight === "bold" ? "negrito" : "normal"}`,
      legacy.text && `novo rótulo: ${legacy.text}`].filter(Boolean).join(" · ");
  }
  return STYLE_PROPS.filter(key => (edit as StyleEdit)[key])
    .map(key => `${styleLabels[key]} ${valueLabel(key, (edit as StyleEdit)[key]!)}`).join(" · ");
}

const unsafeValue = /url\s*\(|expression|@import|[;{}]/i;
export class PreviewStack {
  private originals = new Map<string, { el: HTMLElement; properties: Map<string, { value: string; priority: string; applied: string }> }>();
  applyTo(id: string, el: HTMLElement, change: StyleEdit) {
    this.revert(id);
    if (!el.isConnected || !pickable(el)) return false;
    const properties = new Map<string, { value: string; priority: string; applied: string }>();
    for (const key of STYLE_PROPS) {
      const value = change[key];
      if (!value || value.length > 100 || unsafeValue.test(value)) continue;
      const original = { value: el.style.getPropertyValue(key), priority: el.style.getPropertyPriority(key), applied: "" };
      el.style.setProperty(key, value, "important");
      original.applied = el.style.getPropertyValue(key);
      properties.set(key, original);
    }
    this.originals.set(id, { el, properties });
    return true;
  }
  revert(id: string) {
    const item = this.originals.get(id);
    if (item) for (const [key, original] of item.properties) {
      // Preserva um estilo mais novo escrito pelo React ou por outra rotina.
      if (item.el.style.getPropertyValue(key) !== original.applied || item.el.style.getPropertyPriority(key) !== "important") continue;
      if (original.value) item.el.style.setProperty(key, original.value, original.priority);
      else item.el.style.removeProperty(key);
    }
    this.originals.delete(id);
  }
  has(id: string) { return this.originals.has(id); }
  revertAll() { for (const id of [...this.originals.keys()]) this.revert(id); }
}
