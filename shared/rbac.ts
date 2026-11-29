import { ceoPagePath } from "./ceo";
import { evaluationPagePath, urgentCarePagePath } from "./feedback-consultas";
import { indicatorDivergencePagePath } from "./indicator-divergences";

export type RbacProfileId =
  | "admin_esus_pec"
  | "gerente_coordenador"
  | "secretario"
  | "enfermeiro"
  | "medico"
  | "aux_tec_enfermagem"
  | "acs"
  | "odontologo"
  | "tsb_asb"
  | "recepcionista"
  | "emulti"
  | "vacinador"
  | "coord_imunizacao"
  | "ace"
  | "coord_vigilancia"
  | "farmacia_outros";

export type RbacProfileMeta = {
  id: RbacProfileId;
  label: string;
  description: string;
};

export type RbacPermissionItem = {
  key: string;
  label: string;
  description?: string;
};

export type RbacCategory = {
  id: string;
  title: string;
  items: RbacPermissionItem[];
};

export const RBAC_PROFILES: RbacProfileMeta[] = [
  { id: "admin_esus_pec", label: "Administrador e-SUS PEC", description: "Gestão completa do sistema, usuários, permissões e módulos assistenciais." },
  { id: "gerente_coordenador", label: "Gerente/Coordenador(a)", description: "Coordenação da unidade/município com acesso gerencial, auditoria e módulos." },
  { id: "secretario", label: "Secretário(a)", description: "Visão estratégica municipal de indicadores, equipes e produção." },
  { id: "enfermeiro", label: "Enfermeiro(a)", description: "Acompanhamento clínico, indicadores APS, visitas, imunização e listas nominais." },
  { id: "medico", label: "Médico(a)", description: "Acompanhamento clínico, condições crônicas, indicadores APS e prontuários." },
  { id: "aux_tec_enfermagem", label: "Aux/Téc Enfermagem", description: "Apoio assistencial, imunização, acompanhamento e visitas." },
  { id: "acs", label: "Agente Comunitário de Saúde", description: "Território, visitas domiciliares, microáreas e acompanhamento cadastral." },
  { id: "odontologo", label: "Odontólogo(a)", description: "Saúde bucal, CEO, indicadores eSB, cadastros e acompanhamentos." },
  { id: "tsb_asb", label: "Téc. Aux de Saúde Bucal", description: "Indicadores eSB, apoio odontológico e acompanhamento." },
  { id: "recepcionista", label: "Recepcionista", description: "Gestão de cadastros, agendamentos e acolhimento." },
  { id: "emulti", label: "Profissional da eMulti", description: "Indicadores eMulti, ações interprofissionais e acompanhamento." },
  { id: "vacinador", label: "Vacinador(a)", description: "Módulo de imunização, doses aplicadas e busca ativa vacinal." },
  { id: "coord_imunizacao", label: "Coordenador(a) de Imunização", description: "Gestão de imunização, campanhas, doses e indicadores." },
  { id: "ace", label: "Agente Comunitário de Endemias (ACE)", description: "Vigilância vetorial Aedes aegypti e visitas territoriais." },
  { id: "coord_vigilancia", label: "Coordenador(a) de Vigilância em Saúde", description: "Vigilância epidemiológica, Aedes aegypti e risco cardiovascular." },
  { id: "farmacia_outros", label: "Farmácia e outros", description: "Acesso básico a produção, oficinas e consultas gerais." },
];

