import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Último recurso do aplicativo inteiro (as telas têm o próprio RouteErrorBoundary). Em produção a mensagem técnica
 * não vai para a tela nem para o console: pode carregar detalhes de consulta.
 */
class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) console.error(error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-svh items-center justify-center bg-background p-4 sm:p-8">
          <div role="alert" className="w-full max-w-xl rounded-xl border border-border bg-card p-5 sm:p-6">
            <h1 className="flex items-center gap-2 text-lg font-semibold leading-[1.35] text-card-foreground">
              <AlertTriangle className="size-5 shrink-0 text-destructive-text" aria-hidden="true" />
              O aplicativo encontrou um erro.
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Recarregue a página; se persistir, peça suporte à gestão.
            </p>

            {import.meta.env.DEV && this.state.error?.stack && (
              <pre className="mt-4 max-h-64 overflow-auto rounded-md bg-muted p-3 text-xs text-muted-foreground whitespace-break-spaces">
                {this.state.error.stack}
              </pre>
            )}

            <Button type="button" className="mt-4" onClick={() => window.location.reload()}>
              <RotateCcw aria-hidden="true" />
              Recarregar página
            </Button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
