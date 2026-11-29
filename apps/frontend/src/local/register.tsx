import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { SaudeBrasil360Logo } from "@/components/brand/SaudeBrasil360Logo";
import { formatCpf, normalizeCpf, validCpf } from "@shared/cpf";

const PASSWORD_MIN = 12;
const PASSWORD_MAX = 128;

/** Mensagem genérica quando o servidor não devolve JSON (proxy, queda do serviço, página de erro). */
function fallbackMessage(status: number) {
  if (status === 400) return "Confira o CPF, o e-mail e a senha informados.";
  if (status === 403) return "Abra o formulário pelo endereço oficial do SUS Analytics Web.";
  if (status === 429) return "Muitas solicitações agora. Aguarde e tente novamente.";
  if (status === 502 || status === 503 || status === 504) return "O PEC do município está indisponível no momento. Tente novamente em alguns minutos.";
  return "Não foi possível enviar sua solicitação. Tente novamente.";
}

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

function cpfProblem(value: string) {
  const digits = normalizeCpf(value);
  if (!digits) return "Informe o CPF.";
  if (!/^\d{11}$/.test(digits)) return "O CPF precisa ter 11 dígitos.";
  if (!validCpf(digits)) return "CPF inválido: os dígitos verificadores não conferem.";
  return "";
}

