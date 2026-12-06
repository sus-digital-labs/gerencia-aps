import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import {
  Activity, BadgeCheck, BookOpen, Building2, CalendarDays, ChartNoAxesCombined, ChevronLeft, ClipboardCheck, ClipboardList, Coins, Contact,
  FileText, GraduationCap, HeartHandshake, HeartPulse, History, Home, Hospital, LayoutGrid, ListChecks, Map as MapIcon, MapPin,
  PlugZap, RefreshCw, School, Settings, ShieldAlert, ShieldCheck, Stethoscope, Syringe, Upload, Users, Utensils, Wifi,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useAuth } from "@/_core/hooks/useAuth";
import { evaluationPagePath, urgentCarePagePath } from "@shared/feedback-consultas";
import { indicatorDivergencePagePath } from "@shared/indicator-divergences";
import { ceoPagePath } from "@shared/ceo";
import { canOpenScreen } from "@shared/rbac-access";
import { permissionsOf } from "@/lib/access";
import toolsIcon from "@/assets/feedback/tools.svg";
import listIcon from "@/assets/feedback/list.svg";
import heartBeatIcon from "@/assets/feedback/heart-beat-alt.svg";
import culinaryIcon from "@/assets/feedback/culinary.svg";
import presentationIcon from "@/assets/feedback/presentation.svg";
import hospitalIcon from "@/assets/feedback/hospital.svg";
import calendarIcon from "@/assets/feedback/ui-calendar.svg";
import vinculoAcompanhamentoIcon from "@/assets/feedback/vinculo-acompanhamento.svg";
import indicadoresApsIcon from "@/assets/feedback/indicadores-aps.svg";
import gestaoCadastrosIcon from "@/assets/feedback/gestao-cadastros.svg";
import visitasDomiciliaresIcon from "@/assets/feedback/visitas-domiciliares.svg";
import saudeBucalIcon from "@/assets/feedback/saude-bucal.svg";
import envioAppIcon from "@/assets/feedback/envio-app.svg";
import profissionaisPecCnesIcon from "@/assets/feedback/profissionais-pec-cnes.svg";
import aedesAegyptiIcon from "@/assets/feedback/aedes-aegypti.svg";
import bpaERaasIcon from "@/assets/feedback/bpa-e-raas.svg";
import bolsaFamiliaIcon from "@/assets/feedback/bolsa-familia.svg";
import iafIcon from "@/assets/feedback/iaf.svg";
import capsIcon from "@/assets/feedback/caps.svg";
import adminUsuariosIcon from "@/assets/feedback/sub/administracao/gerenciar-usuarios.svg";
import adminPermissoesIcon from "@/assets/feedback/sub/administracao/gerenciar-permissoes.svg";
import adminEstabelecimentosIcon from "@/assets/feedback/sub/administracao/estabelecimentos-equipes-e-servicos.svg";
import vaResultadoIcon from "@/assets/feedback/sub/vinculo-acompanhamento/resultado-vinculo-acompanhamento.svg";
import vaCadastroIndividualIcon from "@/assets/feedback/sub/vinculo-acompanhamento/cadastro-individual.svg";
import vaAcompanhamentoIcon from "@/assets/feedback/sub/vinculo-acompanhamento/acompanhamento.svg";
import vaAtendimentosPessoaIcon from "@/assets/feedback/sub/vinculo-acompanhamento/atendimentos-pessoa.svg";
import apsEsfEapIcon from "@/assets/feedback/sub/indicadores-aps/esf-eap.svg";
import apsEmultiIcon from "@/assets/feedback/sub/indicadores-aps/emulti.svg";
import apsEsbIcon from "@/assets/feedback/sub/indicadores-aps/esb.svg";
import apsDivergenciaIcon from "@/assets/feedback/sub/indicadores-aps/divergencia-dados-indicadores.svg";
import visitasCidadaosIcon from "@/assets/feedback/sub/visitas-domiciliares/cidadaos-visitados.svg";
import visitasFamiliasIcon from "@/assets/feedback/sub/visitas-domiciliares/familias-visitadas.svg";
import saudeBucalEsbIcon from "@/assets/feedback/sub/saude-bucal/indicadores-esb.svg";
import bolsaGestantesIcon from "@/assets/feedback/sub/bolsa-familia/gestantes.svg";
import bpaExportarIcon from "@/assets/feedback/sub/bpa-e-raas/exportar-bpa.svg";
import raasExportarIcon from "@/assets/feedback/sub/bpa-e-raas/exportar-raas.svg";
import upaExportarBpaIcon from "@/assets/feedback/sub/upa/exportar-bpa.svg";
import capsExportarRaasIcon from "@/assets/feedback/sub/caps/exportar-raas.svg";
import "./feedback-cards.css";

