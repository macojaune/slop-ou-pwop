import { HandleSSOCallback, useSignIn, useSignUp } from "@clerk/react";
import { createFileRoute } from "@tanstack/react-router";
import { takeReturnUrl } from "../Auth";
import { markSSO } from "../audience";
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
      <Complete />
    </ClerkRoot>
  );
}

function Complete() {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  // Quand l'identité est nouvelle, Clerk transfère la connexion vers une inscription.
  const creating = signIn?.isTransferable || signUp?.status === "complete";
  return (
    <HandleSSOCallback
      navigateToApp={({ session, decorateUrl }) => {
        markSSO(creating || session.id === signUp?.createdSessionId ? "signup" : "login");
        go(decorateUrl(takeReturnUrl()));
      }}
      navigateToSignIn={() => {
        markSSO("error");
        go("/");
      }}
      navigateToSignUp={() => {
        markSSO("signup_error");
        go("/");
      }}
    />
  );
}
