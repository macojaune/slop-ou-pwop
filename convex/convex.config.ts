import limiter from "@convex-dev/rate-limiter/convex.config";
import counter from "@convex-dev/sharded-counter/convex.config";
import { defineApp } from "convex/server";

const app = defineApp();
app.use(limiter);
app.use(counter);
export default app;