type Shortcut = { title: string; href: string; icon?: LucideIcon; cardIcon?: string };
/** `note` é a linha de apoio do cartão no Feedback: diz o que o módulo reúne e expande as siglas. */
type Module = { slug: string; sidebarHref: string; title: string; note: string; icon: LucideIcon; cardIcon?: string; shortcuts?: Shortcut[]; gap?: string };
const feedbackModules: Module[] = [
  { slug: "administracao", sidebarHref: "/configuracoes", title: "Administração", note: "Usuários, permissões, sincronização e cadastros de apoio", icon: Settings, cardIcon: toolsIcon, shortcuts: [
    { title: "Últimas visualizações", href: "/administracao/ultimas-visualizacoes", icon: History },
    { title: "Gerenciar usuários", href: "/administracao/gerenciar-usuarios", cardIcon: adminUsuariosIcon },
    { title: "Gerenciar permissões", href: "/administracao/gerenciar-permissoes", cardIcon: adminPermissoesIcon },
    { title: "Última sincronização", href: "/administracao/ultima-sincronizacao", icon: RefreshCw },
    { title: "Estabelecimentos, Equipes e Serviços", href: "/administracao/estabelecimentos-equipes-servicos", cardIcon: adminEstabelecimentosIcon },
    { title: "Profissionais e Lotações", href: "/administracao/profissionais-lotacoes", icon: BadgeCheck },
    { title: "Escolas", href: "/administracao/escolas", icon: School },
    { title: "Microáreas e Distritos", href: "/administracao/microareas-distritos", icon: MapIcon },
    { title: "Importar dados", href: "/administracao/importar-dados", icon: Upload },
    { title: "Atenção", href: "/administracao/atencao", icon: ShieldAlert },
    { title: "Alterar brasão", href: "/administracao/brasao", icon: Building2 },
    { title: "Sistemas externos", href: "/administracao/sistemas-externos", icon: PlugZap },
  ] },
  { slug: "vinculo-acompanhamento", sidebarHref: "/vinculos", title: "Vínculo e Acompanhamento", note: "Cadastro, acompanhamento e avaliação dos vinculados", icon: MapPin, cardIcon: vinculoAcompanhamentoIcon, shortcuts: [
    { title: "Resultado Vínculo Acompanhamento", href: "/vinculo-acompanhamento/resultado", icon: ChartNoAxesCombined, cardIcon: vaResultadoIcon },
    { title: "Cadastro individual", href: "/vinculo-acompanhamento/cadastro-individual", icon: Contact, cardIcon: vaCadastroIndividualIcon },
    { title: "Acompanhamento", href: "/vinculo-acompanhamento/acompanhamento", icon: ClipboardCheck, cardIcon: vaAcompanhamentoIcon },
    { title: "Avaliação do atendimento", href: evaluationPagePath, icon: HeartHandshake },
    { title: "Condições de saúde", href: "/vinculo-acompanhamento/condicoes-saude", icon: Activity },
    { title: "Agendamentos", href: "/vinculo-acompanhamento/agendamentos", icon: CalendarDays, cardIcon: calendarIcon },
    { title: "Atendimentos por pessoa", href: "/atendimentos-pessoa", icon: ClipboardList, cardIcon: vaAtendimentosPessoaIcon },
  ] },
  { slug: "indicadores-aps", sidebarHref: "/", title: "Indicadores APS", note: "Brasil 360 por equipe: eSF/eAP, eMulti e eSB", icon: Activity, cardIcon: indicadoresApsIcon, shortcuts: [
    { title: "eSF / eAP", href: "/indicadores-aps/esf-eap", cardIcon: apsEsfEapIcon },
    { title: "eMulti", href: "/indicadores-aps/emulti", cardIcon: apsEmultiIcon },
    { title: "eSB", href: "/indicadores-aps/indicadores-esb", cardIcon: apsEsbIcon },
    { title: "Resultado Indicadores Qualidade", href: "/indicadores-aps/resultado-municipal", icon: ChartNoAxesCombined },
    { title: "Resumo financeiro (Portaria 3.493)", href: "/indicadores-aps/resumo-financeiro", icon: Coins },
    { title: "Divergência Dados Indicadores", href: indicatorDivergencePagePath, cardIcon: apsDivergenciaIcon },
  ], gap: "Divergências com o Siaps exigem conciliação com a publicação da competência." },
  { slug: "gestao-cadastros", sidebarHref: "/qualidade", title: "Gestão cadastros", note: "Qualidade dos cadastros, território e famílias", icon: Users, cardIcon: gestaoCadastrosIcon, shortcuts: [
    { title: "Cidadão", href: "/qualidade?aba=search", icon: Users },
    { title: "Cidadãos sem equipe", href: "/qualidade?aba=no-team", icon: ShieldAlert },
    { title: "Busca Ativa Cadastro", href: "/qualidade?aba=last-attendance", icon: ClipboardCheck },
    { title: "Cidadãos duplicados", href: "/qualidade?aba=duplicates", icon: Users },
    { title: "Cadastros sem CPF", href: "/qualidade?aba=missing-cpf", icon: Contact },
    { title: "Calculadora de pessoas", href: "/qualidade?aba=age-calculator", icon: ChartNoAxesCombined },
    { title: "Óbitos", href: "/qualidade?aba=deaths", icon: History },
    { title: "Território e famílias", href: "/territorio", icon: MapPin },
  ] },
  { slug: "visitas-domiciliares", sidebarHref: "/acs", title: "Visitas domiciliares", note: "Visitas dos agentes comunitários (ACS)", icon: Home, cardIcon: visitasDomiciliaresIcon, shortcuts: [
    { title: "Cidadãos Visitados", href: "/cidadaos-visitados", cardIcon: visitasCidadaosIcon },
    { title: "Famílias Visitadas", href: "/familias-visitadas", cardIcon: visitasFamiliasIcon },
    { title: "Desempenho por microárea", href: "/desempenho-por-microarea", icon: ChartNoAxesCombined },
    { title: "Eventos de visita", href: "/acs", icon: CalendarDays },
  ] },
  { slug: "saude-bucal", sidebarHref: "/", title: "Saúde Bucal", note: "Indicadores eSB, especialidades (CEO) e produção", icon: HeartPulse, cardIcon: saudeBucalIcon, shortcuts: [
    { title: "Indicadores eSB", href: "/indicadores-aps/indicadores-esb", cardIcon: saudeBucalEsbIcon },
    { title: "Gestantes (recorte C3 · prática K)", href: "/saude-bucal/gestantes", icon: HeartPulse },
    { title: "CEO", href: ceoPagePath, icon: Stethoscope },
    { title: "Produção odontológica", href: "/relatorios/producao", cardIcon: listIcon },
  ], gap: "LRPD e SESB dependem de fontes e regras assistenciais próprias." },
  { slug: "saude-mulher", sidebarHref: "/saude-mulher", title: "Saúde da Mulher", note: "Pré-natal, gestação, puerpério e prevenção do câncer", icon: HeartHandshake, shortcuts: [
    { title: "Painel da Saúde da Mulher", href: "/saude-mulher", icon: HeartHandshake },
    { title: "Gestação e puerpério (C3)", href: "/indicador/C3", icon: HeartPulse },
    { title: "Prevenção do câncer (C7)", href: "/indicador/C7", icon: ShieldCheck },
  ] },
  { slug: "relatorio-atendimentos", sidebarHref: "/relatorios", title: "Relatório atendimentos", note: "Atendimentos por profissional e turno no período", icon: ClipboardList, cardIcon: listIcon },
  { slug: "envio-app", sidebarHref: "/acs", title: "Envio APP ACS PEC", note: "Última visita de cada ACS/TACS registrada no PEC", icon: Wifi, cardIcon: envioAppIcon },
  { slug: "imunizacao", sidebarHref: "/relatorios", title: "Imunização", note: "Doses aplicadas, campanha da gripe e produção de vacinação", icon: Syringe, shortcuts: [
    { title: "Campanha gripe", href: "/imunizacao/campanha-gripe", icon: Syringe },
    { title: "Dose Imunizante", href: "/imunizacao/dose-imunizante", icon: Syringe },
    { title: "Produção de imunização", href: "/relatorios/imunizacao", icon: ListChecks },
  ], gap: "A verificação do calendário por idade e a conciliação com a fonte externa de imunizações permanecem pendentes." },
  { slug: "profissionais-pec-cnes", sidebarHref: "/equipes", title: "Profissionais PEC CNES", note: "Lotações do PEC comparadas ao cadastro CNES", icon: BadgeCheck, cardIcon: profissionaisPecCnesIcon, shortcuts: [
    { title: "Profissionais e Lotações no PEC", href: "/administracao/profissionais-lotacoes", icon: BadgeCheck },
  ], gap: "A comparação por profissional exige um extrato CNES vigente e regras de vigência da lotação." },
  { slug: "risco-cardiovascular", sidebarHref: "/vigilancia", title: "Risco Cardiovascular", note: "Avaliação cardiovascular registrada por equipe", icon: HeartPulse, cardIcon: heartBeatIcon, shortcuts: [
    { title: "Avaliação cardiovascular", href: "/risco-cardiovascular/equipe/acs", icon: HeartPulse },
    { title: "Painel cardiovascular", href: "/vigilancia/cardiovascular", icon: ChartNoAxesCombined },
  ] },
  { slug: "producao", sidebarHref: "/relatorios", title: "Produção", note: "Produção do PEC e procedimentos registrados", icon: ListChecks, cardIcon: listIcon, shortcuts: [
    { title: "Produção do PEC", href: "/relatorios/producao", cardIcon: listIcon },
    { title: "Procedimentos", href: "/procedimentos", cardIcon: listIcon },
  ] },
  { slug: "aedes-aegypti", sidebarHref: "/vigilancia", title: "Aedes aegypti", note: "Visitas com controle ambiental ou vetorial", icon: ShieldCheck, cardIcon: aedesAegyptiIcon, shortcuts: [
    { title: "Aedes aegypti", href: "/aedes-aegypti/equipe/acs", cardIcon: aedesAegyptiIcon },
    { title: "Painel de vigilância vetorial", href: "/vigilancia/aedes", icon: ShieldCheck },
  ] },
  { slug: "bpa-e-raas", sidebarHref: "/relatorios", title: "BPA e RAAS", note: "Boletim de Produção Ambulatorial (BPA) e RAAS", icon: FileText, cardIcon: bpaERaasIcon, shortcuts: [
    { title: "Conferência BPA", href: "/relatorios/bpa", cardIcon: bpaExportarIcon },
    { title: "Conferência RAAS", href: "/relatorios/ras", cardIcon: raasExportarIcon },
  ], gap: "Importação, transmissão e instrumentos BPA-C, BPA-I e RAAS exigem layout e validação de faturamento." },
  { slug: "tria", sidebarHref: "/insights", title: "TRIA", note: "Triagem de risco de insegurança alimentar das famílias", icon: Utensils, cardIcon: culinaryIcon },
  { slug: "bolsa-familia", sidebarHref: "/vinculos", title: "Bolsa Família", note: "Acompanhamento das condicionalidades de saúde na vigência", icon: Users, cardIcon: bolsaFamiliaIcon, shortcuts: [
    { title: "Crianças e mulheres", href: "/bolsa-familia/criancas-mulheres", icon: Users },
    { title: "Gestantes", href: "/bolsa-familia/gestantes", cardIcon: bolsaGestantesIcon },
    { title: "PBF ou BPC declarado no cadastro individual", href: "/vinculo-acompanhamento/acompanhamento?grupo=benefit", icon: Contact },
  ], gap: "A situação oficial de acompanhamento depende do retorno da vigência no sistema Bolsa Família na Saúde." },
  { slug: "iaf", sidebarHref: "/feedback", title: "IAF", note: "Incentivo de Atividade Física; fonte em confirmação", icon: Home, cardIcon: iafIcon, gap: "O painel de incentivo exige confirmação da fonte e da competência financeira por estabelecimento." },
  { slug: "pse", sidebarHref: "/relatorios", title: "PSE", note: "Atividades do Programa Saúde na Escola", icon: GraduationCap },
  { slug: "oficinas-treinamentos", sidebarHref: "/feedback", title: "Oficinas, reuniões e treinamentos", note: "Eventos e participantes; fonte operacional pendente", icon: BookOpen, cardIcon: presentationIcon,
    gap: "Facilitação, participação, avaliação e certificados exigem fonte operacional de eventos e participantes." },
  { slug: "upa", sidebarHref: "/relatorios", title: "UPA", note: "Classificação de risco e espera no pronto atendimento", icon: Hospital, cardIcon: hospitalIcon, shortcuts: [
    { title: "Atendimentos classificação", href: urgentCarePagePath, icon: ListChecks },
    { title: "Conferência BPA", href: "/relatorios/bpa", cardIcon: upaExportarBpaIcon },
  ] },
  { slug: "caps", sidebarHref: "/relatorios", title: "CAPS", note: "Centro de Atenção Psicossocial: conferência da RAAS", icon: Building2, cardIcon: capsIcon, shortcuts: [
    { title: "Conferência RAAS", href: "/relatorios/ras", cardIcon: capsExportarRaasIcon },
  ], gap: "A lista de pessoas atendidas e a entrega RAAS exigem fonte assistencial do CAPS e autorização específicas." },
];

