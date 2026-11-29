import { Fragment, useId, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Info, Search, SlidersHorizontal, XCircle } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { feedbackViews, type FeedbackAttendanceHistory, type FeedbackCell, type FeedbackReadId, type FeedbackResult, type FeedbackRow, type RegistrationSummary } from "@shared/feedback-consultas";
import { shiftApsCompetence } from "@shared/aps-competence";
import GlobalFilters from "@/components/filters/GlobalFilters";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GeographicGrid } from "./geographic-grid";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPecNumber, pecPost, usePecScope } from "./pec";
import { StatsRowSkeleton, TableSkeleton } from "@/components/loading/skeletons";
import { EmptyValue, PageHeader, ScrollCue, StackedRows, feedbackBackLabel, feedbackIconFor, feedbackScopedHref, plural, selectClass, type StackedItem } from "./feedback";

const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Bahia"}).format(new Date());
function endOfMonth(month: string) {
  return new Date(Date.parse(shiftApsCompetence(month,1)+"-01T00:00Z")-86400000).toISOString().slice(0,10);
}
const dates = (month:string) => ({start:month+"-01",end:[endOfMonth(month),today()].sort()[0]});
const conditions = {
  all:"Todas (inclui sem CI)",gestante:"Gestação",hipertensao:"Hipertensão arterial",diabetes:"Diabetes",
  asma:"Asma",acamado:"Pessoa acamada",domiciliado:"Pessoa domiciliada",
  no_condition_marked:"CI presente sem condição marcada",ci_missing:"Sem Cadastro Individual (indeterminado)",
};
function display(cell: FeedbackCell | undefined) {
  if (typeof cell==="number") return formatPecNumber.format(cell);
  if (cell && /^\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?$/.test(cell)) {
    const [date,time]=cell.split(" ");
    return date.split("-").reverse().join("/")+(time ? " às "+time : "");
  }
  return cell==="unknown" ? "Não informada" : cell ?? "—";
}
/** Célula de tabela ou de cartão: vazio vira traço com "Não informado" para o leitor de tela. */
function CellValue({ cell }: { cell: FeedbackCell | undefined }) {
  return cell===null || cell===undefined || cell==="" ? <EmptyValue /> : <>{display(cell)}</>;
}
const pagerButton = "min-h-11 sm:min-h-9";

/** Ajuda da coluna ao toque e ao teclado (o title só aparece com mouse parado em cima). */
function ColumnHelp({ label, help }: { label: string; help: string }) {
  return <Popover>
    <PopoverTrigger asChild>
      <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0 text-muted-foreground" aria-label={`Sobre ${label}`}>
        <Info aria-hidden="true" />
      </Button>
    </PopoverTrigger>
    <PopoverContent side="top" className="text-sm">{help}</PopoverContent>
  </Popover>;
}

