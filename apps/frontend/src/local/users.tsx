import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AlertCircle, CheckCircle2, Clock, Copy, Eye, EyeOff, KeyRound, Lock, MessageCircle, Pencil, Plus, Search, ShieldCheck, Trash2, UserCheck, X,
} from "lucide-react";
import { DEFAULT_RBAC_MATRIX, RBAC_PROFILES, getRbacProfileLabel, type RbacProfileId } from "@shared/rbac";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableSkeleton } from "@/components/loading/skeletons";
import { cn } from "@/lib/utils";
import type { listLocalUsers } from "../../../backend/local/users";
import { pecJson } from "./pec";
import { InlineAlert, PendingApprovals } from "./pending-approvals";

/** canManage: a gestão de unidade só edita contas inteiramente nas suas unidades (o servidor também confere). */
type UsersList = (Awaited<ReturnType<typeof listLocalUsers>>[number] & { canManage?: boolean })[];
type LocalUser = UsersList[number];
/** A mesma conta aparece na tabela (md+) e no cartão do celular; ids e grupos de rádio levam a variante. */
type RowVariant = "table" | "list";
type DirectoryData = { teams: { cnes: string; unitName: string }[] };
type RegistrationDraft = { name: string; email: string; profession: string; cnes: string };
/** Resultado do último salvamento de uma conta, mostrado na própria linha, ao lado do botão. */
type RowFeedback = { tone: "error" | "success"; text: string };
/** Orientação para a gestão repassar a senha ao profissional: ela vale só para o próximo acesso. */
const TEMPORARY_PASSWORD_HINT = "Repasse ao profissional. No próximo acesso ele cria a própria senha; a temporária vale por 72 horas.";
/** Senha recém-definida, exibida oculta num bloco próprio até a gestão copiar ou fechar (tela compartilhada ou projetada). */
type TemporaryPassword = { name: string; password: string };
type RowDraft = {
  rbacProfileId: RbacProfileId;
  status: "active" | "inactive";
  password: string;
  notifyWhatsApp: boolean;
  phone: string;
};

const PAGE_SIZE = 10;
const selectCls = "h-9 w-full rounded-md border border-input bg-background px-2.5 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50 md:text-sm";
/** Rótulo visível dos campos no cartão do celular; o nome acessível vem do aria-label de cada controle. */
const fieldLabelCls = "text-xs font-semibold text-muted-foreground";
/** Perfis que gerem usuários ou permissões: dar um deles a alguém pede confirmação. */
const ADMIN_PERMISSION_KEYS = ["admin:users", "admin:permissions"];
function isAdminLevel(id: RbacProfileId) {
  return (DEFAULT_RBAC_MATRIX[id] ?? []).some(key => ADMIN_PERMISSION_KEYS.includes(key));
}

function generateStrongPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = new Uint32Array(14);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, value => alphabet[value % alphabet.length]).join("");
}

