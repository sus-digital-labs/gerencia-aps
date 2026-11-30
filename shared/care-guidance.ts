import type { CarePracticeNominalCode } from "./aps-indicators";

/**
 * Orientação de como resolver cada pendência de boa prática (C2 a C7).
 * O texto é o mesmo que a equipe vê no "drop" da linha expandida da lista nominal:
 * o que registrar, onde registrar e em que prazo, para o PEC contar a prática.
 */
export type CareGuidance = {
  /** O que precisa acontecer, em uma frase. */
  summary: string;
  /** Passos objetivos para registrar no PEC/e-SUS e fechar a pendência. */
  steps: readonly string[];
  /** A pendência pode ser resolvida por visita domiciliar do ACS/TACS. */
  visit?: boolean;
};

export type CareGuidanceEntry = { practice: string; guidance: CareGuidance };

const VISIT_GUIDANCE: CareGuidance = {
  summary: "O ACS/TACS precisa registrar as visitas domiciliares exigidas dentro da janela do indicador.",
  steps: [
    "Confira no APP ACS ou na ficha de visita domiciliar do PEC as visitas já enviadas para o cidadão.",
    "Agende a visita pendente com o ACS responsável pela microárea e registre na ficha de visita domiciliar.",
    "Envie a ficha do APP ACS no PEC: a visita só conta depois de sincronizada no e-SUS PEC.",
    "Se o intervalo mínimo entre visitas não foi respeitado, programe a próxima após o prazo exigido.",
  ],
  visit: true,
};

