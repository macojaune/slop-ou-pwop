import { frFR } from "@clerk/localizations";
import { ClerkProvider } from "@clerk/react";
import type { ReactNode } from "react";

/** Fournisseur Clerk commun à l'accueil et au retour Google ou Apple. */
export function ClerkRoot({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider
      publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
      localization={frFR}
      appearance={{
        variables: {
          colorPrimary: "#7a2b8e",
          colorBackground: "#fff6e6",
          colorForeground: "#241047",
          fontFamily: "var(--body)",
          borderRadius: "0px",
        },
      }}
    >
      {children}
    </ClerkProvider>
  );
}