function RegistrationTabs({summary,list}: {summary:RegistrationSummary;list:ReactNode}) {
  const counts = [["População vinculada",summary.population],["Com CI",summary.individual],
    ["Com CDT",summary.household],["Com CI e CDT",summary.both]] as const;
  const denominator=summary.population;
  const individualOnly=summary.currentIndividual-summary.currentBoth;
  const score=denominator ? 100*(0.75*individualOnly+1.5*summary.currentBoth)/denominator : null;
  return <Tabs defaultValue="list" className="space-y-3">
    <TabsList aria-label="Cadastro individual" className="h-auto w-full flex-wrap justify-start sm:w-auto">
      <TabsTrigger value="list" className="min-h-11 sm:min-h-8">Lista</TabsTrigger><TabsTrigger value="map" className="min-h-11 sm:min-h-8">Mapa</TabsTrigger>
      <TabsTrigger value="percent" className="min-h-11 sm:min-h-8">Percentual</TabsTrigger><TabsTrigger value="score" className="min-h-11 sm:min-h-8">Escore</TabsTrigger>
    </TabsList>
    <TabsContent value="list" className="space-y-3">{list}</TabsContent>
    <TabsContent value="map"><Card><CardContent className="space-y-4 p-4">
      <p className="text-sm">{formatPecNumber.format(summary.locatedHomes)} {plural(summary.locatedHomes,"domicílio","domicílios")} com coordenadas no recorte. Cada ponto do mapa representa um agrupamento.</p>
      <GeographicGrid cells={summary.cells} label="domicílios cadastrados" population="domicílios" />
    </CardContent></Card></TabsContent>
    <TabsContent value="percent"><Card><CardContent className="p-4">
      <Table aria-label="Cobertura de cadastro">
        <TableHeader><TableRow><TableHead>Cadastro</TableHead><TableHead className="text-right">Pessoas</TableHead><TableHead className="text-right">Percentual</TableHead></TableRow></TableHeader>
        <TableBody>{counts.map(([label,count])=><TableRow key={label}><TableCell>{label}</TableCell><TableCell className="text-right tabular-nums">{formatPecNumber.format(count)}</TableCell>
          <TableCell className="text-right tabular-nums">{denominator ? formatPecNumber.format(100*count/denominator)+"%" : "Sem denominador"}</TableCell></TableRow>)}</TableBody>
      </Table>
    </CardContent></Card></TabsContent>
    <TabsContent value="score"><Card><CardContent className="space-y-3 p-4">
      <h2 className="font-semibold">Índice cadastral gerencial</h2>
      <p className="text-2xl font-bold tabular-nums">{score===null ? "Sem denominador" : formatPecNumber.format(score)}</p>
      <p className="max-w-[75ch] text-sm text-muted-foreground">Janela de 24 competências. CI atualizado com CDT ausente ou defasado tem peso 0,75. CI e CDT atualizados têm peso 1,5. Multiplica-se a soma por 100 e divide-se pela população atual do recorte.</p>
      <p className="text-sm text-muted-foreground">CI atualizado sem CDT atualizado <span className="tabular-nums">{formatPecNumber.format(individualOnly)}</span> · Ambos atualizados <span className="tabular-nums">{formatPecNumber.format(summary.currentBoth)}</span>.</p>
      <p className="max-w-[75ch] text-sm text-muted-foreground">O resultado oficial por parâmetro usa a apuração publicada pelo Siaps e depende da competência e da população de referência.</p>
    </CardContent></Card></TabsContent>
  </Tabs>;
}

