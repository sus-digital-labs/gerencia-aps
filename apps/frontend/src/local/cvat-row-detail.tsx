import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock3, Loader2, XCircle, type LucideIcon } from "lucide-react";
import { INDICATOR_NAMES } from "@shared/aps-indicators";
import type { CvatPersonDetail } from "../../../backend/local/analytics/pec-territorial";
import type { PecTeam } from "../../../backend/local/pec-directory";
import { usePecFreshness } from "./freshness-badge";
import { Button } from "@/components/ui/button";
import { pecJson } from "./pec";

type Tone = "ok" | "pending" | "absent" | "warning";
const tones: Record<Tone, { icon: LucideIcon; className: string; label: string }> = {
  ok: { icon: CheckCircle2, className: "text-status-ok-text", label: "Atendido" },
  pending: { icon: Clock3, className: "text-status-warn-text", label: "Pendente" },
  absent: { icon: XCircle, className: "text-destructive-text", label: "Ausente" },
  warning: { icon: AlertTriangle, className: "text-status-warn-text", label: "Atenção" },
};

const dateBr = (iso: string | null) => iso ? iso.split("-").reverse().join("/") : null;

/** Uma linha do detalhe: ícone e palavra para a situação (a cor nunca é o único sinal). */
function Item({ tone, title, state, detail }: { tone: Tone; title: string; state?: string; detail?: string }) {
  const { icon: Icon, className, label } = tones[tone];
  return (
    <li className="flex items-start gap-2 py-1">
      <Icon className={`mt-0.5 size-4 shrink-0 ${className}`} aria-hidden="true" />
      <div className="min-w-0 text-sm">
        <span className="font-medium text-foreground">{title}</span>
        <span className={`ml-1.5 font-semibold ${className}`}>· {state ?? label}</span>
        {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
      </div>
    </li>
  );
}

function formState(form: { date: string | null; current: boolean }): { tone: Tone; state: string; detail: string } {
  if (!form.date) return { tone: "absent", state: "Ausente", detail: "Sem ficha válida no PEC para esta competência." };
  if (!form.current) return { tone: "pending", state: "Defasado", detail: `Última atualização em ${dateBr(form.date)}: precisa ser renovada (mais de 24 meses).` };
  return { tone: "ok", state: "Em dia", detail: `Atualizado em ${dateBr(form.date)}.` };
}

/**
 * Detalhe de uma linha da lista nominal do CVAT: o que falta para cada critério, a situação dos cadastros e os
 * contatos do acompanhamento por tipo. Carrega só ao abrir a linha (rota nominal, auditada).
 */
export function CvatRowDetail({ team, month, person, id }: { team: PecTeam; month: string; person: string; id: string }) {
  const params = new URLSearchParams({ cnes: team.cnes, ine: team.ine, month, person });
  const query = useQuery({
    queryKey: ["pec-contribution-detail", team.cnes, team.ine, month, person],
    queryFn: ({ signal }) => pecJson<CvatPersonDetail>("contributions/detail", params, signal),
    retry: false,
    staleTime: 60_000,
  });
  const freshness = usePecFreshness();
  if (query.isPending) {
    return <p id={id} role="status" className="sticky left-0 flex max-w-[100cqw] items-center gap-2 p-3 text-sm text-muted-foreground"><Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> Carregando o detalhe…</p>;
  }
  if (query.isError) return (
    <div id={id} role="alert" className="sticky left-0 flex max-w-[100cqw] flex-wrap items-center gap-3 p-3 text-sm">
      <span className="text-destructive-text">{query.error.message}</span>
      <Button type="button" variant="outline" size="sm" className="max-sm:min-h-11" onClick={() => void query.refetch()} disabled={query.isFetching}>Tentar novamente</Button>
    </div>
  );
  const detail = query.data;
  const ci = formState(detail.individual);
  const cdt = formState(detail.household);
  const careContacts = detail.contacts.filter(item => item.care).reduce((sum, item) => sum + item.count, 0);
  return (
    // Fica preso à largura visível da caixa da tabela (@container em nominal.tsx): a tabela rola de lado, mas o
    // detalhe quebra as linhas dentro da área visível, em qualquer largura de tela.
    <div id={id} className="sticky left-0 grid max-w-[100cqw] gap-4 p-3 @2xl:grid-cols-3" data-part="cvat-row-detail">
      <section aria-label="Critérios do CVAT">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Critérios do CVAT</h4>
        <ul className="mt-1">
          {detail.criteria.map(item => (
            <Item key={item.code} tone={item.met ? "ok" : "pending"} title={`${item.code} · ${INDICATOR_NAMES[item.code] ?? item.code}`} />
          ))}
        </ul>
      </section>
      <section aria-label="Cadastros">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cadastros</h4>
        <ul className="mt-1">
          <Item tone={ci.tone} title="Cadastro individual (CI)" state={ci.state} detail={ci.detail} />
          <Item tone={cdt.tone} title="Cadastro domiciliar e territorial (CDT)" state={cdt.state} detail={cdt.detail} />
          <Item
            tone={detail.microArea && detail.microArea !== "FA" ? "ok" : "warning"}
            title="Microárea"
            state={detail.microArea ? (detail.microArea === "FA" ? "Fora de área" : `MA ${detail.microArea}`) : "Não informada"}
            detail={detail.microArea && detail.microArea !== "FA" ? undefined : "Informe a microárea no cadastro do PEC."}
          />
          {detail.priorityAge && <Item tone="warning" title="Faixa prioritária" state="Menor de 5 ou 60+" detail="Pesa no resultado do acompanhamento." />}
        </ul>
      </section>
      <section aria-label="Contatos do acompanhamento">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Contatos nos últimos 12 meses</h4>
        <ul className="mt-1">
          {detail.contacts.map(item => (
            <Item
              key={item.model}
              tone={item.count > 0 ? "ok" : "absent"}
              title={item.label}
              state={item.count > 0 ? `${item.count} ${item.count === 1 ? "registro" : "registros"}` : "Ausente"}
              detail={item.lastDate ? `Último em ${dateBr(item.lastDate)}` : undefined}
            />
          ))}
        </ul>
        <p className="mt-2 text-xs tabular-nums text-muted-foreground">
          {detail.totalContacts} contato(s), {careContacts} de cuidado.
          {detail.lastContactDate ? ` Último em ${dateBr(detail.lastContactDate)} (${detail.daysSinceLastContact} dias antes do fim da competência).` : " Nenhum contato registrado."}
          {" "}O acompanhamento conta com 2 ou mais contatos, ao menos um de cuidado.
        </p>
      </section>
      {freshness.data?.factsThrough && (
        <p className="text-xs text-muted-foreground @2xl:col-span-3">
          Cadastros e contatos vêm do processamento do PEC, que vai até {dateBr(freshness.data.factsThrough)}.
          {freshness.data.stale ? " Registros mais recentes ainda não aparecem aqui." : ""}
        </p>
      )}
    </div>
  );
}
