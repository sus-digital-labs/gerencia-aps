import type { inferRouterOutputs } from "@trpc/server";
import { ArrowLeft, CalendarDays, CalendarPlus, Clock, Search } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { PecTeamScope } from "@shared/pec-scope";
import type { LocalAppRouter } from "../../../backend/local/index";
import type { PecTeam } from "../../../backend/local/pec-directory";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "./trpc";
import { pecJson } from "./pec";

type Endpoints = inferRouterOutputs<LocalAppRouter>["pecAgenda"];
type AgendaEntry = Endpoints["list"]["local"]["entries"][number];
type Resident = Endpoints["people"]["rows"][number];
type AppointmentFields = { date: string; time: string; durationMinutes: number; workerId: string };
type Editor = { kind: "schedule" } | { kind: "reschedule" | "cancel"; entry: AgendaEntry };
type ApiError = { data?: { code?: string } | null };

const timezone = "America/Bahia";
const civilDate = new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
const monthFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" });
const controlClass = "h-11 min-w-0 border-input focus-visible:ring-ring";
const selectClass = `${controlClass} w-full rounded-md border bg-card px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`;
const primaryClass = "h-11 bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-ring";
const labelClass = "grid min-w-0 gap-1.5 text-sm font-medium text-foreground";
const scopeKey = ({ cnes, ine }: PecTeamScope) => `${cnes}/${ine}`;
const displayDay = (value: string) => value.split("-").reverse().join("/");
const validMonth = (value: string) => /^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(value);
const validDay = (value: string, month: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
  && value.slice(0, 7) === month && value >= `${month}-01` && value <= monthEnd(month);

function todayInBahia() {
  const parts = civilDate.formatToParts();
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join("-");
}

function monthEnd(month: string) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return date.toISOString().slice(0, 10);
}

function selectionParams(scope: PecTeamScope | undefined, month: string, day = "") {
  const params = new URLSearchParams();
  if (scope) {
    params.set("cnes", scope.cnes);
    params.set("ine", scope.ine);
  }
  if (validMonth(month)) params.set("month", month);
  if (day) params.set("date", day);
  return params;
}

function actionError(error: ApiError, action: Editor["kind"]) {
  switch (error.data?.code) {
    case "CONFLICT":
      return action === "cancel"
        ? "A visita foi alterada em outra sessão. Abra novamente a confirmação com os dados atualizados."
        : "O horário conflita com outra visita ou o agendamento foi alterado. Confira a agenda e revise os dados.";
    case "NOT_FOUND":
      return "A visita saiu deste recorte. Consulte a agenda atualizada.";
    case "FORBIDDEN":
      return "Esta sessão precisa de autorização para a equipe e os cadastros selecionados.";
    case "BAD_REQUEST":
      return "Confira os dados da visita e a disponibilidade dos cadastros.";
    case "PRECONDITION_FAILED":
      return "A agenda precisa da cópia PEC configurada nesta instalação.";
    default:
      return "Não foi possível concluir a operação. Consulte a agenda antes de tentar novamente.";
  }
}

