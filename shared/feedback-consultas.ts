export const feedbackReadIds = [
  "atendimentos", "agenda", "atendimentos-pessoa", "condicoes", "cadastro-individual",
  "estabelecimentos", "microareas-distritos", "lotacoes", "escolas", "pse", "envio-app", "procedimentos", "tria", "aedes", "cardiovascular",
  "dose-imunizante", "campanha-gripe", "pbf-criancas-mulheres", "pbf-gestantes",
] as const;
export type FeedbackReadId = typeof feedbackReadIds[number];
export type FeedbackCell = string | number | null;
export type FeedbackRow = { id: string; detail?: string | null } & Record<string, FeedbackCell | undefined>;
export type RegistrationSummary = {
  population: number; individual: number; household: number; both: number;
  currentIndividual: number; currentBoth: number; locatedHomes: number;
  cells: { latitude: number; longitude: number; count: number }[];
};
export type FeedbackResult = {
  rows: FeedbackRow[]; total: number; page: number; pageSize: number;
  totalEvents: number | null; registration: RegistrationSummary | null;
  benefit?: { term: string; available: boolean };
};
export type FeedbackAttendanceHistory = {
  rows: { id: string; data: string; cnes: string }[];
  total: number;
};
type Column = { key: string; label: string; help?: string };
type View = {
  title: string;
  path: string;
  back: string;
  columns: Column[];
  filters?: ("period" | "area" | "worker" | "condition" | "age" | "service" | "vaccine" | "audience")[];
  note: string;
  search?: string;
};
const col = (key: string, label: string, help?: string): Column => ({ key, label, help });
const person = [col("nome","Nome"),col("nascimento","Nascimento"),col("mae","Mãe")];
const team = [col("cnes","CNES"),col("unidade","Unidade de saúde"),col("ine","INE"),col("equipe","Equipe")];
const benefit = [...person,col("acompanhado","Acompanhado"),col("peso","Peso"),col("altura","Altura")];

