import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isVisitQuestion,
  reportIntent,
  screenParams,
  reportAnswer,
  visitAnswer,
  structuredAnswer,
} from "./deda-insights";
import { DEFAULT_RBAC_MATRIX } from "@shared/rbac";
import type { LocalPrincipal } from "./users";

const teams = vi.hoisted(() => [
  { cnes: "1111111", unitName: "UBS Alfa", ine: "0000000001", name: "Equipe A", typeCode: "70", hasRoster: true },
  { cnes: "1111111", unitName: "UBS Alfa", ine: "0000000002", name: "Equipe B", typeCode: "70", hasRoster: true },
  { cnes: "2222222", unitName: "UBS Beta", ine: "0000000003", name: "Equipe C", typeCode: "70", hasRoster: true },
]);
const queryPEC = vi.hoisted(() => vi.fn(async () => [] as never[]));

vi.mock("./pec-directory", () => ({ listPecTeams: () => teams }));
vi.mock("./pec-db", () => ({ queryPEC }));
vi.mock("./freshness", () => ({ loadPecFreshness: async () => null }));

const produceIntent = { kind: "producao" as const, label: "Relatórios › Produção", screen: "Produção", params: {} };

function userWith(assignments: Array<{ cnes: string; ine: string | null; resources: string[] }>): LocalPrincipal {
  return {
    id: "u-1",
    name: "Profissional",
    email: null,
    role: "user",
    cnes: "1111111",
    profession: "Enfermeiro",
    permissions: [...DEFAULT_RBAC_MATRIX.enfermeiro],
    pecIdentity: {
      professionalId: "1",
      name: "Profissional",
      assignments: assignments.map(a => ({
        cnes: a.cnes,
        unit: "U",
        ine: a.ine,
        cbo: "223565",
        profession: "Enfermeiro",
        profiles: ["eSF"],
        resources: a.resources,
      })),
    },
  };
}

afterEach(() => {
  queryPEC.mockClear();
});

