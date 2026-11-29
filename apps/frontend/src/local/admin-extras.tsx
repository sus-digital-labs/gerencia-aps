import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Building2, CheckCircle2, ImagePlus, Info, PlugZap, RefreshCw, ShieldAlert, Trash2, Upload } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/indicators/PageHeader";
import { PecErrorNotice } from "@/components/indicators/PecErrorNotice";
import { SectionSkeleton } from "@/components/loading/skeletons";
import type { BrandingMeta } from "../../../backend/local/branding";
import type { loadExternalSystemsInventory, loadFeedbackAlerts } from "../../../backend/local/feedback-admin";
import { pecJson } from "./pec";

type AlertsResponse = Awaited<ReturnType<typeof loadFeedbackAlerts>>;
type ExternalSystemsResponse = Awaited<ReturnType<typeof loadExternalSystemsInventory>>;

function shortDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR");
}

export function FeedbackAlertsPage() {
  const query = useQuery({
    queryKey: ["feedback-admin", "alerts"],
    queryFn: ({ signal }) => pecJson<AlertsResponse>("feedback-admin/alerts", undefined, signal),
    retry: false,
    staleTime: 30_000,
  });

  return (
    <div className="min-h-screen">
      <PageHeader
        title="Atenção Operacional"
        subtitle="Alertas verificáveis do ambiente local, atualidade do PEC e inconsistências cadastrais prioritárias."
        icon={ShieldAlert}
        onRefresh={() => void query.refetch()}
        refreshing={query.isFetching}
        back={{ to: "/feedback/administracao", label: "Voltar para Administração" }}
      />
      <div className="mx-auto max-w-[1200px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
        {query.isPending && <SectionSkeleton />}
        {query.error && <PecErrorNotice error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />}
        {query.data && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Card className="shadow-none"><CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">Ativos sem equipe (município)</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{query.data.counts.noTeam}</p>
              </CardContent></Card>
              <Card className="shadow-none"><CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">Vínculos em INE inativo</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{query.data.counts.invalidTeam}</p>
              </CardContent></Card>
              <Card className="shadow-none"><CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">Eventos posteriores ao óbito</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-destructive-text">{query.data.counts.postDeath}</p>
              </CardContent></Card>
            </div>

            {query.data.alerts.length === 0 ? (
              <Card className="shadow-none"><CardContent className="flex items-center gap-2 p-6 text-sm text-status-ok-text">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                <span>Nenhum alerta operacional pendente nas verificações locais.</span>
              </CardContent></Card>
            ) : (
              <div className="space-y-3">
                {query.data.alerts.map(alert => {
                  const tone = alert.severity === "danger"
                    ? "border-status-danger/40 bg-status-danger/10"
                    : alert.severity === "warn"
                      ? "border-status-warn/60 bg-status-warn/10"
                      : "border-primary/25 bg-accent/40";
                  return (
                    <Card key={alert.id} className={`shadow-none ${tone}`}>
                      <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4">
                        <div className="space-y-1">
                          <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                            {alert.severity === "info" ? <Info className="size-4 text-primary" aria-hidden="true" /> : <AlertTriangle className="size-4 text-status-warn-text" aria-hidden="true" />}
                            <span>{alert.title}</span>
                          </p>
                          <p className="text-xs text-muted-foreground">{alert.detail}</p>
                        </div>
                        {alert.actionHref && (
                          <Button asChild size="sm" variant="outline" className="max-sm:min-h-11">
                            <Link to={alert.actionHref}>{alert.actionLabel ?? "Abrir"}</Link>
                          </Button>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function FeedbackExternalSystemsPage() {
  const query = useQuery({
    queryKey: ["feedback-admin", "external-systems"],
    queryFn: ({ signal }) => pecJson<ExternalSystemsResponse>("feedback-admin/external-systems", undefined, signal),
    retry: false,
    staleTime: 30_000,
  });

  return (
    <div className="min-h-screen">
      <PageHeader
        title="Sistemas Externos e Integrações"
        subtitle="Inventário somente leitura das fontes conectadas, importações manuais e fronteiras operacionais."
        icon={PlugZap}
        onRefresh={() => void query.refetch()}
        refreshing={query.isFetching}
        back={{ to: "/feedback/administracao", label: "Voltar para Administração" }}
      />
      <div className="mx-auto max-w-[1200px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
        {query.isPending && <SectionSkeleton />}
        {query.error && <PecErrorNotice error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />}
        {query.data && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {query.data.systems.map(sys => (
              <Card key={sys.id} className="shadow-none">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">{sys.name}</CardTitle>
                    <Badge variant={sys.status === "connected" || sys.status === "isolated" ? "ok" : sys.status === "connected_stale" ? "warn" : "outline"}>
                      {sys.mode}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <p className="text-foreground">{sys.detail}</p>
                  <p className="text-muted-foreground"><strong>Limite / Fronteira:</strong> {sys.limitation}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function FeedbackBrandingPage() {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [municipalityName, setMunicipalityName] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["local-branding"],
    queryFn: ({ signal }) => pecJson<BrandingMeta>("branding", undefined, signal),
    retry: false,
  });

  const saveMutation = useMutation({
    mutationFn: async (file: File) => {
      setUploadError(null);
      if (file.size > 1024 * 1024) {
        throw new Error("A imagem excede o limite de 1 MiB.");
      }
      const params = new URLSearchParams();
      if (municipalityName.trim()) params.set("municipalityName", municipalityName.trim());
      const res = await fetch(`/api/local/branding?${params.toString()}`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null) as { message?: string } | null;
        throw new Error(err?.message ?? "Arquivo inválido para brasão municipal.");
      }
      return res.json() as Promise<BrandingMeta>;
    },
    onSuccess: () => {
      toast.success("Brasão municipal atualizado no servidor local.");
      if (fileRef.current) fileRef.current.value = "";
      void queryClient.invalidateQueries({ queryKey: ["local-branding"] });
    },
    onError: (err: Error) => {
      setUploadError(err.message);
      toast.error(err.message);
    },
  });

  const removeMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/local/branding", { method: "DELETE", cache: "no-store" });
      if (!res.ok) throw new Error("Não foi possível remover o brasão.");
      return res.json() as Promise<BrandingMeta>;
    },
    onSuccess: () => {
      toast.success("Brasão removido.");
      void queryClient.invalidateQueries({ queryKey: ["local-branding"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="min-h-screen">
      <PageHeader
        title="Alterar Brasão Municipal"
        subtitle="Identidade institucional opcional para relatórios e impressão local (aceita apenas PNG, JPEG ou WebP validados)."
        icon={Building2}
        back={{ to: "/feedback/administracao", label: "Voltar para Administração" }}
      />
      <div className="mx-auto max-w-[960px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
        {query.isPending && <SectionSkeleton />}
        {query.error && <PecErrorNotice error={query.error} onRetry={() => void query.refetch()} />}
        {query.data && (
          <>
            <Card className="shadow-none">
              <CardHeader>
                <CardTitle className="text-base">Brasão atual</CardTitle>
                <CardDescription>
                  Armazenado localmente no servidor da aplicação (fora do PEC e fora do repositório).
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-4 text-sm">
                <div className="flex size-24 items-center justify-center overflow-hidden rounded-xl border bg-muted">
                  {query.data.configured && query.data.imageUrl ? (
                    <img src={query.data.imageUrl} alt="Brasão municipal configurado" className="max-h-full max-w-full object-contain p-2" />
                  ) : (
                    <ImagePlus className="size-8 text-muted-foreground" aria-hidden="true" />
                  )}
                </div>
                <div className="flex-1 space-y-1">
                  <p className="font-semibold text-foreground">
                    {query.data.municipalityName || (query.data.configured ? "Brasão configurado" : "Nenhum brasão personalizado configurado")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {query.data.configured
                      ? `Formato: ${query.data.mimeType} · Atualizado em ${shortDateTime(query.data.updatedAt)}`
                      : "A identidade padrão do Saúde Brasil 360 permanece ativa."}
                  </p>
                </div>
                {query.data.configured && (
                  <Button type="button" variant="outline" size="sm" className="max-sm:min-h-11" disabled={removeMutation.isPending} onClick={() => removeMutation.mutate()}>
                    <Trash2 className="size-4" aria-hidden="true" /> Remover brasão
                  </Button>
                )}
              </CardContent>
            </Card>

            <Card className="shadow-none">
              <CardHeader>
                <CardTitle className="text-base">Enviar novo brasão (PNG, JPEG ou WebP)</CardTitle>
                <CardDescription>
                  Por segurança, arquivos SVG, HTML ou maiores que 1 MiB são recusados pelo servidor.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <label className="block max-w-md space-y-1 text-xs font-semibold text-muted-foreground">
                  Nome do município / secretaria (opcional)
                  <Input
                    value={municipalityName}
                    onChange={e => setMunicipalityName(e.target.value)}
                    placeholder="Ex.: Secretaria Municipal de Saúde"
                    maxLength={80}
                    className="bg-card font-normal text-foreground max-sm:min-h-11"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Selecionar imagem PNG, JPEG ou WebP do brasão"
                    className="block w-full max-w-sm text-sm text-muted-foreground file:mr-3 file:rounded-md file:border file:border-input file:bg-card file:px-3 file:py-1.5 file:text-xs file:font-medium"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="max-sm:min-h-11"
                    disabled={saveMutation.isPending}
                    onClick={() => {
                      const file = fileRef.current?.files?.[0];
                      if (!file) { setUploadError("Selecione uma imagem PNG, JPEG ou WebP."); return; }
                      saveMutation.mutate(file);
                    }}
                  >
                    {saveMutation.isPending ? <RefreshCw className="size-4 animate-spin" aria-hidden="true" /> : <Upload className="size-4" aria-hidden="true" />}
                    Salvar brasão
                  </Button>
                </div>
                {uploadError && (
                  <p role="alert" className="text-xs font-medium text-destructive-text">{uploadError}</p>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