export const RBAC_CATEGORIES: RbacCategory[] = [
  {
    id: "pagina-inicial",
    title: "Página inicial",
    items: [
      { key: "module:administracao", label: "Administração" },
      { key: "module:vinculo-acompanhamento", label: "Vínculo e Acompanhamento" },
      { key: "module:indicadores-aps", label: "Indicadores APS" },
      { key: "module:gestao-cadastros", label: "Gestão cadastros" },
      { key: "module:visitas-domiciliares", label: "Visitas domiciliares" },
      { key: "module:saude-bucal", label: "Saúde Bucal" },
      { key: "module:relatorio-atendimentos", label: "Relatório atendimentos" },
      { key: "module:envio-app", label: "Envio APP ACS PEC" },
      { key: "module:imunizacao", label: "Imunização" },
      { key: "module:profissionais-pec-cnes", label: "Profissionais PEC CNES" },
      { key: "module:risco-cardiovascular", label: "Risco Cardiovascular" },
      { key: "module:producao", label: "Produção" },
      { key: "module:aedes-aegypti", label: "Aedes aegypti" },
      { key: "module:bpa-e-raas", label: "BPA E RAAS" },
      { key: "module:tria", label: "TRIA" },
      { key: "module:bolsa-familia", label: "Bolsa Família" },
      { key: "module:iaf", label: "IAF" },
      { key: "module:pse", label: "PSE" },
      { key: "module:oficinas-treinamentos", label: "Oficinas Reuniões Treinamentos" },
      { key: "module:upa", label: "UPA" },
      { key: "module:caps", label: "CAPS" },
    ],
  },
  {
    id: "administracao",
    title: "Administração",
    items: [
      { key: "admin:audit", label: "Últimas visualizações" },
      { key: "admin:users", label: "Gerenciar usuários" },
      { key: "admin:permissions", label: "Gerenciar permissões" },
      { key: "admin:sync", label: "Última sincronização" },
      { key: "admin:facilities", label: "Estabelecimentos, Equipes e Serviços" },
      { key: "admin:professionals", label: "Profissionais e Lotações" },
      { key: "admin:schools", label: "Escolas" },
      { key: "admin:microareas", label: "Microáreas e Distritos" },
      { key: "admin:import", label: "Importar dados" },
    ],
  },
  {
    id: "vinculo-acompanhamento",
    title: "Vínculo e Acompanhamento",
    items: [
      { key: "page:vinculo-resultado", label: "Resultado Vínculo Acompanhamento" },
      { key: "page:cadastro-individual", label: "Cadastro individual" },
      { key: "page:acompanhamento", label: "Acompanhamento" },
      { key: "page:avaliacao-atendimento", label: "Avaliação do atendimento" },
      { key: "page:condicoes-saude", label: "Condições Saúde" },
      { key: "page:agendamentos", label: "Agendamentos" },
      { key: "page:atendimentos-pessoa", label: "Atendimentos pessoa" },
    ],
  },
  {
    id: "indicadores-aps",
    title: "Indicadores APS",
    items: [
      { key: "page:esf-eap", label: "eSF / eAP" },
      { key: "page:emulti", label: "eMulti" },
      { key: "page:esb", label: "eSB" },
      { key: "page:resultado-indicadores", label: "Resultado Indicadores Qualidade" },
      { key: "page:divergencia-indicadores", label: "Divergência Dados Indicadores" },
    ],
  },
  {
    id: "gestao-cadastros",
    title: "Gestão cadastros",
    items: [
      { key: "page:qualidade-dados", label: "Qualidade de dados" },
      { key: "page:lista-nominal", label: "Lista nominal" },
      { key: "page:territorio-familias", label: "Território e famílias" },
    ],
  },
  {
    id: "visitas-domiciliares",
    title: "Visitas domiciliares",
    items: [
      { key: "page:cidadaos-visitados", label: "Cidadãos Visitados" },
      { key: "page:familias-visitadas", label: "Famílias Visitadas" },
      { key: "page:desempenho-microarea", label: "Desempenho por microárea" },
      { key: "page:eventos-visita", label: "Eventos de visita" },
    ],
  },
  {
    id: "saude-bucal",
    title: "Saúde Bucal",
    items: [
      { key: "page:saude-bucal-esb", label: "Indicadores eSB" },
      { key: "page:ceo", label: "CEO" },
      { key: "page:producao-odontologica", label: "Produção odontológica" },
    ],
  },
  {
    id: "imunizacao",
    title: "Imunização",
    items: [
      { key: "page:campanha-gripe", label: "Campanha gripe" },
      { key: "page:dose-imunizante", label: "Dose Imunizante" },
      { key: "page:producao-imunizacao", label: "Produção de imunização" },
    ],
  },
  {
    id: "bpa-e-raas",
    title: "BPA E RAAS",
    items: [
      { key: "page:bpa", label: "Conferência BPA" },
      { key: "page:raas", label: "Conferência RAAS" },
    ],
  },
  {
    id: "bolsa-familia",
    title: "Bolsa Família",
    items: [
      { key: "page:bolsa-criancas-mulheres", label: "Crianças e mulheres" },
      { key: "page:bolsa-gestantes", label: "Gestantes" },
    ],
  },
  {
    id: "upa-e-caps",
    title: "UPA e CAPS",
    items: [
      { key: "page:upa-classificacao", label: "Atendimentos classificação (UPA)" },
      { key: "page:upa-bpa", label: "Conferência BPA (UPA)" },
      { key: "page:caps-raas", label: "Conferência RAAS (CAPS)" },
    ],
  },
  {
    id: "transversais",
    title: "Recursos transversais",
    items: [
      { key: "feature:reports-export", label: "Exportar relatórios CSV/PDF/XLSX" },
      { key: "feature:deda", label: "Assistente Deda" },
    ],
  },
];

