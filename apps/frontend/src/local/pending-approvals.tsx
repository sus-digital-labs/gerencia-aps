import { useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, Copy, Inbox, RotateCcw, UserCheck, UserX } from "lucide-react";
import { RBAC_PROFILES, getRbacProfileLabel, isValidRbacProfileId } from "@shared/rbac";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SectionSkeleton } from "@/components/loading/skeletons";
import { cn } from "@/lib/utils";
import type { listPendingRequests } from "../../../backend/local/users";
import { pecJson } from "./pec";

type PendingRequest = ReturnType<typeof listPendingRequests>[number] & { canChooseProfile: boolean; assignableProfiles: string[] };

const selectCls = "h-9 w-full rounded-md border border-input bg-background px-2.5 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50 md:text-sm";

/*
 * Peças compartilhadas pelas telas de administração (usuários, permissões, trilha, sincronização e aprovação).
 * Ficam neste módulo porque ele é a base da cadeia de importação (feedback-admin → users → pending-approvals).
 */

/**
 * Moldura única das telas de administração: voltar, título, uma linha de descrição e atalhos. Sem faixa (o cabeçalho
 * da aplicação já a mostra) e sem cartão externo: as seções ficam planas na página. O pb-24 deixa o fim da tela livre
 * do botão de canto da Deda.
 */
export function AdminFrame({ title, subtitle, actions, back = true, narrow = false, children }: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
  /** Quem aprova sem administrar (a enfermeira da unidade) não abre o hub de Administração. */
  back?: boolean;
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="px-4 pb-24 pt-6 sm:px-6 lg:px-8" aria-labelledby="admin-frame-title">
      <div className={cn("mx-auto space-y-6", narrow ? "max-w-5xl" : "max-w-[1440px]")}>
        <header className="space-y-1.5">
          {back && (
            <Link
              to="/feedback/administracao"
              className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-4 pointer-coarse:min-h-11"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />Voltar para Administração
            </Link>
          )}
          <h1 id="admin-frame-title" className="text-2xl font-bold text-foreground md:text-3xl">{title}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="text-sm text-muted-foreground">{subtitle}</p>
            {actions}
          </div>
        </header>
        {children}
      </div>
    </section>
  );
}

/** Aviso em linha com ícone e palavra: erro (role=alert) ou confirmação (role=status), nos tokens de situação. */
export function InlineAlert({ tone, children, action, className }: { tone: "error" | "success"; children: ReactNode; action?: ReactNode; className?: string }) {
  const Icon = tone === "error" ? AlertCircle : CheckCircle2;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-lg border p-3 text-sm",
        tone === "error" ? "border-status-danger/40 bg-status-danger/10 text-destructive-text" : "border-status-ok/40 bg-status-ok/12 text-status-ok-text",
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="break-words">{children}</p>
        {action}
      </div>
    </div>
  );
}

/** Botão "Tentar novamente" dos avisos de falha de leitura. */
export function RetryButton({ onRetry, busy }: { onRetry: () => void; busy?: boolean }) {
  return (
    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRetry} className="h-9 text-sm text-foreground pointer-coarse:h-11">
      <RotateCcw aria-hidden="true" /> {busy ? "Consultando…" : "Tentar novamente"}
    </Button>
  );
}

/** Dias completos desde a solicitação, para quem aprova priorizar quem espera há mais tempo. */
function waitingDays(createdAt: string | null) {
  if (!createdAt) return null;
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return null;
  return Math.max(0, Math.floor((Date.now() - created) / 86_400_000));
}
function waitingLabel(days: number | null) {
  if (days === null) return "Data da solicitação não registrada";
  if (days === 0) return "Aguardando desde hoje";
  return `Aguardando há ${days} ${days === 1 ? "dia" : "dias"}`;
}

/** Mensagem do servidor quando houver; senão, uma explicação pelo status da resposta. */
async function failureMessage(response: Response, fallback: string) {
  const body = await response.json().catch(() => null) as { message?: unknown } | null;
  if (typeof body?.message === "string" && body.message.trim()) return body.message;
  if (response.status === 403) return "Você não tem permissão para decidir esta solicitação.";
  if (response.status === 412) return "A solicitação não está mais pendente ou falta escolher o perfil de acesso. Atualize a página e confira.";
  if (response.status === 404) return "A solicitação não foi encontrada. Ela pode já ter sido tratada por outra pessoa.";
  return fallback;
}

