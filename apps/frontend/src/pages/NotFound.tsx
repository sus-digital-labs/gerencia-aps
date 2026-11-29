import { ArrowLeft, Home, SearchX } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { landingPath } from "@shared/rbac-access";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";

/** Endereço inexistente dentro do aplicativo: explica e leva para a primeira tela útil do perfil. */
export default function NotFound() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const home = user ? landingPath(user) : "/";
  // Link compartilhado por um colega abre numa aba nova, sem histórico: aí "Voltar" leva à tela inicial do perfil.
  const goBack = () => (window.history.length > 1 ? navigate(-1) : navigate(home));

  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6">
      <section className="rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-6" aria-labelledby="not-found-title">
        <SearchX className="size-8 text-muted-foreground" aria-hidden="true" />
        <h1 id="not-found-title" className="mt-3 text-2xl font-bold leading-[1.2] tracking-[-0.01em] sm:text-3xl">
          Tela não encontrada
        </h1>
        <p className="mt-2 max-w-[65ch] text-sm text-muted-foreground">
          O endereço pode ter mudado. Use o menu ou volte para a tela inicial do seu perfil.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button asChild>
            <Link to={home}>
              <Home aria-hidden="true" />
              Ir para a tela inicial
            </Link>
          </Button>
          <Button type="button" variant="outline" onClick={goBack}>
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
        </div>
      </section>
    </div>
  );
}
