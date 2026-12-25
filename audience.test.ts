// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Vote } from "./src/api";

const website = "site";
const src = "https://analytics.example.org/script.js";
const send = vi.fn();
const scripts: HTMLScriptElement[] = [];
const vote = { visualId: "private", ai: "unsure", verdict: "pwop" } as Vote;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_UMAMI_WEBSITE_ID", website);
  vi.stubEnv("VITE_UMAMI_SCRIPT_URL", src);
  vi.stubGlobal("umami", { track: send });
  // Piloter load/error sans laisser le DOM de test appeler un serveur.
  vi.spyOn(document.head, "append").mockImplementation((tag) => {
    if (tag instanceof HTMLScriptElement) scripts.push(tag);
  });
  history.replaceState(null, "", "/?q=confidentiel#secret");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  send.mockReset();
  sessionStorage.clear();
  localStorage.clear();
  scripts.length = 0;
});

function script() {
  return scripts.at(-1);
}

test.each(["VITE_UMAMI_WEBSITE_ID", "VITE_UMAMI_SCRIPT_URL"])("rien sans %s", async (key) => {
  vi.stubEnv(key, "");
  const audience = await import("./src/audience");
  audience.pageView("/");
  audience.trackVote(vote);
  audience.markSSO("pending");
  expect(script()).toBeUndefined();
  expect(sessionStorage.length).toBe(0);
});

test("aucune collecte dans les zones privées ou avec opposition du navigateur", async () => {
  const { pageView, trackVote } = await import("./src/audience");
  pageView("/admin");
  pageView("/sso-callback");
  localStorage.setItem("umami.disabled", "1");
  pageView("/");
  trackVote(vote);
  localStorage.clear();
  vi.stubGlobal("navigator", { doNotTrack: "1" });
  pageView("/");
  vi.stubGlobal("navigator", { globalPrivacyControl: true });
  pageView("/");
  expect(script()).toBeUndefined();
  expect(sessionStorage.length).toBe(0);
});

test("une vue par chemin public, même avec chargement tardif, aucun texte ni paramètre", async () => {
  const { pageView, outbound } = await import("./src/audience");
  pageView("/");
  pageView("/");
  outbound("macomisyon")();
  pageView("/confidentialite");
  pageView("/confidentialite");
  pageView("/chemin-confidentiel");
  pageView("/");
  expect(scripts).toHaveLength(1);
  expect(script()?.dataset.websiteId).toBe(website);
  expect(script()?.dataset.autoTrack).toBe("false");
  expect(script()?.referrerPolicy).toBe("no-referrer");
  expect(script()?.src).toBe(src);
  expect(send).not.toHaveBeenCalled();
  script()?.dispatchEvent(new Event("load"));
  await Promise.resolve();
  const base = { website, hostname: location.hostname };
  expect(send.mock.calls.map(([payload]) => payload)).toEqual([
    { ...base, url: "/" },
    { ...base, url: "/", name: "outbound", data: { destination: "macomisyon" } },
    { ...base, url: "/confidentialite" },
    { ...base, url: "/404" },
    { ...base, url: "/" },
  ]);
});

test("chaque vote et ses paliers dans l'onglet, même après rechargement", async () => {
  for (const n of [4, 22]) {
    vi.resetModules();
    const { trackVote } = await import("./src/audience");
    for (let i = 0; i < n; i++) trackVote(vote);
    const tag = script();
    tag?.dispatchEvent(new Event("load"));
    await Promise.resolve();
  }
  const events = send.mock.calls.map(([payload]) => payload);
  expect(events.filter((p) => p.name === "vote")).toHaveLength(26);
  expect(events.filter((p) => p.name === "vote_milestone").map((p) => p.data.count)).toEqual([
    1, 5, 10, 25,
  ]);
  expect(events[1].data).toEqual({ ai: "unsure", verdict: "pwop" });
  expect(JSON.stringify(events)).not.toContain("private");
});

test("un retour SSO est consommé une seule fois sans compter les sessions restaurées", async () => {
  const { finishSSO, markSSO } = await import("./src/audience");
  finishSSO(true, false);
  expect(script()).toBeUndefined();
  markSSO("signup");
  finishSSO(true, false);
  finishSSO(true, false);
  markSSO("pending");
  finishSSO(true, false);
  markSSO("signup_error");
  finishSSO(false, false);
  script()?.dispatchEvent(new Event("load"));
  await Promise.resolve();
  expect(send.mock.calls.map(([p]) => p.name)).toEqual([
    undefined,
    "signup_start",
    "signup_complete",
    "login",
    "signup_start",
    "play_error",
  ]);
});

test("script bloqué ou stockage inaccessible sans effet sur le jeu", async () => {
  const { pageView, trackVote } = await import("./src/audience");
  pageView("/");
  script()?.dispatchEvent(new Event("error"));
  trackVote(vote);
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw Error("bloqué");
  });
  trackVote(vote);
  await Promise.resolve();
  expect(send).not.toHaveBeenCalled();
});
