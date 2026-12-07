
import { Fragment, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate, Outlet } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { useAuth } from '@/_core/hooks/useAuth';

import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  LayoutDashboard, Target, Trophy, Users, Building2, Blocks, HeartHandshake, ClipboardCheck,
  Settings, LogOut, Menu, X, ChevronRight, ChevronDown, Activity, MapPin, Heart, TrendingUp,
  PanelLeftClose, PanelLeftOpen, UserCog, UserCheck, ShieldCheck, Eye, RefreshCw
} from 'lucide-react';
import { IS_LOCAL_PEC } from "@/local/pec-mode";
import { feedbackScopedHref, feedbackSidebarHref } from "@/local/feedback";
import { Deda } from "@/local/deda";
import { SaudeBrasil360Logo } from "@/components/brand/SaudeBrasil360Logo";
import { pecJson } from "@/local/pec";
import { PecFreshnessBadge, PecFreshnessNotice } from "@/local/freshness-badge";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { PageSkeleton } from "@/components/loading/skeletons";
import { canOpenScreen } from "@shared/rbac-access";
import { hasPermission } from "@/lib/access";

// Mapa reverso: URL -> pageName para determinar a página ativa
const urlToPageName: Record<string, string> = {
  '/': 'Dashboard',
  '/dashboard': 'Dashboard',
  '/vinculos': 'TerritorialLinks',
  '/cvat': 'TerritorialLinks',
  '/acs': 'ACSManagement',
  '/acs/busca-ativa': 'ACSActiveSearch',
  '/acs/ranking': 'ACSRanking',
  '/acs/timeline': 'ACSTimeline',
  '/acs/tarefas': 'PendingTasks',
  '/territorio': 'TerritoryMapping',
  '/territorio/remapeamento': 'TerritoryRemapping',
  '/territorio/microareas': 'MicroareaMapping',
  '/territorio/remapeamento-inteligente': 'RemapeamentoInteligente',
  '/vigilancia/aedes': 'AedesVigilance',
  '/vigilancia': 'Vigilance',
  '/vigilancia/cardiovascular': 'CardiovascularRisk',
  '/relatorios': 'Reports',
  '/relatorios/producao': 'ProductionReports',
  '/relatorios/bpa': 'BPAReports',
  '/relatorios/ras': 'RASReports',
  '/relatorios/imunizacao': 'ImmunizationReports',
  '/relatorios/comparativo': 'ComparativeReports',
  '/relatorios/incidencia': 'IncidenceReports',
  '/relatorios/personalizados': 'CustomReports',
  '/relatorios/customizados': 'CustomReports',
  '/qualidade': 'DataQuality',
  '/gamificacao': 'Gamification',
  '/equipes': 'Teams',
  '/configuracoes': 'Settings',
  '/indicador': 'IndicatorDetail',
  '/insights': 'HealthInsights',
  '/saude-mulher': 'WomensHealth',
  '/territory-mapping': 'TerritoryMapping',
  '/territory-remapping': 'TerritoryRemapping',
  '/reports': 'Reports',
  '/reports/production': 'ProductionReports',
  '/reports/bpa': 'BPAReports',
  '/reports/ras': 'RASReports',
  '/reports/immunization': 'ImmunizationReports',
  '/reports/comparison': 'ComparativeReports',
  '/reports/incidence': 'IncidenceReports',
  '/reports/custom': 'CustomReports',
  '/data-quality': 'DataQuality',
  '/gamification': 'Gamification',
  '/teams': 'Teams',
  '/settings': 'Settings',
  '/indicator': 'IndicatorDetail',
  '/health-insights': 'HealthInsights',
};

// Grupos do menu, no rótulo Label do DESIGN (caixa alta, espaçamento leve): a lista deixa de ser uma coluna única de 13 itens.
const NAV_GROUPS = ['Indicadores', 'Território e ACS', 'Relatórios e análises', 'Gestão'] as const;
type NavGroup = typeof NAV_GROUPS[number];

type NavigationItem = {
  name: string;
  href: string;
  icon: typeof LayoutDashboard;
  /** Explicação curta, mostrada como dica ao passar o mouse (a linha de descrição saiu da lista para ela caber na tela). */
  description: string;
  group: NavGroup;
  subItems?: { name: string; href: string }[];
};

