import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { SaudeBrasil360Logo } from "@/components/brand/SaudeBrasil360Logo";
import { localReturnPath } from "@shared/local-navigation";
import { canOpenScreen, landingPath, type AccessSubject } from "@shared/rbac-access";

type LoginNotice = { tone: "error" | "info"; text: string };

/** Retry-After em segundos (ou data HTTP) convertido em texto: "cerca de 3 minutos" ou "20 segundos". */
function waitText(header: string | null) {
  if (!header) return "";
  const asNumber = Number(header);
  const seconds = Number.isFinite(asNumber) ? asNumber : (Date.parse(header) - Date.now()) / 1000;
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  if (seconds < 60) { const value = Math.ceil(seconds); return `${value} ${value === 1 ? "segundo" : "segundos"}`; }
  const minutes = Math.ceil(seconds / 60);
  return `cerca de ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
}

function fallbackMessage(status: number) {
  if (status === 401) return "E-mail ou senha inválidos.";
  if (status === 403) return "Seu acesso ainda não está liberado. Procure a gestão da sua unidade.";
  if (status === 429) return "Aguarde antes de tentar entrar novamente.";
  if (status === 502 || status === 503 || status === 504) return "Login local temporariamente indisponível. Tente novamente em alguns minutos.";
  return "Não foi possível entrar. Tente novamente.";
}

/** Destino após o login: o `next` pedido, se for um caminho local que o perfil pode abrir; senão a primeira tela útil do perfil. */
function destinationFor(profile: AccessSubject | null) {
  if (!profile) return "/";
  const next = new URLSearchParams(window.location.search).get("next");
  if (next) {
    const safe = localReturnPath(next);
    // localReturnPath devolve "/" para um `next` recusado; só vale "/" quando foi isso que se pediu.
    if ((safe !== "/" || next === "/") && canOpenScreen(profile, safe)) return safe;
  }
  return landingPath(profile);
}

export function LocalLogin() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<LoginNotice | null>(null);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const loginError = notice?.tone === "error";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/local/auth/login", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: values.get("email"), password: values.get("password") }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: unknown } | null;
        let text = typeof body?.message === "string" && body.message.trim() ? body.message : fallbackMessage(response.status);
        if (response.status === 429) {
          const wait = waitText(response.headers.get("Retry-After"));
          if (wait) text = `${text} Tente novamente em ${wait}.`;
        }
        // 403 com a senha certa: conta pendente ou inativa. É uma informação, não um erro de digitação.
        setNotice({ tone: response.status === 403 ? "info" : "error", text });
        return;
      }
      const profile = await fetch("/api/local/profile", { cache: "no-store" })
        .then(result => result.ok ? result.json() as Promise<(AccessSubject & { passwordChangeRequired?: boolean }) | null> : null)
        .catch(() => null);
      // Senha temporária: primeiro a pessoa cria a própria senha; depois segue para a tela do perfil.
      window.location.replace(profile?.passwordChangeRequired ? "/trocar-senha" : destinationFor(profile));
    } catch {
      setNotice({ tone: "error", text: "O serviço local está indisponível. Tente novamente." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-svh place-items-center bg-background p-4">
      {/* Superfície plana sobre a página (DESIGN Flat-By-Default): borda de 1px, sem sombra de camada. */}
      <Card className="w-full max-w-sm overflow-hidden" aria-labelledby="login-title">
        <div className="sb360-ribbon h-1.5 w-full" />
        <CardHeader className="pb-4">
          <div className="py-2">
            <SaudeBrasil360Logo variant="principal" className="w-[180px]" />
          </div>
          <CardTitle as="h1" id="login-title" className="text-2xl font-bold leading-[1.2] tracking-[-0.01em]">Entrar</CardTitle>
          <CardDescription>Use seu e-mail e senha para acessar o sistema.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="login-form space-y-4" onSubmit={submit} aria-busy={busy}>
            <div className="space-y-2">
              <Label htmlFor="operator-email">E-mail</Label>
              <Input id="operator-email" name="email" type="email" autoComplete="username" maxLength={254} required className="pointer-coarse:h-11" aria-describedby={loginError ? "login-error" : undefined} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="operator-password">Senha</Label>
              <PasswordInput id="operator-password" name="password" autoComplete="current-password" maxLength={1024} required className="pointer-coarse:h-11" aria-describedby={loginError ? "login-error" : undefined} />
              {/* Recuperação sem e-mail automático: quem gera a senha temporária é a gestão; o próximo acesso pede a nova. */}
              <Button
                type="button"
                variant="link"
                className="h-auto min-h-8 px-0 py-1 pointer-coarse:min-h-11"
                aria-expanded={recoveryOpen}
                aria-controls="login-recovery"
                onClick={() => setRecoveryOpen(open => !open)}
              >
                Esqueci minha senha
              </Button>
              <div id="login-recovery" role="status">
                {recoveryOpen && (
                  <div className="space-y-2 rounded-lg border border-border bg-muted p-3 text-sm text-foreground">
                    <p>A enfermeira responsável pela sua unidade ou a administração do PEC gera uma senha temporária. No próximo acesso você cria a sua.</p>
                    <p className="text-muted-foreground">Se você acabou de criar a conta, o acesso começa depois que a unidade ou a administração confirmar seu vínculo.</p>
                  </div>
                )}
              </div>
            </div>
            {loginError && <p id="login-error" className="text-sm text-destructive-text" role="alert">{notice?.text}</p>}
            {notice?.tone === "info" && <p className="rounded-lg border border-status-warn bg-status-warn/15 p-3 text-sm text-status-warn-text" role="status">{notice.text}</p>}
            <Button className="w-full" type="submit" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</Button>
          </form>
          {/* Conta nova: a ativação é explicada no fim do cadastro; aqui fica só o caminho, alinhado ao formulário. */}
          <p className="mt-4 flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
            <span>Ainda não tem acesso?</span>
            <Button variant="link" className="h-auto min-h-8 px-0 py-1 pointer-coarse:min-h-11" asChild><Link to="/criar-conta">Criar conta</Link></Button>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
