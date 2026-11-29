import { trpc } from "@/lib/trpc";
import { UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import { getLoginUrl } from "./const";
import { IS_LOCAL_PEC } from "./local/pec-mode";
// Open Sans é a fonte oficial do Saúde Brasil 360; empacotada no build porque a CSP não permite fontes de outro domínio.
import "@fontsource-variable/open-sans/wght.css";
import "./index.css";

/**
 * Padrões das consultas: consultas ao PEC são pesadas, então não repetem ao voltar o foco da janela e valem 60 s
 * (stale-while-revalidate: o dado guardado aparece na hora e a atualização roda por trás). Só falhas transitórias
 * (rede, 502, 503) tentam de novo, uma vez; 4xx de permissão ou filtro nunca repetem.
 */
const transient = (error: unknown) => error instanceof TypeError
  || (typeof error === "object" && error !== null && "status" in error && [502, 503, 504].includes(Number((error as { status: unknown }).status)));
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 60_000, gcTime: 5 * 60_000, refetchOnWindowFocus: false, retry: (count, error) => count < 1 && transient(error) },
    mutations: { retry: false },
  },
});

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  window.location.href = getLoginUrl();
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    redirectToLoginIfUnauthorized(error);
    if (!IS_LOCAL_PEC) console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    redirectToLoginIfUnauthorized(error);
    if (!IS_LOCAL_PEC) console.error("[API Mutation Error]", error);
  }
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);
