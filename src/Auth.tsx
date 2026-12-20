import { useSignIn, useSignUp } from "@clerk/react";
import { type FormEvent, useRef, useState } from "react";
import { consent, privacy } from "./consent";

const NEWS = "pwop-news";
const BACK = "pwop-back";

/** Choix newsletter fait avant la connexion, appliqué une fois le compte prêt. */
export function takeNewsChoice() {
  try {
    const wanted = sessionStorage.getItem(NEWS) === "1";
    sessionStorage.removeItem(NEWS);
    return wanted;
  } catch {
    return false;
  }
}
function keepNewsChoice(wanted: boolean) {
  try {
    if (wanted) sessionStorage.setItem(NEWS, "1");
    else sessionStorage.removeItem(NEWS);
  } catch {}
}
export function takeReturnUrl() {
  try {
    const url = sessionStorage.getItem(BACK);
    sessionStorage.removeItem(BACK);
    return url?.startsWith("/") ? url : "/";
  } catch {
    return "/";
  }
}

const messages: Record<string, string> = {
  form_code_incorrect: "Ce code n'est pas le bon.",
  verification_expired: "Ce code a expiré, demandes-en un nouveau.",
  verification_failed: "Trop d'essais. Demande un nouveau code.",
  form_identifier_invalid: "Cette adresse email n'est pas valide.",
  form_param_format_invalid: "Cette adresse email n'est pas valide.",
  form_password_length_too_short: "Le mot de passe doit faire au moins 15 caractères.",
  form_password_pwned: "Ce mot de passe a déjà fuité ailleurs. Choisis-en un autre.",
  form_password_not_strong_enough: "Ce mot de passe est trop simple.",
  too_many_requests: "Trop de tentatives. Attends un peu et réessaie.",
};
function explain(error: unknown) {
  const e = error as { code?: string; errors?: { code?: string }[] } | null;
  const code = e?.errors?.[0]?.code ?? e?.code ?? "";
  return messages[code] ?? "Ça n'a pas marché. Réessaie.";
}
function codeOf(error: unknown) {
  const e = error as { code?: string; errors?: { code?: string }[] } | null;
  return e?.errors?.[0]?.code ?? e?.code ?? "";
}

type Step = "start" | "code" | "password";

/** Bouton qui ouvre le formulaire de connexion du site. */
export function Login({ label, className }: { label: string; className: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, next] = useState(0);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          next((n) => n + 1);
          dialog.current?.showModal();
        }}
      >
        {label}
      </button>
      <dialog ref={dialog} className="box auth" aria-labelledby="auth-title">
        <AuthForm key={round} close={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

function AuthForm({ close }: { close: () => void }) {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const [step, setStep] = useState<Step>("start");
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [news, setNews] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }
  const fail = (result: { error: unknown }) => {
    if (result.error) throw result.error;
  };

  function google() {
    keepNewsChoice(news);
    return run(async () => {
      sessionStorage.setItem(BACK, location.pathname + location.search + location.hash);
      fail(
        await signIn.sso({
          strategy: "oauth_google",
          redirectUrl: `${location.origin}/`,
          redirectCallbackUrl: `${location.origin}/sso-callback`,
        }),
      );
    });
  }

  function start(e: FormEvent) {
    e.preventDefault();
    keepNewsChoice(news);
    return run(async () => {
      const found = await signIn.create({ identifier: email.trim() });
      if (found.error) {
        if (codeOf(found.error) !== "form_identifier_not_found") throw found.error;
        // Pas encore de compte : on le crée avec la même adresse.
        fail(await signUp.create({ emailAddress: email.trim(), unsafeMetadata: { newsletter: news } }));
        fail(await signUp.verifications.sendEmailCode());
        setMode("up");
      } else {
        fail(await signIn.emailCode.sendCode());
        setMode("in");
      }
      setCode("");
      setStep("code");
    });
  }

  function verify(e: FormEvent) {
    e.preventDefault();
    return run(async () => {
      if (mode === "in") {
        fail(await signIn.emailCode.verifyCode({ code: code.trim() }));
        if (signIn.status !== "complete") throw new Error("incomplete");
        fail(await signIn.finalize());
        return close();
      }
      fail(await signUp.verifications.verifyEmailCode({ code: code.trim() }));
      if (signUp.status === "complete") {
        fail(await signUp.finalize());
        return close();
      }
      if (signUp.missingFields.includes("password")) return setStep("password");
      throw new Error("incomplete");
    });
  }

  function choose(e: FormEvent) {
    e.preventDefault();
    return run(async () => {
      fail(await signUp.update({ password }));
      if (signUp.status !== "complete") throw new Error("incomplete");
      fail(await signUp.finalize());
      close();
    });
  }

  function resend() {
    return run(async () => {
      fail(
        mode === "in" ? await signIn.emailCode.sendCode() : await signUp.verifications.sendEmailCode(),
      );
      setError("Nouveau code envoyé.");
    });
  }

  return (
    <div className="auth-body">
      <button type="button" className="auth-close" aria-label="Fermer" onClick={close}>
        ✕
      </button>
      <h2 id="auth-title" className="t">
        {step === "password" ? "Dernière étape" : "Connecte-toi"}
      </h2>

      {step === "start" && (
        <>
          <p className="auth-lead">Un compte, un vote. Tu peux aussi proposer des visuels.</p>
          <label className="auth-news">
            <input type="checkbox" checked={news} onChange={(e) => setNews(e.target.checked)} />
            <span>
              Préviens-moi quand un nouveau projet sort.
              <small>
                {consent.replace(/^Un email quand un nouveau projet sort\. /, "")} {privacy}
              </small>
            </span>
          </label>
          <button type="button" className="pill auth-google" disabled={busy} onClick={google}>
            <GoogleMark /> Continuer avec Google
          </button>
          <p className="auth-or">ou</p>
          <form onSubmit={start}>
            <label>
              Ton email
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button type="submit" className="pill dark" disabled={busy}>
              Recevoir un code
            </button>
          </form>
        </>
      )}

      {step === "code" && (
        <form onSubmit={verify}>
          <p className="auth-lead">
            Code envoyé à <b>{email.trim()}</b>. Regarde aussi dans les indésirables.
          </p>
          <label>
            Code reçu
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <button type="submit" className="pill dark" disabled={busy}>
            Valider
          </button>
          <p className="auth-links">
            <button type="button" disabled={busy} onClick={resend}>
              Renvoyer le code
            </button>
            <button type="button" disabled={busy} onClick={() => setStep("start")}>
              Changer d'email
            </button>
          </p>
        </form>
      )}

      {step === "password" && (
        <form onSubmit={choose}>
          <p className="auth-lead">
            Ton adresse est vérifiée. Choisis un mot de passe pour finir ton compte.
          </p>
          <label>
            Mot de passe <small>(15 caractères minimum)</small>
            <input
              type="password"
              required
              minLength={15}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button type="submit" className="pill dark" disabled={busy}>
            Créer mon compte
          </button>
        </form>
      )}

      <div id="clerk-captcha" />
      <p className="auth-error" role="alert">
        {error}
      </p>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}