export function feedbackSidebarHref(pathname: string) {
  const path=pathname.replace(/\/+$/, "");
  const parts=path.split("/");
  if (path==="/feedback") return path;
  const slug=parts[1]==="feedback" ? parts[2] : parts[1];
  const module=feedbackModules.find(item=>item.slug===slug)
    ?? feedbackModules.find(item=>item.shortcuts?.some(link => {
      const base = link.href.split("?")[0];
      return path === base || path.startsWith(`${base}/`);
    }));
  return module?.sidebarHref;
}

export function feedbackScopedHref(href: string, scope: URLSearchParams) {
  const [path, query]=href.split("?");
  const selected=new URLSearchParams(query);
  for (const field of ["cnes","ine","competencia"]) {
    const value=scope.get(field);
    if (value && !selected.has(field)) selected.set(field,value);
  }
  const search=selected.toString();
  return search ? `${path}?${search}` : path;
}

/* ---------- Peças comuns às telas de Feedback e Relatórios (cabeçalho, competência, tabelas largas, plural). ---------- */

/** Mesmo controle nativo em todas as telas do grupo: altura e corpo do Input, foco azul visível. */
export const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";

const pluralRules = new Intl.PluralRules("pt-BR");
/** "1 resultado", "2 resultados" (zero fica no plural, como se escreve no português do Brasil). */
export function plural(count: number, one: string, other: string) {
  return count !== 0 && pluralRules.select(count) === "one" ? one : other;
}

