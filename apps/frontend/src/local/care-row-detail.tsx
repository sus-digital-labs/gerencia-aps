import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronRight, ClipboardPlus, Info, Loader2, XCircle, type LucideIcon } from "lucide-react";
import { INDICATOR_NAMES } from "@shared/aps-indicators";
import { getCareGuidance, getIndicatorGuidance, type CareGuidance } from "@shared/care-guidance";
import type { NominalPracticeItem, PracticeStatus } from "@shared/indicator-practices";
import { Button } from "@/components/ui/button";
import type { PecTeam } from "../../../backend/local/pec-directory";
import { pecJson, pecPost } from "./pec";

type CareTask = {
  id: string; name: string; microArea: string | null; code: string; practice: string | null;
  assignedName: string | null; status: "open" | "done" | "canceled"; createdAt: string;
};

const statusTone: Record<PracticeStatus, { icon: LucideIcon; className: string; label: string }> = {
  met: { icon: CheckCircle2, className: "text-status-ok-text", label: "Cumprida" },
  incomplete: { icon: AlertTriangle, className: "text-status-warn-text", label: "Parcial" },
  pending: { icon: XCircle, className: "text-destructive-text", label: "Pendente" },
  not_applicable: { icon: Info, className: "text-muted-foreground", label: "Não se aplica" },
};

/** "drop" com o passo a passo para fechar a pendência, sem poluir a tabela fechada. */
export function GuidanceDrop({ guidance, label = "Como resolver" }: { guidance?: CareGuidance; label?: string }) {
  if (!guidance) return null;
  return <details className="group mt-1 rounded-lg border border-border bg-card">
    <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-primary [&::-webkit-details-marker]:hidden">
      <ChevronRight className="size-3.5 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
      {label}
    </summary>
    <div className="space-y-1 border-t px-2 py-2 text-xs text-muted-foreground">
      <p className="text-foreground">{guidance.summary}</p>
      <ol className="list-decimal space-y-0.5 pl-4">
        {guidance.steps.map(step => <li key={step}>{step}</li>)}
      </ol>
    </div>
  </details>;
}

function practiceTone(status: PracticeStatus) {
  return statusTone[status];
}

/**
 * Detalhe da pessoa na lista nominal de C2 a C7: tudo o que o Feedback mostra (situação de cada boa prática,
 * peso e pontuação) mais o passo a passo para resolver e a tarefa de visita para o ACS da microárea.
 */
export function CareRowDetail({ id, code, row, team, month }: {
  id: string;
  code: string;
  row: { name: string; microArea?: string | null; practices?: NominalPracticeItem[]; contactsCount?: number | null; lastContactDate?: string | null; person?: string };
  team: PecTeam;
  month: string;
}) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string>();
  const practices = (row.practices ?? []).filter(item => item.status !== "not_applicable");
  const pending = practices.filter(item => item.status !== "met");
  const visitPending = pending.filter(item => item.category === "visit");
  const canAssign = visitPending.length > 0;
  const tasksQuery = useQuery({
    queryKey: ["care-tasks", team.cnes, team.ine],
    queryFn: ({ signal }) => pecJson<{ stateAvailable: boolean; rows: CareTask[] }>(
      "acs/care-tasks", new URLSearchParams({ cnes: team.cnes, ine: team.ine }), signal),
    staleTime: 30_000,
    retry: false,
  });
  const myTasks = (tasksQuery.data?.rows ?? []).filter(task => task.name === row.name && task.code === code);
  const createTask = useMutation({
    mutationFn: () => pecPost<CareTask>("acs/care-tasks", {
      cnes: team.cnes, ine: team.ine, name: row.name, code,
      ...(row.person ? { person: row.person } : {}),
      ...(row.microArea ? { microArea: row.microArea } : {}),
      practice: visitPending[0]?.id,
      note: `Visita pendente · ${INDICATOR_NAMES[code as keyof typeof INDICATOR_NAMES] ?? code} · competência ${month}`,
    }),
    onSuccess: task => {
      setNotice(task.assignedName
        ? `Tarefa criada e encaminhada para ${task.assignedName} (ACS da microárea).`
        : "Tarefa criada. Nenhum ACS com visitas nesta microárea foi encontrado; a gestão ACS precisa indicar o responsável.");
      void queryClient.invalidateQueries({ queryKey: ["care-tasks", team.cnes, team.ine] });
    },
    onError: (error: Error) => setNotice(error.message),
  });
  return (
    <div id={id} className="sticky left-0 grid max-w-[100cqw] gap-4 p-3 @2xl:grid-cols-2" data-part="care-row-detail">
      <section aria-label="Boas práticas do indicador">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {code} · {INDICATOR_NAMES[code as keyof typeof INDICATOR_NAMES] ?? "Indicador"}
        </h4>
        <ul className="mt-1 space-y-1">
          {practices.map(item => {
            const tone = practiceTone(item.status);
            const Icon = tone.icon;
            return <li key={item.id} className="py-1">
              <div className="flex items-start gap-2 text-sm">
                <Icon className={`mt-0.5 size-4 shrink-0 ${tone.className}`} aria-hidden="true" />
                <div className="min-w-0">
                  <span className="font-medium text-foreground">{item.label}</span>
                  <span className={`ml-1.5 font-semibold ${tone.className}`}>· {tone.label}</span>
                  <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{item.weight} pts</span>
                  {item.status !== "met" && <GuidanceDrop guidance={getCareGuidance(code, item.id)} />}
                </div>
              </div>
            </li>;
          })}
        </ul>
      </section>
      <section aria-label="Como resolver e tarefas" className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Como resolver</h4>
        <GuidanceDrop guidance={getIndicatorGuidance(code)} label="Orientação do indicador" />
        <p className="text-xs text-muted-foreground">
          {pending.length === 0
            ? "Todas as boas práticas aplicáveis estão cumpridas."
            : `${pending.length} pendência(s): ${pending.map(item => item.shortLabel).join(", ")}.`}
          {row.lastContactDate ? ` Último contato em ${row.lastContactDate.split("-").reverse().join("/")}.` : " Sem contato registrado nos últimos 12 meses."}
        </p>
        {canAssign && <div className="rounded-lg border bg-card p-2">
          <p className="text-xs text-muted-foreground">
            A visita domiciliar é a pendência: {visitPending.map(item => item.shortLabel).join(", ")}. A tarefa vai para o ACS
            responsável pela microárea {row.microArea ? `MA ${row.microArea}` : "(microárea não informada)"}.
          </p>
          <Button type="button" size="sm" className="mt-2 max-sm:min-h-11" disabled={createTask.isPending} onClick={() => createTask.mutate()}>
            {createTask.isPending ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> : <ClipboardPlus className="size-4" aria-hidden="true" />}
            Adicionar tarefa ao ACS
          </Button>
        </div>}
        {notice && <p role="status" className="text-xs font-medium text-foreground">{notice}</p>}
        {myTasks.length > 0 && <ul className="space-y-1 text-xs text-muted-foreground">
          {myTasks.map(task => <li key={task.id}>
            Tarefa {task.status === "open" ? "aberta" : task.status === "done" ? "concluída" : "cancelada"}
            {task.assignedName ? ` · ${task.assignedName}` : " · sem ACS definido"}
            {` · criada em ${task.createdAt.slice(0, 10).split("-").reverse().join("/")}`}
          </li>)}
        </ul>}
      </section>
    </div>
  );
}
