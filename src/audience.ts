import type { Vote } from "./api";

type Page = "/" | "/confidentialite" | "/404";
type Destination = "macomisyon" | "macojaune" | "source" | "projects" | "privacy_form" | "cnil";
type Event =
  | { name: "first_image" | "explanation_view" | "zikak_view" }
  | { name: "share"; data: { method: "native" | "copy" } }
  | { name: "vote"; data: { ai: Vote["ai"]; verdict: "pwop" | "slop" | "none" } }
  | { name: "vote_milestone"; data: { count: number } }
  | {
      name: "auth_start" | "signup_start" | "signup_complete" | "login";
      data: { method: "email" | "sso" };
    }
  | { name: "image_zoom"; data: { from: "game" | "gallery" } }
  | { name: "proposal"; data: { kind: "image" | "link" | "both" } }
  | { name: "outbound"; data: { destination: Destination } }
  | { name: "play_error"; data: { step: "load" | "image" | "auth" | "vote" } };

type Payload = { website: string; hostname: string; url: Page } & (Event | { name?: never });
type Tracker = { track: (payload: Payload) => Promise<void> };

const website = import.meta.env.VITE_UMAMI_WEBSITE_ID?.trim();
const src = import.meta.env.VITE_UMAMI_SCRIPT_URL?.trim();

function enabled() {
  if (typeof window === "undefined" || !website || !src?.startsWith("https://")) return false;
  try {
    return (
      navigator.doNotTrack !== "1" &&
      !("globalPrivacyControl" in navigator && navigator.globalPrivacyControl) &&
      !localStorage.getItem("umami.disabled")
    );
  } catch {
    return false;
  }
}

let page: Page | undefined;
let tracker: Promise<Tracker | undefined> | undefined;
function load() {
  return new Promise<Tracker | undefined>((resolve) => {
    const script = document.createElement("script");
    script.async = true;
    script.src = src;
    script.referrerPolicy = "no-referrer";
    script.dataset.websiteId = website;
    // Un seul émetteur. Aucun champ automatique (titre, URL complète, provenance…).
    script.dataset.autoTrack = "false";
    script.onload = () => resolve((window as Window & { umami?: Tracker }).umami);
    script.onerror = () => resolve(undefined);
    document.head.append(script);
  });
}

function send(url: Page, event?: Event) {
  tracker ??= load();
  void tracker
    .then((umami) => umami?.track({ website, hostname: location.hostname, url, ...event }))
    .catch(() => {});
}

export function pageView(pathname: string) {
  if (!enabled()) {
    page = undefined;
    return;
  }
  if (/^\/(admin|sso-callback)(\/|$)/.test(pathname)) {
    page = undefined;
    return;
  }
  const next = pathname === "/" || pathname === "/confidentialite" ? pathname : "/404";
  if (next === page) return;
  page = next;
  send(next);
}

export function track(event: Event) {
  if (typeof window === "undefined") return;
  pageView(location.pathname);
  if (page) send(page, event);
}

export function outbound(destination: Destination) {
  return () => track({ name: "outbound", data: { destination } });
}

let votes = 0;
let seen = false;
export function trackVote({ ai, verdict }: Vote) {
  if (!enabled()) return;
  track({ name: "vote", data: { ai, verdict: verdict ?? "none" } });
  try {
    votes = Number(sessionStorage.getItem("pwop-votes")) || votes;
  } catch {}
  votes++;
  try {
    sessionStorage.setItem("pwop-votes", String(votes));
  } catch {}
  if ([1, 5, 10, 25].includes(votes)) track({ name: "vote_milestone", data: { count: votes } });
}

// Un visuel préchargé sous la ligne de flottaison n'a pas encore été vu.
export function observeView(
  element: HTMLElement | null,
  name: "first_image" | "explanation_view" | "zikak_view",
) {
  if (!element || !enabled() || typeof IntersectionObserver === "undefined") return;
  if (name === "first_image") {
    try {
      seen ||= sessionStorage.getItem("pwop-seen") === "1";
    } catch {}
    if (seen) return;
  }
  let visible = false;
  let stopped = false;
  function check() {
    if (stopped || !visible || document.hidden) return;
    if (element instanceof HTMLImageElement && !element.naturalWidth) return;
    stop();
    if (name === "first_image") {
      seen = true;
      try {
        sessionStorage.setItem("pwop-seen", "1");
      } catch {}
    }
    track({ name });
  }
  const observer = new IntersectionObserver(
    ([entry]) => {
      visible = entry.intersectionRatio >= 0.25;
      check();
    },
    { threshold: 0.25 },
  );
  function stop() {
    stopped = true;
    observer.disconnect();
    element?.removeEventListener("load", check);
    document.removeEventListener("visibilitychange", check);
  }
  element.addEventListener("load", check);
  document.addEventListener("visibilitychange", check);
  observer.observe(element);
  return stop;
}

// Clerk peut revenir directement à l'accueil ou passer par /sso-callback.
// On ne charge rien sur le callback et seul le type de retour traverse la redirection.
const ssoKey = "pwop-sso";
export function markSSO(result: "pending" | "signup" | "login" | "error" | "signup_error" | null) {
  if (!enabled()) return;
  try {
    if (result) sessionStorage.setItem(ssoKey, result);
    else sessionStorage.removeItem(ssoKey);
  } catch {}
}

export function finishSSO(authenticated: boolean, signup: boolean) {
  if (!enabled()) return;
  try {
    const result = sessionStorage.getItem(ssoKey);
    if (!result) return;
    markSSO(null);
    const failed = result === "error" || result === "signup_error";
    if (!authenticated && !failed) return;
    const creating = signup || result === "signup" || result === "signup_error";
    if (creating) track({ name: "signup_start", data: { method: "sso" } });
    if (failed) track({ name: "play_error", data: { step: "auth" } });
    else track({ name: creating ? "signup_complete" : "login", data: { method: "sso" } });
  } catch {}
}