const navigation: NavigationItem[] = [
  { name: 'Dashboard', href: 'Dashboard', icon: LayoutDashboard, description: 'Visão geral dos indicadores', group: 'Indicadores' },
  ...(IS_LOCAL_PEC ? [{ name: 'Feedback', href: '/feedback', icon: Blocks, description: 'Módulos do e-SUS APS', group: 'Indicadores' as const }] : []),
  ...(IS_LOCAL_PEC ? [{ name: 'Vínculos e acompanhamento', href: 'TerritorialLinks', icon: HeartHandshake, description: 'Cadastro e acompanhamento no território', group: 'Indicadores' as const }] : []),
  ...(IS_LOCAL_PEC ? [
    { name: 'C2 · Desenvolvimento Infantil', href: '/indicador/C2?tab=nominal', icon: Users, description: 'Busca ativa e boas práticas até 2 anos', group: 'Indicadores' as const },
    { name: 'C3 · Gestação e Puerpério', href: '/indicador/C3?tab=nominal', icon: Heart, description: 'Pré-natal por trimestre e puerpério', group: 'Indicadores' as const },
    { name: 'C6 · Pessoa Idosa', href: '/indicador/C6?tab=nominal', icon: UserCheck, description: 'Acompanhamento de idosos (60+)', group: 'Indicadores' as const },
  ] : []),
  {
    name: 'Gestão ACS',
    href: 'ACSManagement',
    icon: Users,
    description: 'Agentes e visitas',
    group: 'Território e ACS',
    subItems: [
      { name: 'Visitas e ACS', href: 'ACSManagement' },
      ...(IS_LOCAL_PEC ? [
        { name: 'Busca ativa unificada', href: '/acs/busca-ativa' },
        { name: 'Agenda local de visitas', href: '/acs/agenda' },
        { name: 'Cidadãos Visitados', href: '/cidadaos-visitados' },
        { name: 'Desempenho por microárea', href: '/desempenho-por-microarea' },
      ] : []),
      { name: 'Ranking ACS', href: 'ACSRanking' },
      { name: 'Histórico de visitas', href: 'ACSTimeline' },
      { name: 'Tarefas Pendentes', href: 'PendingTasks' },
    ]
  },
  {
    name: 'Território',
    href: 'TerritoryMapping',
    icon: MapPin,
    description: 'Mapeamento',
    group: 'Território e ACS',
    subItems: [
      { name: 'Mapa do Território', href: 'TerritoryMapping' },
      ...(IS_LOCAL_PEC ? [
        { name: 'Malha publicada', href: '/territorio/malha-publicada' },
        { name: 'Revisar malha', href: '/territorio/malha' },
      ] : []),
      { name: 'Remapeamento', href: 'TerritoryRemapping' },
      { name: 'Microáreas ACS', href: 'MicroareaMapping' },
      { name: 'Remapeamento inteligente', href: 'RemapeamentoInteligente' },
    ]
  },
  {
    name: 'Vigilância',
    href: 'Vigilance',
    icon: Activity,
    description: 'Saúde e riscos',
    group: 'Território e ACS',
    subItems: [
      { name: 'Aedes aegypti', href: 'AedesVigilance' },
      { name: 'Risco Cardiovascular', href: 'CardiovascularRisk' },
    ]
  },
  {
    name: 'Relatórios', href: 'Reports', icon: Target, description: 'Consultas e exportação do PEC', group: 'Relatórios e análises',
    subItems: [
      { name: 'Produção', href: 'ProductionReports' }, { name: 'BPA', href: 'BPAReports' },
      { name: 'RAS', href: 'RASReports' }, { name: 'Imunização', href: 'ImmunizationReports' },
      { name: 'Comparativo', href: 'ComparativeReports' }, { name: 'Incidência', href: 'IncidenceReports' },
      { name: 'Personalizados', href: 'CustomReports' },
    ],
  },
  { name: 'Saúde da Mulher', href: 'WomensHealth', icon: Heart, description: 'Práticas de cuidado no PEC', group: 'Relatórios e análises' },
  { name: 'Análises de saúde', href: 'HealthInsights', icon: TrendingUp, description: 'Indicadores e acompanhamento', group: 'Relatórios e análises' },
  { name: 'Qualidade de Dados', href: 'DataQuality', icon: ClipboardCheck, description: 'Gestão de cadastros', group: 'Relatórios e análises' },
  { name: 'Gamificação', href: 'Gamification', icon: Trophy, description: 'Ranking e conquistas', group: 'Gestão' },
  { name: 'Equipes', href: 'Teams', icon: Building2, description: 'Gestão de equipes', group: 'Gestão' },
  { name: 'Configurações', href: 'Settings', icon: Settings, description: 'Sistema e usuários', group: 'Gestão' },
];