export const CARE_GUIDANCE: Readonly<Record<CarePracticeNominalCode, readonly CareGuidanceEntry[]>> = {
  C2: [
    { practice: "A", guidance: {
      summary: "Falta a consulta presencial de puericultura até o 30º dia de vida.",
      steps: [
        "Agende a criança para puericultura na primeira semana possível.",
        "Registre o atendimento como consulta médica ou de enfermagem no PEC (ficha de atendimento individual).",
        "Confirme a data de nascimento no cadastro individual: a janela é contada a partir dela.",
      ] } },
    { practice: "B", guidance: {
      summary: "Faltam consultas de puericultura para chegar a nove até os dois anos.",
      steps: [
        "Consulte o histórico de atendimentos da criança no PEC e conte as consultas de puericultura já registradas.",
        "Programe as consultas faltantes conforme o calendário do MS (1, 2, 4, 6, 9, 12, 18 e 24 meses).",
        "Registre cada consulta como atendimento individual com o CBO da equipe.",
      ] } },
    { practice: "C", guidance: {
      summary: "Faltam datas com peso e altura registrados no mesmo atendimento.",
      steps: [
        "Aferição de peso e altura precisa estar na mesma ficha de atendimento para contar.",
        "Registre os dois antropométricos na ficha de atendimento individual, não em fichas separadas.",
        "Priorize as crianças com menos medidas no semestre para fechar as nove datas.",
      ] } },
    { practice: "D", guidance: VISIT_GUIDANCE },
    { practice: "E", guidance: {
      summary: "Há séries de vacinas incompletas no registro do PEC.",
      steps: [
        "Confira a caderneta e o registro nominal de vacinação no PEC.",
        "Atualize as doses faltantes na sala de vacina e registre no sistema de imunização.",
        "Depois de sincronizar, o PEC reflete as doses no indicador.",
      ] } },
  ],
  C3: [
    { practice: "A", guidance: {
      summary: "Falta a consulta de pré-natal até a 12ª semana de gestação.",
      steps: [
        "Busque ativamente a gestante cadastrada e agende o pré-natal inicial.",
        "Registre a consulta com a data da última menstruação (DUM) para abrir a gestação no PEC.",
        "Sem DUM confiável, use a idade gestacional por ultrassonografia para datar o início.",
      ] } },
    { practice: "B", guidance: {
      summary: "Faltam consultas de pré-natal para chegar a sete.",
      steps: [
        "Conte no PEC as consultas de pré-natal já registradas nesta gestação.",
        "Agende as consultas faltantes no calendário de risco habitual ou alto risco.",
        "Registre todas como consulta de pré-natal (médico ou enfermeiro).",
      ] } },
    { practice: "C", guidance: {
      summary: "Faltam datas com pressão arterial registrada no pré-natal.",
      steps: [
        "Aferição de PA é obrigatória em cada consulta de pré-natal.",
        "Registre a PA na mesma ficha da consulta para que conte como data.",
        "Verifique se as fichas antigas foram enviadas ao PEC: ficha não enviada não conta.",
      ] } },
    { practice: "D", guidance: {
      summary: "Faltam datas com peso e altura registrados no pré-natal.",
      steps: [
        "Registre peso e altura na mesma ficha da consulta de pré-natal.",
        "Confira se o IMC gestacional está sendo calculado na ficha.",
        "Complete as datas faltantes nas consultas seguintes.",
      ] } },
    { practice: "E", guidance: VISIT_GUIDANCE },
    { practice: "F", guidance: {
      summary: "Falta o registro da vacina dTpa a partir da 20ª semana.",
      steps: [
        "Verifique na caderneta e no registro de imunização se a dTpa foi aplicada.",
        "Aplique a dTpa a partir da 20ª semana e registre no sistema de vacinação.",
        "Sincronize: o PEC só reconhece a dose enviada.",
      ] } },
    { practice: "G", guidance: {
      summary: "Faltam testes de sífilis, HIV e hepatites B e C no 1º trimestre.",
      steps: [
        "Solicite os testes rápidos ou sorologias no primeiro trimestre.",
        "Registre os resultados na ficha de atendimento individual (procedimentos e resultados).",
        "Sem resultado registrado, o PEC não considera a prática cumprida.",
      ] } },
    { practice: "H", guidance: {
      summary: "Faltam testes de sífilis e HIV no 3º trimestre.",
      steps: [
        "Solicite os testes rápidos/sorologias entre a 28ª e a 32ª semana.",
        "Registre os resultados na ficha de atendimento individual.",
        "Refaça a coleta se a gestante chegou ao 3º trimestre sem o exame.",
      ] } },
    { practice: "I", guidance: {
      summary: "Falta a consulta puerperal até o 42º dia após o parto.",
      steps: [
        "Encerre a gestação no PEC com a data de parto para abrir o puerpério.",
        "Agende a consulta puerperal até o 42º dia.",
        "Registre a consulta com o desfecho da gestação e o estado do recém-nascido.",
      ] } },
    { practice: "J", guidance: VISIT_GUIDANCE },
    { practice: "K", guidance: {
      summary: "Falta o atendimento odontológico qualificado na gestação.",
      steps: [
        "Agende a gestante na equipe de Saúde Bucal.",
        "Registre o atendimento odontológico (procedimentos clínicos) na ficha odontológica.",
        "A prática exige procedimento qualificado, não apenas avaliação inicial.",
      ] } },
  ],
  C4: [
    { practice: "consultation", guidance: {
      summary: "Falta consulta médica ou de enfermagem nos últimos 6 meses.",
      steps: [
        "Verifique no PEC a data da última consulta do cidadão com a equipe.",
        "Agende a consulta de acompanhamento da diabetes.",
        "Registre o atendimento individual com o diagnóstico/CIAP e a condição avaliada.",
      ] } },
    { practice: "pressure", guidance: {
      summary: "Falta aferição de pressão arterial nos últimos 6 meses.",
      steps: [
        "Aferição pode ser feita na consulta, na visita do ACS ou no atendimento compartilhado.",
        "Registre os valores de PA na ficha correspondente (atendimento individual ou visita).",
        "Aferições sem registro no PEC não contam para o indicador.",
      ] } },
    { practice: "anthropometry", guidance: {
      summary: "Faltam peso e altura registrados no mesmo dia nos últimos 12 meses.",
      steps: [
        "Registre peso e altura na mesma ficha de atendimento.",
        "Verifique se o IMC foi calculado no atendimento.",
        "Use a sala de vacina ou a visita como oportunidade para completar as medidas.",
      ] } },
    { practice: "visits", guidance: VISIT_GUIDANCE },
    { practice: "hemoglobin", guidance: {
      summary: "Falta hemoglobina glicada solicitada ou avaliada nos últimos 12 meses.",
      steps: [
        "Solicite HbA1c conforme protocolo e registre a solicitação na ficha de atendimento.",
        "Quando o resultado chegar, registre o valor no PEC.",
        "A solicitação registrada já conta como prática cumprida.",
      ] } },
    { practice: "feet", guidance: {
      summary: "Falta a avaliação dos pés nos últimos 12 meses.",
      steps: [
        "Realize o exame dos pés na consulta de acompanhamento (sensibilidade, pulsos, lesões).",
        "Registre a avaliação como procedimento na ficha de atendimento individual.",
        "Oriente o autocuidado e registre as orientações na evolução.",
      ] } },
  ],
  C5: [
    { practice: "consultation", guidance: {
      summary: "Falta consulta médica ou de enfermagem nos últimos 6 meses.",
      steps: [
        "Confira a última consulta registrada para o hipertenso no PEC.",
        "Agende o acompanhamento e registre a consulta com a condição avaliada.",
        "Aproveite para revisar a estratificação de risco cardiovascular.",
      ] } },
    { practice: "pressure", guidance: {
      summary: "Falta aferição de pressão arterial nos últimos 6 meses.",
      steps: [
        "Aferição pode ocorrer na consulta, na visita do ACS ou em grupo de hipertensos.",
        "Registre os valores na ficha correspondente.",
        "Confira se o equipamento da unidade está calibrado antes da aferição.",
      ] } },
    { practice: "anthropometry", guidance: {
      summary: "Faltam peso e altura registrados no mesmo dia nos últimos 12 meses.",
      steps: [
        "Registre peso e altura na mesma ficha de atendimento.",
        "Calcule o IMC e registre a classificação nutricional.",
        "Aproveite a visita domiciliar para completar as medidas quando possível.",
      ] } },
    { practice: "visits", guidance: VISIT_GUIDANCE },
  ],
  C6: [
    { practice: "consultation", guidance: {
      summary: "Falta consulta médica ou de enfermagem nos últimos 12 meses.",
      steps: [
        "Verifique a última consulta da pessoa idosa no PEC.",
        "Agende a consulta de acompanhamento e registre a avaliação multidimensional.",
        "Priorize idosos com fragilidade ou polifarmácia.",
      ] } },
    { practice: "anthropometry", guidance: {
      summary: "Faltam peso e altura registrados no mesmo dia nos últimos 12 meses.",
      steps: [
        "Registre peso e altura na mesma ficha de atendimento.",
        "Avalie a perda de peso recente e registre a classificação nutricional.",
        "Use a visita domiciliar para completar as medidas quando possível.",
      ] } },
    { practice: "visits", guidance: VISIT_GUIDANCE },
    { practice: "influenza", guidance: {
      summary: "Falta a dose anual da vacina contra influenza.",
      steps: [
        "Verifique no registro de imunização se a dose do ano corrente foi aplicada.",
        "Convide a pessoa idosa para a campanha ou aplique na visita domiciliar.",
        "Registre a dose no sistema de vacinação e sincronize com o PEC.",
      ] } },
  ],
  C7: [
    { practice: "A", guidance: {
      summary: "Falta o rastreamento do colo do útero (preventivo) na faixa de 25 a 64 anos.",
      steps: [
        "Verifique no PEC o último citopatológico registrado e a data de coleta.",
        "Convide a mulher para a coleta na unidade ou na ação itinerante.",
        "Registre a coleta como procedimento na ficha de atendimento individual.",
        "Resultados antigos sem registro no PEC não contam para o indicador.",
      ] } },
    { practice: "B", guidance: {
      summary: "Falta a vacinação contra HPV na faixa de 9 a 14 anos.",
      steps: [
        "Confira o registro nominal de vacinação no PEC.",
        "Verifique se a adolescente já completou o esquema (dose única ou duas doses, conforme o calendário vigente).",
        "Aplique e registre a dose no sistema de imunização; sincronize com o PEC.",
      ] } },
    { practice: "C", guidance: {
      summary: "Falta registro de saúde sexual e reprodutiva na faixa de 14 a 69 anos.",
      steps: [
        "Aproveite a consulta para abordar contracepção, IST e planejamento reprodutivo.",
        "Registre a consulta com os procedimentos e orientações realizadas (CIAP/CIE).",
        "Preservativos e testes rápidos dispensados também entram como procedimento registrado.",
      ] } },
    { practice: "D", guidance: {
      summary: "Falta a mamografia de rastreamento na faixa de 50 a 69 anos.",
      steps: [
        "Verifique a última mamografia registrada no PEC.",
        "Solicite o exame e registre a solicitação na ficha de atendimento individual.",
        "Acompanhe o resultado e registre o laudo quando retornar.",
      ] } },
  ],
};