export const ALL_RBAC_PERMISSION_KEYS: string[] = RBAC_CATEGORIES.flatMap(category => category.items.map(item => item.key));
const ALL_KEYS_SET = new Set(ALL_RBAC_PERMISSION_KEYS);
const PROFILE_IDS_SET = new Set<string>(RBAC_PROFILES.map(profile => profile.id));

const NON_ADMIN_CORE = ALL_RBAC_PERMISSION_KEYS.filter(
  key => !key.startsWith("admin:") && key !== "module:administracao",
);

const CLINICAL_COMMON = [
  "module:vinculo-acompanhamento",
  "module:indicadores-aps",
  "module:gestao-cadastros",
  "module:visitas-domiciliares",
  "module:saude-bucal",
  "module:relatorio-atendimentos",
  "module:envio-app",
  "module:imunizacao",
  "module:risco-cardiovascular",
  "module:producao",
  "module:aedes-aegypti",
  "module:tria",
  "module:bolsa-familia",
  "module:iaf",
  "module:pse",
  "module:oficinas-treinamentos",
  "page:vinculo-resultado",
  "page:cadastro-individual",
  "page:acompanhamento",
  "page:avaliacao-atendimento",
  "page:condicoes-saude",
  "page:agendamentos",
  "page:atendimentos-pessoa",
  "page:esf-eap",
  "page:emulti",
  "page:esb",
  "page:resultado-indicadores",
  "page:divergencia-indicadores",
  "page:qualidade-dados",
  "page:lista-nominal",
  "page:territorio-familias",
  "page:cidadaos-visitados",
  "page:familias-visitadas",
  "page:desempenho-microarea",
  "page:eventos-visita",
  "page:saude-bucal-esb",
  "page:ceo",
  "page:producao-odontologica",
  "page:campanha-gripe",
  "page:dose-imunizante",
  "page:producao-imunizacao",
  "page:bolsa-criancas-mulheres",
  "page:bolsa-gestantes",
  "feature:reports-export",
  "feature:deda",
];