function OtherAttendances({ attendance,body }: {attendance:string; body:object}) {
  const [page,setPage]=useState(1);
  const request={...body,attendance,page};
  const history=useQuery({
    queryKey:["pec-feedback-attendance",request],
    queryFn:({signal})=>pecPost<FeedbackAttendanceHistory>("feedback/atendimentos-pessoa",request,signal),
    retry:false,refetchOnWindowFocus:false,gcTime:0,
  });
  return <div className="space-y-2">
    {history.isPending && <TableSkeleton rows={3} columns={2} label="Consultando outros atendimentos…" />}
    {history.error && <div role="alert" className="flex flex-wrap items-center gap-2 text-destructive-text">
      <XCircle aria-hidden="true" className="size-4 shrink-0" />{history.error.message}
      <Button type="button" variant="outline" className={`${pagerButton} text-foreground`} onClick={()=>void history.refetch()}>Tentar novamente</Button>
    </div>}
    {history.data && (history.data.total>0 ? <>
      <Table aria-label="Outros atendimentos">
        <TableHeader><TableRow><TableHead>Data e hora</TableHead><TableHead>CNES</TableHead></TableRow></TableHeader>
        <TableBody>{history.data.rows.map(row=><TableRow key={row.id}>
          <TableCell className="tabular-nums">{display(row.data)}</TableCell><TableCell className="tabular-nums">{row.cnes}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
      {history.data.total>30 && <nav aria-label="Paginação de outros atendimentos" className="flex items-center justify-between gap-2 sm:justify-start">
        <Button type="button" variant="outline" className={pagerButton} disabled={page===1 || history.isFetching} onClick={()=>setPage(page-1)}>Anterior</Button>
        <span className="tabular-nums">Página {page}</span>
        <Button type="button" variant="outline" className={pagerButton} disabled={page>=500 || page*30>=history.data.total || history.isFetching} onClick={()=>setPage(page+1)}>Próxima</Button>
      </nav>}
    </> : <p role="status">Nenhum outro atendimento no recorte.</p>)}
  </div>;
}

function Consultas({ view,cnes,ine,month }: {view:FeedbackReadId; cnes:string; ine:string; month:string}) {
  const spec=feedbackViews[view];
  const id=useId();
  const [queryString]=useSearchParams();
  const seed=queryString.get("escola")?.match(/^\d{8}$/)?.[0] ?? "";
  const areaSeed=queryString.get("microarea")?.match(/^(?:\d{2}|unknown)$/)?.[0] ?? "";
  const defaults=dates(month);
  const initial={...defaults,search:view==="pse" ? seed : "",area:areaSeed,worker:"",condition:"all",minAge:"",maxAge:"",
    service:"",vaccine:"",audience:"all"};
  const [fields,setFields]=useState(initial);
  const [submitted,setSubmitted]=useState(initial);
  const [page,setPage]=useState(1);
  const [sort,setSort]=useState(spec.columns[0].key);
  const [descending,setDescending]=useState(false);
  const [expanded,setExpanded]=useState<string>();
  const [showError,setShowError]=useState<string>();
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [periodOpen,setPeriodOpen]=useState(false);
  const benefit=view==="pbf-criancas-mulheres" || view==="pbf-gestantes";
  const body={ cnes,ine,page,sort,descending,start:submitted.start,
    end:spec.filters?.includes("period") || benefit ? submitted.end : today(),
    search:submitted.search,area:submitted.area||undefined,worker:submitted.worker||undefined,condition:submitted.condition,
    service:submitted.service||undefined,vaccine:submitted.vaccine||undefined,audience:submitted.audience,
    minAge:submitted.minAge==="" ? undefined : Number(submitted.minAge),
    maxAge:submitted.maxAge==="" ? undefined : Number(submitted.maxAge),
  };
  if (!spec.filters?.includes("period")) body.start=body.end;
  const data=useQuery({
    queryKey:["pec-feedback-read",view,body],
    placeholderData: keepPreviousData,
    queryFn:({signal})=>pecPost<FeedbackResult>(`feedback/${view}`,body,signal),
    retry:false,refetchOnWindowFocus:false,gcTime:0,
  });
  const update=(key:keyof typeof fields)=>(value:string)=>setFields(previous=>({...previous,[key]:value}));
  // Com keepPreviousData, as linhas da página anterior ficam na tela até a nova chegar: são marcadas e os controles esperam.
  const stale=data.isPlaceholderData;
  const busy=data.isFetching;
  function changeSort(key:string) {
    if (busy) return;
    setDescending(current=>key===sort ? !current : false);
    setSort(key);setPage(1);setExpanded(undefined);
  }
  function changePage(target:number) {
    if (busy) return;
    setPage(target);setExpanded(undefined);
  }

  const hasPeriod=spec.filters?.includes("period") ?? false;
  const periodChanged=fields.start!==defaults.start || fields.end!==defaults.end;
  const showPeriod=periodOpen || periodChanged;
  const ageInvalid=fields.minAge!=="" && fields.maxAge!=="" && Number(fields.maxAge)<Number(fields.minAge);
  const activeFilters=[fields.area,fields.worker,fields.service,fields.vaccine,fields.minAge,fields.maxAge].filter(Boolean).length
    +(fields.condition!=="all" ? 1 : 0)+(fields.audience!=="all" ? 1 : 0)+(hasPeriod && periodChanged ? 1 : 0);
  const hasExtraFilters=(spec.filters?.length ?? 0)>0;
  // No celular, só a busca fica aberta; os demais filtros ficam atrás de "Filtros (n ativos)". A partir de md, tudo à vista.
  const extra=filtersOpen ? "" : "max-md:hidden";

  const result=data.data;
  const detailColumn=result?.rows.some(row=>row.detail);
  const baseParams=new URLSearchParams({cnes,ine,competencia:month});
  const numericKeys=new Set(spec.columns.filter(column=>result?.rows.some(row=>typeof row[column.key]==="number")).map(column=>column.key));
  const titleKey=spec.columns.some(column=>column.key==="nome") ? "nome" : spec.columns[0].key;
  const toggle=(row:FeedbackRow)=>setExpanded(expanded===row.id ? undefined : row.id);
  const expandedDetail=(row:FeedbackRow)=>expanded===row.id && (row.detail || view==="atendimentos-pessoa")
    ? view==="atendimentos-pessoa" ? <OtherAttendances key={row.id} attendance={row.id} body={body} /> : row.detail
    : null;

  function cell(row:FeedbackRow,key:string,stacked=false) {
    const linkClass=stacked
      ? "inline-flex min-h-11 w-full items-center justify-center rounded-md border border-input bg-card px-4 text-sm font-medium text-primary underline underline-offset-4"
      : "font-medium text-primary underline underline-offset-4";
    if (key==="acoes" && row.inep) return <Link className={linkClass} to={`/feedback/pse?${baseParams}&escola=${row.inep}`}>Consultar PSE</Link>;
    if (key==="acoes" && view==="microareas-distritos" && typeof row.area==="string") return <Link className={linkClass}
      to={`/vinculo-acompanhamento/cadastro-individual?${baseParams}&microarea=${encodeURIComponent(row.area)}`}>Consultar pessoas</Link>;
    if (key==="total" && view==="atendimentos-pessoa" && Number(row.total)>0) return <Button type="button" size="sm" variant={stacked ? "outline" : "ghost"}
      className={stacked ? "min-h-11 w-full" : "tabular-nums"}
      aria-label={`Outros atendimentos de ${row.nome ?? "cidadão"}`} aria-expanded={expanded===row.id} onClick={()=>toggle(row)}>
      {stacked ? `Outros atendimentos (${display(row.total)})` : display(row.total)}<ChevronDown aria-hidden="true" />
    </Button>;
    return <CellValue cell={row[key]} />;
  }
  const actionKey=(key:string,row:FeedbackRow)=>key==="acoes" || (key==="total" && view==="atendimentos-pessoa" && Number(row.total)>0);
  const stackedItems:StackedItem[]=(result?.rows ?? []).map(row=>({
    key:row.id,
    title:<CellValue cell={row[titleKey]} />,
    fields:spec.columns.filter(column=>column.key!==titleKey && !actionKey(column.key,row))
      .map(column=>({label:column.label,value:<CellValue cell={row[column.key]} />,numeric:numericKeys.has(column.key)})),
    actions:<>
      {spec.columns.filter(column=>actionKey(column.key,row)).map(column=><Fragment key={column.key}>{cell(row,column.key,true)}</Fragment>)}
      {row.detail && <Button type="button" variant="outline" className="min-h-11 w-full" aria-expanded={expanded===row.id}
        aria-label={`Detalhes de ${row.nome ?? row.equipe ?? "registro"}`} onClick={()=>toggle(row)}>
        {expanded===row.id ? "Ocultar detalhes" : "Ver detalhes"}<ChevronDown aria-hidden="true" />
      </Button>}
    </>,
    detail:expandedDetail(row),
  }));

  const list=result && <>
      <div aria-busy={stale || undefined} className={`space-y-3 transition-opacity ${stale ? "opacity-60" : ""}`}>
      {/* A tabela vem antes dos cartões no DOM: a partir de md é ela que aparece. */}
      <Card className="hidden md:block"><CardContent className="p-0">
        <ScrollCue>
        <Table aria-label={spec.title}>
          <TableHeader><TableRow>
            {spec.columns.map(column=><TableHead key={column.key} scope="col" className={numericKeys.has(column.key) ? "text-right" : undefined}
              aria-sort={sort===column.key ? (descending ? "descending" : "ascending") : undefined}>
              <div className={`flex items-center gap-0.5 ${numericKeys.has(column.key) ? "justify-end" : ""}`}>
                <Button type="button" variant="ghost" size="sm" aria-disabled={busy || undefined}
                  aria-describedby={column.help ? `${id}-help-${column.key}` : undefined}
                  className="h-auto min-h-11 justify-start px-2 sm:min-h-8" onClick={()=>changeSort(column.key)}>
                  {column.label}{sort===column.key && <span aria-hidden="true">{descending?"↓":"↑"}</span>}
                </Button>
                {column.help && <>
                  <span id={`${id}-help-${column.key}`} className="sr-only">{column.help}</span>
                  <ColumnHelp label={column.label} help={column.help} />
                </>}
              </div>
            </TableHead>)}
            {detailColumn && <TableHead scope="col"><span className="sr-only">Detalhes</span></TableHead>}
          </TableRow></TableHeader>
          <TableBody>{result.rows.length ? result.rows.map(row=><Fragment key={row.id}>
            <TableRow>
              {spec.columns.map(({key})=><TableCell key={key}
                className={key==="nome" ? "font-medium" : numericKeys.has(key) ? "text-right tabular-nums" : ""}>
                {cell(row,key)}
              </TableCell>)}
              {detailColumn && <TableCell>{row.detail && <Button type="button" size="icon" variant="ghost"
                aria-label={`Detalhes de ${row.nome ?? row.equipe ?? "registro"}`} aria-expanded={expanded===row.id}
                onClick={()=>toggle(row)}><ChevronDown aria-hidden="true" /></Button>}</TableCell>}
            </TableRow>
            {expandedDetail(row) && <TableRow>
              <TableCell colSpan={spec.columns.length+(detailColumn ? 1 : 0)} className="bg-muted/40 p-0 text-sm">
                {/* O detalhe fica preso à largura visível da tabela, mesmo com a linha rolada para o lado. */}
                <div className="sticky left-0 whitespace-normal p-2" style={{width:"var(--table-visible-w, 100%)"}}>{expandedDetail(row)}</div>
              </TableCell>
            </TableRow>}
          </Fragment>) : <TableRow><TableCell colSpan={spec.columns.length} className="py-5 text-sm text-muted-foreground">
            Nenhum registro encontrado para o recorte selecionado.
          </TableCell></TableRow>}</TableBody>
        </Table>
        </ScrollCue>
      </CardContent></Card>
      {result.rows.length
        ? <StackedRows label={spec.title} items={stackedItems} />
        : <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground md:hidden">Nenhum registro encontrado para o recorte selecionado.</p>}
      </div>
      <nav aria-label="Paginação" className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-end">
        <span role="status" className="tabular-nums sm:order-2">{stale
          ? `Carregando página ${page}…`
          : `Página ${result.page} · ${formatPecNumber.format(result.total)} ${plural(result.total,"resultado","resultados")}`}</span>
        <div className="flex justify-between gap-2 sm:contents">
          <Button type="button" variant="outline" className={`${pagerButton} sm:order-1`} disabled={page===1}
            aria-disabled={busy || undefined} onClick={()=>changePage(page-1)}><ChevronLeft aria-hidden="true" />Anterior</Button>
          <Button type="button" variant="outline" className={`${pagerButton} sm:order-3`} disabled={page>=500 || page*result.pageSize>=result.total}
            aria-disabled={busy || undefined} onClick={()=>changePage(page+1)}>Próxima<ChevronRight aria-hidden="true" /></Button>
        </div>
      </nav>
  </>;
  const formId=`${id}-filtros`;
  return <>
    <form id={formId} className="grid items-start gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4" onSubmit={event=>{
      event.preventDefault();
      if(fields.start>fields.end){setShowError("O início deve ser igual ou anterior ao fim.");setFiltersOpen(true);return;}
      if(ageInvalid){setShowError("A idade máxima deve ser igual ou maior que a idade mínima.");setFiltersOpen(true);return;}
      setShowError(undefined);setExpanded(undefined);setPage(1);
      if(page===1 && Object.keys(fields).every(key=>fields[key as keyof typeof fields]===submitted[key as keyof typeof fields])) void data.refetch();
      else setSubmitted(fields);
    }}>
      <label className="space-y-1 text-sm font-medium">{spec.search ?? "Busca"}
        <Input maxLength={90} value={fields.search} onChange={e=>update("search")(e.target.value)} />
      </label>
      {hasExtraFilters && <Button type="button" variant="outline" className="min-h-11 w-full justify-between md:hidden"
        aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(open=>!open)}>
        <span className="inline-flex items-center gap-2"><SlidersHorizontal aria-hidden="true" />Filtros{activeFilters>0 && ` (${activeFilters} ${plural(activeFilters,"ativo","ativos")})`}</span>
        <ChevronDown aria-hidden="true" className={filtersOpen ? "rotate-180" : undefined} />
      </Button>}
      {hasPeriod && (showPeriod ? <>
        <label className={`space-y-1 text-sm font-medium ${extra}`}>Data inicial
          <Input type="date" required autoFocus={periodOpen} min="2013-01-01" max={fields.end} value={fields.start} aria-describedby={`${id}-start`} onChange={e=>update("start")(e.target.value)} />
          <span id={`${id}-start`} className="block text-xs font-normal text-muted-foreground tabular-nums">Data escolhida: {display(fields.start)}</span>
        </label>
        <label className={`space-y-1 text-sm font-medium ${extra}`}>Data final
          <Input type="date" required min={fields.start} max={view==="agenda" ? undefined : today()} value={fields.end} aria-describedby={`${id}-end`} onChange={e=>update("end")(e.target.value)} />
          <span id={`${id}-end`} className="block text-xs font-normal text-muted-foreground tabular-nums">Data escolhida: {display(fields.end)}</span>
        </label>
      </> : <div className={`space-y-1 text-sm ${extra}`}>
        <p className="font-medium">Período</p>
        <p className="flex min-h-9 flex-wrap items-center gap-x-2 text-muted-foreground">
          <span className="tabular-nums">{display(fields.start)} a {display(fields.end)}</span>
          <span aria-hidden="true">·</span>
          <Button type="button" variant="link" className="h-auto min-h-11 p-0 sm:min-h-0" onClick={()=>setPeriodOpen(true)}>Ajustar período</Button>
        </p>
      </div>)}
      {spec.filters?.includes("area") && <div className={`space-y-1 text-sm font-medium ${extra}`}>
        <label className="block space-y-1">Microárea
          <Input inputMode="numeric" pattern="[0-9]{2}" maxLength={2} aria-describedby={`${id}-area`} disabled={fields.area==="unknown"}
            value={fields.area==="unknown" ? "" : fields.area} onChange={e=>update("area")(e.target.value)} />
        </label>
        <p id={`${id}-area`} className="text-xs font-normal text-muted-foreground">Dois dígitos, como no cadastro do PEC.</p>
        <label className="flex min-h-11 items-center gap-2 font-normal sm:min-h-8">
          <input type="checkbox" className="size-4 accent-primary" checked={fields.area==="unknown"}
            onChange={e=>update("area")(e.target.checked ? "unknown" : "")} />Somente pessoas sem microárea
        </label>
      </div>}
      {spec.filters?.includes("worker") && <label className={`space-y-1 text-sm font-medium ${extra}`}>Profissional
        <Input maxLength={90} value={fields.worker} onChange={e=>update("worker")(e.target.value)} />
      </label>}
      {spec.filters?.includes("service") && <label className={`space-y-1 text-sm font-medium ${extra}`}>Serviço
        <Input maxLength={90} value={fields.service} onChange={e=>update("service")(e.target.value)} />
      </label>}
      {spec.filters?.includes("vaccine") && <label className={`space-y-1 text-sm font-medium ${extra}`}>Imunizante ou dose
        <Input maxLength={90} value={fields.vaccine} onChange={e=>update("vaccine")(e.target.value)} />
      </label>}
      {spec.filters?.includes("audience") && <label className={`space-y-1 text-sm font-medium ${extra}`}>Público-alvo
        <select className={selectClass} value={fields.audience} onChange={e=>update("audience")(e.target.value)}>
          <option value="all">Todas as pessoas</option><option value="children">6 meses a menores de 6 anos</option>
          <option value="older">60 anos ou mais</option>
        </select>
      </label>}
      {spec.filters?.includes("age") && <>
        <label className={`space-y-1 text-sm font-medium ${extra}`}>Idade mínima<Input type="number" inputMode="numeric" min={0} max={fields.maxAge || 130} value={fields.minAge} onChange={e=>update("minAge")(e.target.value)} /></label>
        <label className={`space-y-1 text-sm font-medium ${extra}`}>Idade máxima<Input type="number" inputMode="numeric" min={fields.minAge || 0} max={130} value={fields.maxAge}
          aria-invalid={ageInvalid || undefined} aria-describedby={ageInvalid ? `${id}-age` : undefined} onChange={e=>update("maxAge")(e.target.value)} />
          {ageInvalid && <span id={`${id}-age`} role="alert" className="flex items-start gap-1 text-xs font-normal text-destructive-text">
            <XCircle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />Use uma idade máxima igual ou maior que a mínima.</span>}
        </label>
      </>}
      {spec.filters?.includes("condition") && <label className={`space-y-1 text-sm font-medium ${extra}`}>Condições de saúde
        <select className={selectClass} value={fields.condition} onChange={e=>update("condition")(e.target.value)}>
          {Object.entries(conditions).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
      <Button type="submit" className="min-h-11 self-end md:min-h-9" disabled={data.isFetching}><Search aria-hidden="true" className="size-4" />Buscar</Button>
    </form>
    {showError && <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive-text"><XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{showError}</p>}
    {data.isPending && <TableSkeleton label="Consultando o PEC local…" />}
    {data.isError && <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border bg-card p-3 text-sm text-destructive-text">
      <XCircle aria-hidden="true" className="size-4 shrink-0" />{data.error.message}
      <Button type="button" variant="outline" className={`${pagerButton} text-foreground`} onClick={()=>void data.refetch()}>Tentar novamente</Button>
    </div>}
    {!data.isError && data.data && <>
      <p className="text-sm text-muted-foreground"><CalendarDays aria-hidden="true" className="mr-1 inline size-4" />Fonte PEC local
        {hasPeriod && <span className="tabular-nums">{` · ${display(submitted.start)} a ${display(submitted.end)}`}</span>}
        {data.data.totalEvents!==null && <span className="tabular-nums">{` · ${formatPecNumber.format(data.data.totalEvents)} ${plural(data.data.totalEvents,"registro","registros")}`}</span>}.
      </p>
      {data.data.benefit && <p className="text-sm text-muted-foreground" role="status">
        Vigência {data.data.benefit.term.slice(4)==="01" ? "1º" : "2º"} semestre de {data.data.benefit.term.slice(0,4)}.
        {!data.data.benefit.available && " Nenhum arquivo finalizado desta vigência no PEC do município."}
        {data.data.benefit.available && " O resultado oficial de acompanhamento depende do retorno do programa."}
      </p>}
      {data.data.registration ? <RegistrationTabs summary={data.data.registration} list={list} /> : list}
    </>}
  </>;
}

export function FeedbackConsultaPage({view}: {view:FeedbackReadId}) {
  const spec=feedbackViews[view];
  const scope=usePecScope();
  const {team,month}=scope;
  const showCompetence=spec.filters?.includes("period") || view==="pbf-criancas-mulheres" || view==="pbf-gestantes";
  return <section className="bg-background px-4 py-6 sm:px-8">
    <div className="mx-auto max-w-[1440px] space-y-4">
      <PageHeader back={{ to: feedbackScopedHref(spec.back, scope.linkParams), label: feedbackBackLabel(spec.back) }}
        icon={feedbackIconFor(spec.path)} title={spec.title} note={spec.note} />
      <GlobalFilters filters={scope.filters} onFilterChange={scope.update} units={scope.units}
        teams={scope.unitTeams.map(t=>({id:t.ine,name:t.name}))} onReset={scope.reset} pecScope hidePeriod={!showCompetence} maxCompetence={scope.currentMonth} />
      {scope.directory.isPending && <StatsRowSkeleton count={3} label="Carregando unidades e equipes…" />}
      {scope.directory.error && <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive-text"><XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{scope.directory.error.message}</p>}
      {team && month ? <Consultas key={`${view}/${team.cnes}/${team.ine}/${month}`} view={view} cnes={team.cnes} ine={team.ine} month={month} />
        : scope.directory.isSuccess && <p role="status">Nenhuma equipe ativa está disponível para o perfil.</p>}
    </div>
  </section>;
}
