import { lazy, Suspense, type ComponentType } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import ErrorBoundary from "./components/ErrorBoundary";
import { RequireScreen } from "./components/RequireScreen";
import { PageSkeleton } from "./components/loading/skeletons";
import { ThemeProvider } from "./contexts/ThemeContext";
import Layout from "./pages/Layout";
import NotFound from "./pages/NotFound";
import { LocalLogin } from "./local/login";
import { evaluationPagePath, feedbackReadIds, feedbackViews, urgentCarePagePath } from "@shared/feedback-consultas";
import { ceoPagePath } from "@shared/ceo";
import { indicatorDivergencePagePath } from "@shared/indicator-divergences";

/**
 * Cada tela vira um pedaço próprio do build, carregado só quando é aberta: o login, o menu e o cabeçalho chegam
 * primeiro e continuam na tela enquanto o código da rota baixa (Suspense dentro do Layout).
 */
function screen<M, K extends keyof M>(load: () => Promise<M>, name: K) {
  return lazy(() => load().then(module => ({ default: module[name] as unknown as ComponentType<Record<string, unknown>> })));
}
const Dashboard = screen(() => import("./pages/Dashboard"), "default");
const Teams = screen(() => import("./pages/Teams"), "default");
const LocalRegistration = screen(() => import("./local/register"), "LocalRegistration");
const LocalChangePassword = screen(() => import("./local/change-password"), "LocalChangePassword");
const PendingApprovalsPage = screen(() => import("./local/pending-approvals"), "PendingApprovalsPage");
const PecIndicatorPage = screen(() => import("./local/indicator"), "PecIndicatorPage");
const PecAcsPage = screen(() => import("./local/acs"), "PecAcsPage");
const PecAcsActiveSearchPage = screen(() => import("./local/acs-active-search"), "PecAcsActiveSearchPage");
const LocalVisitAgenda = screen(() => import("./local/visit-agenda"), "LocalVisitAgenda");
const PecReportsPage = screen(() => import("./local/reports"), "PecReportsPage");
const FeedbackImportPage = screen(() => import("./local/territorial"), "FeedbackImportPage");
const PecTerritorialPage = screen(() => import("./local/territorial"), "PecTerritorialPage");
const FeedbackPage = screen(() => import("./local/feedback"), "FeedbackPage");
const FeedbackEvaluationsPage = screen(() => import("./local/feedback-evaluations"), "FeedbackEvaluationsPage");
const FeedbackUrgentCarePage = screen(() => import("./local/feedback-urgent-care"), "FeedbackUrgentCarePage");
const FeedbackCeoPage = screen(() => import("./local/feedback-ceo"), "FeedbackCeoPage");
const FeedbackConsultaPage = screen(() => import("./local/feedback-consultas"), "FeedbackConsultaPage");
const FeedbackModalityPage = screen(() => import("./local/feedback-indicadores"), "FeedbackModalityPage");
const FeedbackQualityPage = screen(() => import("./local/feedback-indicadores"), "FeedbackQualityPage");
const FeedbackTopicPage = screen(() => import("./local/feedback-topic"), "FeedbackTopicPage");
const FinancialSummaryPage = screen(() => import("./local/financial-summary"), "FinancialSummaryPage");
const OralHealthPregnantPage = screen(() => import("./local/oral-pregnant"), "OralHealthPregnantPage");
const FeedbackAlertsPage = screen(() => import("./local/admin-extras"), "FeedbackAlertsPage");
const FeedbackExternalSystemsPage = screen(() => import("./local/admin-extras"), "FeedbackExternalSystemsPage");
const FeedbackBrandingPage = screen(() => import("./local/admin-extras"), "FeedbackBrandingPage");
const IndicatorDivergencesPage = screen(() => import("./local/indicator-divergences"), "IndicatorDivergencesPage");
const FeedbackAdminPage = screen(() => import("./local/feedback-admin"), "FeedbackAdminPage");
const PecTerritoryWorkspace = screen(() => import("./local/territory-workspaces"), "PecTerritoryWorkspace");
const PecTerritoryPage = screen(() => import("./local/modules"), "PecTerritoryPage");
const LocalBoundaryAdmin = screen(() => import("./local/territory-boundary-admin"), "LocalBoundaryAdmin");
const PublishedBoundaryMap = screen(() => import("./local/territory-boundary-map"), "PublishedBoundaryMap");
const PecQualityPage = screen(() => import("./local/modules"), "PecQualityPage");
const PecVigilancePage = screen(() => import("./local/modules"), "PecVigilancePage");
const PecWomensHealthPage = screen(() => import("./local/modules"), "PecWomensHealthPage");
const PecGamificationPage = screen(() => import("./local/modules"), "PecGamificationPage");
const PecSettingsPage = screen(() => import("./local/modules"), "PecSettingsPage");
const PecHealthInsightsPage = screen(() => import("./local/modules"), "PecHealthInsightsPage");

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <BrowserRouter>
            <Toaster />
            <Suspense fallback={<PageSkeleton />}>
            <Routes>
              <Route path="login" element={<LocalLogin />} />
              <Route path="criar-conta" element={<LocalRegistration />} />
              <Route path="trocar-senha" element={<LocalChangePassword />} />
              <Route path="/" element={<Layout />}>
                <Route index element={<RequireScreen><Dashboard /></RequireScreen>} />
                <Route path="dashboard" element={<RequireScreen><Dashboard /></RequireScreen>} />
                <Route path="feedback" element={<RequireScreen><FeedbackPage /></RequireScreen>} />
                <Route path="feedback/:module" element={<RequireScreen><FeedbackPage /></RequireScreen>} />
                {feedbackReadIds.map(view => <Route key={view} path={feedbackViews[view].path} element={<RequireScreen><FeedbackConsultaPage view={view} /></RequireScreen>} />)}
                <Route path="indicadores-aps/esf-eap" element={<RequireScreen><FeedbackModalityPage group="primary" /></RequireScreen>} />
                <Route path="indicadores-aps/esf-eap/:topic" element={<RequireScreen><FeedbackTopicPage group="primary" /></RequireScreen>} />
                <Route path="indicadores-aps/emulti" element={<RequireScreen><FeedbackModalityPage group="multi" /></RequireScreen>} />
                <Route path="indicadores-aps/emulti/:topic" element={<RequireScreen><FeedbackTopicPage group="multi" /></RequireScreen>} />
                <Route path="indicadores-aps/indicadores-esb" element={<RequireScreen><FeedbackModalityPage group="dental" /></RequireScreen>} />
                <Route path="indicadores-aps/indicadores-esb/:topic" element={<RequireScreen><FeedbackTopicPage group="dental" /></RequireScreen>} />
                <Route path="indicadores-aps/resultado-municipal" element={<RequireScreen><FeedbackQualityPage /></RequireScreen>} />
                <Route path="indicadores-aps/resumo-financeiro" element={<RequireScreen><FinancialSummaryPage /></RequireScreen>} />
                {/* Espelho dos endereços do SOS Feedback: os cartões de tema apontam para /feedback/indicadores-aps/*. */}
                <Route path="feedback/indicadores-aps/esf-eap" element={<RequireScreen><FeedbackModalityPage group="primary" /></RequireScreen>} />
                <Route path="feedback/indicadores-aps/esf-eap/:topic" element={<RequireScreen><FeedbackTopicPage group="primary" /></RequireScreen>} />
                <Route path="feedback/indicadores-aps/emulti" element={<RequireScreen><FeedbackModalityPage group="multi" /></RequireScreen>} />
                <Route path="feedback/indicadores-aps/emulti/:topic" element={<RequireScreen><FeedbackTopicPage group="multi" /></RequireScreen>} />
                <Route path="feedback/indicadores-aps/indicadores-esb" element={<RequireScreen><FeedbackModalityPage group="dental" /></RequireScreen>} />
                <Route path="feedback/indicadores-aps/indicadores-esb/:topic" element={<RequireScreen><FeedbackTopicPage group="dental" /></RequireScreen>} />
                <Route path="feedback/indicadores-aps/resultado-municipal" element={<RequireScreen><FeedbackQualityPage /></RequireScreen>} />
                <Route path="feedback/indicadores-aps/resumo-financeiro" element={<RequireScreen><FinancialSummaryPage /></RequireScreen>} />
                <Route path="saude-bucal/gestantes" element={<RequireScreen><OralHealthPregnantPage /></RequireScreen>} />
                <Route path={indicatorDivergencePagePath} element={<RequireScreen><IndicatorDivergencesPage /></RequireScreen>} />
                <Route path="administracao/ultimas-visualizacoes" element={<RequireScreen><FeedbackAdminPage view="audit" /></RequireScreen>} />
                <Route path="administracao/atencao" element={<RequireScreen><FeedbackAlertsPage /></RequireScreen>} />
                <Route path="administracao/brasao" element={<RequireScreen><FeedbackBrandingPage /></RequireScreen>} />
                <Route path="administracao/sistemas-externos" element={<RequireScreen><FeedbackExternalSystemsPage /></RequireScreen>} />
                {/* Fila de aprovação: o servidor filtra pelo escopo (administração ou enfermeira da unidade). */}
                <Route path="administracao/aprovar-cadastros" element={<PendingApprovalsPage />} />
                <Route path="administracao/gerenciar-usuarios" element={<RequireScreen><FeedbackAdminPage view="users" /></RequireScreen>} />
                <Route path="administracao/gerenciar-permissoes" element={<RequireScreen><FeedbackAdminPage view="permissions" /></RequireScreen>} />
                <Route path="administracao/ultima-sincronizacao" element={<RequireScreen><FeedbackAdminPage view="sync" /></RequireScreen>} />
                <Route path="administracao/importar-dados" element={<RequireScreen><FeedbackImportPage /></RequireScreen>} />
                <Route path="vinculo-acompanhamento/resultado" element={<RequireScreen><PecTerritorialPage feedback /></RequireScreen>} />
                <Route path={evaluationPagePath} element={<RequireScreen><FeedbackEvaluationsPage /></RequireScreen>} />
                <Route path={urgentCarePagePath} element={<RequireScreen><FeedbackUrgentCarePage /></RequireScreen>} />
                <Route path={ceoPagePath} element={<RequireScreen><FeedbackCeoPage /></RequireScreen>} />
                <Route path="cidadaos-visitados" element={<RequireScreen><PecTerritoryWorkspace mode="visits" title="Cidadãos Visitados" /></RequireScreen>} />
                <Route path="familias-visitadas" element={<RequireScreen><PecTerritoryWorkspace mode="families" title="Famílias Visitadas" /></RequireScreen>} />
                <Route path="desempenho-por-microarea" element={<RequireScreen><PecTerritoryWorkspace mode="visits" title="Desempenho por microárea" summary /></RequireScreen>} />
                <Route path="vinculo-acompanhamento/acompanhamento" element={<RequireScreen><PecTerritoryWorkspace mode="follow-up" title="Acompanhamento" /></RequireScreen>} />
                <Route path="indicador" element={<RequireScreen><PecIndicatorPage /></RequireScreen>} />
                <Route path="indicador/:code" element={<RequireScreen><PecIndicatorPage /></RequireScreen>} />
                <Route path="indicator/:code" element={<RequireScreen><PecIndicatorPage /></RequireScreen>} />
                <Route path="equipes" element={<RequireScreen><Teams /></RequireScreen>} />
                <Route path="teams" element={<RequireScreen><Teams /></RequireScreen>} />
                <Route path="vinculos" element={<RequireScreen><PecTerritorialPage /></RequireScreen>} />
                <Route path="cvat" element={<RequireScreen><PecTerritorialPage /></RequireScreen>} />
                <Route path="acs" element={<RequireScreen><PecAcsPage /></RequireScreen>} />
                <Route path="acs/busca-ativa" element={<RequireScreen><PecAcsActiveSearchPage /></RequireScreen>} />
                <Route path="acs/agenda" element={<RequireScreen><LocalVisitAgenda /></RequireScreen>} />
                <Route path="acs/ranking" element={<RequireScreen><PecAcsPage /></RequireScreen>} />
                <Route path="acs/timeline" element={<RequireScreen><PecAcsPage /></RequireScreen>} />
                <Route path="acs/tarefas" element={<RequireScreen><PecAcsPage /></RequireScreen>} />
                <Route path="relatorios/:report?" element={<RequireScreen><PecReportsPage /></RequireScreen>} />
                <Route path="reports/:report?" element={<RequireScreen><PecReportsPage /></RequireScreen>} />
                <Route path="territorio" element={<RequireScreen><PecTerritoryPage /></RequireScreen>} />
                <Route path="territorio/malha" element={<RequireScreen><LocalBoundaryAdmin /></RequireScreen>} />
                <Route path="territorio/malha-publicada" element={<RequireScreen><PublishedBoundaryMap /></RequireScreen>} />
                <Route path="territorio/microareas" element={<RequireScreen><PecTerritoryPage view="microareas" /></RequireScreen>} />
                <Route path="territorio/remapeamento" element={<RequireScreen><PecTerritoryPage view="remapping" /></RequireScreen>} />
                <Route path="territorio/remapeamento-inteligente" element={<RequireScreen><PecTerritoryPage view="smart-remapping" /></RequireScreen>} />
                <Route path="territory-mapping" element={<RequireScreen><PecTerritoryPage /></RequireScreen>} />
                <Route path="territory-remapping" element={<RequireScreen><PecTerritoryPage view="remapping" /></RequireScreen>} />
                <Route path="vigilancia" element={<RequireScreen><PecVigilancePage /></RequireScreen>} />
                <Route path="vigilancia/aedes" element={<RequireScreen><PecVigilancePage view="aedes" /></RequireScreen>} />
                <Route path="vigilancia/cardiovascular" element={<RequireScreen><PecVigilancePage view="cardiovascular" /></RequireScreen>} />
                <Route path="saude-mulher" element={<RequireScreen><PecWomensHealthPage /></RequireScreen>} />
                <Route path="qualidade" element={<RequireScreen><PecQualityPage /></RequireScreen>} />
                <Route path="data-quality" element={<RequireScreen><PecQualityPage /></RequireScreen>} />
                <Route path="gamificacao" element={<RequireScreen><PecGamificationPage /></RequireScreen>} />
                <Route path="gamification" element={<RequireScreen><PecGamificationPage /></RequireScreen>} />
                <Route path="configuracoes" element={<RequireScreen><PecSettingsPage /></RequireScreen>} />
                <Route path="settings" element={<RequireScreen><PecSettingsPage /></RequireScreen>} />
                <Route path="insights" element={<RequireScreen><PecHealthInsightsPage /></RequireScreen>} />
                <Route path="health-insights" element={<RequireScreen><PecHealthInsightsPage /></RequireScreen>} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
            </Suspense>
          </BrowserRouter>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
