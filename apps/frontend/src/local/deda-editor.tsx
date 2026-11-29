import { useEffect, useRef, useState, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { AlignLeft, AlignVerticalJustifyCenter, Check, ChevronDown, MousePointer2, PaintBucket, Pencil, Ruler, Undo2, X } from "lucide-react";
import { ColorPicker } from "./deda-color-picker";
import { componentName, componentRef, computedStyles, editSummary, findComponent, hexColor, pickable, pickTarget, PILL_RADIUS, PreviewStack,
  type ComponentRef, type StyleEdit, type StyleProperty } from "./deda-component-picker";
import type { Support } from "./deda-api";
import "./deda.css";

// Modos Correções e Suporte da Deda IA: marcas sobre a tela, nota ao lado do componente, barra e componentes no painel.
// No modo Correções, a barra de estilos flutua sobre a página e só oferece cores, tamanhos e medidas da identidade Saúde Brasil 360.
// Tudo é prévia nesta aba; o pedido vai para a fila revisada pela gestão e nada é aplicado automaticamente.
export type CorrectionItem = { id: string; ref: ComponentRef; el: HTMLElement; name: string; note: string; preview: StyleEdit;
  styles: Record<StyleProperty, string>; size: { w: number; h: number } };

export function useCorrectionMode() {
  const [active, setActive] = useState(false);
  const [picking, setPicking] = useState(false);
  const [items, setItems] = useState<CorrectionItem[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [hover, setHover] = useState<HTMLElement | null>(null);
  const [historySize, setHistorySize] = useState(0);
  const previews = useRef(new PreviewStack());
  const history = useRef<{ id: string; before: StyleEdit }[]>([]);
  const current = items.find(item => item.id === currentId) ?? null;

  useEffect(() => { const stack = previews.current; return () => stack.revertAll(); }, []);
  useEffect(() => {
    if (!active || !picking) return;
    function move(event: PointerEvent) { setHover(pickTarget(event.target)); }
    function select(event: MouseEvent) {
      const el = pickTarget(event.target);
      if (!el) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
      setItems(previous => {
        const existing = previous.find(item => item.el === el);
        if (existing) { setCurrentId(existing.id); setNoteId(existing.id); return previous; }
        if (previous.length >= 20) return previous;
        const rect = el.getBoundingClientRect();
        const ref = componentRef(el);
        const item: CorrectionItem = { id: crypto.randomUUID(), ref, el, name: componentName(ref.tag), note: "", preview: {},
          styles: computedStyles(el), size: { w: Math.round(rect.width), h: Math.round(rect.height) } };
        setCurrentId(item.id); setNoteId(item.id);
        return [...previous, item];
      });
      setPicking(false); setHover(null);
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); setPicking(false); setHover(null); }
      if ((event.key === "Enter" || event.key === " ") && pickable(document.activeElement)) {
        event.preventDefault(); event.stopImmediatePropagation(); (document.activeElement as HTMLElement).click();
      }
    }
    // Impede pointerdown e envio de formulário antes do clique capturado.
    function stop(event: Event) { if (pickTarget(event.target)) { event.preventDefault(); event.stopImmediatePropagation(); } }
    document.addEventListener("pointermove", move, true); document.addEventListener("click", select, true);
    document.addEventListener("pointerdown", stop, true); document.addEventListener("mousedown", stop, true); document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("pointermove", move, true); document.removeEventListener("click", select, true);
      document.removeEventListener("pointerdown", stop, true); document.removeEventListener("mousedown", stop, true); document.removeEventListener("keydown", key, true); };
  }, [active, picking]);

  function clear() {
    previews.current.revertAll(); history.current = []; setHistorySize(0);
    setItems([]); setCurrentId(null); setNoteId(null); setHover(null); setPicking(false);
  }
  function update(id: string, values: Partial<CorrectionItem>) {
    setItems(previous => previous.map(item => item.id === id ? { ...item, ...values } : item));
  }
  return {
    active, picking, items, current, currentId, noteId, hover, canUndo: historySize > 0,
    enter() { clear(); setActive(true); setPicking(true); },
    leave() { clear(); setActive(false); },
    reset: clear,
    startPicking() { setPicking(true); setNoteId(null); },
    stopPicking() { setPicking(false); setHover(null); },
    select(id: string) { setCurrentId(id); setNoteId(id); },
    closeNote() { setNoteId(null); },
    setNote(id: string, note: string) { update(id, { note: note.slice(0, 1000) }); },
    appendNote(text: string) {
      if (!current) return false;
      update(current.id, { note: (current.note ? `${current.note}\n${text}` : text).slice(0, 1000) });
      return true;
    },
    style(key: StyleProperty, value: string) {
      if (!current) return;
      history.current.push({ id: current.id, before: { ...current.preview } }); setHistorySize(history.current.length);
      const preview = { ...current.preview };
      if (value) preview[key] = value; else delete preview[key];
      previews.current.applyTo(current.id, current.el, preview); update(current.id, { preview });
    },
    undo() {
      const change = history.current.pop(); setHistorySize(history.current.length);
      if (!change) return;
      const item = items.find(value => value.id === change.id); if (!item) return;
      previews.current.applyTo(change.id, item.el, change.before); update(change.id, { preview: change.before });
    },
    remove(id: string) {
      previews.current.revert(id);
      history.current = history.current.filter(value => value.id !== id); setHistorySize(history.current.length);
      setItems(previous => previous.filter(item => item.id !== id));
      if (currentId === id) setCurrentId(null);
      if (noteId === id) setNoteId(null);
    },
  };
}
export type CorrectionMode = ReturnType<typeof useCorrectionMode>;

