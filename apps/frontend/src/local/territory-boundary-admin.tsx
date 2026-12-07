import "leaflet/dist/leaflet.css";
import { useId, useState, type FormEvent } from "react";
import { MapContainer } from "react-leaflet";
import { Link } from "react-router-dom";
import type { inferRouterOutputs } from "@trpc/server";
import { boundaryUploadBytes, type BoundaryProposal } from "@shared/territory-boundary";
import type { LocalAppRouter } from "../../../backend/local/index";
import TerritoryBoundaryLayer, { territoryBoundaryBounds } from "./territory-boundary-layer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "./trpc";

type Result = inferRouterOutputs<LocalAppRouter>["pecBoundary"];
const settings = { retry: false, refetchOnWindowFocus: false } as const;
const localSelectClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const changeLabel = { added: "Incluída", removed: "Removida", changed: "Alterada" };
const count = new Intl.NumberFormat("pt-BR");
const day = (value: string) => value.slice(0, 10).split("-").reverse().join("/");

function BoundaryImport({ ibge, accept }: { ibge: string; accept: (id: string) => Promise<void> }) {
  const propose = trpc.pecBoundary.propose.useMutation();
  const [failure, setFailure] = useState("");
  const id = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get("geojson");
    setFailure("");
    if (!(file instanceof File) || !file.size || file.size > boundaryUploadBytes - 4096) {
      setFailure("Selecione um arquivo GeoJSON de até 3 MB.");
      return;
    }
    let geojson: BoundaryProposal["geojson"];
    try {
      geojson = JSON.parse(await file.text());
    } catch {
      setFailure("O arquivo não contém um JSON válido.");
      return;
    }
    try {
      const result = await propose.mutateAsync({
        ibge, geojson,
        source: String(values.get("source")),
        validFrom: String(values.get("validFrom")),
        validUntil: String(values.get("validUntil")) || null,
      });
      await accept(result.id);
      form.reset();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Não foi possível salvar a proposta.");
    }
  }

  return (
    <form className="grid gap-4 rounded-xl border bg-card p-4 sm:p-5" onSubmit={submit}>
      <h2 className="text-lg font-semibold">Importar proposta</h2>
      <label htmlFor={`${id}-geo`} className="grid gap-1 text-sm font-medium">
        Arquivo GeoJSON
        <Input id={`${id}-geo`} name="geojson" type="file" accept=".geojson,.json,application/geo+json,application/json" required />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Órgão responsável e identificação da fonte
        <Input name="source" minLength={5} maxLength={240} placeholder="Secretaria de Saúde, edição da malha" required />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">Início da vigência <Input name="validFrom" type="date" required /></label>
        <label className="grid gap-1 text-sm font-medium">Fim da vigência <Input name="validUntil" type="date" /></label>
      </div>
      <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer font-medium">Formato do arquivo</summary>
        <p className="mt-2"><code>FeatureCollection</code> de <code>MultiPolygon</code>, com longitude e latitude em graus. Cada feição informa <code>layer</code>.</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><code>municipio</code> para o limite municipal.</li>
          <li><code>ubs</code> com <code>cnes</code> para a área da unidade.</li>
          <li><code>microarea</code> com <code>cnes</code>, <code>ine</code> e <code>microarea</code> para o perímetro da equipe.</li>
        </ul>
        <p className="mt-2">Mantenha zeros à esquerda nos códigos e envie a malha completa que deve ficar vigente.</p>
      </details>
      {failure && <p role="alert" className="break-words text-sm text-destructive">{failure}</p>}
      <Button type="submit" className="w-fit" disabled={propose.isPending}>{propose.isPending ? "Preparando revisão…" : "Criar proposta"}</Button>
    </form>
  );
}