/** Fila vazia: o que está acontecendo e como um colega pede acesso, com o link para repassar. */
function EmptyQueue() {
  const [copied, setCopied] = useState<"" | "ok" | "fail">("");
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/criar-conta`);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  }
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row">
      <Inbox className="size-6 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 space-y-2">
        <p className="font-semibold text-foreground">Nenhum cadastro aguardando no seu escopo</p>
        <p className="max-w-[75ch] text-sm text-muted-foreground">
          Colegas pedem acesso na tela de entrada, em Criar conta, com o próprio CPF. Quando a lotação no PEC for de uma
          unidade sob sua responsabilidade, a solicitação aparece aqui para você confirmar a identidade e ativar.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={() => void copyLink()} className="h-9 text-sm pointer-coarse:h-11">
            <Copy aria-hidden="true" /> Copiar link de cadastro
          </Button>
          <p role="status" className={cn("text-xs", copied === "fail" ? "text-destructive-text" : "text-status-ok-text")}>
            {copied === "ok" ? "Link copiado. Repasse ao colega." : copied === "fail" ? `Não foi possível copiar. O endereço é ${window.location.origin}/criar-conta.` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Fila de cadastros aguardando ativação, já filtrada pelo servidor: a administração vê o município; a enfermeira,
 * as solicitações das unidades em que está lotada. A administração escolhe o perfil; a enfermeira confirma o
 * perfil proposto pelo PEC (perfis administrativos ficam para a administração).
 */
export function PendingApprovals({ onChanged, showEmpty = false }: { onChanged?: () => void; showEmpty?: boolean }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["local-users", "pending"],
    queryFn: ({ signal }) => pecJson<PendingRequest[]>("users/pending", undefined, signal),
    retry: false,
    staleTime: 0,
  });
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [profiles, setProfiles] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [refuseId, setRefuseId] = useState("");

  // Quem espera há mais tempo aparece primeiro; solicitações sem data ficam por último.
  const requests = useMemo(() => [...(query.data ?? [])].sort((a, b) => {
    const at = a.createdAt ? Date.parse(a.createdAt) : Infinity;
    const bt = b.createdAt ? Date.parse(b.createdAt) : Infinity;
    return (Number.isFinite(at) ? at : Infinity) - (Number.isFinite(bt) ? bt : Infinity);
  }), [query.data]);
  const refuseTarget = requests.find(request => request.id === refuseId) ?? null;

  function profileFor(request: PendingRequest) {
    if (!request.canChooseProfile) return request.rbacProfileStored ?? "";
    const chosen = profiles[request.id];
    if (chosen !== undefined) return chosen;
    // Só pré-seleciona um perfil que quem aprova pode conceder; senão a escolha fica em aberto.
    for (const candidate of [request.rbacProfileStored, request.rbacProfileProposed]) {
      if (typeof candidate === "string" && isValidRbacProfileId(candidate) && request.assignableProfiles.includes(candidate)) return candidate;
    }
    return "";
  }
  function setError(id: string, message: string) {
    setErrors(previous => { const copy = { ...previous }; if (message) copy[id] = message; else delete copy[id]; return copy; });
  }
  async function refresh() {
    await Promise.all([query.refetch(), queryClient.invalidateQueries({ queryKey: ["local-users", "pending-count"] })]);
    onChanged?.();
  }

  async function decide(request: PendingRequest, action: "approve" | "reject") {
    const rbacProfileId = profileFor(request);
    if (action === "approve" && !rbacProfileId) { setError(request.id, "Escolha o perfil de acesso antes de ativar a conta."); return; }
    setBusy(request.id);
    setNotice("");
    setError(request.id, "");
    try {
      const response = await fetch(`/api/local/users/${request.id}/${action}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "approve"
          ? { identityConfirmed: true, ...(request.canChooseProfile ? { rbacProfileId } : {}) }
          : {}),
      });
      if (!response.ok) {
        setError(request.id, await failureMessage(response, action === "approve" ? "Não foi possível ativar a conta." : "Não foi possível recusar a solicitação."));
        return;
      }
      setNotice(action === "approve"
        ? `Conta de ${request.name} validada e ativada com o perfil ${(isValidRbacProfileId(rbacProfileId) ? getRbacProfileLabel(rbacProfileId) : rbacProfileId)}.`
        : `Solicitação de ${request.name} recusada e removida.`);
      setConfirmed(previous => { const next = new Set(previous); next.delete(request.id); return next; });
      await refresh();
    } catch {
      setError(request.id, "Não foi possível falar com o serviço. Tente novamente.");
    } finally {
      setBusy("");
      setRefuseId("");
    }
  }

  if (query.isError) {
    return (
      <InlineAlert tone="error" action={<RetryButton busy={query.isFetching} onRetry={() => void query.refetch()} />}>
        Não foi possível consultar as solicitações de cadastro. {query.error.message}
      </InlineAlert>
    );
  }
  if (!requests.length) {
    return <>
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}
      {showEmpty && query.isPending && <SectionSkeleton lines={3} label="Consultando solicitações…" />}
      {showEmpty && !query.isLoading && <EmptyQueue />}
    </>;
  }

  return (
    <section className="space-y-3" aria-labelledby="pending-requests-title">
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="pending-requests-title" className="text-lg font-semibold text-foreground">Solicitações de acesso</h2>
        <Badge variant="warn"><Clock aria-hidden="true" /><span className="tabular-nums">{requests.length}</span> aguardando</Badge>
      </div>
      {/* Lista plana com divisórias: cada solicitação é uma linha, não um cartão dentro de outro. */}
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {requests.map(request => {
          const days = waitingDays(request.createdAt);
          const selected = profileFor(request);
          const selectedMeta = RBAC_PROFILES.find(profile => profile.id === selected);
          const proposedLabel = request.rbacProfileProposed ? getRbacProfileLabel(request.rbacProfileProposed) : "";
          const storedLabel = request.rbacProfileStored && isValidRbacProfileId(request.rbacProfileStored) ? getRbacProfileLabel(request.rbacProfileStored) : "";
          const error = errors[request.id];
          const isConfirmed = confirmed.has(request.id);
          // Uma única explicação para o que ainda bloqueia "Ativar conta", ligada ao botão.
          const gateHint = selected
            ? (isConfirmed ? "" : "Confirme a identidade e o e-mail para liberar a ativação.")
            : request.canChooseProfile
              ? (isConfirmed ? "Escolha o perfil para liberar a ativação." : "Escolha o perfil e confirme a identidade e o e-mail para liberar a ativação.")
              : "Sem perfil proposto: a administração precisa ativar esta conta.";
          return (
            <li key={request.id}>
              <article className="p-4" aria-labelledby={`request-${request.id}-name`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 id={`request-${request.id}-name`} className="break-words font-semibold text-foreground">{request.name}</h3>
                    <p className="break-words text-sm text-muted-foreground">
                      {request.email} · {request.profession} {request.cpfMasked ? <>· CPF <span className="tabular-nums">{request.cpfMasked}</span></> : ""}
                    </p>
                    <p className={cn("mt-1 flex flex-wrap items-center gap-1 text-xs font-medium", days !== null && days >= 7 ? "text-destructive-text" : "text-muted-foreground")}>
                      <Clock className="size-3.5" aria-hidden="true" />
                      <span className="tabular-nums">
                        {waitingLabel(days)}
                        {request.createdAt && Number.isFinite(Date.parse(request.createdAt)) ? ` · solicitada em ${new Date(request.createdAt).toLocaleDateString("pt-BR")}` : ""}
                      </span>
                    </p>
                  </div>
                  <Badge variant="warn"><Clock aria-hidden="true" />Aguardando confirmação de identidade</Badge>
                </div>
                {request.assignments.length ? (
                  <details className="mt-3 text-sm">
                    <summary className="inline-flex min-h-9 cursor-pointer items-center font-medium text-primary pointer-coarse:min-h-11">Perfis e unidades validados no PEC</summary>
                    <ul className="mt-2 space-y-2">
                      {request.assignments.map((assignment, index) => (
                        <li key={index} className="rounded-md border border-border bg-muted p-2">
                          <p className="font-medium text-foreground">{assignment.unit} · CNES <span className="tabular-nums">{assignment.cnes}</span>{assignment.ine && <> · INE <span className="tabular-nums">{assignment.ine}</span></>}</p>
                          <p className="text-muted-foreground">{assignment.profession} · {assignment.profiles.join(", ")}</p>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <p className="mt-2 text-sm text-foreground">Vínculo local · CNES <span className="tabular-nums">{request.cnes}</span></p>
                )}
                <div className="mt-4 space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor={`request-${request.id}-profile`}>Perfil de acesso</Label>
                    {request.canChooseProfile ? (
                      <select
                        id={`request-${request.id}-profile`}
                        className={`${selectCls} sm:max-w-sm`}
                        value={selected}
                        aria-describedby={`request-${request.id}-profile-hint`}
                        onChange={event => { const value = event.target.value; setProfiles(previous => ({ ...previous, [request.id]: value })); setError(request.id, ""); }}
                      >
                        <option value="" disabled>Selecione o perfil…</option>
                        {RBAC_PROFILES.filter(profile => request.assignableProfiles.includes(profile.id)).map(profile => <option key={profile.id} value={profile.id}>{profile.label}</option>)}
                      </select>
                    ) : (
                      <p id={`request-${request.id}-profile`} className="rounded-md border border-border bg-muted px-2.5 py-2 text-sm font-medium text-foreground sm:max-w-sm">
                        {storedLabel || "Sem perfil proposto"}
                      </p>
                    )}
                    <p id={`request-${request.id}-profile-hint`} className="max-w-[75ch] text-xs text-muted-foreground">
                      {!request.canChooseProfile
                        ? storedLabel
                          ? "Perfil proposto pela profissão no PEC. Como enfermeira da unidade, você confirma este perfil; para outro, procure a administração."
                          : "A profissão no PEC não define um perfil: a administração precisa ativar esta conta."
                        : storedLabel
                          ? `Perfil já gravado na solicitação: ${storedLabel}.`
                          : proposedLabel
                            ? `Perfil sugerido pela profissão no PEC: ${proposedLabel}.`
                            : "A profissão no PEC não define um perfil automaticamente: escolha o perfil antes de ativar."}
                      {selectedMeta ? ` ${selectedMeta.description}` : ""}
                    </p>
                  </div>
                  <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-foreground pointer-coarse:min-h-11">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary"
                      checked={confirmed.has(request.id)}
                      onChange={event => {
                        const next = new Set(confirmed);
                        if (event.target.checked) next.add(request.id); else next.delete(request.id);
                        setConfirmed(next);
                      }}
                    />
                    Confirmei a identidade e o e-mail deste solicitante.
                  </label>
                  {error && <InlineAlert tone="error" className="p-2">{error}</InlineAlert>}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      disabled={!isConfirmed || !selected || Boolean(busy)}
                      aria-describedby={gateHint ? `request-${request.id}-gate` : undefined}
                      onClick={() => void decide(request, "approve")}
                      className="pointer-coarse:h-11"
                    >
                      <UserCheck className="size-4" /> {busy === request.id ? "Processando…" : "Ativar conta"}
                    </Button>
                    <Button
                      type="button" variant="outline" disabled={Boolean(busy)} onClick={() => setRefuseId(request.id)}
                      className="border-status-danger/40 text-destructive-text hover:bg-status-danger/10 hover:text-destructive-text pointer-coarse:h-11"
                    >
                      <UserX className="size-4" /> Recusar solicitação
                    </Button>
                    {gateHint && <p id={`request-${request.id}-gate`} className="text-xs text-muted-foreground">{gateHint}</p>}
                  </div>
                </div>
              </article>
            </li>
          );
        })}
      </ul>

      <AlertDialog open={Boolean(refuseTarget)} onOpenChange={open => { if (!open && !busy) setRefuseId(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Recusar a solicitação de {refuseTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              A solicitação é removida e a pessoa não poderá entrar com este e-mail. Se ela tiver direito ao acesso, precisará criar a conta de novo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(busy)}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={Boolean(busy)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive hover:brightness-90"
              onClick={event => { event.preventDefault(); if (refuseTarget) void decide(refuseTarget, "reject"); }}
            >
              {refuseTarget && busy === refuseTarget.id ? "Recusando…" : "Recusar solicitação"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Tela de aprovação para quem aprova sem gerir usuários (a enfermeira responsável pela unidade). */
export function PendingApprovalsPage() {
  return (
    <AdminFrame
      title="Aprovar cadastros"
      subtitle="Profissionais que criaram conta e estão lotados na sua unidade no PEC. Confirme a identidade antes de ativar."
      back={false}
      narrow
    >
      <PendingApprovals showEmpty />
    </AdminFrame>
  );
}
