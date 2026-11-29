import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { SaudeBrasil360Logo } from "@/components/brand/SaudeBrasil360Logo";

/**
 * Primeiro acesso com senha temporária definida pela gestão: a pessoa cria a própria senha antes de seguir.
 * O servidor grava a troca e limpa o estado temporário, então os próximos logins com a senha nova vão direto ao painel.
 */
export function LocalChangePassword() {
  const [busy, setBusy] = useState(false);
  // Erro do servidor (alerta geral) separado dos erros de cada campo, como no cadastro.
  const [error, setError] = useState("");
  const [newPasswordError, setNewPasswordError] = useState("");
  const [confirmationError, setConfirmationError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const newPassword = String(values.get("newPassword") ?? "");
    const confirmPassword = String(values.get("confirmPassword") ?? "");
    const lengthIssue = newPassword.length < 12 || newPassword.length > 128 ? "A nova senha precisa ter de 12 a 128 caracteres." : "";
    const confirmationIssue = !lengthIssue && newPassword !== confirmPassword ? "A confirmação não confere com a nova senha." : "";
    setNewPasswordError(lengthIssue);
    setConfirmationError(confirmationIssue);
    setError("");
    if (lengthIssue || confirmationIssue) {
      // O foco vai ao campo com problema: a mensagem dele é lida junto (aria-describedby).
      const field = form.elements.namedItem(lengthIssue ? "newPassword" : "confirmPassword");
      if (field instanceof HTMLInputElement) field.focus();
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/local/auth/password", {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword, confirmPassword }),
      });
      const body = await response.json().catch(() => null) as { message?: unknown; landing?: unknown } | null;
      if (response.status === 401) { window.location.replace("/login"); return; }
      if (!response.ok) {
        setError(typeof body?.message === "string" && body.message ? body.message : "Não foi possível salvar a nova senha. Tente novamente.");
        return;
      }
      window.location.replace(typeof body?.landing === "string" && body.landing.startsWith("/") ? body.landing : "/");
    } catch {
      setError("O serviço local está indisponível. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    await fetch("/api/local/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.replace("/login");
  }

  return (
    <main className="grid min-h-svh place-items-center bg-background p-4">
      {/* Superfície plana sobre a página (DESIGN Flat-By-Default): borda de 1px, sem sombra de camada. */}
      <Card className="w-full max-w-sm overflow-hidden" aria-labelledby="change-password-title">
        <div className="sb360-ribbon h-1.5 w-full" />
        <CardHeader className="pb-4">
          <div className="py-2"><SaudeBrasil360Logo variant="principal" className="w-[180px]" /></div>
          <CardTitle as="h1" id="change-password-title" className="text-2xl font-bold leading-[1.2] tracking-[-0.01em]">Crie sua nova senha</CardTitle>
          <CardDescription>Você entrou com uma senha temporária definida pela gestão. Para continuar, crie uma senha só sua.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={submit} aria-busy={busy} noValidate>
            <div className="space-y-2">
              <Label htmlFor="new-password">Nova senha</Label>
              <PasswordInput id="new-password" name="newPassword" autoComplete="new-password" minLength={12} maxLength={128} required className="pointer-coarse:h-11"
                aria-invalid={newPasswordError ? true : undefined}
                aria-describedby={error ? "new-password-rule change-password-error" : "new-password-rule"}
                onChange={() => { if (newPasswordError) setNewPasswordError(""); }} />
              <p id="new-password-rule" role={newPasswordError ? "alert" : undefined} className={`text-xs ${newPasswordError ? "text-destructive-text" : "text-muted-foreground"}`}>
                {newPasswordError || "Mínimo de 12 caracteres, diferente da senha temporária."}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">Confirmar nova senha</Label>
              <PasswordInput id="confirm-password" name="confirmPassword" autoComplete="new-password" minLength={12} maxLength={128} required className="pointer-coarse:h-11"
                aria-invalid={confirmationError ? true : undefined}
                aria-describedby={confirmationError ? "confirm-password-error" : undefined}
                onChange={() => { if (confirmationError) setConfirmationError(""); }} />
              {confirmationError && <p id="confirm-password-error" role="alert" className="text-xs text-destructive-text">{confirmationError}</p>}
            </div>
            {error && <p id="change-password-error" className="text-sm text-destructive-text" role="alert">{error}</p>}
            <Button className="w-full" type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar e continuar"}</Button>
          </form>
          <Button variant="link" className="mt-3 h-auto min-h-8 w-full py-1 text-muted-foreground pointer-coarse:min-h-11" type="button" onClick={() => void leave()}>Sair</Button>
        </CardContent>
      </Card>
    </main>
  );
}