/** Célula vazia: o traço é visual e o leitor de tela ouve "Não informado". */
export function EmptyValue() {
  return <><span aria-hidden="true">—</span><span className="sr-only">Não informado</span></>;
}

/** Ícone de uma tela do Feedback: o do atalho que abre a tela, senão o do módulo dono do caminho. */
export function feedbackIconFor(pathname: string): LucideIcon {
  const path = pathname.replace(/\/+$/, "");
  const parts = path.split("/");
  const slug = parts[1] === "feedback" ? parts[2] : parts[1];
  const matches = (href: string) => {
    const base = href.split("?")[0];
    return path === base || path.startsWith(`${base}/`);
  };
  const shortcut = feedbackModules.flatMap(item => item.shortcuts ?? []).find(link => matches(link.href) && link.icon);
  return shortcut?.icon ?? feedbackModules.find(item => item.slug === slug)?.icon
    ?? feedbackModules.find(item => item.shortcuts?.some(link => matches(link.href)))?.icon ?? ClipboardList;
}

/** Rótulo do link de volta a partir do caminho do módulo: "Voltar para Saúde Bucal". */
export function feedbackBackLabel(path: string) {
  const slug = path.replace(/\/+$/, "").split("/")[2];
  return `Voltar para ${feedbackModules.find(item => item.slug === slug)?.title ?? "Feedback"}`;
}

