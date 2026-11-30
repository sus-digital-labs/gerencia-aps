import { INDICATOR_NAMES, type IndicatorCode } from "./aps-indicators";

/**
 * Temas de Indicadores APS. Os títulos, a ordem e os endereços repetem os cartões do
 * êSUS Feedback legado (Indicadores APS › eSF/eAP, eSB, eMulti), para que quem já
 * usa o sistema antigo encontre a mesma navegação aqui.
 */
export type FeedbackTopicGroup = "primary" | "dental" | "multi";

export type FeedbackTopic = {
  code: IndicatorCode;
  slug: string;
  title: string;
  /** Linha de apoio, igual à descrição que o legado mostra na página do tema. */
  note: string;
};

export const FEEDBACK_TOPICS: Readonly<Record<FeedbackTopicGroup, readonly FeedbackTopic[]>> = {
  primary: [
    { code: "C1", slug: "mais-acesso", title: "Mais acesso", note: "Consultas e atendimentos da equipe na APS" },
    { code: "C2", slug: "desenvolvimento-infantil", title: "Desenvolvimento infantil", note: "Cuidado das crianças" },
    { code: "C3", slug: "gestantes-puerperas", title: "Gestantes puérperas", note: "Cuidado das gestantes e puérperas" },
    { code: "C4", slug: "pessoa-diabetes", title: "Pessoa diabética", note: "Cuidado com os diabéticos" },
    { code: "C5", slug: "pessoa-hipertensao", title: "Pessoa hipertensa", note: "Cuidado com os hipertensos" },
    { code: "C6", slug: "pessoa-idosa", title: "Pessoa idosa", note: "Cuidado dos idosos" },
    { code: "C7", slug: "saude-da-mulher", title: "Saúde mulher", note: "Cuidado da mulher e do homem transgênero na prevenção do câncer" },
  ],
  dental: [
    { code: "B1", slug: "primeira-consulta-programada", title: "Primeira consulta programada", note: "Acesso programado à Saúde Bucal" },
    { code: "B2", slug: "tratamento-concluido", title: "Tratamento concluído", note: "Conclusão do tratamento odontológico" },
    { code: "B3", slug: "taxa-de-exodontia", title: "Taxa de exodontia", note: "Proporção de exodontias na produção odontológica" },
    { code: "B4", slug: "escovacao-supervisionada", title: "Escovação supervisionada", note: "Escovação supervisionada de 6 a 12 anos" },
    { code: "B5", slug: "procedimentos-preventivos", title: "Procedimentos preventivos", note: "Ações preventivas em Saúde Bucal" },
    { code: "B6", slug: "tratamento-restaurador-atraumatico", title: "Tratamento restaurador atraumático", note: "ART na atenção básica" },
  ],
  multi: [
    { code: "M1", slug: "media-atendimentos", title: "Média de atendimentos", note: "Atendimentos por pessoa realizados pela eMulti" },
    { code: "M2", slug: "acoes-interprofissionais", title: "Ações interprofissionais", note: "Ações interprofissionais realizadas pela eMulti" },
  ],
};

/** Base de cada modalidade no Feedback (mesmo endereço do cartão legado). */
export const TOPIC_BASE: Readonly<Record<FeedbackTopicGroup, string>> = {
  primary: "/feedback/indicadores-aps/esf-eap",
  dental: "/feedback/indicadores-aps/indicadores-esb",
  multi: "/feedback/indicadores-aps/emulti",
};

export function topicHref(group: FeedbackTopicGroup, slug: string) {
  return `${TOPIC_BASE[group]}/${slug}`;
}

export function findTopic(group: string | undefined, slug: string | undefined): FeedbackTopic | undefined {
  if (!group || !slug || !(group in FEEDBACK_TOPICS)) return undefined;
  return FEEDBACK_TOPICS[group as FeedbackTopicGroup].find(item => item.slug === slug);
}

export function topicName(topic: FeedbackTopic) {
  return `${topic.code} · ${INDICATOR_NAMES[topic.code]}`;
}
