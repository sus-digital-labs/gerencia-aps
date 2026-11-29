import { Component, type ErrorInfo, type ReactNode } from "react";
import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = { children: ReactNode; onReset: () => void; title: string };
type State = { failed: boolean };

class Boundary extends Component<Props, State> {
  state: State = { failed: false };
  static getDerivedStateFromError(): State { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    // Só no desenvolvimento: em produção a mensagem técnica não vai para a tela nem para o console do usuário.
    if (import.meta.env.DEV) console.error(error, info.componentStack);
  }
  reset = () => { this.props.onReset(); this.setState({ failed: false }); };
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="m-4 rounded-xl border border-[var(--sb360-surface-red)]/40 bg-card p-5 sm:m-6">
        <p className="flex items-center gap-2 font-semibold text-foreground">
          <AlertTriangle className="size-5 text-destructive" aria-hidden="true" /> {this.props.title}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">O restante do aplicativo continua funcionando. Tente de novo; se persistir, use o Suporte da Deda.</p>
        <Button type="button" variant="outline" size="sm" className="mt-4" onClick={this.reset}>
          <RotateCcw className="size-4" aria-hidden="true" /> Tentar novamente
        </Button>
      </div>
    );
  }
}

/**
 * Isola a falha de uma tela ou de um bloco: o menu, o cabeçalho e os outros blocos seguem de pé, e "Tentar novamente"
 * também limpa os erros guardados pelas consultas daquele trecho.
 */
export function RouteErrorBoundary({ children, title = "Não foi possível mostrar esta tela." }: { children: ReactNode; title?: string }) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => <Boundary onReset={reset} title={title}>{children}</Boundary>}
    </QueryErrorResetBoundary>
  );
}