/** Cabeçalho único das telas do grupo: volta (alvo de 44px), ícone em caixa de 48px, título, nota e ações. */
export function PageHeader({ back, icon: Icon, title, note, actions, children }: {
  back?: { to: string; label: string }; icon: LucideIcon; title: ReactNode; note?: ReactNode; actions?: ReactNode; children?: ReactNode;
}) {
  return <header className="space-y-2">
    {back && <Link to={back.to} className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />{back.label}
    </Link>}
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 max-w-3xl items-start gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent text-primary"><Icon aria-hidden="true" className="size-6" /></span>
        <div className="min-w-0 space-y-1">
          <h1 className="text-balance text-2xl font-bold leading-tight tracking-tight text-foreground sm:text-3xl">{title}</h1>
          {children}
          {note && <p className="max-w-[75ch] text-sm text-muted-foreground">{note}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  </header>;
}

const monthLabels = Array.from({ length: 12 }, (_, index) => {
  const name = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2025, index, 1)));
  return { value: String(index + 1).padStart(2, "0"), label: name.charAt(0).toLocaleUpperCase("pt-BR") + name.slice(1) };
});

/**
 * Competência com os nomes dos meses em português (o `input type="month"` nativo segue o idioma do navegador, não o da página).
 * Mês e ano ficam em duas listas; trocar o ano mantém o mês quando ele existe no intervalo permitido.
 */
