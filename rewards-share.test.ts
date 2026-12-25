// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as audience from "./src/audience";
import { MyRewards, RewardRules } from "./src/Rewards";
import { ShareGame } from "./src/Share";

const query = vi.hoisted(() => vi.fn());
vi.mock("convex/react", () => ({ useQueries: query }));
const container = document.createElement("div");
let root: ReturnType<typeof createRoot>;
const rules = { signupPoints: 5, bonusPoints: 1, votesPerBonus: 10 };
const gains = { ...rules, enabled: true, earned: 5, pending: 0, blocked: 0, votesToBonus: 1 };

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  history.replaceState(null, "", "/?q=privé#voter");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("l'invité voit uniquement le barème actif", async () => {
  await act(async () => root.render(createElement(RewardRules, { rules })));
  expect(container.textContent).toContain("5 ZIKAK à l’inscription");
  expect(container.textContent).toContain("+1 tous les 10 votes");
  await act(async () => root.render(createElement(RewardRules, { rules: null })));
  expect(container.textContent).toBe("");
  expect(query).not.toHaveBeenCalled();
});

async function renderGains(value: typeof gains | undefined | Error) {
  query.mockReturnValue({ gains: value });
  await act(async () => root.render(createElement(MyRewards)));
}

test("les vrais crédits font progresser le total, sans recompter à chaque vote", async () => {
  vi.useFakeTimers();
  const view = vi.spyOn(audience, "observeView").mockImplementation(() => undefined);
  await renderGains({ ...gains, earned: 0, pending: 5 });
  expect(container.textContent).toContain("5 ZIKAK en attente");
  expect(view).not.toHaveBeenCalled();
  await renderGains(gains);
  expect(container.textContent).toContain("+5 ZIKAK crédités");
  await act(async () => vi.advanceTimersByTime(3500));
  expect(container.textContent).toContain("Encore 1 vote pour +1");
  await renderGains({ ...gains, pending: 1, votesToBonus: 10 });
  expect(container.textContent).toContain("5 ZIKAK gagnés ici");
  expect(view).toHaveBeenCalledExactlyOnceWith(container.querySelector(".reward-stamp"), "zikak_view");
  await renderGains({ ...gains, earned: 6, votesToBonus: 10 });
  expect(container.textContent).toContain("6 ZIKAK gagnés ici");
  expect(container.textContent).toContain("+1 ZIKAK crédité");
  expect(view).toHaveBeenCalledTimes(2);
  await act(async () => vi.advanceTimersByTime(3500));
  expect(container.textContent).toContain("Encore 10 votes pour +1");
});

test("le chargement et une panne ne bloquent pas le jeu, les anciens crédits restent distincts", async () => {
  await renderGains(undefined);
  expect(container.textContent).toBe("");
  await renderGains(Error("détail confidentiel"));
  expect(container.textContent).toBe("Gains ZIKAK indisponibles");
  await renderGains({ ...gains, enabled: false, blocked: 2 });
  expect(container.textContent).toContain("5 ZIKAK gagnés ici");
  expect(container.textContent).toContain("2 ZIKAK non crédités");
  expect(container.textContent).not.toContain("Encore");
  expect(container.textContent).not.toContain("+5");
});

async function share(share: unknown, writeText = vi.fn()) {
  const track = vi.spyOn(audience, "track").mockImplementation(() => {});
  vi.stubGlobal("navigator", { share, clipboard: { writeText } });
  await act(async () => root.render(createElement(ShareGame)));
  await act(async () => container.querySelector("button")?.click());
  return { track, writeText };
}

test("le partage natif exclut recherche, ancre et résultats", async () => {
  const native = vi.fn().mockResolvedValue(undefined);
  const { track, writeText } = await share(native);
  expect(native).toHaveBeenCalledExactlyOnceWith({ title: "Slop ou Pwòp", url: location.origin + "/" });
  expect(writeText).not.toHaveBeenCalled();
  expect(track).toHaveBeenCalledExactlyOnceWith({ name: "share", data: { method: "native" } });
});

test("annuler le partage ne copie et ne mesure rien", async () => {
  const { track, writeText } = await share(
    vi.fn().mockRejectedValue(new DOMException("", "AbortError")),
  );
  expect(writeText).not.toHaveBeenCalled();
  expect(track).not.toHaveBeenCalled();
  expect(container.querySelector("dialog")?.open).toBe(false);
});

test("sans partage natif, la copie est confirmée et comptée", async () => {
  const { track, writeText } = await share(undefined);
  expect(writeText).toHaveBeenCalledExactlyOnceWith(location.origin + "/");
  expect(container.querySelector('[role="status"]')?.textContent).toBe("Lien copié !");
  expect(track).toHaveBeenCalledExactlyOnceWith({ name: "share", data: { method: "copy" } });
});

test("si les deux API échouent, le lien reste sélectionnable et aucun succès n'est annoncé", async () => {
  const denied = vi.fn().mockRejectedValue(new DOMException("", "NotAllowedError"));
  const { track } = await share(denied, denied);
  expect(track).not.toHaveBeenCalled();
  expect(container.querySelector("dialog")?.open).toBe(true);
  expect(container.querySelector("input")?.value).toBe(location.origin + "/");
  await act(async () =>
    container.querySelector("dialog button")?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
  );
  expect(container.querySelector("dialog")?.open).toBe(false);
});