type Box = { x: number; y: number; w: number; h: number };
const boxOf = (el: HTMLElement): Box | null => {
  if (!el.isConnected) return null;
  const rect = el.getBoundingClientRect();
  return { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
};
const place = (box: Box) => ({ left: box.x, top: box.y, width: box.w, height: box.h });

/** O que aparece sobre a tela: marca ao passar o mouse, marca fixa de cada componente e a nota dele. */
export function DedaInspector({ mode }: { mode: CorrectionMode }) {
  // Só as marcas precisam acompanhar rolagem e layout: o relógio fica aqui, e não na doca inteira, e cada quadro redesenha uma vez.
  const [, setTick] = useState(0);
  useEffect(() => {
    let frame = 0;
    const update = () => { if (!frame) frame = window.requestAnimationFrame(() => { frame = 0; setTick(value => value + 1); }); };
    window.addEventListener("scroll", update, true); window.addEventListener("resize", update);
    const timer = window.setInterval(update, 350);
    return () => { window.removeEventListener("scroll", update, true); window.removeEventListener("resize", update); window.clearInterval(timer);
      if (frame) window.cancelAnimationFrame(frame); };
  }, []);
  const note = mode.items.find(item => item.id === mode.noteId) ?? null;
  const hoverBox = mode.hover && !mode.items.some(item => item.el === mode.hover) ? boxOf(mode.hover) : null;
  const noteBox = note ? boxOf(note.el) : null;
  const notePosition = (box: Box) => {
    const width = 260, height = 190;
    const x = Math.max(8, Math.min(box.x, window.innerWidth - width - 8));
    const below = box.y + box.h + 8;
    return { left: x, top: below + height < window.innerHeight ? below : Math.max(8, box.y - height - 8), width };
  };
  return createPortal(<div data-deda-root="true" className="deda-inspector">
    {hoverBox && <div className="deda-mark is-hover" style={place(hoverBox)}><span>{componentName(mode.hover!.tagName.toLowerCase())}</span></div>}
    {mode.items.map((item, index) => { const box = boxOf(item.el); return box &&
      <div key={item.id} className={`deda-mark ${item.id === mode.currentId ? "is-current" : ""}`} data-part="deda-selected" style={place(box)}><span>{index + 1} · {item.name}</span></div>; })}
    {note && noteBox && <div className="deda-note" role="dialog" aria-label="Nota do componente" style={notePosition(noteBox)}
      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); mode.closeNote(); } }}>
      <div className="deda-note-head"><span>{note.name}</span>
        <button type="button" onClick={mode.closeNote} aria-label="Fechar a nota" title="Fechar a nota (Esc)"><X size={16} /></button></div>
      <textarea autoFocus rows={3} aria-label="Nota sobre o componente" placeholder="O que deve mudar aqui?" value={note.note} maxLength={1000}
        onChange={event => mode.setNote(note.id, event.target.value)} />
      <button type="button" className="deda-note-save" onClick={mode.closeNote}>Salvar nota</button>
    </div>}
  </div>, document.body);
}