export function CompetenceSelect({ value, min, max, onChange, disabled, label = "Competência" }: {
  value: string; min: string; max?: string; onChange: (month: string) => void; disabled?: boolean; label?: string;
}) {
  const id = useId();
  const [year = "", month = ""] = value ? value.split("-") : [];
  const last = Number((max || value || min).slice(0, 4));
  const first = Number(min.slice(0, 4));
  const years = Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => String(last - index));
  const monthsOf = (selectedYear: string) => monthLabels.filter(item => {
    const candidate = `${selectedYear}-${item.value}`;
    return candidate >= min && (!max || candidate <= max);
  });
  function changeYear(nextYear: string) {
    const options = monthsOf(nextYear);
    const kept = options.find(item => item.value === month) ?? options.at(-1);
    if (kept) onChange(`${nextYear}-${kept.value}`);
  }
  const off = disabled || !value;
  return <div role="group" aria-labelledby={id} className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
    <span id={id}>{label}</span>
    <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2">
      <select aria-label={`Mês da ${label.toLocaleLowerCase("pt-BR")}`} className={selectClass} disabled={off} value={month}
        onChange={event => onChange(`${year}-${event.target.value}`)}>
        {!value && <option value="">Indisponível</option>}
        {monthsOf(year).map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
      <select aria-label={`Ano da ${label.toLocaleLowerCase("pt-BR")}`} className={cn(selectClass, "tabular-nums")} disabled={off} value={year}
        onChange={event => changeYear(event.target.value)}>
        {!value && <option value="">—</option>}
        {years.map(item => <option key={item} value={item}>{item}</option>)}
      </select>
    </div>
  </div>;
}

/**
 * Tabela larga que rola dentro do próprio contêiner: um esmaecido na borda direita avisa que há mais colunas,
 * e `--table-visible-w` guarda a largura visível para os detalhes abertos dentro da tabela.
 * O filho direto precisa ser o <Table>, cujo invólucro é o elemento que rola.
 */