type AdminLink = { name: string; href: string; icon: typeof LayoutDashboard; pending?: boolean };

// A barra lateral é fixa a partir de lg (1024px); abaixo disso ela é uma gaveta sobre a página.
// Mesma unidade do breakpoint lg do Tailwind (64rem), para valer também com fonte do navegador maior.
const DESKTOP_QUERY = '(min-width: 64rem)';

function subscribeDesktop(onChange: () => void) {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function useIsDesktop() {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP_QUERY).matches, () => true);
}

// Barra recolhida para a reunião com o painel projetado: vale até a próxima vez que a pessoa mudar, neste navegador.
const COLLAPSED_KEY = 'sb360.sidebar.collapsed';
function readCollapsed() {
  try { return window.localStorage.getItem(COLLAPSED_KEY) === '1'; } catch { return false; }
}

// Esmaecimento no pé do menu quando há itens abaixo da dobra: a pista de que a lista rola.
const MORE_BELOW = 'linear-gradient(to bottom, var(--foreground) calc(100% - 24px), transparent)';

/** Inicial da pessoa num tratamento neutro de identidade (azul lavado), igual no rodapé e no menu do perfil. */
function UserInitial({ user }: { user: { name?: string | null; email?: string | null } }) {
  const initial = user.name?.charAt(0)?.toUpperCase() || user.email?.charAt(0)?.toUpperCase() || 'U';
  return (
    <Avatar className="size-9 shrink-0" aria-hidden="true">
      <AvatarFallback className="bg-accent text-accent-foreground font-bold text-sm">{initial}</AvatarFallback>
    </Avatar>
  );
}

const pendingText = (count: number) => `${count} ${count === 1 ? 'cadastro pendente' : 'cadastros pendentes'}`;