/** Barra do modo, acima do campo de texto: selecionar, desfazer, enviar, fechar e os componentes selecionados. */
export function DedaEditBar({ mode, busy, submitLabel, onSubmit, onClose }: { mode: CorrectionMode; busy: boolean; submitLabel: string;
  onSubmit: () => void; onClose: () => void }) {
  return <>
    <div className="deda-edit-bar" data-part="deda-edit-bar">
      <button type="button" data-part="deda-select" className={mode.picking ? "is-on" : ""} aria-pressed={mode.picking} aria-label="Selecionar componente"
        title={mode.picking ? "Escolha um componente na tela (Esc cancela)" : "Selecionar componente"} onClick={() => mode.picking ? mode.stopPicking() : mode.startPicking()}>
        <MousePointer2 size={16} /></button>
      <span className="deda-edit-state">{mode.picking ? "Escolha na tela" : mode.items.length ? "" : "Selecione um componente"}</span>
      {mode.canUndo && <button type="button" className="deda-edit-ghost" onClick={mode.undo} title="Desfazer a prévia na tela"><Undo2 size={14} aria-hidden="true" />Desfazer</button>}
      {mode.items.length > 0 && <button type="button" className="deda-edit-ok" disabled={busy} onClick={onSubmit}><Check size={14} aria-hidden="true" />{submitLabel}</button>}
      <button type="button" className="deda-edit-close" onClick={onClose}>Fechar</button>
    </div>
    {mode.items.length > 0 && <div className="deda-chips" aria-label="Componentes selecionados">{mode.items.map((item, index) =>
      <span key={item.id} className={`deda-chip ${item.id === mode.currentId ? "is-current" : ""}`}>
        <button type="button" className="deda-chip-name" onClick={() => mode.select(item.id)} title={item.note || "Adicionar nota"}>
          {index + 1} · {item.name}{item.note && " ✎"}{Object.keys(item.preview).length > 0 && ` · ${Object.keys(item.preview).length} ajuste(s)`}</button>
        <button type="button" className="deda-chip-remove" onClick={() => mode.remove(item.id)} aria-label={`Remover ${index + 1} · ${item.name}`} title="Remover"><X size={14} /></button>
      </span>)}</div>}
  </>;
}

type Menu = "background" | "color" | "align" | "font" | "spacing" | "lineHeight" | "border" | null;
const TOOLBAR_BUTTONS = ":scope > button, :scope > .deda-tool-wrap > button";
// Escalas do DESIGN.md: a barra só oferece valores da identidade, para o pedido poder ser aprovado.
type Option = readonly [value: string, label: string];
const FONT_SIZES: readonly Option[] = [["12px", "Rótulo"], ["14px", "Corpo"], ["18px", "Título"], ["24px", "Número"], ["30px", "Título da página"]];
const FONT_WEIGHTS: readonly Option[] = [["400", "Normal"], ["600", "Seminegrito"], ["700", "Negrito"]];
const LINE_HEIGHTS: readonly Option[] = [["16px", "Rótulo"], ["21px", "Corpo"], ["24px", "Título"], ["36px", "Título da página"]];
const SPACING: readonly Option[] = [["0px", "0"], ["4px", "4"], ["8px", "8"], ["12px", "12"], ["16px", "16"], ["24px", "24"]];
const RADII: readonly Option[] = [["8px", "8"], ["10px", "10"], ["12px", "12"], ["16px", "16"], [PILL_RADIUS, "Pílula"]];
const pxNote = (value: string, label: string) => /^\d+px$/.test(value) && value !== PILL_RADIUS && label !== value.replace("px", "") ? `${label}, ${value.replace("px", " px")}` : label;

/** Opções em botões segmentados (aria-pressed); o valor atual fora da escala fica sem nenhum marcado. */
function Segmented({ label, value, options, onChange }: { label: string; value: string | undefined; options: readonly Option[]; onChange: (value: string) => void }) {
  return <div className="deda-seg" role="group" aria-label={label}><span className="deda-seg-label" aria-hidden="true">{label}</span>
    <div>{options.map(([option, text]) => <button key={option} type="button" data-value={option} aria-pressed={value === option}
      title={pxNote(option, text)} onClick={() => onChange(option)}>{text}{pxNote(option, text) !== text && <small className="tabular-nums">{option.replace("px", "")}</small>}</button>)}</div></div>;
}

