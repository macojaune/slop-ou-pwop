import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Scripts } from "@tanstack/react-router";
import { Missing } from "../Fallback";
import css from "../styles.css?url";
export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Slop ou Pwòp" },
    ],
    links: [{ rel: "stylesheet", href: css }],
  }),
  notFoundComponent: Missing,
  shellComponent: ({ children }) => (
    <html lang="fr">
      <head>
        <HeadContent />
      </head>
      <body className="dots">
        {children}
        <Scripts />
      </body>
    </html>
  ),
});