export function ScrollCue({ children, className, fadeClassName = "from-card" }: { children: ReactNode; className?: string; fadeClassName?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const wrapper = ref.current;
    const scroller = wrapper?.firstElementChild;
    if (!wrapper || !(scroller instanceof HTMLElement)) return;
    const check = () => {
      setMore(scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft > 1);
      wrapper.style.setProperty("--table-visible-w", `${scroller.clientWidth}px`);
    };
    check();
    scroller.addEventListener("scroll", check, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(check);
    observer?.observe(scroller);
    if (scroller.firstElementChild) observer?.observe(scroller.firstElementChild);
    return () => {
      scroller.removeEventListener("scroll", check);
      observer?.disconnect();
    };
  }, []);
  return <div ref={ref} className={cn("relative min-w-0", className)}>
    {children}
    {more && <div aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l to-transparent", fadeClassName)} />}
  </div>;
}

export type StackedField = { label: string; value: ReactNode; numeric?: boolean };
export type StackedItem = { key: string; title: ReactNode; fields: StackedField[]; actions?: ReactNode; detail?: ReactNode };

/**
 * Linhas em cartões empilhados abaixo de `md` (a tabela fica para telas largas): nada de coluna escondida fora da tela,
 * números tabulares e a ação da linha em largura total, com alvo de 44px.
 */
export function StackedRows({ label, items, className }: { label: string; items: StackedItem[]; className?: string }) {
  return <ul aria-label={label} className={cn("space-y-3 md:hidden", className)}>
    {items.map(item => <li key={item.key} className="rounded-xl border border-border bg-card p-4">
      <p className="break-words font-semibold text-foreground">{item.title}</p>
      {item.fields.length > 0 && <dl className="mt-2 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1.5 text-sm">
        {item.fields.map(field => <Fragment key={field.label}>
          <dt className="text-muted-foreground">{field.label}</dt>
          <dd className={field.numeric ? "font-medium tabular-nums" : "min-w-0 break-words"}>{field.value}</dd>
        </Fragment>)}
      </dl>}
      {item.actions && <div className="mt-3 flex flex-col gap-2">{item.actions}</div>}
      {item.detail && <div className="mt-3 rounded-lg bg-muted/40 p-3 text-sm">{item.detail}</div>}
    </li>)}
  </ul>;
}

/* ---------- Hub do Feedback ---------- */

// Cada grupo de módulos tem um tom da faixa SB360 (feedback-cards.css), aplicado só ao ícone e à borda inteira de 1px
// (DESIGN.md: sem barra num lado só, sem sombra em repouso). O azul institucional marca só ação (hover) e foco. O cartão é o <li>; o link cobre o cartão inteiro
// (after:inset-0) e a nota fica fora do texto do link, ligada por aria-describedby.
// Celular: linhas de uma coluna (ícone de 40px à esquerda, título e nota à direita). A partir de sm: grade de cartões
// com altura fixa, para que todos os cartões de módulo tenham o mesmo tamanho em qualquer seção.
const cardShellClass = "group relative flex min-h-14 flex-col justify-center gap-1 rounded-xl border border-[color:var(--feedback-tone-border,var(--border))] bg-card px-4 py-3 text-card-foreground transition-colors hover:border-primary hover:bg-accent has-[a:focus-visible]:outline has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring sm:items-center sm:gap-2 sm:px-4 sm:py-4 sm:text-center";
const cardLinkClass = "flex w-full items-center gap-3 text-left after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none sm:flex-col sm:justify-center sm:gap-3.5 sm:text-center";
const iconBoxClass = "flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--feedback-tone-soft,var(--accent))] text-[color:var(--feedback-tone,var(--primary))] transition-colors group-hover:bg-primary group-hover:text-primary-foreground sm:size-16";

export type FeedbackTone = "green" | "blue" | "red" | "yellow";
export type CardEntry = Shortcut & { note?: string; tone?: FeedbackTone };

export function FeedbackCardList({ cards, scope, tone }: { cards: CardEntry[]; scope: URLSearchParams; tone?: FeedbackTone }) {
  const id = useId();
  const withNotes = cards.some(card => card.note);
  return <ul className={cn("grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-5 md:grid-cols-3 xl:grid-cols-4", !withNotes && "sm:auto-rows-fr")}>
    {cards.map(({ href, title, icon: Icon = FileText, cardIcon, note, tone: cardSpecificTone }, index) => {
      const noteId = note ? `${id}-${index}` : undefined;
      const cardTone = cardSpecificTone ?? tone;
      return <li key={href} className={cn(cardShellClass, cardTone && `feedback-tone-${cardTone}`, withNotes ? "sm:h-60" : "sm:h-full sm:min-h-[12rem]")}>
        <Link to={feedbackScopedHref(href, scope)} aria-describedby={noteId}
          className={cn(cardLinkClass, withNotes ? "sm:h-32" : "sm:h-full")}>
          <span aria-hidden="true" className={iconBoxClass}>
            {cardIcon
              ? <span className="block size-6 shrink-0 bg-current sm:size-11" style={{ mask: `url("${cardIcon}") center / contain no-repeat`, WebkitMask: `url("${cardIcon}") center / contain no-repeat` }} />
              : <Icon className="size-6 shrink-0 sm:size-11" />}
          </span>
          <span className="feedback-card-label">{title}</span>
        </Link>
        {note && <p id={noteId} className="feedback-card-note">{note}</p>}
      </li>;
    })}
  </ul>;
}

function FeedbackCards({ cards, label, scope, tone }: { cards: CardEntry[]; label: string; scope: URLSearchParams; tone?: FeedbackTone }) {
  return <nav aria-label={label}><FeedbackCardList cards={cards} scope={scope} tone={tone} /></nav>;
}

/** Os 21 módulos em quatro tons da faixa SB360 aplicados diretamente por cartão, sem dividir a grade em grupos. */
const moduleSections: { title: string; tone: FeedbackTone; slugs: string[] }[] = [
  { title: "Cadastro e vínculo", tone: "green", slugs: ["vinculo-acompanhamento", "gestao-cadastros", "visitas-domiciliares", "bolsa-familia", "envio-app"] },
  { title: "Produção e relatórios", tone: "blue", slugs: ["indicadores-aps", "relatorio-atendimentos", "producao", "bpa-e-raas", "upa", "caps"] },
  { title: "Programas e vigilância", tone: "red", slugs: ["saude-bucal", "saude-mulher", "imunizacao", "risco-cardiovascular", "aedes-aegypti", "tria", "iaf", "pse"] },
  { title: "Gestão e administração", tone: "yellow", slugs: ["administracao", "profissionais-pec-cnes", "oficinas-treinamentos"] },
];

/** As páginas de um módulo herdam o tom dele, para o cartão e a página falarem a mesma cor. */
const moduleTone = (slug: string) => moduleSections.find(section => section.slugs.includes(slug))?.tone;

const moduleCards: CardEntry[] = feedbackModules.map(item => ({
  ...item,
  href: `/feedback/${item.slug}`,
  tone: moduleTone(item.slug),
}));

// Cada atalho segue a regra da tela de destino (canOpenScreen), a mesma que o servidor aplica às rotas de dados dela.
// O cartão de Administração também aparece a quem tem só uma das permissões administrativas.
const administrationPermissions = ["module:administracao", "admin:audit", "admin:users", "admin:permissions", "admin:sync"];

export function FeedbackPage() {
  const { module: slug } = useParams();
  const [scope] = useSearchParams();
  const { user } = useAuth();
  const superadmin = user?.role === "admin";
  // Sem a lista de permissões (sessão ainda carregando ou ausente), nada restrito aparece a quem não é superadmin.
  const owned = permissionsOf(user);
  const permissionSet = owned ? new Set<string>(owned) : null;
  const allowsModule = (moduleSlug: string) => superadmin || Boolean(permissionSet && (moduleSlug === "administracao"
    ? administrationPermissions.some(key => permissionSet.has(key))
    : permissionSet.has(`module:${moduleSlug}`)));
  // Cartões que abrem direto uma consulta (ex.: TRIA) seguem também a regra dessa tela, como contas locais sem PEC.
  const visibleModules = moduleCards.filter(item => allowsModule(item.href.replace("/feedback/", "")) && canOpenScreen(user, item.href));
  const module = feedbackModules.find(item => item.slug === slug);
  if (slug && (!module || (user && !allowsModule(module.slug)))) {
    return <Navigate to={feedbackScopedHref("/feedback", scope)} replace />;
  }
  const visibleShortcuts = module && allowsModule(module.slug)
    ? module.shortcuts?.filter(shortcut => canOpenScreen(user, shortcut.href))
    : undefined;
  // A faixa SB360 já marca o topo do cabeçalho da aplicação; a página não repete a faixa.
  return (
    <section className="bg-background px-4 py-6 sm:px-8 sm:py-9">
      <div className="mx-auto max-w-6xl space-y-6">
        <PageHeader icon={module?.icon ?? LayoutGrid} title={module?.title ?? "Feedback"}
          back={module ? { to: feedbackScopedHref("/feedback", scope), label: "Voltar para Feedback" } : undefined}
          note={module ? module.note : "Módulos do e-SUS APS lidos da cópia local do PEC, no recorte de unidade, equipe e competência."} />
        {module ? <>
          {visibleShortcuts && <FeedbackCards cards={visibleShortcuts} label={`Páginas de ${module.title}`} scope={scope} tone={moduleTone(module.slug)} />}
          {module.gap && <Card className="border-border shadow-none"><CardContent className="pt-6 text-sm text-muted-foreground">{module.gap}</CardContent></Card>}
        </> : <FeedbackCards cards={visibleModules} label="Módulos Feedback" scope={scope} />}
      </div>
    </section>
  );
}