/** Orientação geral do indicador, usada na aba "Como resolver" da página do tema. */
export const INDICATOR_GUIDANCE: Readonly<Record<CarePracticeNominalCode, CareGuidance>> = {
  C2: { summary: "Cuidado no desenvolvimento infantil: puericultura, antropometria, visitas e vacinas até os 2 anos.", steps: [
    "Priorize crianças sem nenhuma consulta de puericultura no período.",
    "Combine a consulta com a visita do ACS para fechar duas pendências de uma vez.",
    "Revise as cadernetas de vacinação das crianças com série incompleta.",
  ] },
  C3: { summary: "Cuidado na gestação e puerpério: captação precoce, sete consultas, exames e visita puerperal.", steps: [
    "Busque gestantes sem pré-natal iniciado até a 12ª semana.",
    "Garanta a coleta de sífilis/HIV/hepatites no 1º e no 3º trimestre.",
    "Encerre a gestação no PEC com a data de parto para abrir o puerpério.",
  ] },
  C4: { summary: "Cuidado da pessoa com diabetes: consulta, PA, antropometria, visitas, HbA1c e avaliação dos pés.", steps: [
    "Agende consulta semestral com aferição de PA e exame dos pés.",
    "Solicite HbA1c anualmente e registre a solicitação.",
    "Programe as duas visitas do ACS com pelo menos 30 dias de intervalo.",
  ] },
  C5: { summary: "Cuidado da pessoa com hipertensão: consulta, PA, antropometria e visitas.", steps: [
    "Agende consulta semestral com aferição de PA.",
    "Registre peso e altura no mesmo atendimento.",
    "Programe as duas visitas do ACS com pelo menos 30 dias de intervalo.",
  ] },
  C6: { summary: "Cuidado da pessoa idosa: consulta anual, antropometria, visitas e vacina influenza.", steps: [
    "Agende a consulta anual com avaliação multidimensional.",
    "Confirme a dose anual de influenza no registro de imunização.",
    "Programe as duas visitas do ACS com pelo menos 30 dias de intervalo.",
  ] },
  C7: { summary: "Cuidado da mulher na prevenção do câncer: preventivo, HPV, saúde sexual e mamografia.", steps: [
    "Revise a faixa etária de cada prática antes de cobrar a pendência.",
    "Priorize o preventivo de 25 a 64 anos e a mamografia de 50 a 69 anos.",
    "Registre toda coleta e solicitação na ficha de atendimento individual.",
  ] },
};

export function getCareGuidance(code?: string | null, practiceId?: string | null): CareGuidance | undefined {
  if (!code || !practiceId || !(code in CARE_GUIDANCE)) return undefined;
  return CARE_GUIDANCE[code as CarePracticeNominalCode].find(item => item.practice === practiceId)?.guidance;
}

export function getIndicatorGuidance(code?: string | null): CareGuidance | undefined {
  if (!code || !(code in INDICATOR_GUIDANCE)) return undefined;
  return INDICATOR_GUIDANCE[code as CarePracticeNominalCode];
}