export const feedbackViews: Record<FeedbackReadId,View> = {
  atendimentos: {
    path:"/feedback/relatorio-atendimentos", back:"/feedback", title:"Relatório atendimentos",
    columns:[col("nome","Nome"),col("cbo","CBO"),col("manha","Manhã"),col("tarde","Tarde"),col("noite","Noite"),col("semturno","Não informado"),col("total","Total")],
    filters:["period"],search:"Nome do profissional",
    note:"Atendimentos individuais e odontológicos, registros de procedimento e vacina, e visitas realizadas. Turno conforme a ficha do PEC.",
  },
  agenda: {
    path:"/vinculo-acompanhamento/agendamentos",back:"/feedback/vinculo-acompanhamento",title:"Agendamentos",
    columns:[...person,col("profissional","Agendado para"),col("data","Data e hora")],
    filters:["period","area","worker"],search:"Nome do cidadão",
    note:"Agenda da equipe no PEC local. A expansão mostra a situação registrada, inclusive faltas e cancelamentos. Reservas sem cidadão e itens excluídos ficam fora da lista.",
  },
  "atendimentos-pessoa": {
    path:"/atendimentos-pessoa",back:"/feedback/vinculo-acompanhamento",title:"Atendimentos pessoa",
    columns:[...person,col("data","Atendimento"),col("cnes","CNES"),col("total","Outros")],
    filters:["period"],search:"Nome do cidadão",
    note:"Último atendimento realizado do cidadão no período. Abra Outros para consultar a data, a hora e o CNES dos demais atendimentos da equipe no mesmo intervalo.",
  },
  condicoes: {
    path:"/vinculo-acompanhamento/condicoes-saude",back:"/feedback/vinculo-acompanhamento",title:"Condições Saúde",
    columns:[...person,col("area","MA"),col("ci_status","Situação do CI"),col("condicao","Condições de saúde")],filters:["area","condition"],search:"Nome do cidadão",
    note:"Condições autorreferidas na ficha de cadastro individual vigente da equipe. Separa explicitamente cidadãos sem Cadastro Individual (condição indeterminada) de cadastros sem condição marcada.",
  },
  "cadastro-individual": {
    path:"/vinculo-acompanhamento/cadastro-individual",back:"/feedback/vinculo-acompanhamento",title:"Cadastro individual",
    columns:[...person,col("ci","CI"),col("cdt","CDT")],filters:["area","age"],search:"Nome do cidadão",
    note:"Cidadãos atualmente vinculados, com data das fichas individual e domiciliar encontradas para a equipe. A presença de uma ficha não comprova sua validação no Siaps.",
  },
  estabelecimentos: {
    path:"/administracao/estabelecimentos-equipes-servicos",back:"/feedback/administracao",title:"Estabelecimentos, Equipes e Serviços",
    columns:[...team,col("tipo","Tipo equipe")],
    filters:["service"],search:"CNES, unidade, INE ou equipe",
    note:"Equipes e estabelecimentos ativos no PEC. O filtro e os detalhes usam os serviços vinculados ao estabelecimento.",
  },
  "microareas-distritos": {
    path:"/administracao/microareas-distritos",back:"/feedback/administracao",title:"Microáreas e Distritos",
    columns:[col("cnes","CNES"),col("unidade","UBS"),col("ine","INE"),col("equipe","Equipe"),
      col("area","Microárea"),col("agente","Agente de saúde"),col("pessoas","Pessoas"),col("acoes","Ações")],
    filters:["period","area","worker"],search:"CNES, UBS, INE ou equipe",
    note:"Pessoas atualmente vinculadas por microárea. Agentes de saúde identificados pelas visitas realizadas no período. A atribuição formal de ACS e o cadastro de distritos dependem de fonte administrativa.",
  },
  lotacoes: {
    path:"/administracao/profissionais-lotacoes",back:"/feedback/administracao",title:"Profissionais e Lotações",
    columns:[col("nome","Profissional"),col("cns","CNS"),col("cpf","CPF"),col("cbo","CBO")],
    search:"Nome ou CBO",note:"Profissionais com lotação vigente na equipe selecionada. Documentos disponíveis somente à administração local autorizada.",
  },
  escolas: {
    path:"/administracao/escolas",back:"/feedback/administracao",title:"Escolas",
    columns:[col("inep","INEP"),col("nome","Nome"),col("equipe","Equipe responsável"),col("acoes","Ações")],
    search:"Escola ou INEP",note:"Catálogo de escolas do município da unidade. A equipe responsável depende de um vínculo administrativo; ações registradas estão disponíveis no painel PSE.",
  },
  pse: {
    path:"/feedback/pse",back:"/feedback",title:"PSE",
    columns:[col("inep","INEP"),col("nome","Escola"),col("equipe","Equipe"),
      col("a03","03","Alimentação saudável"),col("a09","09","Prevenção da violência e promoção da cultura da paz"),
      col("a12","12","Verificação da situação vacinal"),col("a13","13","Saúde mental"),col("a14","14","Saúde sexual e reprodutiva")],
    filters:["period"],search:"Escola ou INEP",note:"Atividades coletivas marcadas como PSE no PEC. Uma atividade pode contribuir para mais de uma ação.",
  },
  "envio-app": {
    path:"/feedback/envio-app",back:"/feedback",title:"Envio APP ACS PEC",
    columns:[col("nome","Profissional ACS"),col("unidade","Unidade de Saúde"),col("data","Última visita"),
      col("area","Microárea"),col("equipe","Equipe"),col("municipio","Município")],
    filters:["period"],search:"Nome do profissional",note:"Última visita presente no PEC por ACS/TACS no intervalo. O horário de sincronização do aparelho é uma informação separada.",
  },
  procedimentos: {
    path:"/procedimentos",back:"/feedback/producao",title:"Procedimentos",
    columns:[col("codigo","SIGTAP"),col("nome","Procedimento"),col("cbo","CBO"),col("total","Quantidade")],
    filters:["period"],search:"Procedimento, SIGTAP ou CBO",note:"Itens de procedimento ambulatorial e odontológico registrados no PEC. A quantidade odontológica usa o valor da ficha.",
  },
  tria: {
    path:"/feedback/tria",back:"/feedback",title:"Insegurança alimentar",
    columns:[col("nome","Responsável familiar"),col("nascimento","Nascimento"),col("area","MA"),
      col("tria","TRIA"),col("avaliados","Avaliados"),col("necessidade","Necessidade")],
    filters:["area"],search:"Nome do responsável",note:"Triagem a partir das respostas do CI dos membros da família. Avaliados conta adultos com as duas respostas; Necessidade conta adultos com duas respostas positivas.",
  },
  aedes: {
    path:"/aedes-aegypti/equipe/acs",back:"/feedback/aedes-aegypti",title:"Aedes aegypti",
    columns:[...person,col("area","MA")],filters:["period","area"],search:"Nome do cidadão",
    note:"Cidadãos com visita realizada e marcação de controle ambiental ou vetorial no PEC. A ficha não confirma a espécie do vetor ou um caso de arbovirose.",
  },
  cardiovascular: {
    path:"/risco-cardiovascular/equipe/acs",back:"/feedback/risco-cardiovascular",title:"Risco Cardiovascular",
    columns:[...person,col("area","MA"),col("data","Atendimento"),col("risco","Aval. Risco")],
    filters:["period","area"],search:"Nome do cidadão",
    note:"Última avaliação cardiovascular vigente registrada pelo profissional no PEC e vinculada a um atendimento do recorte.",
  },
  "dose-imunizante": {
    path:"/imunizacao/dose-imunizante",back:"/feedback/imunizacao",title:"Dose Imunizante",
    columns:[...person,col("area","MA"),col("imunizante","Imunizante"),col("dose","Dose"),col("data","Data da aplicação")],
    filters:["period","area","vaccine"],search:"Nome do cidadão",
    note:"Histórico de aplicações registradas pela equipe no PEC. A expansão apresenta a origem do registro e a idade na aplicação, quando disponível.",
  },
  "campanha-gripe": {
    path:"/imunizacao/campanha-gripe",back:"/feedback/imunizacao",title:"Campanha gripe",
    columns:[...person,col("area","MA"),col("data","Influenza Trivalente")],
    filters:["period","area","worker","audience"],search:"Nome do cidadão",
    note:"Último registro local de aplicação de Influenza Trivalente no período. Os filtros por idade consideram o fim do recorte. A ausência de registro na equipe exige conferência de outras fontes.",
  },
  "pbf-criancas-mulheres": {
    path:"/bolsa-familia/criancas-mulheres",back:"/feedback/bolsa-familia",title:"Crianças e mulheres",
    columns:benefit,filters:["area"],search:"Nome do cidadão",
    note:"Lista importada no PEC para a vigência da competência. Inclui crianças menores de 7 anos e mulheres de 14 a 44 anos, com as medidas mais recentes da equipe na vigência.",
  },
  "pbf-gestantes": {
    path:"/bolsa-familia/gestantes",back:"/feedback/bolsa-familia",title:"Gestantes",
    columns:benefit,filters:["area"],search:"Nome do cidadão",
    note:"Beneficiárias na vigência e com gestação informada no cadastro individual da equipe. Peso e altura vêm do mesmo atendimento registrado na vigência.",
  },
};
export const evaluationPagePath = "/vinculo-acompanhamento/avaliacao-atendimento";
export const urgentCarePagePath = "/upa/atendimentos-classificacao";

