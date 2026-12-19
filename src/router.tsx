import { ConvexQueryClient } from "@convex-dev/react-query";
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { ConvexProvider } from "convex/react";
import { Loader } from "./Fallback";
import { routeTree } from "./routeTree.gen";
export function getRouter() {
  const url = import.meta.env.VITE_CONVEX_URL;
  const convex = url ? new ConvexQueryClient(url) : null;
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { queryKeyHashFn: convex?.hashFn(), queryFn: convex?.queryFn(), staleTime: Infinity },
    },
  });
  convex?.connect(queryClient);
  const router = createRouter({
    routeTree,
    defaultPendingComponent: Loader,
    context: { queryClient },
    // biome-ignore lint/correctness/noComponentHookFactories: le fournisseur doit rester isolé par instance du routeur.
    Wrap: ({ children }) =>
      convex ? (
        <ConvexProvider client={convex.convexClient}>{children}</ConvexProvider>
      ) : (
        <>Configuration Convex manquante.</>
      ),
  });
  setupRouterSsrQueryIntegration({ router, queryClient });
  return router;
}
declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