function Notice({ children, error = false, action }: { children: ReactNode; error?: boolean; action?: ReactNode }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm ${
      error ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-border bg-muted/40 text-muted-foreground"
    }`}>
      <div role={error ? "alert" : "status"}>{children}</div>
      {action}
    </div>
  );
}

function ResidentPicker({ scope, selected, onSelect, disabled }: {
  scope: PecTeamScope; selected: Resident | null; onSelect: (resident: Resident | null) => void; disabled: boolean;
}) {
  const [term, setTerm] = useState("");
  const searchField = useRef<HTMLInputElement>(null);
  const selectedButton = useRef<HTMLButtonElement>(null);
  const people = trpc.pecAgenda.people.useMutation({ gcTime: 0 });
  const canSearch = term.trim().length >= 2 && !disabled && !people.isPending;

  function search(page: number) {
    if (canSearch) people.mutate({ ...scope, query: term.trim(), page });
  }

  if (selected) return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/10 p-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">Morador selecionado</p>
        <p className="break-words text-sm text-foreground">{selected.name}</p>
        <p className="mt-1 text-xs text-primary">Cadastro local {selected.id}</p>
      </div>
      <Button ref={selectedButton} size="sm" type="button" variant="outline" disabled={disabled} onClick={() => {
        onSelect(null);
        requestAnimationFrame(() => searchField.current?.focus());
      }}>Alterar seleção</Button>
    </div>
  );

  return (
    <fieldset className="grid min-w-0 gap-2 rounded-lg border border-border p-3">
      <legend className="px-1 text-sm font-semibold text-foreground">Morador da equipe</legend>
      <div className="flex flex-wrap items-end gap-2">
        <label className={`${labelClass} flex-1 basis-44`}>
          Nome no cadastro
          <Input ref={searchField} type="search" autoComplete="off" spellCheck={false} maxLength={100}
            value={term} className={controlClass} placeholder="Digite pelo menos duas letras" disabled={disabled}
            onChange={event => { people.reset(); setTerm(event.target.value); }}
            onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); search(1); } }} />
        </label>
        <Button type="button" variant="outline" className="h-11" disabled={!canSearch} onClick={() => search(1)}>
          <Search aria-hidden="true" size={16} /> Buscar
        </Button>
      </div>
      {people.isPending && <p role="status" className="text-sm text-muted-foreground">Consultando o cadastro autorizado…</p>}
      {people.isError && <p role="alert" className="text-sm text-destructive">Não foi possível buscar moradores. Confira a conexão e tente novamente.</p>}
      {people.data && (
        people.data.rows.length === 0 ? <p role="status" className="text-sm text-muted-foreground">Nenhum cadastro autorizado para este nome.</p>
          : <>
            <ul aria-label="Moradores encontrados" className="max-h-52 divide-y divide-border overflow-y-auto rounded-md border border-border">
              {people.data.rows.map(resident => (
                <li key={resident.id}>
                  <button type="button" className="grid min-h-11 w-full gap-0.5 p-2.5 text-left hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                    onClick={() => {
                      onSelect(resident);
                      setTerm("");
                      people.reset();
                      requestAnimationFrame(() => selectedButton.current?.focus());
                    }}>
                    <span className="break-words text-sm font-medium text-foreground">{resident.name}</span>
                    <span className="text-xs text-muted-foreground">Cadastro local {resident.id}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant="outline" size="sm" disabled={people.data.page <= 1 || !canSearch}
                onClick={() => search((people.data?.page ?? 1) - 1)}>Anterior</Button>
              <p aria-live="polite" className="text-sm text-muted-foreground">Página {people.data.page}</p>
              <Button type="button" variant="outline" size="sm" disabled={people.data.page >= 500 || !people.data.hasNextPage || !canSearch}
                onClick={() => search((people.data?.page ?? 1) + 1)}>Próxima</Button>
            </div>
          </>
      )}
    </fieldset>
  );
}

function VisitForm({ scope, entry, initialDate, busy, failed, onClose, onSave }: {
  scope: PecTeamScope; entry?: AgendaEntry; initialDate: string; busy: boolean; failed: string | null; onClose: () => void;
  onSave: (fields: AppointmentFields, recipient?: Resident) => void;
}) {
  const [recipient, setRecipient] = useState<Resident | null>(null);
  const [worker, setWorker] = useState(entry?.worker.id ?? "");
  const workers = trpc.pecAgenda.workers.useQuery(scope, { retry: false, gcTime: 0, refetchOnWindowFocus: false });
  const options = workers.data?.rows ?? [];
  const workerId = options.some(item => item.id === worker) ? worker : !worker && options.length === 1 ? options[0].id : "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !workerId || (!entry && !recipient)) return;
    const fields = new FormData(event.currentTarget);
    onSave({
      date: String(fields.get("date")), time: String(fields.get("time")),
      durationMinutes: Number(fields.get("duration")), workerId,
    }, recipient ?? undefined);
  }

  return (
    <form method="post" onSubmit={submit} className="grid gap-4" aria-busy={busy}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <label className={labelClass}>Dia
          <Input name="date" type="date" min="1000-01-01" max="9999-12-31" required disabled={busy}
            defaultValue={entry?.date ?? initialDate} className={controlClass} />
        </label>
        <label className={labelClass}>Horário
          <Input name="time" type="time" required disabled={busy} defaultValue={entry?.time} className={controlClass} />
        </label>
        <label className={labelClass}>Duração em minutos
          <Input name="duration" type="number" required min={15} max={180} step={1} disabled={busy}
            defaultValue={entry?.durationMinutes ?? 30} className={controlClass} />
        </label>
      </div>
      <label className={labelClass}>Profissional responsável
        <select name="worker" className={selectClass} value={workerId} required disabled={busy || !options.length}
          onChange={event => setWorker(event.target.value)}>
          <option value="">Selecione o profissional</option>
          {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      {workers.isFetching && <p role="status" className="text-sm text-muted-foreground">Consultando os ACS desta equipe…</p>}
      {workers.isError && (
        <Notice error action={<Button variant="outline" size="sm" type="button" disabled={workers.isFetching}
          onClick={() => void workers.refetch()}>Tentar novamente</Button>}>
          A consulta de profissionais ficou indisponível.
        </Notice>
      )}
      {workers.isSuccess && !options.length && <Notice>Nenhum ACS ativo está disponível para programar nesta equipe.</Notice>}
      {entry ? (
        <div className="rounded-lg bg-muted/40 p-3 text-sm">
          <p className="font-medium text-foreground">Morador</p><p className="mt-0.5 break-words text-muted-foreground">{entry.recipient.name}</p>
          {entry.recipient.id && <p className="mt-1 text-xs text-muted-foreground">Cadastro local {entry.recipient.id}</p>}
        </div>
      ) : <ResidentPicker scope={scope} selected={recipient} onSelect={setRecipient} disabled={busy} />}
      {failed && <Notice error>{failed}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !workerId || (!entry && !recipient)} className={primaryClass}>
          {busy ? "Salvando…" : entry ? "Salvar reagendamento" : "Programar visita"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Fechar formulário</Button>
      </div>
    </form>
  );
}

function VisitList({ entries, onEdit, onCancel }: {
  entries: AgendaEntry[]; onEdit: (entry: AgendaEntry, trigger: HTMLButtonElement) => void;
  onCancel: (entry: AgendaEntry, trigger: HTMLButtonElement) => void;
}) {
  return (
    <ul aria-label="Visitas do SUS Analytics Web" className="divide-y divide-border">
      {entries.map(entry => (
        <li key={entry.id} className="grid items-start gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-5">
          <div className="grid min-w-0 gap-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-foreground">
              <Clock aria-hidden="true" size={15} />
              <time dateTime={`${entry.date}T${entry.time}`}>{displayDay(entry.date)} às {entry.time}</time>
              <span className="font-normal text-muted-foreground">· {entry.durationMinutes} min</span>
            </p>
            <p className="break-words font-medium text-foreground">{entry.recipient.name}</p>
            <p className="break-words text-sm text-muted-foreground">Responsável · {entry.worker.name}</p>
          </div>
          {entry.status === "SCHEDULED" ? (
            <div className="flex flex-wrap items-center gap-2">
              {entry.recipient.id && <Button type="button" variant="outline" onClick={event => onEdit(entry, event.currentTarget)}>Reagendar</Button>}
              <Button type="button" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={event => onCancel(entry, event.currentTarget)}>Cancelar visita</Button>
            </div>
          ) : <p className="w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">Cancelada</p>}
        </li>
      ))}
    </ul>
  );
}

function ScopedAgenda({ scope, month, day, defaultDate, onDay, onSaved }: {
  scope: PecTeamScope; month: string; day: string; defaultDate: string; onDay: (value: string) => void;
  onSaved: (message: string, date?: string) => void;
}) {
  const utils = trpc.useUtils();
  const list = trpc.pecAgenda.list.useQuery({ ...scope, month, ...(day ? { date: day } : {}) }, {
    retry: false, gcTime: 0, refetchOnWindowFocus: false,
  });
  const [editor, setEditor] = useState<Editor | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (editor) heading.current?.focus();
  }, [editor]);

  function close() {
    setEditor(null);
    requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus(); });
  }

  async function saved(message: string, date?: string) {
    const months = Array.from(new Set([month, ...(date ? [date.slice(0, 7)] : [])]));
    await Promise.all(months.map(value => utils.pecAgenda.list.invalidate({ ...scope, month: value })));
    close();
    onSaved(message, date);
  }

  function refreshOnConflict(error: ApiError) {
    if (error.data?.code === "CONFLICT" || error.data?.code === "NOT_FOUND") {
      void utils.pecAgenda.list.invalidate({ ...scope, month });
    }
  }

  const schedule = trpc.pecAgenda.schedule.useMutation({
    gcTime: 0, onError: refreshOnConflict,
    onSuccess: (_, input) => saved("Visita programada.", input.date),
  });
  const reschedule = trpc.pecAgenda.reschedule.useMutation({
    gcTime: 0, onError: refreshOnConflict,
    onSuccess: (_, input) => saved("Visita reagendada.", input.date),
  });
  const cancel = trpc.pecAgenda.cancel.useMutation({
    gcTime: 0, onError: refreshOnConflict,
    onSuccess: () => saved("Visita cancelada."),
  });
  const busy = schedule.isPending || reschedule.isPending || cancel.isPending;
  const draftEntry = editor && editor.kind !== "schedule" ? editor.entry : undefined;
  const latestEntry = draftEntry && list.data?.local.entries.find(entry => entry.id === draftEntry.id);
  const changed = Boolean(draftEntry && list.data && (!latestEntry || latestEntry.revision !== draftEntry.revision));
  const error = editor?.kind === "schedule" ? schedule.error : editor?.kind === "reschedule" ? reschedule.error : cancel.error;
  const visibleLocal = list.data?.local.entries ?? [];
  const visiblePec = list.data?.pec.entries ?? [];

  function open(next: Editor, trigger: HTMLButtonElement) {
    if (busy) return;
    opener.current = trigger;
    schedule.reset();
    reschedule.reset();
    cancel.reset();
    setEditor(next);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 sm:px-5">
        <div>
          <h2 className="text-lg font-semibold capitalize text-foreground">{monthFormat.format(new Date(`${month}-01T00:00:00Z`))}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Horários locais da Bahia</p>
        </div>
        <Button type="button" className={primaryClass} disabled={busy} aria-controls={editor ? "agenda-editor" : undefined} aria-expanded={editor?.kind === "schedule"}
          onClick={event => open({ kind: "schedule" }, event.currentTarget)}>
          <CalendarPlus size={17} aria-hidden="true" /> Nova visita
        </Button>
      </div>

      {editor && (
        <section id="agenda-editor" aria-labelledby="agenda-editor-title" className="grid gap-4 rounded-xl border border-primary/30 bg-card p-4 sm:p-5">
          <h2 id="agenda-editor-title" ref={heading} tabIndex={-1} className="rounded-sm text-lg font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
            {editor.kind === "schedule" ? "Programar visita" : editor.kind === "reschedule" ? "Reagendar visita" : "Cancelar visita"}
          </h2>
          {changed && !busy ? (
            <>
              <Notice error>O agendamento foi atualizado. Confira a lista e abra o formulário novamente.</Notice>
              <Button type="button" variant="outline" className="w-fit" onClick={close}>Voltar à lista</Button>
            </>
          ) : editor.kind === "cancel" ? (
            <>
              <p className="text-sm text-muted-foreground">
                Confirme o cancelamento da visita de <strong>{editor.entry.recipient.name}</strong> em {displayDay(editor.entry.date)} às {editor.entry.time}.
              </p>
              {error && <Notice error>{actionError(error, "cancel")}</Notice>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="destructive" disabled={busy} onClick={() =>
                  cancel.mutate({ ...scope, id: editor.entry.id, revision: editor.entry.revision })}>
                  {busy ? "Cancelando…" : "Confirmar cancelamento"}
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={close}>Manter visita</Button>
              </div>
            </>
          ) : (
            <VisitForm key={editor.kind === "schedule" ? "new" : editor.entry.id} scope={scope} entry={draftEntry}
              initialDate={defaultDate} busy={busy} failed={error ? actionError(error, editor.kind) : null} onClose={close}
              onSave={(fields, resident) => {
                if (editor.kind === "reschedule") reschedule.mutate({ ...scope, ...fields, id: editor.entry.id, revision: editor.entry.revision });
                if (editor.kind === "schedule" && resident) schedule.mutate({ ...scope, ...fields, recipientId: resident.id });
              }} />
          )}
        </section>
      )}

      <form key={day} className="flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        const selected = String(new FormData(event.currentTarget).get("day") ?? "");
        if (!selected || validDay(selected, month)) onDay(selected);
      }}>
        <label className={labelClass}>Consultar por dia
          <Input type="date" name="day" min={`${month}-01`} max={monthEnd(month)} defaultValue={day} className={controlClass} />
        </label>
        <Button type="submit" variant="outline" className="h-11">Filtrar dia</Button>
        {day && <Button type="button" variant="ghost" className="h-11" onClick={() => onDay("")}>Limpar o dia</Button>}
      </form>

      {list.isPending && <Notice>Consultando os agendamentos da equipe…</Notice>}
      {list.isError && (
        <Notice error action={<Button variant="outline" type="button" disabled={list.isFetching} onClick={() => void list.refetch()}>Atualizar agenda</Button>}>
          Não foi possível ler a agenda desta equipe.
        </Notice>
      )}
      {list.data && !list.isError && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,0.54fr)]">
          <section aria-labelledby="local-visits-title" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
            <h2 id="local-visits-title" className="border-b border-border p-4 font-semibold text-foreground sm:px-5">Agendamentos locais</h2>
            {visibleLocal.length ? <VisitList entries={visibleLocal}
              onEdit={(entry, trigger) => open({ kind: "reschedule", entry }, trigger)}
              onCancel={(entry, trigger) => open({ kind: "cancel", entry }, trigger)} /> : (
              <p className="p-4 text-sm text-muted-foreground sm:p-5">Nenhuma visita programada {day ? "neste dia" : "nesta competência"}.</p>
            )}
          </section>
          <section aria-labelledby="pec-visits-title" className="min-w-0 overflow-hidden rounded-xl border border-border bg-muted/40">
            <header className="border-b border-border p-4 sm:px-5">
              <h2 id="pec-visits-title" className="font-semibold text-foreground">Registros do PEC</h2>
              <p className="mt-1 text-sm text-muted-foreground">Somente consulta por dia e profissional.</p>
            </header>
            {visiblePec.length ? (
              <ul className="divide-y divide-border">
                {visiblePec.map(entry => (
                  <li className="grid gap-1 p-4 text-sm text-muted-foreground sm:px-5" key={`${entry.date}/${entry.worker.id}`}>
                    <time dateTime={entry.date} className="font-medium">{displayDay(entry.date)}</time>
                    <p className="break-words">{entry.worker.name} · {entry.visits} {entry.visits === 1 ? "visita" : "visitas"}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="p-4 text-sm text-muted-foreground sm:px-5">A cópia do PEC não contém agendamentos neste recorte.</p>}
          </section>
        </div>
      )}
    </>
  );
}

export function LocalVisitAgenda() {
  const [search, setSearch] = useSearchParams();
  const [feedback, setFeedback] = useState<{ key: string; message: string } | null>(null);
  const directory = useQuery({
    queryKey: ["pec-directory", "agenda"],
    queryFn: ({ signal }) => pecJson<{ teams: PecTeam[] }>("directory", new URLSearchParams({ view: "agenda" }), signal),
    retry: false,
  });
  const choices = new Map<string, { scope: PecTeamScope; name: string }>();
  if (directory.data) {
    for (const team of directory.data.teams) choices.set(scopeKey(team), { scope: team, name: team.name });
  }
  const requestedScope = search.has("cnes") || search.has("ine");
  const requestedKey = `${search.get("cnes") ?? ""}/${search.get("ine") ?? ""}`;
  const choice = requestedScope ? choices.get(requestedKey) : choices.size === 1 ? choices.values().next().value : undefined;
  const today = todayInBahia();
  const currentMonth = today.slice(0, 7);
  const month = search.get("month") || currentMonth;
  const requestedDay = search.get("date") ?? "";
  const day = validMonth(month) && validDay(requestedDay, month) ? requestedDay : "";
  const routeParams = selectionParams(choice?.scope, month);
  const suffix = routeParams.size ? `?${routeParams}` : "";
  const activeKey = choice && validMonth(month) ? `${scopeKey(choice.scope)}/${month}` : "";

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const selected = choices.get(String(form.get("team")));
    const value = String(form.get("month"));
    if (selected && validMonth(value)) {
      setFeedback(null);
      setSearch(selectionParams(selected.scope, value, validDay(day, value) ? day : ""));
    }
  }

  return (
    <section aria-labelledby="agenda-title" className="mx-auto grid w-full max-w-6xl gap-5">
      <header className="rounded-2xl bg-primary p-5 text-primary-foreground sm:p-7">
        <nav className="flex flex-wrap gap-x-4" aria-label="Navegação da agenda">
          <Link to={`/acs${suffix}`} className="inline-flex min-h-9 items-center gap-2 rounded-sm text-sm font-medium text-primary-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-foreground">
            <ArrowLeft aria-hidden="true" size={16} /> Gestão de ACS
          </Link>
          <Link to={`/acs/tarefas${suffix}`} className="inline-flex min-h-9 items-center rounded-sm text-sm font-medium text-primary-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-foreground">
            Tarefas de visita
          </Link>
          {choice && (
            <Link to={`/territorio?cnes=${choice.scope.cnes}&ine=${choice.scope.ine}`} className="inline-flex min-h-9 items-center rounded-sm text-sm font-medium text-primary-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-foreground">
              Mapa da equipe
            </Link>
          )}
        </nav>
        <div className="mt-3 flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-primary-foreground/40 bg-card/10 text-primary-foreground">
            <CalendarDays size={22} aria-hidden="true" />
          </span>
          <h1 id="agenda-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">Agenda de visitas</h1>
        </div>
      </header>

      {directory.isError ? (
        <Notice error action={<Button type="button" variant="outline" disabled={directory.isFetching}
          onClick={() => void directory.refetch()}>Tentar novamente</Button>}>
          Não foi possível verificar as equipes autorizadas.
        </Notice>
      ) : directory.isPending ? <Notice>Carregando equipes autorizadas…</Notice>
        : choices.size === 0 ? <Notice>Esta agenda requer autorização para uma equipe e unidade ativas no PEC.</Notice>
          : (
            <form key={`${choice ? scopeKey(choice.scope) : ""}/${month}`} onSubmit={filter}
              className="grid items-end gap-3 rounded-xl border border-border bg-card p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_11rem_auto_auto]">
              <label className={labelClass}>Equipe e unidade autorizadas
                <select name="team" className={selectClass} defaultValue={choice && scopeKey(choice.scope)} required>
                  <option value="">Selecione uma equipe</option>
                  {[...choices].map(([key, item]) => (
                    <option key={key} value={key}>{item.name} · CNES {item.scope.cnes} · INE {item.scope.ine}</option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>Competência
                <Input name="month" type="month" min="1000-01" max="9999-12" pattern="[1-9][0-9]{3}-(0[1-9]|1[0-2])" placeholder="AAAA-MM"
                  defaultValue={validMonth(month) ? month : ""} required className={controlClass} />
              </label>
              <Button type="submit" className={primaryClass}><Search size={16} aria-hidden="true" /> Consultar</Button>
              <Button type="button" variant="outline" className="h-11" onClick={() => {
                setFeedback(null);
                setSearch(selectionParams(choice?.scope, currentMonth));
              }}>Mês atual</Button>
              {requestedScope && !choice && <p className="text-sm text-destructive md:col-span-full" role="alert">Escolha um par de equipe e unidade autorizado.</p>}
              {!validMonth(month) && <p className="text-sm text-destructive md:col-span-full" role="alert">Informe uma competência válida.</p>}
            </form>
          )}
      {feedback?.key === activeKey && <Notice>{feedback.message}</Notice>}
      {choice && activeKey && (
        <ScopedAgenda key={`${activeKey}/${day}`} scope={choice.scope} month={month} day={day}
          defaultDate={day || (month === currentMonth ? today : `${month}-01`)}
          onDay={date => { setFeedback(null); setSearch(selectionParams(choice.scope, month, date)); }}
          onSaved={(message, date) => {
            const selectedMonth = date?.slice(0, 7) ?? month;
            const selectedDay = date && day ? date : day;
            setFeedback({ key: `${scopeKey(choice.scope)}/${selectedMonth}`, message });
            if (selectedMonth !== month || selectedDay !== day) setSearch(selectionParams(choice.scope, selectedMonth, selectedDay));
          }} />
      )}
    </section>
  );
}