export const DEFAULT_RBAC_MATRIX: Record<RbacProfileId, string[]> = {
  admin_esus_pec: [...ALL_RBAC_PERMISSION_KEYS],
  gerente_coordenador: [...ALL_RBAC_PERMISSION_KEYS],
  secretario: [...NON_ADMIN_CORE, "admin:audit", "admin:sync", "admin:facilities", "admin:professionals"],
  enfermeiro: [...CLINICAL_COMMON],
  medico: [...CLINICAL_COMMON],
  aux_tec_enfermagem: [
    "module:vinculo-acompanhamento",
    "module:indicadores-aps",
    "module:gestao-cadastros",
    "module:visitas-domiciliares",
    "module:relatorio-atendimentos",
    "module:imunizacao",
    "module:producao",
    "module:bolsa-familia",
    "module:oficinas-treinamentos",
    "page:cadastro-individual",
    "page:acompanhamento",
    "page:condicoes-saude",
    "page:agendamentos",
    "page:esf-eap",
    "page:resultado-indicadores",
    "page:qualidade-dados",
    "page:lista-nominal",
    "page:cidadaos-visitados",
    "page:familias-visitadas",
    "page:eventos-visita",
    "page:campanha-gripe",
    "page:dose-imunizante",
    "page:producao-imunizacao",
    "page:bolsa-criancas-mulheres",
    "page:bolsa-gestantes",
    "feature:reports-export",
    "feature:deda",
  ],
  acs: [
    "module:vinculo-acompanhamento",
    "module:gestao-cadastros",
    "module:visitas-domiciliares",
    "module:envio-app",
    "module:imunizacao",
    "module:aedes-aegypti",
    "module:bolsa-familia",
    "module:oficinas-treinamentos",
    "page:cadastro-individual",
    "page:acompanhamento",
    "page:condicoes-saude",
    "page:qualidade-dados",
    "page:lista-nominal",
    "page:territorio-familias",
    "page:cidadaos-visitados",
    "page:familias-visitadas",
    "page:desempenho-microarea",
    "page:eventos-visita",
    "page:bolsa-criancas-mulheres",
    "page:bolsa-gestantes",
    "feature:deda",
  ],
  odontologo: [
    "module:vinculo-acompanhamento",
    "module:indicadores-aps",
    "module:gestao-cadastros",
    "module:saude-bucal",
    "module:relatorio-atendimentos",
    "module:producao",
    "module:oficinas-treinamentos",
    "page:cadastro-individual",
    "page:acompanhamento",
    "page:condicoes-saude",
    "page:agendamentos",
    "page:atendimentos-pessoa",
    "page:esb",
    "page:resultado-indicadores",
    "page:divergencia-indicadores",
    "page:qualidade-dados",
    "page:lista-nominal",
    "page:saude-bucal-esb",
    "page:ceo",
    "page:producao-odontologica",
    "feature:reports-export",
    "feature:deda",
  ],
  tsb_asb: [
    "module:vinculo-acompanhamento",
    "module:indicadores-aps",
    "module:saude-bucal",
    "module:producao",
    "module:oficinas-treinamentos",
    "page:cadastro-individual",
    "page:agendamentos",
    "page:esb",
    "page:divergencia-indicadores",
    "page:saude-bucal-esb",
    "page:producao-odontologica",
    "feature:deda",
  ],
  recepcionista: [
    "module:vinculo-acompanhamento",
    "module:gestao-cadastros",
    "module:indicadores-aps",
    "module:saude-bucal",
    "module:oficinas-treinamentos",
    "page:cadastro-individual",
    "page:agendamentos",
    "page:qualidade-dados",
    "page:lista-nominal",
    "page:territorio-familias",
    "feature:deda",
  ],
  emulti: [
    "module:vinculo-acompanhamento",
    "module:indicadores-aps",
    "module:gestao-cadastros",
    "module:relatorio-atendimentos",
    "module:producao",
    "module:oficinas-treinamentos",
    "page:acompanhamento",
    "page:agendamentos",
    "page:atendimentos-pessoa",
    "page:emulti",
    "page:resultado-indicadores",
    "page:lista-nominal",
    "feature:reports-export",
    "feature:deda",
  ],
  vacinador: [
    "module:gestao-cadastros",
    "module:imunizacao",
    "module:oficinas-treinamentos",
    "page:lista-nominal",
    "page:campanha-gripe",
    "page:dose-imunizante",
    "page:producao-imunizacao",
    "feature:reports-export",
    "feature:deda",
  ],
  coord_imunizacao: [
    "module:gestao-cadastros",
    "module:indicadores-aps",
    "module:imunizacao",
    "module:saude-bucal",
    "module:relatorio-atendimentos",
    "module:producao",
    "module:oficinas-treinamentos",
    "page:esf-eap",
    "page:emulti",
    "page:esb",
    "page:resultado-indicadores",
    "page:qualidade-dados",
    "page:lista-nominal",
    "page:campanha-gripe",
    "page:dose-imunizante",
    "page:producao-imunizacao",
    "feature:reports-export",
    "feature:deda",
  ],
  ace: [
    "module:gestao-cadastros",
    "module:visitas-domiciliares",
    "module:aedes-aegypti",
    "module:oficinas-treinamentos",
    "page:lista-nominal",
    "page:cidadaos-visitados",
    "page:familias-visitadas",
    "feature:deda",
  ],
  coord_vigilancia: [
    "module:gestao-cadastros",
    "module:visitas-domiciliares",
    "module:risco-cardiovascular",
    "module:aedes-aegypti",
    "module:relatorio-atendimentos",
    "module:producao",
    "module:oficinas-treinamentos",
    "page:qualidade-dados",
    "page:lista-nominal",
    "page:cidadaos-visitados",
    "page:familias-visitadas",
    "page:desempenho-microarea",
    "feature:reports-export",
    "feature:deda",
  ],
  farmacia_outros: [
    "module:gestao-cadastros",
    "module:producao",
    "module:oficinas-treinamentos",
    "page:lista-nominal",
    "feature:deda",
  ],
};