function BoundaryReview({
  ibge, item, publication, onChange,
}: {
  ibge: string; item: Result["review"]; publication: Result["versions"]["publication"]; onChange: (message: string) => Promise<void>;
}) {
  const [reference, setReference] = useState("");
  const [attested, setAttested] = useState(false);
  const [failed, setFailed] = useState("");
  const approve = trpc.pecBoundary.approve.useMutation();
  const publish = trpc.pecBoundary.publish.useMutation();
  const rollback = trpc.pecBoundary.rollback.useMutation();
  const active = publication.activeId === item.id;
  const stale = publication.revision !== item.baseRevision && !active;
  const pending = approve.isPending || publish.isPending || rollback.isPending;
  const bounds = territoryBoundaryBounds(item.geojson);
  const teamReviews = item.review.scopes;

  async function perform(run: () => Promise<unknown>, message: string) {
    setFailed("");
    try {
      await run();
      await onChange(message);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : "Não foi possível atualizar a malha.");
    }
  }

  return (
    <section className="grid gap-4 rounded-xl border bg-card p-4 sm:p-5" aria-label="Revisão da proposta">
      <header>
        <h2 className="text-lg font-semibold">Revisão da proposta</h2>
        <p className="mt-1 break-words text-sm text-muted-foreground">{item.source} · desde {day(item.validFrom)}{item.validUntil ? ` até ${day(item.validUntil)}` : ""}</p>
        <p className="mt-1 text-xs text-muted-foreground">Versão <code>{item.hash.slice(0, 12)}</code> · importada em {day(item.createdAt)}</p>
      </header>
      {bounds.isValid() && (
        <div className="isolate overflow-hidden rounded-lg border" role="region" aria-label="Prévia dos polígonos">
          <MapContainer bounds={bounds} boundsOptions={{ padding: [20, 20], maxZoom: 15 }} className="h-72 w-full bg-muted"
            attributionControl={false} scrollWheelZoom={false}>
            <TerritoryBoundaryLayer data={item.geojson} />
          </MapContainer>
        </div>
      )}
      <ul aria-label="Alterações de limites" className="grid max-h-48 list-disc gap-1 overflow-y-auto pl-5 text-sm">
        {item.review.changes.map(({ action, layer }) => {
          const label = layer.layer === "municipio" ? "Limite municipal" : layer.layer === "ubs"
            ? `UBS ${layer.cnes}` : `Microárea ${layer.microarea} · ${layer.cnes}/${layer.ine}`;
          return <li key={`${label}/${action}`}>{changeLabel[action]} · {label}</li>;
        })}
        {!item.review.changes.length && <li>A geometria coincide com a versão de base.</li>}
      </ul>
      {teamReviews.length > 0 && (
        <div>
          <h3 className="font-semibold">Comparação com os domicílios do PEC</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Fichas vigentes com coordenadas dos últimos 24 meses até {day(item.review.date)}.
            {item.review.sourceThrough && ` Ficha mais recente em ${day(item.review.sourceThrough)}.`}
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm tabular-nums">
              <thead className="border-b bg-muted/40">
                <tr>{["CNES / INE", "Avaliados", "Coincidem", "Divergem", "Sobreposição", "Sugestão", "Sem cobertura", "Mudariam de cobertura"].map(label =>
                  <th key={label} className="px-2 py-2" scope="col">{label}</th>,
                )}</tr>
              </thead>
              <tbody className="divide-y">
                {teamReviews.map(row => (
                  <tr key={`${row.cnes}/${row.ine}`}>
                    <th scope="row" className="px-2 py-2 font-medium">{row.cnes} / {row.ine}</th>
                    {[row.evaluated, row.agrees, row.conflicting, row.overlapping, row.suggestions, row.outside, row.changedCoverage].map((value, index) =>
                      <td key={index} className="px-2 py-2">{count.format(value)}</td>,
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Use as contagens para revisar a proposta. Os vínculos do PEC continuam sendo a referência cadastral.</p>
        </div>
      )}
      {Boolean(item.review.registrations?.length) && (
        <details>
          <summary className="cursor-pointer font-semibold">Vigência dos cadastros no PEC</summary>
          <p className="mt-1 text-sm text-muted-foreground">Pessoas com vínculo ativo no recorte. Os prazos do MICI e do MICDT são avaliados separadamente em 24 meses.</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm tabular-nums">
              <thead className="border-b bg-muted/40">
                <tr>{["CNES / INE", "Pessoas vinculadas", "MICI atualizado", "MICDT atualizado", "Ambos", "Vínculo ambíguo"].map(label =>
                  <th key={label} className="px-2 py-2" scope="col">{label}</th>,
                )}</tr>
              </thead>
              <tbody className="divide-y">
                {item.review.registrations?.map(row => (
                  <tr key={`${row.cnes}/${row.ine}`}>
                    <th className="px-2 py-2 font-medium" scope="row">{row.cnes} / {row.ine}</th>
                    {[row.linkedPeople, row.recentIndividual, row.recentHousehold, row.both, row.ambiguous].map((value, index) =>
                      <td key={index} className="px-2 py-2">{count.format(value)}</td>,
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {item.approvalReference && <p className="break-words text-sm text-muted-foreground">Homologação registrada · {item.approvalReference}</p>}
      {stale && !item.publishedAt && <p className="text-sm text-amber-800">A publicação mudou desde a importação. Importe o arquivo novamente para revisar a base atual.</p>}
      {!active && !stale && !item.approvedAt && (
        <form className="grid gap-3 border-t pt-4" onSubmit={event => {
          event.preventDefault();
          if (attested) void perform(() => approve.mutateAsync({ ibge, id: item.id, approvalReference: reference, attested: true }), "Aprovação registrada.");
        }}>
          <label className="grid gap-1 text-sm font-medium">
            Referência do ato de homologação municipal
            <Input value={reference} onChange={event => setReference(event.target.value)} minLength={5} maxLength={240} required />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input className="mt-1" type="checkbox" checked={attested} onChange={event => setAttested(event.target.checked)} required />
            Conferi os polígonos e o ato de homologação da coordenação municipal.
          </label>
          <Button className="w-fit" type="submit" disabled={pending || !attested}>Registrar aprovação</Button>
        </form>
      )}
      {!active && !stale && item.approvedAt && (
        <Button className="w-fit" disabled={pending} onClick={() => void perform(() => publish.mutateAsync({ ibge, id: item.id }), "Malha publicada no mapa.")}>
          Publicar malha
        </Button>
      )}
      {active && publication.canRollback && (
        <Button className="w-fit" variant="outline" disabled={pending} onClick={() => {
          if (window.confirm("Reverter a publicação atual da malha?")) {
            void perform(() => rollback.mutateAsync({ ibge, revision: publication.revision }), "Publicação revertida.");
          }
        }}>Reverter publicação</Button>
      )}
      {failed && <p role="alert" className="break-words text-sm text-destructive">{failed}</p>}
    </section>
  );
}

function MunicipalityBoundaries({ ibge }: { ibge: string }) {
  const utils = trpc.useUtils();
  const versions = trpc.pecBoundary.versions.useQuery({ ibge }, settings);
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const id = selected || versions.data?.publication.activeId || versions.data?.versions[0]?.id || "";
  const review = trpc.pecBoundary.review.useQuery({ ibge, id }, { ...settings, enabled: Boolean(id) });

  async function refresh(result: string) {
    await Promise.all([versions.refetch(), id && review.refetch(), utils.pecBoundary.layer.invalidate()]);
    setMessage(result);
  }

  return (
    <div className="mt-5 grid gap-5">
      <BoundaryImport ibge={ibge} accept={async id => {
        setSelected(id);
        await versions.refetch();
        setMessage("Proposta pronta para revisão.");
      }} />
      {message && <p role="status" className="text-sm font-medium text-primary">{message}</p>}
      {versions.isError && <p className="text-sm text-destructive" role="alert">{versions.error.message}</p>}
      {versions.data && (
        <>
          <p className="text-sm font-medium">{versions.data.publication.activeId ? "Existe uma malha publicada." : "Aguardando publicação de uma malha homologada."}</p>
          {versions.data.versions.length > 0 && (
            <label className="grid max-w-2xl gap-1 text-sm font-medium">
              Versão para revisão
              <select value={id} className={localSelectClass} onChange={event => { setSelected(event.target.value); setMessage(""); }}>
                {versions.data.versions.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.id === versions.data.publication.activeId ? "Publicada"
                      : item.publishedAt ? "Histórico" : item.approvedAt ? "Aprovada" : "Proposta"} · {item.source} · {day(item.createdAt)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {review.isError && <p className="text-sm text-destructive" role="alert">{review.error.message}</p>}
          {review.data && <BoundaryReview key={review.data.id} ibge={ibge} item={review.data} publication={versions.data.publication} onChange={refresh} />}
        </>
      )}
    </div>
  );
}

export function LocalBoundaryAdmin() {
  const municipalities = trpc.pecBoundary.municipalities.useQuery(undefined, settings);
  const [selection, setSelection] = useState("");
  const ibge = selection || (municipalities.data?.length === 1 ? municipalities.data[0].ibge : "");
  return (
    <section className="mx-auto min-h-screen max-w-[1600px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <Link to="/territorio/malha-publicada" className="text-sm font-medium text-primary underline underline-offset-4">Voltar à malha publicada</Link>
      <h1 className="text-2xl font-bold tracking-tight text-foreground">Revisão da malha territorial</h1>
      <p className="mt-1 text-sm text-muted-foreground">Importe os perímetros municipais, revise os vínculos com o PEC e publique uma versão homologada.</p>
      {municipalities.isPending && <p className="mt-4 text-sm" role="status">Consultando municípios da cópia do PEC…</p>}
      {municipalities.isError && <p className="mt-4 text-sm text-destructive" role="alert">{municipalities.error.message}</p>}
      {municipalities.data && (
        <label className="mt-5 grid max-w-md gap-1 text-sm font-medium">
          Município da cópia do PEC
          <select className={localSelectClass} value={ibge} onChange={event => setSelection(event.target.value)}>
            <option value="">Selecione o município</option>
            {municipalities.data.map(item => <option key={item.ibge} value={item.ibge}>{item.name} · {item.ibge}</option>)}
          </select>
        </label>
      )}
      {ibge && <MunicipalityBoundaries key={ibge} ibge={ibge} />}
    </section>
  );
}
