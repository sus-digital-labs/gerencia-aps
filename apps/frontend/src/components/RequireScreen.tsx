import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { ShieldOff } from "lucide-react";
import { canOpenScreen, landingPath } from "@shared/rbac-access";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageSkeleton } from "@/components/loading/skeletons";

/** Abre a tela só quando o perfil RBAC libera os dados que ela carrega; o servidor continua sendo a barreira. */
export function RequireScreen({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <PageSkeleton label="Verificando o acesso do seu perfil…" />
    );
  }
  if (canOpenScreen(user, location.pathname)) return <>{children}</>;

  const landing = landingPath(user);
  const pathname = location.pathname.replace(/\/+$/, "") || "/";
  if ((pathname === "/" || pathname === "/dashboard") && landing !== pathname) {
    return <Navigate to={landing} replace />;
  }
  return (
    <div className="mx-auto max-w-xl px-6 py-12">
      <Card className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[#231F20]">
            <ShieldOff className="size-5 text-slate-500" /> Sem permissão
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-slate-600">
          <p>O seu perfil de acesso não libera os dados desta tela. Se precisar dela, peça ao gestor do sistema para revisar as suas permissões.</p>
          <Button variant="outline" size="sm" asChild><Link to={landing}>Ir para a tela inicial do seu perfil</Link></Button>
        </CardContent>
      </Card>
    </div>
  );
}