function PendingCount({ count, className = '' }: { count: number; className?: string }) {
  return (
    <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-bold tabular-nums text-destructive-foreground ${className}`}>
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{pendingText(count)}</span>
    </span>
  );
}

/** Lotação de quem está logado (unidade · INE), a pista de escopo num computador compartilhado da UBS. */
function lotacaoOf(user: unknown) {
  const assignments = (user as { pecIdentity?: { assignments?: { unit?: string; ine?: string | null }[] } } | null)?.pecIdentity?.assignments ?? [];
  const first = assignments.find(assignment => assignment.unit);
  if (!first?.unit) return null;
  const extra = assignments.length > 1 ? ` · +${assignments.length - 1}` : '';
  const all = assignments.map(assignment => `${assignment.unit}${assignment.ine ? ` · INE ${assignment.ine}` : ''}`).join('\n');
  return { short: `${first.unit}${first.ine ? ` · INE ${first.ine}` : ''}${extra}`, all };
}

const subListId = (href: string) => `nav-sub-${href.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}`;

export default function Layout() {
  const { user, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(readCollapsed);
  // Grupos abertos ou fechados pela pessoa nesta tela; o grupo da tela atual abre sozinho.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  const isDesktop = useIsDesktop();
  // Recolher só vale para a barra fixa do desktop; a gaveta do celular sempre mostra os nomes.
  const collapsed = isCollapsed && isDesktop;
  // Gaveta aberta só existe abaixo de lg; no desktop a barra é sempre parte da página.
  const drawerOpen = sidebarOpen && !isDesktop;
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const navContentRef = useRef<HTMLDivElement>(null);
  const [navFade, setNavFade] = useState(false);
  const closeDrawer = useCallback(() => setSidebarOpen(false), []);
  // Trocar de tela (inclusive pelo menu do perfil) ou passar para o desktop fecha a gaveta e devolve a página.
  useEffect(() => { setSidebarOpen(false); setOpenGroups({}); }, [pathname]);
  useEffect(() => { if (isDesktop) setSidebarOpen(false); }, [isDesktop]);
  useEffect(() => {
    try { window.localStorage.setItem(COLLAPSED_KEY, isCollapsed ? '1' : '0'); } catch { /* armazenamento bloqueado: vale só nesta visita */ }
  }, [isCollapsed]);

  // Gaveta como diálogo: foco entra no botão Fechar, Escape fecha e o foco volta ao botão que abriu o menu.
  // O resto da página fica inert enquanto ela está aberta, então o Tab não sai da gaveta.
  useEffect(() => {
    if (!drawerOpen) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      // Escape dentro do menu do perfil fecha só o menu (o Radix marca o evento como tratado).
      if (event.key === 'Escape' && !event.defaultPrevented) setSidebarOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      menuButtonRef.current?.focus();
    };
  }, [drawerOpen]);

  // Pista de rolagem do menu: o pé esmaece só enquanto há itens abaixo da dobra.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => setNavFade(nav.scrollTop + nav.clientHeight < nav.scrollHeight - 1);
    measure();
    nav.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(nav);
    if (navContentRef.current) observer?.observe(navContentRef.current);
    return () => {
      nav.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, []);

  // O item da tela atual fica visível no menu (1440×900, gaveta do celular): rola só o menu, nunca a página.
  useEffect(() => {
    const nav = navRef.current;
    const item = nav?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!nav || !item || item.offsetParent === null) return;
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < nav.scrollTop) nav.scrollTop = Math.max(0, top - 8);
    else if (bottom > nav.scrollTop + nav.clientHeight) nav.scrollTop = bottom - nav.clientHeight + 8;
  }, [pathname, drawerOpen, collapsed, user]);

  // Determinar a página ativa baseado na URL atual
  const currentPageName = urlToPageName[pathname] ||
    Object.entries(urlToPageName).find(([url]) =>
      url !== '/' && pathname.startsWith(`${url}/`)
    )?.[1] || '';

  const handleLogout = () => {
    logout();
  };

  const isActive = (pageName: string) => {
    if (pageName.startsWith('/')) return pathname === pageName;
    return currentPageName === pageName;
  };
  const navigationUrl = (href: string) => href.startsWith('/') ? href : createPageUrl(href);
  const can = (permission: string) => hasPermission(user, permission);
  const canManageUsers = can('admin:users');
  // Menu RBAC: um item só aparece quando a tela abre para o perfil; sem sessão carregada, nada restrito aparece.
  const visibleNavigation = navigation.flatMap((item): NavigationItem[] => {
    const subItems = (item.subItems ?? []).filter(sub => canOpenScreen(user, navigationUrl(sub.href)));
    if (canOpenScreen(user, navigationUrl(item.href))) return [{ ...item, ...(item.subItems ? { subItems } : {}) }];
    if (!subItems.length) return [];
    return [{ ...item, href: subItems[0].href, subItems }];
  });
  // Senha temporária: até criar a própria senha, a pessoa só vê a tela de troca (o servidor recusa o resto).
  const passwordChangeRequired = Boolean((user as { passwordChangeRequired?: boolean } | null)?.passwordChangeRequired);
  // Fila de aprovação no escopo de quem pergunta: administração (município) ou enfermeira (própria unidade).
  // Quem não aprova (resposta canApprove false e sem gestão de usuários) deixa de consultar a cada minuto.
  const pendingUsers = useQuery({
    queryKey: ['local-users', 'pending-count'],
    queryFn: ({ signal }) => pecJson<{ pending: number; canApprove: boolean }>('users/pending-count', undefined, signal),
    enabled: IS_LOCAL_PEC && Boolean(user) && !passwordChangeRequired,
    refetchInterval: query => (query.state.data && !query.state.data.canApprove && !canManageUsers ? false : 60_000),
    refetchIntervalInBackground: false,
    staleTime: 30_000,
    retry: false,
  });
  const canApprove = Boolean(pendingUsers.data?.canApprove);
  const pendingCount = canApprove || canManageUsers ? pendingUsers.data?.pending ?? 0 : 0;

  // Administração no próprio menu (antes só dentro do perfil): mesmas permissões, e a fila de aprovação com contador.
  const adminLinks: AdminLink[] = [
    ...(canManageUsers ? [{ name: 'Gerenciar usuários', href: '/administracao/gerenciar-usuarios', icon: UserCog, pending: true }] : []),
    ...(!canManageUsers && canApprove ? [{ name: 'Aprovar cadastros', href: '/administracao/aprovar-cadastros', icon: UserCheck, pending: true }] : []),
    ...(can('admin:permissions') ? [{ name: 'Gerenciar permissões', href: '/administracao/gerenciar-permissoes', icon: ShieldCheck }] : []),
    ...(can('admin:audit') ? [{ name: 'Últimas visualizações', href: '/administracao/ultimas-visualizacoes', icon: Eye }] : []),
    ...(can('admin:sync') ? [{ name: 'Última sincronização', href: '/administracao/ultima-sincronizacao', icon: RefreshCw }] : []),
  ];
  const activeAdmin = adminLinks.find(link => pathname === link.href);
  // Telas do Feedback sem item próprio destacam o item relacionado; uma tela de administração destaca o próprio link.
  const relatedSidebarHref = IS_LOCAL_PEC && !currentPageName && !activeAdmin ? feedbackSidebarHref(pathname) : undefined;

  // Onde a pessoa está, para o cabeçalho do desktop (painel projetado em reunião): grupo do menu › tela.
  const trail = (() => {
    for (const item of visibleNavigation) {
      const sub = item.subItems?.find(subItem => isActive(subItem.href));
      if (sub) return sub.name === item.name ? [item.name] : [item.name, sub.name];
    }
    const own = visibleNavigation.find(item => isActive(item.href));
    if (own) return [own.name];
    if (activeAdmin) return ['Administração', activeAdmin.name];
    const related = relatedSidebarHref ? visibleNavigation.find(item => navigationUrl(item.href) === relatedSidebarHref) : undefined;
    return related ? [related.name] : [];
  })();

  const lotacao = user ? lotacaoOf(user) : null;
  const navGroups = NAV_GROUPS
    .map(label => ({ label, items: visibleNavigation.filter(item => item.group === label) }))
    .filter(group => group.items.length > 0);

  if (IS_LOCAL_PEC && passwordChangeRequired) return <Navigate to="/trocar-senha" replace />;

  // Títulos em 13px e recuos de 10px: o mais longo ("Vínculos e acompanhamento", 179px em 600) cabe numa linha na largura
  // de 256px, mesmo com a barra de rolagem fina do menu (medido no Chromium com a Open Sans empacotada).
  const linkClass = (highlighted: boolean) => `flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2 pointer-coarse:py-2.5 text-[0.8125rem] leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
    highlighted
      ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground'
      : 'font-medium text-sidebar-foreground/75 hover:bg-muted hover:text-sidebar-foreground'
  } ${collapsed ? 'justify-center' : ''}`;

  const groupHeading = (label: string, index: number, id: string) => collapsed
    ? (index > 0 ? <div aria-hidden="true" className="mx-3 mb-2 border-t border-sidebar-border" /> : null)
    : <p id={id} className="px-2.5 pb-1 text-xs font-semibold uppercase leading-[1.3] tracking-[0.04em] text-muted-foreground">{label}</p>;

  return (
    <div className="bg-background">
      <a
        inert={drawerOpen}
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Pular para o conteúdo
      </a>

      {/* Faixa SB360 única, de ponta a ponta no topo (a doca da Deda mantém a própria faixa). */}
      <div
        aria-hidden="true"
        className="sb360-ribbon fixed left-0 top-0 z-[55] h-1"
        style={{ right: "var(--deda-dock-w, 0px)" }}
      />

      {/* Fundo da gaveta no celular */}
      {drawerOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/50 animate-in fade-in-0 motion-reduce:animate-none lg:hidden"
          onClick={closeDrawer}
        />
      )}

      {/* Sidebar: fixa no desktop; gaveta abaixo de lg, fora da ordem de Tab enquanto fechada. */}
      <aside
        id="app-sidebar"
        aria-label="Menu principal"
        inert={!isDesktop && !sidebarOpen}
        className={`fixed bottom-0 left-0 top-1 z-50 w-64 border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width,transform] duration-300 motion-reduce:transition-none ${
          sidebarOpen ? 'translate-x-0 max-lg:shadow-[0_10px_30px_rgba(15,23,42,0.12)]' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'lg:w-20' : 'lg:w-64'}`}
      >
        <div className="flex flex-col h-full">
          {/* Logo: mesma altura do cabeçalho (h-14), então as duas bordas inferiores ficam na mesma linha. */}
          <div className={`flex items-center h-14 shrink-0 px-4 border-b border-sidebar-border ${collapsed ? 'justify-center px-2' : 'gap-3'}`}>
            {collapsed ? (
              <SaudeBrasil360Logo variant="symbol" className="w-9 h-9" />
            ) : (
              <SaudeBrasil360Logo variant="principal" className="w-[148px]" />
            )}
            <Button
              ref={closeButtonRef}
              variant="ghost"
              size="icon"
              className="ml-auto lg:hidden"
              onClick={closeDrawer}
              aria-label="Fechar menu"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </Button>
          </div>

          {/* Navigation */}
          <nav
            ref={navRef}
            className="relative flex-1 overflow-y-auto overscroll-contain px-2 py-3"
            style={navFade ? { maskImage: MORE_BELOW, WebkitMaskImage: MORE_BELOW } : undefined}
          >
            <div ref={navContentRef} className="space-y-3">
              {navGroups.map((group, groupIndex) => {
                const headingId = `nav-group-${groupIndex}`;
                return (
                  <div key={group.label}>
                    {groupHeading(group.label, groupIndex, headingId)}
                    <ul className="space-y-0.5" aria-labelledby={collapsed ? undefined : headingId} aria-label={collapsed ? group.label : undefined}>
                      {group.items.map(item => {
                        const href = navigationUrl(item.href);
                        const nativeActive = isActive(item.href);
                        const active = nativeActive || href === relatedSidebarHref;
                        const subItems = item.subItems ?? [];
                        const isSubActive = subItems.some(sub => isActive(sub.href));
                        const hasSubItems = !collapsed && subItems.length > 0;
                        // Abre e fecha no lugar, sem navegar nem fechar a gaveta; a tela atual abre o próprio grupo.
                        const expanded = hasSubItems && (openGroups[item.name] ?? (nativeActive || isSubActive));
                        const subId = subListId(item.href);

                        return (
                          <li key={item.name}>
                            <div className="flex items-center gap-1">
                              <Link
                                to={href === '/feedback' ? feedbackScopedHref(href, new URLSearchParams(location.search)) : href}
                                aria-current={active && !isSubActive ? 'page' : undefined}
                                aria-label={collapsed ? item.name : undefined}
                                onClick={closeDrawer}
                                className={linkClass(active || isSubActive)}
                                title={collapsed ? item.name : item.description}
                              >
                                <item.icon aria-hidden="true" className={`w-5 h-5 shrink-0 ${active || isSubActive ? 'text-sidebar-accent-foreground' : 'text-muted-foreground'}`} />
                                {!collapsed && <span className="min-w-0 flex-1 truncate">{item.name}</span>}
                              </Link>
                              {hasSubItems && (
                                <button
                                  type="button"
                                  aria-expanded={expanded}
                                  aria-controls={subId}
                                  aria-label={`Subitens de ${item.name}`}
                                  onClick={() => setOpenGroups(current => ({ ...current, [item.name]: !expanded }))}
                                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
                                >
                                  <ChevronDown className={`size-4 transition-transform duration-200 motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                            {hasSubItems && (
                              <ul id={subId} hidden={!expanded} className="ml-7 mt-1 space-y-0.5">
                                {subItems.map(subItem => (
                                  <li key={subItem.href}>
                                    <Link
                                      to={navigationUrl(subItem.href)}
                                      aria-current={isActive(subItem.href) ? 'page' : undefined}
                                      onClick={closeDrawer}
                                      title={subItem.name}
                                      className={`block truncate px-2.5 py-1.5 pointer-coarse:py-2.5 text-[0.8125rem] leading-5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                        isActive(subItem.href)
                                          ? 'bg-primary/10 text-primary font-semibold'
                                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                      }`}
                                    >
                                      {subItem.name}
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}

              {adminLinks.length > 0 && (
                <div>
                  {groupHeading('Administração', navGroups.length, 'nav-group-admin')}
                  <ul className="space-y-0.5" aria-labelledby={collapsed ? undefined : 'nav-group-admin'} aria-label={collapsed ? 'Administração' : undefined}>
                    {adminLinks.map(link => {
                      const active = pathname === link.href;
                      const showPending = Boolean(link.pending) && pendingCount > 0;
                      return (
                        <li key={link.href}>
                          <Link
                            to={link.href}
                            aria-current={active ? 'page' : undefined}
                            aria-label={collapsed ? `${link.name}${showPending ? `, ${pendingText(pendingCount)}` : ''}` : undefined}
                            onClick={closeDrawer}
                            className={linkClass(active)}
                            title={collapsed ? link.name : undefined}
                          >
                            <span className="relative shrink-0">
                              <link.icon aria-hidden="true" className={`w-5 h-5 ${active ? 'text-sidebar-accent-foreground' : 'text-muted-foreground'}`} />
                              {collapsed && showPending && <span aria-hidden="true" className="absolute -right-1 -top-1 size-2.5 rounded-full bg-destructive ring-2 ring-sidebar" />}
                            </span>
                            {!collapsed && <span className="min-w-0 flex-1 truncate">{link.name}</span>}
                            {!collapsed && showPending && <PendingCount count={pendingCount} />}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          </nav>

          {/* Footer: recolher/expandir barra, perfil com a lotação e Sair a um toque */}
          <div className={`p-3 border-t border-sidebar-border flex ${collapsed ? 'flex-col items-center gap-2.5' : 'items-center gap-2'}`}>
            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setIsCollapsed(current => !current)}
                  aria-label={collapsed ? 'Expandir barra' : 'Recolher barra'}
                  className="hidden lg:inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/60 text-muted-foreground hover:bg-muted hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {collapsed ? <PanelLeftOpen className="size-4" aria-hidden="true" /> : <PanelLeftClose className="size-4" aria-hidden="true" />}
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                sideOffset={10}
                className="rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background"
              >
                {collapsed ? 'Expandir barra' : 'Recolher barra'}
              </TooltipContent>
            </Tooltip>

            {user && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={collapsed ? `Perfil de ${user.name || 'Usuário'}${pendingCount > 0 ? `, ${pendingText(pendingCount)}` : ''}` : undefined}
                    title={lotacao?.all}
                    className={`flex items-center gap-3 rounded-xl p-1.5 hover:bg-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      collapsed ? 'justify-center' : 'flex-1 min-w-0'
                    }`}
                  >
                    <span className="relative shrink-0">
                      <UserInitial user={user} />
                      {pendingCount > 0 && <PendingCount count={pendingCount} className="absolute -right-2 -top-1.5 ring-2 ring-sidebar" />}
                    </span>
                    {!collapsed && (
                      <div className="flex-1 min-w-0 text-left">
                        <p className="text-sm font-semibold text-foreground truncate">{user.name || 'Usuário'}</p>
                        <p className="text-xs text-muted-foreground truncate">{lotacao?.short ?? user.email}</p>
                      </div>
                    )}
                  </button>
                </DropdownMenuTrigger>
                {/* No celular a gaveta ocupa quase toda a largura: o menu abre para cima, dentro da tela. */}
                <DropdownMenuContent
                  side={isDesktop ? 'right' : 'top'}
                  align="end"
                  sideOffset={isDesktop ? 12 : 8}
                  collisionPadding={16}
                  className="w-[min(16rem,calc(100vw-2rem))] p-1.5"
                >
                  <DropdownMenuItem
                    className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 cursor-pointer"
                    onClick={() => navigate('/configuracoes')}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserInitial user={user} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{user.name || 'Usuário'}</p>
                        {user.email && <p className="text-xs text-muted-foreground truncate">{user.email}</p>}
                        {lotacao && <p className="text-xs text-muted-foreground truncate">{lotacao.short}</p>}
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="my-1" />
                  <DropdownMenuItem
                    onClick={handleLogout}
                    className="gap-2.5 rounded-lg px-2.5 py-2 text-destructive-text focus:text-destructive-text cursor-pointer"
                  >
                    <LogOut className="size-4" aria-hidden="true" />
                    <span>Sair</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {user && (
              <Tooltip delayDuration={150}>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Sair"
                    onClick={handleLogout}
                    className="shrink-0 text-destructive-text hover:bg-status-danger/10 hover:text-destructive-text"
                  >
                    <LogOut aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" className="rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background">
                  Sair
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
      </aside>

      {/* Main content */}
      {/* A doca da Deda empurra a página em vez de cobri-la (--deda-dock-w). */}
      {/* Coluna com a altura exata da tela (svh, certo também com a barra do navegador do celular): páginas curtas não rolam. */}
      {/* Só o recuo muda ao recolher a barra; com movimento reduzido ele salta direto. Gaveta aberta deixa o resto inert. */}
      <div
        inert={drawerOpen}
        className={`flex min-h-svh flex-col pt-1 transition-[padding] duration-300 motion-reduce:transition-none ${collapsed ? 'lg:pl-20' : 'lg:pl-64'}`}
        style={{ paddingRight: "var(--deda-dock-w, 0px)" }}
      >
        {/* Desktop header: onde a pessoa está e até quando vão os dados, legível no painel projetado. */}
        <header className="hidden lg:flex sticky top-1 z-30 h-14 shrink-0 items-center justify-between gap-4 border-b bg-card px-6">
          <p className="flex min-w-0 items-center gap-1.5 text-sm">
            {trail.map((part, index) => (
              <Fragment key={`${index}-${part}`}>
                {index > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                <span className={index === trail.length - 1 ? 'truncate font-semibold text-foreground' : 'shrink-0 text-muted-foreground'}>{part}</span>
              </Fragment>
            ))}
          </p>
          <div className="flex shrink-0 items-center gap-3">
            {IS_LOCAL_PEC && user && <PecFreshnessBadge />}
          </div>
        </header>

        {/* Mobile header: menu, logo e atualidade dos dados; o perfil fica na gaveta. */}
        <header className="lg:hidden sticky top-1 z-30 flex h-14 shrink-0 items-center justify-between gap-1.5 min-[360px]:gap-2 border-b bg-card px-4">
          <Button
            ref={menuButtonRef}
            variant="ghost"
            size="icon"
            className="relative shrink-0"
            onClick={() => setSidebarOpen(true)}
            aria-label={pendingCount > 0 ? `Abrir menu, ${pendingText(pendingCount)}` : 'Abrir menu'}
            aria-expanded={drawerOpen}
            aria-controls="app-sidebar"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
            {pendingCount > 0 && <span aria-hidden="true" className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-destructive ring-2 ring-card" />}
          </Button>
          <SaudeBrasil360Logo variant="principal" className="w-[120px] min-[360px]:w-[128px]" />
          <div className="flex min-w-9 items-center justify-end">
            {IS_LOCAL_PEC && user && <PecFreshnessBadge compact />}
          </div>
        </header>
        {/* Atraso de mais de um mês: no celular o selo é curto, então a data completa e a palavra ganham uma linha própria. */}
        {IS_LOCAL_PEC && user && <PecFreshnessNotice className="lg:hidden" />}

        {/* Page content: o respiro no pé deixa o fim da tela rolar para longe do botão da Deda. */}
        <main id="conteudo" tabIndex={-1} className={`flex-1 outline-none ${IS_LOCAL_PEC && can("feature:deda") ? 'pb-24' : ''}`}>
          {/* A falha ou o carregamento de uma tela fica dentro dela: menu, cabeçalho e Deda continuam de pé. */}
          <RouteErrorBoundary key={pathname}>
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </RouteErrorBoundary>
        </main>
        {IS_LOCAL_PEC && can("feature:deda") && <Deda reviewer={user?.role === "admin"} />}
      </div>
    </div>
  );
}