/** Barra de estilos sobre a página, para o componente atual do modo Correções. */
export function DedaStyleBar({ mode }: { mode: CorrectionMode }) {
  const [menu, setMenu] = useState<Menu>(null);
  const root = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const roving = useRef(0);
  const current = mode.current;
  useEffect(() => { setMenu(null); }, [mode.currentId]);
  // Menu aberto: Esc fecha e devolve o foco ao botão; tocar fora da barra também fecha.
  useEffect(() => {
    if (!menu) return;
    const trigger = () => root.current?.querySelector<HTMLButtonElement>(`[data-menu="${menu}"]`);
    function key(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation();
      setMenu(null); trigger()?.focus();
    }
    function down(event: PointerEvent) { if (!(event.target instanceof Node) || !root.current?.contains(event.target)) setMenu(null); }
    document.addEventListener("keydown", key, true); document.addEventListener("pointerdown", down, true);
    return () => { document.removeEventListener("keydown", key, true); document.removeEventListener("pointerdown", down, true); };
  }, [menu]);
  // Tabindex móvel: a barra é uma parada de Tab só; as setas andam entre os botões habilitados.
  const toolbarButtons = () => Array.from(toolbar.current?.querySelectorAll<HTMLButtonElement>(TOOLBAR_BUTTONS) ?? []).filter(button => !button.disabled);
  useEffect(() => {
    const buttons = toolbarButtons();
    if (roving.current >= buttons.length) roving.current = 0;
    buttons.forEach((button, index) => { button.tabIndex = index === roving.current ? 0 : -1; });
  });
  const disabled = !current;
  const color = (key: "color" | "background-color") => hexColor(current?.preview[key] || current?.styles[key]);
  const value = (key: StyleProperty) => current?.preview[key] ?? current?.styles[key];
  const toggle = (next: Menu) => { if (current) setMenu(menu === next ? null : next); };
  const tool = (name: string, icon: ReactNode, action: () => void, options: { disabled?: boolean; active?: boolean; menu?: Exclude<Menu, null> } = {}) =>
    <button type="button" aria-label={name} title={name} disabled={options.disabled} onClick={action}
      {...(options.menu ? { "data-menu": options.menu, "aria-haspopup": "dialog" as const, "aria-expanded": menu === options.menu,
        "aria-controls": menu === options.menu ? `deda-menu-${options.menu}` : undefined } : { "aria-pressed": options.active })}
      className={options.active ? "is-active" : ""}>{icon}{options.menu && <ChevronDown size={12} aria-hidden="true" />}</button>;
  const popover = (id: Exclude<Menu, null>, label: string, extra = "") => ({ id: `deda-menu-${id}`, role: "dialog", "aria-label": label,
    className: `deda-popover ${extra}`.trim() });
  // Setas, Home e End percorrem os botões da barra, como num toolbar; dentro dos menus as setas continuam nos campos.
  function toolbarKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = toolbarButtons();
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    roving.current = next;
    buttons.forEach((button, position) => { button.tabIndex = position === next ? 0 : -1; });
    buttons[next]?.focus();
  }
  function toolbarFocus(event: ReactFocusEvent<HTMLDivElement>) {
    const index = event.target instanceof HTMLButtonElement ? toolbarButtons().indexOf(event.target) : -1;
    if (index >= 0) roving.current = index;
  }
  return createPortal(<div ref={root} data-deda-root="true" className="deda-root">
    <div className="deda-dock-bar">
      <div ref={toolbar} role="toolbar" aria-label="Edição de componentes" className="deda-toolbar" onKeyDown={toolbarKey} onFocus={toolbarFocus}>
        {tool("Selecionar componente", <MousePointer2 size={18} />, () => mode.picking ? mode.stopPicking() : mode.startPicking(), { active: mode.picking })}
        <i />
        <div className="deda-tool-wrap">
          {tool("Cor de fundo", <PaintBucket size={18} />, () => toggle("background"), { disabled, active: menu === "background", menu: "background" })}
          {menu === "background" && current && <div {...popover("background", "Cor de fundo")}><ColorPicker key={current.id + ":background"} title="Cor de fundo" value={color("background-color")} onChange={hex => mode.style("background-color", hex)} /></div>}
        </div>
        <div className="deda-tool-wrap">
          {tool("Alinhamento", <AlignLeft size={18} />, () => toggle("align"), { disabled, active: menu === "align", menu: "align" })}
          {menu === "align" && <div {...popover("align", "Alinhamento", "deda-options")}><strong>Alinhamento</strong>{[["left", "Esquerda"], ["center", "Centro"], ["right", "Direita"], ["justify", "Justificado"]].map(([option, label]) =>
            <button key={option} type="button" aria-pressed={current?.preview["text-align"] === option} onClick={() => mode.style("text-align", option)}>{label}</button>)}</div>}
        </div>
        <div className="deda-tool-wrap">
          {tool("Bordas e cantos", <Pencil size={18} />, () => toggle("border"), { disabled, active: menu === "border", menu: "border" })}
          {menu === "border" && <div {...popover("border", "Bordas e cantos", "deda-options")}><strong>Bordas e cantos</strong>
            <Segmented label="Raio dos cantos (px)" value={value("border-radius")} options={RADII} onChange={option => mode.style("border-radius", option)} />
            <small>Prévia local. Envie para a gestão revisar.</small></div>}
        </div>
        <i />
        <div className="deda-tool-wrap">
          {tool("Tipografia", <span aria-hidden="true">Aa</span>, () => toggle("font"), { disabled, active: menu === "font", menu: "font" })}
          {menu === "font" && <div {...popover("font", "Tipografia", "deda-options")}><strong>Tipografia</strong>
            <small>A fonte é a Open Sans da identidade e não muda.</small>
            <Segmented label="Tamanho" value={value("font-size")} options={FONT_SIZES} onChange={option => mode.style("font-size", option)} />
            <Segmented label="Peso" value={value("font-weight")} options={FONT_WEIGHTS} onChange={option => mode.style("font-weight", option)} /></div>}
        </div>
        <div className="deda-tool-wrap">
          {tool("Cor do texto", <span className="deda-text-color" aria-hidden="true" style={{ borderColor: color("color") }}>A</span>, () => toggle("color"), { disabled, active: menu === "color", menu: "color" })}
          {menu === "color" && current && <div {...popover("color", "Cor do texto")}><ColorPicker key={current.id + ":color"} title="Cor do texto" value={color("color")} onChange={hex => mode.style("color", hex)} /></div>}
        </div>
        <i />
        <div className="deda-tool-wrap">
          {tool("Entrelinha", <AlignVerticalJustifyCenter size={18} />, () => toggle("lineHeight"), { disabled, active: menu === "lineHeight", menu: "lineHeight" })}
          {menu === "lineHeight" && <div {...popover("lineHeight", "Entrelinha", "deda-options")}><strong>Entrelinha</strong>
            <Segmented label="Altura da linha" value={value("line-height")} options={LINE_HEIGHTS} onChange={option => mode.style("line-height", option)} /></div>}
        </div>
        <div className="deda-tool-wrap">
          {tool("Espaçamento e medidas", <Ruler size={18} />, () => toggle("spacing"), { disabled, active: menu === "spacing", menu: "spacing" })}
          {menu === "spacing" && <div {...popover("spacing", "Espaçamento e medidas", "deda-options")}><strong>Espaçamento e medidas</strong><small className="tabular-nums">Tamanho atual: {current?.size.w} × {current?.size.h} px</small>
            {([["padding", "Espaçamento interno (px)"], ["margin", "Margem (px)"], ["gap", "Espaço entre itens (px)"]] as [StyleProperty, string][]).map(([key, label]) =>
              <Segmented key={key} label={label} value={value(key)} options={SPACING} onChange={option => mode.style(key, option)} />)}</div>}
        </div>
        <i />
        {tool("Desfazer ajuste", <Undo2 size={18} />, mode.undo, { disabled: !mode.canUndo })}
      </div>
    </div>
  </div>, document.body);
}

