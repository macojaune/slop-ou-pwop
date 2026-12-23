import { HandleSSOCallback } from "@clerk/react";
import { createFileRoute } from "@tanstack/react-router";
import { takeReturnUrl } from "../Auth";
import { ClerkRoot } from "../Clerk";
import { Loader } from "../Fallback";

export const Route = createFileRoute("/sso-callback")({
  ssr: false,
  component: Callback,
});

function go(url: string) {
  window.location.replace(url);
}

/** Retour de Google ou d'Apple : Clerk termine la connexion puis on revient où on était. */
function Callback() {
  return (
    <ClerkRoot>
      <Loader />
      <HandleSSOCallback
        navigateToApp={({ decorateUrl }) => go(decorateUrl(takeReturnUrl()))}
        navigateToSignIn={() => go("/")}
        navigateToSignUp={() => go("/")}
      />
    </ClerkRoot>
  );
}
