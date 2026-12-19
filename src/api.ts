import { type ApiFromModules, anyApi, type FunctionReturnType } from "convex/server";
import type * as admin from "../convex/admin";
import type * as game from "../convex/game";
import type * as news from "../convex/news";
import type * as zikak from "../convex/zikak";
export const api = anyApi as unknown as ApiFromModules<{
  news: typeof news;
  zikak: typeof zikak;
  game: typeof game;
  admin: typeof admin;
}>;
export type Item = FunctionReturnType<typeof api.game.gallery>[number];
export type Vote = FunctionReturnType<typeof api.game.mine>[number];