describe("Deda: perguntas com dados e links", () => {
  it("reconhece perguntas sobre visitas e alertas de ACS", () => {
    expect(isVisitQuestion("Por que esse ACS está com alerta de atenção?")).toBe(true);
    expect(isVisitQuestion("Qual foi a última visita realizada?")).toBe(true);
    expect(isVisitQuestion("Ele está há 54 dias sem realizar uma visita, por quê?")).toBe(true);
    expect(isVisitQuestion("Resuma o que esta tela mostra e para que serve.")).toBe(false);
    expect(isVisitQuestion("pq está assim, qual foi a ultima visita?")).toBe(true);
    // "Atenção" também é situação de indicador: sem visita ou ACS na frase, não é pergunta de visita.
    expect(isVisitQuestion("Por que o indicador C1 está em atenção?")).toBe(false);
    expect(isVisitQuestion("Por que aparece um aviso no cadastro?")).toBe(false);
    expect(isVisitQuestion("O ACS João está com alerta de atenção, por quê?")).toBe(true);
    expect(isVisitQuestion("Por que o ACS está sem visita há 54 dias?")).toBe(true);
  });

  it("monta o relatório certo para a pergunta, com faixa etária quando pedida", () => {
    expect(reportIntent("Como gero um relatório sobre número de atendimento infantil?")).toMatchObject({ kind: "producao", params: { groupBy: "cbo", faixaEtaria: "crianca" } });
    expect(reportIntent("Em qual página identifico o número de atendimentos?")).toMatchObject({ kind: "producao", params: { groupBy: "cbo" } });
    expect(reportIntent("Onde vejo as doses de vacina aplicadas?")?.kind).toBe("imunizacao");
    expect(reportIntent("Como tiro o BPA?")?.kind).toBe("bpa");
    expect(reportIntent("Como filtro e exporto os dados desta tela?")).toBeNull();
    expect(reportIntent("O que devo conferir primeiro nesta tela?")).toBeNull();
    // Palavras que só contêm os termos não disparam relatório nem faixa etária.
    expect(reportIntent("Quantos cidadãos foram atendidos este mês?")).toBeNull();
    expect(reportIntent("Onde vejo os pedidos de acesso?")).toBeNull();
    expect(reportIntent("Como consultar a lista nominal do CVAT4?")).toBeNull();
    expect(reportIntent("Quantas consultas de pessoas idosas tivemos?")).toMatchObject({ kind: "producao", params: { faixaEtaria: "idoso" } });
  });

  it("lê da tela só unidade, equipe e competência bem formadas", () => {
    expect(screenParams("?cnes=9900001&ine=9900000001&competencia=2025-10&nome=Fulano")).toEqual({ cnes: "9900001", ine: "9900000001", competencia: "2025-10" });
    expect(screenParams("?cnes=1;DROP&competencia=2025-13")).toEqual({});
    expect(screenParams(undefined)).toEqual({});
  });

  describe("resolveUnit: escopo de equipe da Deda (regressões de autorização)", () => {
    it("equipe autorizada: libera o link apenas para a equipe da sessão", async () => {
      const user = userWith([{ cnes: "1111111", ine: "0000000001", resources: ["Relatórios"] }]);
      const answer = await reportAnswer(user, produceIntent, { cnes: "1111111", ine: "0000000001" });
      expect(answer.links).toHaveLength(1);
      expect(answer.content).toContain("Equipe A");
      expect(answer.content).not.toContain("Equipe B");
      expect(queryPEC).not.toHaveBeenCalled();
    });

    it("equipe explicitamente não autorizada: recusa sem dados da outra equipe", async () => {
      const user = userWith([{ cnes: "1111111", ine: "0000000001", resources: ["Relatórios"] }]);
      const answer = await reportAnswer(user, produceIntent, { cnes: "1111111", ine: "0000000002" });
      expect(answer.links).toHaveLength(0);
      expect(answer.content).toContain("não tem acesso");
      expect(answer.content).not.toContain("Equipe B");
      expect(queryPEC).not.toHaveBeenCalled();
    });

    it("combinações incompatíveis de unidade/equipe: recusa", async () => {
      const user = userWith([{ cnes: "1111111", ine: "0000000001", resources: ["Relatórios"] }]);
      const answer = await reportAnswer(user, produceIntent, { cnes: "1111111", ine: "0000000003" });
      expect(answer.links).toHaveLength(0);
      expect(answer.content).toContain("não tem acesso");
      expect(queryPEC).not.toHaveBeenCalled();
    });

    it("ine omitido por usuário restrito: usa o único time autorizado, não expande a unidade", async () => {
      const user = userWith([{ cnes: "1111111", ine: "0000000001", resources: ["Relatórios"] }]);
      const answer = await reportAnswer(user, produceIntent, { cnes: "1111111" });
      expect(answer.links).toHaveLength(1);
      expect(answer.content).toContain("Equipe A");
      expect(answer.content).not.toContain("Equipe B");
      expect(queryPEC).not.toHaveBeenCalled();
    });

    it("perfil autorizado a múltiplas equipes: libera o time solicitado; sem ine recusa a ambiguidade", async () => {
      const user = userWith([
        { cnes: "1111111", ine: "0000000001", resources: ["Relatórios"] },
        { cnes: "1111111", ine: "0000000002", resources: ["Relatórios"] },
      ]);
      const escolhido = await reportAnswer(user, produceIntent, { cnes: "1111111", ine: "0000000002" });
      expect(escolhido.links).toHaveLength(1);
      expect(escolhido.content).toContain("Equipe B");
      const semIne = await reportAnswer(user, produceIntent, { cnes: "1111111" });
      expect(semIne.links).toHaveLength(0);
      expect(semIne.content).toContain("não tem acesso");
      expect(queryPEC).not.toHaveBeenCalled();
    });

    it("ausência de dados indevidos na resposta e no contexto enviado ao provedor", async () => {
      const user = userWith([{ cnes: "1111111", ine: "0000000001", resources: ["Relatórios"] }]);
      const negado = await reportAnswer(user, produceIntent, { cnes: "1111111", ine: "0000000002" });
      expect(negado.links).toHaveLength(0);
      expect(negado.content).toContain("não tem acesso");
      expect(negado.content).not.toMatch(/Equipe B|0000000002|UBS Beta|UBS Alfa/);
      // Sem fonte PEC autorizada, não há dados nominais/clínicos para enviar ao provedor.
      const semFonte = await structuredAnswer(user, "Como gero um relatório sobre número de atendimentos?", { cnes: "1111111", ine: "0000000002" });
      expect(semFonte?.links).toEqual([]);
      expect(semFonte?.content).toContain("não tem acesso");
      expect(semFonte?.content).not.toMatch(/Equipe B|0000000002|UBS/);
      expect(queryPEC).not.toHaveBeenCalled();
    });

    it("visitas: não consulta o PEC fora do escopo de equipe", async () => {
      const user = userWith([{ cnes: "1111111", ine: "0000000001", resources: ["Relatórios/Produção/Visita domiciliar"] }]);
      const answer = await visitAnswer(user, "Última visita do ACS João?", { cnes: "1111111", ine: "0000000002" });
      expect(answer.links).toHaveLength(0);
      expect(answer.content).not.toMatch(/Equipe|UBS/);
      expect(queryPEC).not.toHaveBeenCalled();
    });
  });
});