export function isValidRbacProfileId(id: string): id is RbacProfileId {
  return PROFILE_IDS_SET.has(id);
}

export function isValidPermissionKey(key: string): boolean {
  return ALL_KEYS_SET.has(key);
}

export function getRbacProfileLabel(id: string): string {
  return RBAC_PROFILES.find(profile => profile.id === id)?.label ?? id;
}

export function inferRbacProfileId(profession?: string | null, pecProfiles?: string[]): RbacProfileId {
  const combined = [profession ?? "", ...(pecProfiles ?? [])].join(" ").toLowerCase();
  if (combined.includes("administrador")) return "admin_esus_pec";
  if (combined.includes("secretári") || combined.includes("secretari")) return "secretario";
  if (combined.includes("imuniza")) return "coord_imunizacao";
  if (combined.includes("vigilância") || combined.includes("vigilancia")) return "coord_vigilancia";
  if (combined.includes("gerente") || combined.includes("coordenador")) return "gerente_coordenador";
  if (combined.includes("emulti")) return "emulti";
  if (combined.includes("vacinador")) return "vacinador";
  if (combined.includes("endemia") || /\bace\b/.test(combined)) return "ace";
  if (combined.includes("comunitário de saúde") || combined.includes("comunitario de saude") || /\bacs\b/.test(combined)) return "acs";
  if (combined.includes("aux") && combined.includes("bucal") || combined.includes("tsb") || combined.includes("asb")) return "tsb_asb";
  if (combined.includes("dentista") || combined.includes("odont")) return "odontologo";
  if ((combined.includes("aux") || combined.includes("téc") || combined.includes("tec")) && combined.includes("enferm")) return "aux_tec_enfermagem";
  if (combined.includes("enferm")) return "enfermeiro";
  if (combined.includes("médic") || combined.includes("medic")) return "medico";
  if (combined.includes("recepcion")) return "recepcionista";
  if (combined.includes("farmác") || combined.includes("farmac")) return "farmacia_outros";
  return "enfermeiro";
}

/** Perfis que dão administração ou visão municipal ampla: no autocadastro, só a gestão os atribui. */
export const MANUAL_ONLY_PROFILES: readonly RbacProfileId[] = ["admin_esus_pec", "gerente_coordenador", "secretario"];

/**
 * Perfil proposto no autocadastro. Ao contrário de inferRbacProfileId (que vale para contas antigas e cai em
 * "enfermeiro"), devolve null quando a profissão não é reconhecida ou quando o perfil seria administrativo:
 * nesses casos a gestão escolhe o perfil ao ativar a conta.
 */
