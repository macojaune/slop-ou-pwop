import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Scripts, useLocation } from "@tanstack/react-router";
import { useEffect } from "react";
import { pageView } from "../audience";
import { Missing } from "../Fallback";
import css from "../styles.css?url";

// Les réseaux exigent une URL absolue pour l'image. Changer ?v= quand l'image change : ils la gardent en cache.
const image = "https://slop.marvinl.com/partage.png?v=1";
const title = "Slop ou Pwòp";
const description =
  "C'est de l'IA ? Pwòp ou slop ? À toi de voter sur les flyers, menus et posts de commerces en Guadeloupe et Martinique.";

function Audience() {
  const path = useLocation({ select: (location) => location.pathname });
  useEffect(() => pageView(path), [path]);
  return null;
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title },
      { name: "description", content: description },
      { name: "theme-color", content: "#ffd79b" },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "fr_FR" },
      { property: "og:site_name", content: title },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:image", content: image },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "I bon konsa ? C'est de l'IA ? À toi de voter" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: css },
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "icon", href: "/icone.png", type: "image/png", sizes: "192x192" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  notFoundComponent: Missing,
  shellComponent: ({ children }) => (
    <html lang="fr">
      <head>
        <HeadContent />
      </head>
      <body className="dots">
        <Audience />
        {children}
        <Scripts />
      </body>
    </html>
  ),
});
