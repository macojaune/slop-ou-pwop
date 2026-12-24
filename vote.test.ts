// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Item, Vote } from "./src/api";
import * as audience from "./src/audience";
import { Game, plural } from "./src/Game";

const save = vi.fn<(vote: Vote) => void>();
const rootEl = document.createElement("div");
let root: ReturnType<typeof createRoot>;

function Session({ visitor = false }: { visitor?: boolean }) {
  const [mine, setMine] = useState<Vote[]>([]);
  const [selected, select] = useState<string>();
  const items = ["A", "B", "C"].map((id) => {
    const vote = mine.find((v) => v.visualId === id);
    return {
      _id: id,
      businessName: id,
      publishedAt: 1,
      fixture: true,
      image: "/test.png",
      total: vote ? 1 : 0,
      yes: Number(vote?.ai === "yes"),
      no: Number(vote?.ai === "no"),
      unsure: Number(vote?.ai === "unsure"),
      slop: Number(vote?.verdict === "slop"),
      pwop: Number(vote?.verdict === "pwop"),
    } as Item;
  });
  return createElement(Game, {
    login: visitor
      ? createElement("button", { type: "button", className: "pill dark" }, "Connecte-toi pour voter")
      : undefined,
    items,
    mine,
    selected,
    select,
    withdraw: vi.fn(),
    save: async (v) => {
      save(v);
      setMine([...mine, v]);
    },
  });
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  root = createRoot(rootEl);
  await act(async () => root.render(createElement(Session)));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  save.mockClear();
});

const read = (selector: string) => rootEl.querySelector(selector)?.textContent?.replaceAll(" ", " ");
async function click(label: string) {
  const button = Array.from(rootEl.querySelectorAll("button")).find((b) => b.textContent === label);
  if (!button) throw Error(`Bouton absent : ${label}`);
  await act(async () => button.click());
}

test("Non enregistre un verdict nul et passe directement au visuel suivant", async () => {
  expect(read(".vq")).toContain("C'est de l'IA ?");
  expect(read(".vpanel")).not.toContain("Pwòp");
  await click("Non");
  expect(save).toHaveBeenCalledExactlyOnceWith({ visualId: "A", ai: "no", verdict: null });
  expect(read(".vname")).toBe("B");
  expect(read(".vq")).toContain("1/2");
  expect(read(".agree")).toContain("ont dit Non");
  expect(read(".last .note")).toBe("1 vote");
  expect(read(".vcount")).toBe("1 voté · 2 restants");
});

test("Oui attend le verdict Slop et affiche les deux barres et les choix", async () => {
  await click("Oui");
  expect(read(".vq")).toContain("Pwòp ou slop ?");
  expect(read(".vpanel")).not.toContain("C'est de l'IA");
  expect(save).not.toHaveBeenCalled();
  await click("Slop");
  expect(save).toHaveBeenCalledExactlyOnceWith({ visualId: "A", ai: "yes", verdict: "slop" });
  expect(read(".agree")).toContain("ont dit Slop.");
  expect(rootEl.querySelectorAll(".split")).toHaveLength(2);
  expect(rootEl.querySelectorAll(".you")).toHaveLength(2);
  await click("Non");
  expect(read(".vcount")).toBe("2 votés · 1 restant");
});

test("Je sais pas peut être changé avant de voter", async () => {
  await click("Je sais pas");
  expect(read(".choice")).toContain("Je sais pas");
  await click("changer");
  expect(save).not.toHaveBeenCalled();
  await click("Je sais pas");
  await click("Pwòp");
  expect(save).toHaveBeenCalledExactlyOnceWith({ visualId: "A", ai: "unsure", verdict: "pwop" });
});

test("seul un vote confirmé compte, même après un refus puis une nouvelle tentative", async () => {
  const votes = vi.spyOn(audience, "trackVote");
  const events = vi.spyOn(audience, "track");
  save.mockImplementationOnce(() => {
    throw Error("détail confidentiel");
  });
  await click("Je sais pas");
  await click("Pwòp");
  expect(read('[role="alert"]')).toContain("Vote impossible");
  expect(events).toHaveBeenCalledExactlyOnceWith({ name: "play_error", data: { step: "vote" } });
  expect(votes).not.toHaveBeenCalled();
  await click("Pwòp");
  expect(read(".vname")).toBe("B");
  await vi.waitFor(() =>
    expect(votes).toHaveBeenCalledExactlyOnceWith({ visualId: "A", ai: "unsure", verdict: "pwop" }),
  );
});

test("le compteur de votes accorde le nom", () => {
  expect(plural(1, "vote")).toBe("vote");
  expect(plural(2, "vote")).toBe("votes");
});

test("le visiteur voit le visuel et le bouton de connexion sans les choix de vote", async () => {
  await act(async () => root.render(createElement(Session, { visitor: true })));
  expect(read(".vname")).toBe("A");
  expect(read(".vpanel button")).toBe("Connecte-toi pour voter");
  expect(rootEl.querySelector(".vpanel button.sm")).toBeNull();
  expect(rootEl.querySelector(".vbtn")).toBeNull();
});