export function supportChanges(item: Support) {
  if (item.items?.length) return item.items;
  return item.component ? [{ component: item.component, note: "", edit: item.edit as StyleEdit | undefined }] : [];
}

/** Reaplica na tela atual as edições de um pedido, para a gestão conferir antes de decidir. */
export function useSupportPreview() {
  const stack = useRef(new PreviewStack());
  const [active, setActive] = useState("");
  const { pathname } = useLocation();
  useEffect(() => { stack.current.revertAll(); setActive(""); }, [pathname]);
  useEffect(() => { const current = stack.current; return () => current.revertAll(); }, []);
  function toggle(item: Support) {
    stack.current.revertAll();
    if (active === item.id) { setActive(""); return ""; }
    let applied = 0;
    supportChanges(item).forEach((change, index) => {
      const element = findComponent(change.component);
      if (element && change.edit && stack.current.applyTo(`${item.id}:${index}`, element, change.edit)) applied++;
    });
    setActive(applied ? item.id : "");
    return applied ? "" : "O componente deste pedido não foi encontrado nesta tela.";
  }
  return { active, toggle, reset: () => { stack.current.revertAll(); setActive(""); } };
}

export function SupportChanges({ item }: { item: Support }) {
  const changes = supportChanges(item);
  if (!changes.length) return null;
  return <ol className="deda-changes">{changes.map((change, index) => <li key={index}><strong>{componentName(change.component.tag)}</strong>
    {change.note && ` — ${change.note}`}{change.edit && Object.keys(change.edit).length > 0 && <small>{editSummary(change.edit)}</small>}</li>)}</ol>;
}