export function LocalRegistration() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [cpfError, setCpfError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmationError, setConfirmationError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const cpf = String(values.get("cpf") ?? "");
    const email = String(values.get("email") ?? "").trim();
    const password = String(values.get("password") ?? "");
    const confirmation = String(values.get("confirmation") ?? "");
    const cpfIssue = cpfProblem(cpf);
    const emailIssue = !email ? "Informe o e-mail de acesso." : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "Confira o e-mail informado." : "";
    const passwordIssue = password.length < PASSWORD_MIN || password.length > PASSWORD_MAX
      ? `A senha precisa ter de ${PASSWORD_MIN} a ${PASSWORD_MAX} caracteres.` : "";
    const confirmationIssue = password !== confirmation ? "As senhas precisam ser iguais." : "";
    setCpfError(cpfIssue);
    setEmailError(emailIssue);
    setPasswordError(passwordIssue);
    setConfirmationError(confirmationIssue);
    setMessage("");
    if (cpfIssue || emailIssue || passwordIssue || confirmationIssue) {
      // Leva o foco ao primeiro campo com problema: a mensagem dele é lida junto (aria-describedby).
      const firstInvalid = cpfIssue ? "cpf" : emailIssue ? "email" : passwordIssue ? "password" : "confirmation";
      const field = form.elements.namedItem(firstInvalid);
      if (field instanceof HTMLInputElement) field.focus();
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/local/auth/register", {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpf: normalizeCpf(cpf), email, password }),
      });
      const body = await response.json().catch(() => null) as { message?: unknown } | null;
      const serverMessage = typeof body?.message === "string" && body.message.trim() ? body.message : "";
      if (response.status === 202) {
        setMessage(serverMessage || "Solicitação recebida. A gestão vai confirmar sua identidade e ativar a conta.");
        setSent(true);
        return;
      }
      let text = serverMessage || fallbackMessage(response.status);
      if (response.status === 429) {
        const wait = waitText(response.headers.get("Retry-After"));
        if (wait) text = `${text} Tente novamente em ${wait}.`;
      }
      setMessage(text);
    } catch {
      setMessage("Não foi possível conectar ao serviço. Verifique a conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  // Dica fixa do CPF, lida junto com o erro quando houver: o campo vazio não parece já preenchido (sem placeholder).
  const cpfDescribedBy = cpfError ? "registration-cpf-hint registration-cpf-error" : "registration-cpf-hint";

  return <main className="grid min-h-svh place-items-center bg-background p-4">
    {/* Superfície plana sobre a página (DESIGN Flat-By-Default): borda de 1px, sem sombra de camada. */}
    <Card className="w-full max-w-md overflow-hidden" aria-labelledby="registration-title">
      <div className="sb360-ribbon h-1.5 w-full" />
      <CardHeader className="pb-4">
        <div className="py-2">
          <SaudeBrasil360Logo variant="principal" className="w-[180px]" />
        </div>
        <CardTitle as="h1" id="registration-title" className="text-2xl font-bold leading-[1.2] tracking-[-0.01em]">Criar conta</CardTitle>
        <CardDescription>Informe seu CPF para validar seu vínculo profissional no PEC do município. Perfil e unidades são obtidos automaticamente.</CardDescription>
      </CardHeader>
      <CardContent>{sent ? <div className="space-y-3">
        {/* A única explicação da ativação fica aqui, no fim do cadastro, com quem confirma o vínculo. */}
        <p role="status" className="rounded-lg border border-status-ok/40 bg-status-ok/10 p-3 text-sm text-status-ok-text">{message}</p>
        {/* Próximo passo de quem acabou de pedir a conta: sem o contato, a ativação pode ficar parada na fila. */}
        <div role="note" data-part="registration-activation-notice" className="flex items-start gap-2 rounded-lg border border-status-warn/60 bg-status-warn/15 p-3 text-sm text-status-warn-text">
          <UserCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0">
            <strong className="font-semibold">Próximo passo:</strong> entre em contato com o administrador do PEC do município ou com a enfermeira responsável pela sua unidade e peça a ativação da conta. Até a ativação, a entrada com este e-mail e esta senha não funciona.
          </p>
        </div>
        <Button asChild className="w-full"><Link to="/login">Ir para a tela de entrada</Link></Button>
      </div> : <form onSubmit={submit} className="space-y-4" aria-busy={busy} noValidate>
        <div className="space-y-2">
          <Label htmlFor="registration-cpf">CPF</Label>
          <Input id="registration-cpf" name="cpf" inputMode="numeric" autoComplete="off" maxLength={14} required className="pointer-coarse:h-11"
            aria-invalid={cpfError ? true : undefined} aria-describedby={cpfDescribedBy}
            onChange={event => { event.currentTarget.value = formatCpf(event.currentTarget.value); if (cpfError) setCpfError(""); }}
            onBlur={event => { if (event.currentTarget.value) setCpfError(cpfProblem(event.currentTarget.value)); }} />
          <p id="registration-cpf-hint" className="text-xs text-muted-foreground">Somente números; o formato é aplicado automaticamente.</p>
          {cpfError && <p id="registration-cpf-error" role="alert" className="text-xs text-destructive-text">{cpfError}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="registration-email">E-mail de acesso</Label>
          <Input id="registration-email" name="email" type="email" autoComplete="email" maxLength={254} required className="pointer-coarse:h-11"
            aria-invalid={emailError ? true : undefined} aria-describedby={emailError ? "registration-email-error" : undefined}
            onChange={() => { if (emailError) setEmailError(""); }} />
          {emailError && <p id="registration-email-error" role="alert" className="text-xs text-destructive-text">{emailError}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="registration-password">Senha</Label>
          <PasswordInput id="registration-password" name="password" autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} required className="pointer-coarse:h-11"
            aria-invalid={passwordError ? true : undefined} aria-describedby="registration-password-rule"
            onChange={() => { if (passwordError) setPasswordError(""); }} />
          <p id="registration-password-rule" role={passwordError ? "alert" : undefined} className={`text-xs ${passwordError ? "text-destructive-text" : "text-muted-foreground"}`}>{passwordError || `Use de ${PASSWORD_MIN} a ${PASSWORD_MAX} caracteres. Uma frase longa é mais fácil de lembrar e mais segura.`}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="registration-confirmation">Confirmar senha</Label>
          <PasswordInput id="registration-confirmation" name="confirmation" autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} required className="pointer-coarse:h-11"
            aria-invalid={confirmationError ? true : undefined} aria-describedby={confirmationError ? "registration-confirmation-error" : undefined}
            onChange={() => { if (confirmationError) setConfirmationError(""); }} />
          {confirmationError && <p id="registration-confirmation-error" role="alert" className="text-xs text-destructive-text">{confirmationError}</p>}
        </div>
        {message && <p role="alert" className="text-sm text-destructive-text">{message}</p>}
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Enviando…" : "Criar conta"}</Button>
      </form>}
      {!sent && <Button variant="link" asChild className="mt-4 h-auto min-h-8 w-full py-1 pointer-coarse:min-h-11"><Link to="/login">Voltar para entrar</Link></Button>}
      </CardContent>
    </Card>
  </main>;
}
