import { MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import type { ComponentApi as Limit } from "@convex-dev/rate-limiter/_generated/component.js";
import { ShardedCounter } from "@convex-dev/sharded-counter";
import type { ComponentApi as Counter } from "@convex-dev/sharded-counter/_generated/component.js";
import {
  componentsGeneric,
  type DataModelFromSchemaDefinition,
  type GenericMutationCtx,
  type GenericQueryCtx,
  internalMutationGeneric,
  internalQueryGeneric,
  type MutationBuilder,
  mutationGeneric,
  type QueryBuilder,
  queryGeneric,
} from "convex/server";
import type schema from "./schema";

type Model = DataModelFromSchemaDefinition<typeof schema>;
export type Context = GenericMutationCtx<Model>;
export type ReadContext = GenericQueryCtx<Model>;
export type Visual = Model["visuals"]["document"];
export const query: QueryBuilder<Model, "public"> = queryGeneric;
export const mutation: MutationBuilder<Model, "public"> = mutationGeneric;
export const internalMutation: MutationBuilder<Model, "internal"> = internalMutationGeneric;
export const internalQuery: QueryBuilder<Model, "internal"> = internalQueryGeneric;
const components = componentsGeneric() as unknown as { rateLimiter: Limit; shardedCounter: Counter };
export const totals = new ShardedCounter<string>(components.shardedCounter, { defaultShards: 4 });
export const limits = new RateLimiter(components.rateLimiter, {
  vote: { kind: "token bucket", rate: 40, period: MINUTE, capacity: 15 },
  image: { kind: "token bucket", rate: 10, period: MINUTE * 60, capacity: 10 },
  form: { kind: "token bucket", rate: 3, period: MINUTE * 60, capacity: 3 },
});