export function inferRegistrationRbacProfileId(profession?: string | null, pecProfiles?: string[]): RbacProfileId | null {
  const combined = [profession ?? "", ...(pecProfiles ?? [])].join(" ").toLowerCase();
  if (/sa[uú]de bucal/.test(combined)) return /dentista|odont/.test(combined) ? "odontologo" : "tsb_asb";
  if (/fisioterap|psic[oó]log|nutricion|assistente social|fonoaudi|educador f[ií]sico|terapeuta ocupacional/.test(combined)) return "emulti";
  if (/gestor/.test(combined)) return null;
  const inferred = inferRbacProfileId(profession, pecProfiles);
  if (MANUAL_ONLY_PROFILES.includes(inferred)) return null;
  if (inferred === "enfermeiro" && !combined.includes("enferm")) return null;
  return inferred;
}

/** Tela do frontend → permissão de página. O servidor exige a mesma permissão nas rotas de dados da tela. */
export const pagePermissionByPath: Readonly<Record<string, string>> = {
  "/administracao/ultimas-visualizacoes": "admin:audit",
  "/administracao/gerenciar-usuarios": "admin:users",
  "/administracao/gerenciar-permissoes": "admin:permissions",
  "/administracao/ultima-sincronizacao": "admin:sync",
  "/administracao/estabelecimentos-equipes-servicos": "admin:facilities",
  "/administracao/profissionais-lotacoes": "admin:professionals",
  "/administracao/escolas": "admin:schools",
  "/administracao/microareas-distritos": "admin:microareas",
  "/administracao/importar-dados": "admin:import",
  "/vinculo-acompanhamento/resultado": "page:vinculo-resultado",
  "/vinculo-acompanhamento/cadastro-individual": "page:cadastro-individual",
  "/vinculo-acompanhamento/acompanhamento": "page:acompanhamento",
  [evaluationPagePath]: "page:avaliacao-atendimento",
  "/vinculo-acompanhamento/condicoes-saude": "page:condicoes-saude",
  "/vinculo-acompanhamento/agendamentos": "page:agendamentos",
  "/atendimentos-pessoa": "page:atendimentos-pessoa",
  "/indicadores-aps/esf-eap": "page:esf-eap",
  "/indicadores-aps/emulti": "page:emulti",
  "/indicadores-aps/indicadores-esb": "page:esb",
  "/indicadores-aps/resultado-municipal": "page:resultado-indicadores",
  [indicatorDivergencePagePath]: "page:divergencia-indicadores",
  "/qualidade": "page:qualidade-dados",
  "/territorio": "page:territorio-familias",
  "/cidadaos-visitados": "page:cidadaos-visitados",
  "/familias-visitadas": "page:familias-visitadas",
  "/desempenho-por-microarea": "page:desempenho-microarea",
  "/acs": "page:eventos-visita",
  [ceoPagePath]: "page:ceo",
  "/relatorios/producao": "page:producao-odontologica",
  "/imunizacao/campanha-gripe": "page:campanha-gripe",
  "/imunizacao/dose-imunizante": "page:dose-imunizante",
  "/relatorios/imunizacao": "page:producao-imunizacao",
  "/relatorios/bpa": "page:bpa",
  "/relatorios/ras": "page:raas",
  "/bolsa-familia/criancas-mulheres": "page:bolsa-criancas-mulheres",
  "/bolsa-familia/gestantes": "page:bolsa-gestantes",
  [urgentCarePagePath]: "page:upa-classificacao",
  // Consultas do Feedback abertas pelo cartão do módulo: a mesma permissão que mostra o cartão guarda os dados.
  "/feedback/relatorio-atendimentos": "module:relatorio-atendimentos",
  "/feedback/pse": "module:pse",
  "/feedback/envio-app": "module:envio-app",
  "/procedimentos": "module:producao",
  "/feedback/tria": "module:tria",
  "/aedes-aegypti/equipe/acs": "module:aedes-aegypti",
  "/risco-cardiovascular/equipe/acs": "module:risco-cardiovascular",
  "/vigilancia/aedes": "module:aedes-aegypti",
  "/vigilancia/cardiovascular": "module:risco-cardiovascular",
};