export function LocalUsers() {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive" | "pending">("all");
  const [profileFilter, setProfileFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [showNew, setShowNew] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [savedId, setSavedId] = useState<string>("");
  const [rowFeedback, setRowFeedback] = useState<Record<string, RowFeedback>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>("");
  const [confirmSaveId, setConfirmSaveId] = useState<string>("");
  const [editId, setEditId] = useState("");
  const [editDraft, setEditDraft] = useState<RegistrationDraft>({ name: "", email: "", profession: "", cnes: "" });
  const [editError, setEditError] = useState("");
  const [temporary, setTemporary] = useState<TemporaryPassword | null>(null);
  const [showTemporary, setShowTemporary] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [revealedRow, setRevealedRow] = useState("");
  /** Contas em que a gestão abriu "Redefinir senha": o campo só aparece quando é para usar. */
  const [resetRows, setResetRows] = useState<Set<string>>(() => new Set());
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [tableOverflow, setTableOverflow] = useState(false);
  const temporaryRef = useRef<HTMLElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newCpf, setNewCpf] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newProfession, setNewProfession] = useState("Enfermeiro(a)");
  const [newProfileId, setNewProfileId] = useState<RbacProfileId>("enfermeiro");
  const [newCnes, setNewCnes] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newWhatsApp, setNewWhatsApp] = useState(false);

  // Numa tela compartilhada ou projetada, a senha exibida volta a ficar oculta sozinha.
  useEffect(() => {
    if (!showTemporary) return;
    const timer = window.setTimeout(() => setShowTemporary(false), 30_000);
    return () => window.clearTimeout(timer);
  }, [showTemporary]);

  // A senha nova aparece no topo: o foco vai até ela, para quem salvou uma linha lá embaixo não perder o aviso.
  useEffect(() => {
    if (temporary) temporaryRef.current?.focus();
  }, [temporary]);

  const query = useQuery({ queryKey: ["local-users"], queryFn: () => pecJson<UsersList>("users"), retry: false, staleTime: 0 });
  const dirQuery = useQuery({ queryKey: ["local-users-directory"], queryFn: () => pecJson<DirectoryData>("directory"), retry: false, staleTime: 60_000 });

  const units = useMemo(() => {
    const map = new Map<string, string>();
    for (const team of dirQuery.data?.teams ?? []) {
      if (!map.has(team.cnes)) map.set(team.cnes, team.unitName);
    }
    return [...map.entries()].map(([cnes, unitName]) => ({ cnes, unitName }));
  }, [dirQuery.data]);

  const users = useMemo(() => query.data ?? [], [query.data]);
  // Quem espera há mais tempo aparece primeiro; solicitações sem data ficam por último.
  const pendingUsers = useMemo(() => users
    .filter(user => user.status === "pending")
    .map(user => ({ user, created: user.createdAt ? Date.parse(user.createdAt) : Number.NaN }))
    .sort((a, b) => (Number.isFinite(a.created) ? a.created : Infinity) - (Number.isFinite(b.created) ? b.created : Infinity))
    .map(entry => entry.user), [users]);
  const counts = useMemo(() => ({
    total: users.length,
    active: users.filter(user => user.status === "active").length,
    pending: pendingUsers.length,
    inactive: users.filter(user => user.status === "inactive").length,
  }), [users, pendingUsers]);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return users.filter(user => {
      if (statusFilter !== "all" && user.status !== statusFilter) return false;
      if (profileFilter !== "all" && user.rbacProfileId !== profileFilter) return false;
      if (!term) return true;
      return (
        user.name.toLowerCase().includes(term) ||
        user.email.toLowerCase().includes(term) ||
        user.profession.toLowerCase().includes(term) ||
        user.cnes.includes(term) ||
        (user.cpfMasked ?? "").toLowerCase().includes(term)
      );
    });
  }, [users, search, statusFilter, profileFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filteredUsers.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  // Janela de páginas: primeira, vizinhas da atual e última.
  const pageNumbers = [...new Set([1, currentPage - 1, currentPage, currentPage + 1, totalPages])]
    .filter(n => n >= 1 && n <= totalPages)
    .sort((a, b) => a - b);
  const deleteTarget = users.find(user => user.id === confirmDeleteId) ?? null;

  function baseDraft(user: LocalUser): RowDraft {
    return {
      rbacProfileId: user.rbacProfileId,
      status: user.status === "inactive" ? "inactive" : "active",
      password: "",
      notifyWhatsApp: Boolean(user.notifyWhatsApp),
      phone: user.phone ?? "",
    };
  }

  function rowDraft(user: LocalUser): RowDraft {
    return drafts[user.id] ?? baseDraft(user);
  }

  /** Há algo nesta conta que ainda não foi gravado no servidor. */
  function isDirty(user: LocalUser) {
    const draft = drafts[user.id];
    if (!draft) return false;
    const base = baseDraft(user);
    const pending = user.status === "pending";
    return Boolean(draft.password.trim()) || draft.notifyWhatsApp !== base.notifyWhatsApp || draft.phone !== base.phone
      || (!pending && (draft.rbacProfileId !== base.rbacProfileId || draft.status !== base.status));
  }
  const dirtyCount = users.filter(isDirty).length;
  const hasDirty = dirtyCount > 0;

  // Rascunhos não salvos: o navegador pergunta antes de fechar ou recarregar, e os links da aplicação pedem confirmação.
  useEffect(() => {
    if (!hasDirty) return;
    const message = "Há alterações de usuários não salvas. Sair desta tela e descartá-las?";
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [hasDirty]);

  // A dica de rolagem só aparece quando a tabela realmente passa da largura disponível.
  const hasRows = pageRows.length > 0;
  useEffect(() => {
    const table = tableRef.current;
    const scroller = table?.parentElement;
    if (!table || !scroller || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setTableOverflow(table.scrollWidth > scroller.clientWidth + 1));
    observer.observe(scroller);
    observer.observe(table);
    return () => observer.disconnect();
  }, [hasRows]);

  function setRowMessage(id: string, message: RowFeedback | null) {
    setRowFeedback(previous => {
      if (!message && !(id in previous)) return previous;
      const next = { ...previous };
      if (message) next[id] = message; else delete next[id];
      return next;
    });
  }

  function patchDraft(id: string, user: LocalUser, patch: Partial<RowDraft>) {
    setSavedId(previous => (previous === id ? "" : previous));
    setRowMessage(id, null);
    setDrafts(previous => ({ ...previous, [id]: { ...rowDraft(user), ...patch } }));
  }

  function announceTemporaryPassword(name: string, password: string) {
    setTemporary({ name, password });
    setShowTemporary(false);
    setCopyError("");
  }

  function dismissTemporaryPassword() {
    setTemporary(null);
    setShowTemporary(false);
    setCopyError("");
  }

  async function copyTemporaryPassword() {
    if (!temporary) return;
    try {
      await navigator.clipboard.writeText(temporary.password);
      const name = temporary.name;
      dismissTemporaryPassword();
      setNotice(`Senha temporária de ${name} copiada. ${TEMPORARY_PASSWORD_HINT}`);
    } catch {
      setCopyError("Não foi possível copiar neste navegador. Use Mostrar e repasse a senha ao profissional.");
    }
  }

  async function createUser(event: FormEvent) {
    event.preventDefault();
    const targetCnes = newCnes || units[0]?.cnes || "";
    if (!targetCnes) {
      setError("Nenhuma unidade ativa disponível para vínculo.");
      return;
    }
    const createdName = newName;
    const createdPassword = newPassword;
    const profileLabel = getRbacProfileLabel(newProfileId);
    setBusy("create");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/local/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          profession: newProfession,
          rbacProfileId: newProfileId,
          cnes: targetCnes,
          password: newPassword,
          ...(newCpf.trim() ? { cpf: newCpf.trim() } : {}),
          ...(newPhone.trim() ? { phone: newPhone.trim() } : {}),
          notifyWhatsApp: newWhatsApp,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message ?? "Não foi possível cadastrar o usuário.");
      setNewName("");
      setNewEmail("");
      setNewCpf("");
      setNewPhone("");
      setNewPassword("");
      setNewWhatsApp(false);
      setShowNewPassword(false);
      setShowNew(false);
      setNotice(`Usuário ${body?.name ?? createdName} cadastrado com o perfil de acesso ${profileLabel}.`);
      announceTemporaryPassword(body?.name ?? createdName, createdPassword);
      await query.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao cadastrar o usuário.");
    } finally {
      setBusy("");
    }
  }

  /** Inativar a conta ou dar um perfil que gere usuários e permissões pede confirmação antes de salvar. */
  function saveRisks(user: LocalUser, draft: RowDraft) {
    const pending = user.status === "pending";
    return {
      inactivating: !pending && draft.status === "inactive" && user.status !== "inactive",
      adminProfile: !pending && draft.rbacProfileId !== user.rbacProfileId && isAdminLevel(draft.rbacProfileId),
    };
  }

  function requestSave(user: LocalUser) {
    const risks = saveRisks(user, rowDraft(user));
    if (risks.inactivating || risks.adminProfile) setConfirmSaveId(user.id);
    else void saveRow(user);
  }

  async function saveRow(user: LocalUser) {
    const draft = rowDraft(user);
    setBusy(user.id);
    setError("");
    setNotice("");
    setSavedId("");
    setRowMessage(user.id, null);
    try {
      const payload: Record<string, unknown> = {
        notifyWhatsApp: draft.notifyWhatsApp,
        phone: draft.phone,
      };
      // O perfil de uma solicitação é definido na ativação; nas demais contas, só envia quando a gestão o muda.
      if (user.status !== "pending" && draft.rbacProfileId !== user.rbacProfileId) payload.rbacProfileId = draft.rbacProfileId;
      if (user.status !== "pending") payload.status = draft.status;
      if (draft.password.trim()) payload.password = draft.password;

      const response = await fetch(`/api/local/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message ?? "Não foi possível salvar as alterações.");
      setDrafts(previous => {
        const copy = { ...previous };
        delete copy[user.id];
        return copy;
      });
      setResetRows(previous => {
        if (!previous.has(user.id)) return previous;
        const next = new Set(previous);
        next.delete(user.id);
        return next;
      });
      setSavedId(user.id);
      setRevealedRow(previous => (previous === user.id ? "" : previous));
      setRowMessage(user.id, { tone: "success", text: `Alterações de ${user.name} salvas.` });
      if (draft.password.trim()) announceTemporaryPassword(user.name, draft.password);
      await query.refetch();
    } catch (err) {
      setRowMessage(user.id, { tone: "error", text: err instanceof Error ? err.message : "Falha ao salvar alterações." });
    } finally {
      setBusy("");
      setConfirmSaveId("");
    }
  }

  function openEdit(user: LocalUser) {
    setEditDraft({ name: user.name, email: user.email, profession: user.profession, cnes: user.cnes });
    setEditId(user.id);
    setEditError("");
    setError("");
    setNotice("");
  }

  /** Corrige nome, e-mail, profissão e unidade. Mudar o e-mail gera uma senha temporária, porque a senha é ligada ao e-mail. */
  async function saveRegistration(user: LocalUser) {
    const payload: Record<string, string> = {};
    const name = editDraft.name.trim();
    const email = editDraft.email.trim().toLowerCase();
    const profession = editDraft.profession.trim();
    if (name && name !== user.name) payload.name = name;
    if (email && email !== user.email) payload.email = email;
    if (profession && profession !== user.profession) payload.profession = profession;
    if (editDraft.cnes && editDraft.cnes !== user.cnes) payload.cnes = editDraft.cnes;
    if (!Object.keys(payload).length) { setEditId(""); return; }
    const password = payload.email ? generateStrongPassword() : "";
    if (password) payload.password = password;
    setBusy(`edit-${user.id}`);
    setEditError("");
    try {
      const response = await fetch(`/api/local/users/${user.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message ?? "Não foi possível corrigir o cadastro.");
      setEditId("");
      setRowMessage(user.id, { tone: "success", text: `Cadastro de ${name || user.name} corrigido.` });
      if (password) announceTemporaryPassword(name || user.name, password);
      await query.refetch();
    } catch (err) {
      // O erro aparece dentro do diálogo, que continua aberto com o que foi digitado.
      setEditError(err instanceof Error ? err.message : "Falha ao corrigir o cadastro.");
    } finally {
      setBusy("");
    }
  }

  async function removeUser(user: LocalUser) {
    setBusy(user.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/local/users/${user.id}`, { method: "DELETE" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message ?? "Não foi possível excluir o usuário.");
      setNotice(`Usuário ${user.name} removido.`);
      await query.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao excluir o usuário.");
    } finally {
      setBusy("");
      // Fecha a confirmação também na falha, para o aviso de erro ficar visível na tela.
      setConfirmDeleteId("");
    }
  }

  function whatsAppHref(user: LocalUser, phone: string) {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) return null;
    const intl = digits.startsWith("55") ? digits : `55${digits}`;
    const text = `Olá, ${user.name}! Seu acesso ao sistema Saúde Brasil 360 (${user.email}) foi atualizado.`;
    return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
  }

  /** Abre o campo de senha da conta e leva o foco a ele na variante visível (tabela ou cartão). */
  function openPasswordReset(user: LocalUser) {
    setResetRows(previous => new Set(previous).add(user.id));
    window.requestAnimationFrame(() => {
      const fields = document.querySelectorAll<HTMLInputElement>(`input[data-reset-password="${CSS.escape(user.id)}"]`);
      [...fields].find(field => field.offsetParent !== null)?.focus();
    });
  }

  function cancelPasswordReset(user: LocalUser) {
    patchDraft(user.id, user, { password: "" });
    setRevealedRow(previous => (previous === user.id ? "" : previous));
    setResetRows(previous => {
      const next = new Set(previous);
      next.delete(user.id);
      return next;
    });
  }

  /*
   * Controles de cada conta, compartilhados pela tabela (md+) e pelo cartão empilhado do celular.
   * São funções simples (não componentes) para o campo em edição não perder o foco a cada tecla.
   */

  function pecLinks(user: LocalUser) {
    return user.pecIdentity ? (
      <details className="mt-1 text-xs">
        <summary className="cursor-pointer py-0.5 font-medium text-primary">Vínculos PEC (<span className="tabular-nums">{user.pecIdentity.assignments.length}</span>)</summary>
        <ul className="mt-1 space-y-1 text-muted-foreground">
          {user.pecIdentity.assignments.map((assignment, idx) => (
            <li key={idx}>{assignment.unit} · CNES <span className="tabular-nums">{assignment.cnes}</span>{assignment.ine ? <> · INE <span className="tabular-nums">{assignment.ine}</span></> : ""}</li>
          ))}
        </ul>
      </details>
    ) : (
      <p className="mt-0.5 text-xs text-muted-foreground">Vínculo local · CNES <span className="tabular-nums">{user.cnes}</span></p>
    );
  }

  function superadminBadge(user: LocalUser) {
    return user.superadmin ? (
      <Badge className="mt-1" title="Superadmin concedido pelo servidor: todas as unidades e todos os perfis.">
        <ShieldCheck aria-hidden="true" />Superadmin
      </Badge>
    ) : null;
  }

  function dirtyChip(user: LocalUser) {
    return isDirty(user) ? <Badge variant="warn" className="mt-1"><Clock aria-hidden="true" />Não salvo</Badge> : null;
  }

  function profileField(user: LocalUser, draft: RowDraft, variant: RowVariant) {
    const pending = user.status === "pending";
    const hintId = `user-${variant}-${user.id}-profile-hint`;
    return (
      <>
        <select
          aria-label={`Perfil de acesso de ${user.name}`}
          className={selectCls}
          disabled={pending}
          aria-describedby={pending ? hintId : undefined}
          value={draft.rbacProfileId}
          onChange={e => patchDraft(user.id, user, { rbacProfileId: e.target.value as RbacProfileId })}
        >
          {RBAC_PROFILES.map(profile => <option key={profile.id} value={profile.id}>{profile.label}</option>)}
        </select>
        {pending && <p id={hintId} className="mt-1 text-xs text-muted-foreground">Defina o perfil na ativação da solicitação.</p>}
      </>
    );
  }

  function statusField(user: LocalUser, draft: RowDraft) {
    return (
      <>
        {user.status === "pending" ? (
          <Badge variant="warn"><Clock aria-hidden="true" />Pendente</Badge>
        ) : (
          <select
            aria-label={`Status de ${user.name}`}
            className={selectCls}
            value={draft.status}
            onChange={e => patchDraft(user.id, user, { status: e.target.value as "active" | "inactive" })}
          >
            <option value="active">Ativo</option>
            <option value="inactive">Inativo</option>
          </select>
        )}
        {user.mustChangePassword && (() => {
          const deadline = user.temporaryPasswordExpiresAt ? Date.parse(user.temporaryPasswordExpiresAt) : Number.NaN;
          const expired = !Number.isFinite(deadline) || deadline <= Date.now();
          return expired ? (
            <Badge variant="danger" className="mt-1" title="A senha temporária expirou: defina uma nova para o profissional entrar.">
              <KeyRound aria-hidden="true" />Senha temporária expirada
            </Badge>
          ) : (
            <Badge variant="info" className="mt-1" title={`O profissional ainda não criou a própria senha. Vale até ${new Date(deadline).toLocaleString("pt-BR")}.`}>
              <KeyRound aria-hidden="true" />Senha temporária
            </Badge>
          );
        })()}
      </>
    );
  }

  function passwordField(user: LocalUser, draft: RowDraft, variant: RowVariant) {
    const opened = resetRows.has(user.id) || Boolean(draft.password);
    if (!opened) {
      return (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Redefinir senha de ${user.name}`}
          onClick={() => openPasswordReset(user)}
          className="h-9 text-sm pointer-coarse:h-11"
        >
          <KeyRound aria-hidden="true" /> Redefinir senha
        </Button>
      );
    }
    const revealed = revealedRow === user.id;
    const hintId = `user-${variant}-${user.id}-password-hint`;
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <Input
            type={revealed ? "text" : "password"}
            autoComplete="new-password"
            spellCheck={false}
            data-reset-password={user.id}
            aria-label={`Senha temporária para ${user.name}`}
            aria-describedby={hintId}
            placeholder="Nova senha"
            minLength={12}
            maxLength={128}
            value={draft.password}
            onChange={e => patchDraft(user.id, user, { password: e.target.value })}
            className="h-9 min-w-0 text-base tabular-nums md:text-sm"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-pressed={revealed}
            aria-label={`Mostrar senha temporária de ${user.name}`}
            title={revealed ? "Ocultar senha" : "Mostrar senha"}
            onClick={() => setRevealedRow(revealed ? "" : user.id)}
            className="size-9 shrink-0 pointer-coarse:size-11"
          >
            {revealed ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="Gerar senha forte"
            aria-label={`Gerar senha forte para ${user.name}`}
            onClick={() => patchDraft(user.id, user, { password: generateStrongPassword() })}
            className="size-9 shrink-0 pointer-coarse:size-11"
          >
            <KeyRound aria-hidden="true" />
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <p id={hintId} className="text-xs text-muted-foreground">Mínimo de 12 caracteres.</p>
          <button
            type="button"
            aria-label={`Cancelar a redefinição de senha de ${user.name}`}
            onClick={() => cancelPasswordReset(user)}
            className="min-h-8 rounded-sm text-xs font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
          >
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  function whatsAppField(user: LocalUser, draft: RowDraft, variant: RowVariant) {
    const waUrl = draft.notifyWhatsApp ? whatsAppHref(user, draft.phone) : null;
    // Nomes distintos por variante: os dois grupos de rádio da mesma conta não podem se desmarcar.
    const group = variant === "table" ? `wa-${user.id}` : `wa-list-${user.id}`;
    const optionCls = "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md px-2 text-sm hover:bg-muted pointer-coarse:min-h-11";
    return (
      <fieldset className="min-w-0">
        <legend className="sr-only">Informar {user.name} pelo WhatsApp?</legend>
        <div className="flex items-center gap-1">
          <label className={optionCls}>
            <input type="radio" className="size-4 accent-primary" name={group} checked={draft.notifyWhatsApp === true} onChange={() => patchDraft(user.id, user, { notifyWhatsApp: true })} />
            Sim
          </label>
          <label className={optionCls}>
            <input type="radio" className="size-4 accent-primary" name={group} checked={draft.notifyWhatsApp === false} onChange={() => patchDraft(user.id, user, { notifyWhatsApp: false })} />
            Não
          </label>
        </div>
        {draft.notifyWhatsApp && (
          <div className="mt-1.5 flex items-center gap-1">
            <Input
              aria-label={`WhatsApp de ${user.name}`}
              placeholder="(77) 99999-9999"
              value={draft.phone}
              onChange={e => patchDraft(user.id, user, { phone: e.target.value })}
              className="h-9 min-w-0 text-base tabular-nums md:text-sm"
            />
            {waUrl && (
              <Button asChild variant="outline" size="icon" className="size-9 shrink-0 pointer-coarse:size-11">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Abrir conversa no WhatsApp"
                  aria-label={`Abrir conversa com ${user.name} no WhatsApp (abre em nova aba)`}
                >
                  <MessageCircle className="text-status-ok-text" aria-hidden="true" />
                </a>
              </Button>
            )}
          </div>
        )}
      </fieldset>
    );
  }

  /** Resultado do salvamento ao lado do botão que o disparou. */
  function rowMessage(user: LocalUser, variant: RowVariant) {
    const message = rowFeedback[user.id];
    if (!message) return null;
    const Icon = message.tone === "error" ? AlertCircle : CheckCircle2;
    return (
      <p
        role={message.tone === "error" ? "alert" : "status"}
        className={cn(
          "mt-1.5 flex items-start gap-1 whitespace-normal text-xs",
          variant === "table" && "ml-auto max-w-56 text-left",
          message.tone === "error" ? "text-destructive-text" : "text-status-ok-text",
        )}
      >
        <Icon className="mt-px size-3.5 shrink-0" aria-hidden="true" />{message.text}
      </p>
    );
  }

  function rowActions(user: LocalUser, variant: RowVariant) {
    if (user.canManage === false) {
      return (
        <p className={`flex items-center gap-1 text-xs text-muted-foreground ${variant === "table" ? "justify-end whitespace-normal text-right" : ""}`}>
          <Lock className="size-3.5 shrink-0" aria-hidden="true" /> Lotação fora das suas unidades
        </p>
      );
    }
    const dirty = isDirty(user);
    return (
      <>
        <div className={variant === "table" ? "flex items-center justify-end gap-1.5" : "flex flex-wrap items-center gap-2"}>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Corrigir cadastro de ${user.name}`}
            title="Corrigir cadastro"
            onClick={() => openEdit(user)}
            className="size-9 text-muted-foreground hover:text-primary pointer-coarse:size-11"
          >
            <Pencil aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy === user.id || !dirty}
            onClick={() => requestSave(user)}
            className={cn("h-9 text-sm pointer-coarse:h-11", variant === "list" && "min-w-28 flex-1")}
          >
            {busy === user.id ? "Salvando…" : savedId === user.id ? "Salvo" : "Salvar"}
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Excluir ${user.name}`}
            title="Excluir usuário"
            disabled={busy === user.id}
            onClick={() => setConfirmDeleteId(user.id)}
            className="size-9 text-muted-foreground hover:text-destructive-text pointer-coarse:size-11"
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
        {rowMessage(user, variant)}
      </>
    );
  }

  const saveTarget = users.find(user => user.id === confirmSaveId) ?? null;
  const saveTargetDraft = saveTarget ? rowDraft(saveTarget) : null;
  const saveTargetRisks = saveTarget && saveTargetDraft ? saveRisks(saveTarget, saveTargetDraft) : null;
  const saveTargetProfile = saveTargetDraft ? getRbacProfileLabel(saveTargetDraft.rbacProfileId) : "";

  return (
    <section className="space-y-5" aria-label="Usuários e permissões">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {/* Contadores planos: a cor de situação só aparece quando há o que olhar (valor acima de zero). */}
        {([
          ["Total de usuários", counts.total, "bg-primary", "text-primary"],
          ["Ativos", counts.active, "bg-status-ok", "text-status-ok-text"],
          ["Pendentes", counts.pending, "bg-status-warn", "text-status-warn-text"],
          ["Inativos", counts.inactive, "bg-destructive", "text-destructive-text"],
        ] as const).map(([label, value, dot, ink]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span className={cn("size-2 rounded-full", value > 0 ? dot : "bg-muted-foreground/40")} aria-hidden="true" />{label}
            </p>
            <p className={cn("mt-1 text-2xl font-bold tabular-nums", value > 0 ? ink : "text-foreground")}>{value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="outline" asChild className="border-primary/30 text-primary pointer-coarse:h-11">
          <Link to="/administracao/gerenciar-permissoes"><ShieldCheck className="size-4" aria-hidden="true" /> Gerenciar permissões</Link>
        </Button>
        <Button type="button" onClick={() => setShowNew(v => !v)} aria-expanded={showNew} className="pointer-coarse:h-11">
          <Plus className="size-4" aria-hidden="true" /> {showNew ? "Fechar formulário" : "Novo usuário"}
        </Button>
      </div>

      {showNew && (
        <form onSubmit={createUser} className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="new-user-name">Nome completo</Label>
            <Input id="new-user-name" required value={newName} onChange={e => setNewName(e.target.value)} maxLength={100} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-user-email">E-mail de acesso</Label>
            <Input id="new-user-email" type="email" required value={newEmail} onChange={e => setNewEmail(e.target.value)} maxLength={254} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-user-cpf">CPF (opcional, armazenado mascarado)</Label>
            <Input id="new-user-cpf" inputMode="numeric" className="tabular-nums" value={newCpf} onChange={e => setNewCpf(e.target.value)} maxLength={14} placeholder="000.000.000-00" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-user-phone">WhatsApp / Telefone (opcional)</Label>
            <Input id="new-user-phone" inputMode="tel" className="tabular-nums" value={newPhone} onChange={e => setNewPhone(e.target.value)} maxLength={24} placeholder="(77) 99999-9999" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-user-profile">Perfil de acesso</Label>
            <select id="new-user-profile" className={selectCls} value={newProfileId} onChange={e => {
              const id = e.target.value as RbacProfileId;
              setNewProfileId(id);
              const meta = RBAC_PROFILES.find(item => item.id === id);
              if (meta) setNewProfession(meta.label);
            }}>
              {RBAC_PROFILES.map(profile => <option key={profile.id} value={profile.id}>{profile.label}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-user-profession">Função / Cargo</Label>
            <Input id="new-user-profession" required value={newProfession} onChange={e => setNewProfession(e.target.value)} maxLength={100} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-user-cnes">Unidade (CNES)</Label>
            <select id="new-user-cnes" className={selectCls} value={newCnes || units[0]?.cnes || ""} onChange={e => setNewCnes(e.target.value)}>
              {units.map(unit => <option key={unit.cnes} value={unit.cnes}>{unit.cnes} · {unit.unitName}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-user-password">Senha</Label>
            <div className="flex items-center gap-1">
              <Input
                id="new-user-password"
                type={showNewPassword ? "text" : "password"}
                autoComplete="new-password"
                spellCheck={false}
                required
                minLength={12}
                maxLength={128}
                aria-describedby="new-user-password-hint"
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                className="min-w-0 tabular-nums"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-pressed={showNewPassword}
                aria-label="Mostrar a senha do novo usuário"
                title={showNewPassword ? "Ocultar senha" : "Mostrar senha"}
                onClick={() => setShowNewPassword(v => !v)}
                className="size-9 shrink-0 pointer-coarse:size-11"
              >
                {showNewPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Gerar senha forte para o novo usuário"
                title="Gerar senha forte"
                onClick={() => setNewPassword(generateStrongPassword())}
                className="size-9 shrink-0 pointer-coarse:size-11"
              >
                <KeyRound aria-hidden="true" />
              </Button>
            </div>
            <p id="new-user-password-hint" className="text-xs text-muted-foreground">Mínimo de 12 caracteres. A senha vale como temporária.</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-foreground pointer-coarse:min-h-11">
              <input type="checkbox" className="size-4 accent-primary" checked={newWhatsApp} onChange={e => setNewWhatsApp(e.target.checked)} />
              Informar credenciais/acesso pelo WhatsApp
            </label>
            <Button type="submit" disabled={busy === "create"} className="pointer-coarse:h-11">
              <UserCheck className="size-4" aria-hidden="true" /> {busy === "create" ? "Cadastrando…" : "Cadastrar usuário"}
            </Button>
          </div>
        </form>
      )}

      {query.isError && <InlineAlert tone="error">Não foi possível consultar os usuários. {query.error.message}</InlineAlert>}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}

      {temporary && (
        <section
          ref={temporaryRef}
          tabIndex={-1}
          aria-labelledby="temporary-password-title"
          className="space-y-3 rounded-xl border border-primary/30 bg-secondary p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="space-y-1">
            <h2 id="temporary-password-title" className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <KeyRound className="size-4 shrink-0 text-primary" aria-hidden="true" /> Senha temporária de {temporary.name}
            </h2>
            <p className="text-sm text-muted-foreground">{TEMPORARY_PASSWORD_HINT}</p>
          </div>
          <p className="break-all rounded-md border border-border bg-card px-3 py-2 text-base tabular-nums tracking-wide text-foreground">
            {showTemporary ? temporary.password : <><span aria-hidden="true">••••••••••••</span><span className="sr-only">Senha oculta</span></>}
          </p>
          {copyError && <p role="alert" className="text-sm text-destructive-text">{copyError}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowTemporary(v => !v)} className="h-9 text-sm pointer-coarse:h-11">
              {showTemporary ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />} {showTemporary ? "Ocultar" : "Mostrar"}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => void copyTemporaryPassword()} className="h-9 text-sm pointer-coarse:h-11">
              <Copy aria-hidden="true" /> Copiar
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={dismissTemporaryPassword} aria-label="Fechar e tirar a senha da tela" className="h-9 text-sm pointer-coarse:h-11">
              <X aria-hidden="true" /> Fechar
            </Button>
          </div>
        </section>
      )}

      <PendingApprovals onChanged={() => void query.refetch()} />

      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-3">
        <label className="space-y-1 text-sm">
          <span className="font-medium text-foreground">Buscar</span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
            <Input
              className="pl-8"
              placeholder="Nome, e-mail, CPF ou CNES"
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium text-foreground">Status</span>
          <select className={selectCls} value={statusFilter} onChange={e => { setStatusFilter(e.target.value as typeof statusFilter); setPage(1); }}>
            <option value="all">Todos</option>
            <option value="active">Ativo</option>
            <option value="inactive">Inativo</option>
            <option value="pending">Pendente</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium text-foreground">Perfil de acesso</span>
          <select className={selectCls} value={profileFilter} onChange={e => { setProfileFilter(e.target.value); setPage(1); }}>
            <option value="all">Todos</option>
            {RBAC_PROFILES.map(profile => <option key={profile.id} value={profile.id}>{profile.label}</option>)}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium tabular-nums text-foreground">
        <span>Total: {filteredUsers.length} usuários</span>
        {totalPages > 1 && <span>Página {currentPage} de {totalPages}</span>}
      </div>
      {hasDirty && (
        <p className="flex items-center gap-2 text-sm text-status-warn-text">
          <Clock className="size-4 shrink-0" aria-hidden="true" />
          <span><span className="tabular-nums">{dirtyCount}</span> {dirtyCount === 1 ? "conta com alteração não salva" : "contas com alterações não salvas"}. Salve em cada linha antes de sair da tela.</span>
        </p>
      )}

      {query.isPending && <TableSkeleton rows={PAGE_SIZE} columns={7} label="Consultando usuários…" />}

      {pageRows.length > 0 ? (
        <>
          {/* Celular: um cartão por conta, com os campos e o botão Salvar juntos. O recuo à direita deixa o botão da Deda livre. */}
          <ul className="space-y-3 max-md:pr-14 md:hidden" aria-label="Gerenciamento de usuários">
            {pageRows.map(user => {
              const draft = rowDraft(user);
              return (
                <li key={user.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-foreground">{user.name}</p>
                    <p className="break-all text-xs text-muted-foreground">{user.email}</p>
                    <div className="flex flex-wrap gap-1.5">{superadminBadge(user)}{dirtyChip(user)}</div>
                  </div>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                    <dt className="text-muted-foreground">CPF</dt>
                    <dd className="tabular-nums text-foreground">{user.cpfMasked ?? "—"}</dd>
                    <dt className="text-muted-foreground">Origem</dt>
                    <dd className="text-foreground">{user.source} · CNES <span className="tabular-nums">{user.cnes}</span></dd>
                    <dt className="text-muted-foreground">Função</dt>
                    <dd className="text-foreground">{user.profession}</dd>
                  </dl>
                  {pecLinks(user)}
                  <div className="grid gap-3">
                    <div className="space-y-1">
                      <p className={fieldLabelCls} aria-hidden="true">Perfil de acesso</p>
                      {profileField(user, draft, "list")}
                    </div>
                    <div className="space-y-1">
                      <p className={fieldLabelCls} aria-hidden="true">Status</p>
                      <div className="flex flex-wrap items-center gap-2">{statusField(user, draft)}</div>
                    </div>
                    <div className="space-y-1">
                      <p className={fieldLabelCls} aria-hidden="true">Senha temporária</p>
                      {passwordField(user, draft, "list")}
                    </div>
                    <div className="space-y-1">
                      <p className={fieldLabelCls} aria-hidden="true">Informar pelo WhatsApp?</p>
                      {whatsAppField(user, draft, "list")}
                    </div>
                  </div>
                  <div className="border-t border-border pt-3">{rowActions(user, "list")}</div>
                </li>
              );
            })}
          </ul>

          {/* md+: a tabela rola na horizontal dentro do próprio contêiner, com a coluna Ações fixa à direita. */}
          <div className="hidden space-y-2 md:block">
            {tableOverflow && (
              <p className="text-xs text-muted-foreground">A tabela rola para o lado; a coluna Ações fica sempre visível à direita.</p>
            )}
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <Table ref={tableRef} aria-label="Gerenciamento de usuários">
                <TableHeader>
                  <TableRow className="bg-muted">
                    <TableHead>CPF</TableHead>
                    <TableHead>Nome</TableHead>
                    <TableHead>Função</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Senha temporária</TableHead>
                    <TableHead>Informar pelo WhatsApp?</TableHead>
                    <TableHead className="sticky right-0 z-[1] bg-muted text-right shadow-[-1px_0_0_var(--border)]">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map(user => {
                    const draft = rowDraft(user);
                    return (
                      <TableRow key={user.id}>
                        <TableCell className="whitespace-nowrap align-top text-xs text-muted-foreground">
                          <div className="tabular-nums">{user.cpfMasked ?? "—"}</div>
                          <Badge variant="secondary" className="mt-1">
                            {user.source} · CNES <span className="tabular-nums">{user.cnes}</span>
                          </Badge>
                        </TableCell>
                        <TableCell className="min-w-[180px] align-top">
                          <div className="font-semibold text-foreground">{user.name}</div>
                          <div className="text-xs text-muted-foreground">{user.email}</div>
                          {dirtyChip(user)}
                          {pecLinks(user)}
                        </TableCell>
                        <TableCell className="min-w-[180px] align-top">
                          {profileField(user, draft, "table")}
                          <p className="mt-1 text-xs text-muted-foreground">{user.profession}</p>
                          {superadminBadge(user)}
                        </TableCell>
                        <TableCell className="min-w-[120px] align-top">
                          {statusField(user, draft)}
                        </TableCell>
                        <TableCell className="min-w-[160px] align-top">
                          {passwordField(user, draft, "table")}
                        </TableCell>
                        <TableCell className="min-w-[150px] align-top text-xs">
                          {whatsAppField(user, draft, "table")}
                        </TableCell>
                        <TableCell className="sticky right-0 z-[1] whitespace-nowrap bg-card align-top text-right shadow-[-1px_0_0_var(--border)]">
                          {rowActions(user, "table")}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      ) : (
        !query.isPending && (
          <div role="status" className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center">
            <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <p className="flex-1 text-sm text-foreground">Nenhum usuário encontrado para os filtros selecionados.</p>
            {(search || statusFilter !== "all" || profileFilter !== "all") && (
              <Button
                type="button" variant="outline" size="sm" className="h-9 text-sm pointer-coarse:h-11"
                onClick={() => { setSearch(""); setStatusFilter("all"); setProfileFilter("all"); setPage(1); }}
              >
                Limpar filtros
              </Button>
            )}
          </div>
        )
      )}

      {totalPages > 1 && (
        <nav className="flex flex-wrap items-center justify-center gap-1.5" aria-label="Paginação de usuários">
          <Button type="button" variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(1)} className="hidden h-9 text-sm sm:inline-flex">Primeira</Button>
          <Button type="button" variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} className="h-9 text-sm pointer-coarse:h-11">Anterior</Button>
          {pageNumbers.map((n, index) => (
            <Fragment key={n}>
              {index > 0 && n - pageNumbers[index - 1] > 1 && <span className="hidden px-1 text-muted-foreground sm:inline" aria-hidden="true">…</span>}
              <Button
                type="button"
                size="sm"
                variant={n === currentPage ? "default" : "outline"}
                aria-current={n === currentPage ? "page" : undefined}
                aria-label={`Página ${n}`}
                className="hidden h-9 min-w-9 text-sm tabular-nums sm:inline-flex"
                onClick={() => setPage(n)}
              >
                {n}
              </Button>
            </Fragment>
          ))}
          <span className="px-2 text-sm tabular-nums text-muted-foreground sm:hidden">Página {currentPage} de {totalPages}</span>
          <Button type="button" variant="outline" size="sm" disabled={currentPage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} className="h-9 text-sm pointer-coarse:h-11">Próxima</Button>
          <Button type="button" variant="outline" size="sm" disabled={currentPage >= totalPages} onClick={() => setPage(totalPages)} className="hidden h-9 text-sm sm:inline-flex">Última</Button>
        </nav>
      )}

      <AlertDialog open={Boolean(saveTarget)} onOpenChange={open => { if (!open && !busy) setConfirmSaveId(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {saveTargetRisks?.inactivating && saveTargetRisks.adminProfile
                ? `Inativar ${saveTarget?.name} e mudar o perfil?`
                : saveTargetRisks?.inactivating
                  ? `Inativar ${saveTarget?.name}?`
                  : `Dar o perfil ${saveTargetProfile} a ${saveTarget?.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {saveTargetRisks?.inactivating ? "A pessoa perde o acesso à plataforma na hora. " : ""}
              {saveTargetRisks?.adminProfile ? `O perfil ${saveTargetProfile} gerencia usuários ou permissões. Confirme que a pessoa responde pela administração.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(busy)}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={Boolean(busy)}
              className={saveTargetRisks?.inactivating ? "bg-destructive text-destructive-foreground hover:bg-destructive hover:brightness-90" : undefined}
              onClick={event => { event.preventDefault(); if (saveTarget) void saveRow(saveTarget); }}
            >
              {saveTarget && busy === saveTarget.id ? "Salvando…" : saveTargetRisks?.inactivating ? "Inativar e salvar" : "Salvar com este perfil"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={open => { if (!open && !busy) setConfirmDeleteId(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir a conta de {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              A conta é removida e a pessoa perde o acesso à plataforma. Esta ação não pode ser desfeita; para voltar, será preciso um novo cadastro.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(busy)}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={Boolean(busy)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive hover:brightness-90"
              onClick={event => { event.preventDefault(); if (deleteTarget) void removeUser(deleteTarget); }}
            >
              {deleteTarget && busy === deleteTarget.id ? "Excluindo…" : "Excluir conta"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(editId)} onOpenChange={open => { if (!open && !busy.startsWith("edit-")) setEditId(""); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Corrigir cadastro</DialogTitle>
            <DialogDescription>Ao corrigir o e-mail, o sistema gera uma senha temporária, exibida oculta para você mostrar, copiar e repassar.</DialogDescription>
          </DialogHeader>
          <form
            id="edit-registration"
            className="space-y-3"
            onSubmit={event => { event.preventDefault(); const target = users.find(user => user.id === editId); if (target) void saveRegistration(target); }}
          >
            <div className="space-y-1">
              <Label htmlFor="edit-name">Nome</Label>
              <Input id="edit-name" required maxLength={100} value={editDraft.name} onChange={e => setEditDraft(d => ({ ...d, name: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-email">E-mail</Label>
              <Input id="edit-email" type="email" required maxLength={254} value={editDraft.email} onChange={e => setEditDraft(d => ({ ...d, email: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-profession">Profissão</Label>
              <Input id="edit-profession" required maxLength={100} value={editDraft.profession} onChange={e => setEditDraft(d => ({ ...d, profession: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-cnes">Unidade</Label>
              <select id="edit-cnes" className={selectCls} value={editDraft.cnes} onChange={e => setEditDraft(d => ({ ...d, cnes: e.target.value }))}>
                {!units.some(unit => unit.cnes === editDraft.cnes) && <option value={editDraft.cnes}>CNES {editDraft.cnes}</option>}
                {units.map(unit => <option key={unit.cnes} value={unit.cnes}>{unit.unitName} · CNES {unit.cnes}</option>)}
              </select>
            </div>
          </form>
          {editError && <InlineAlert tone="error" className="p-2">{editError}</InlineAlert>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditId("")} disabled={busy.startsWith("edit-")}>Cancelar</Button>
            <Button type="submit" form="edit-registration" disabled={busy.startsWith("edit-")}>
              {busy.startsWith("edit-") ? "Salvando…" : "Salvar correção"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
