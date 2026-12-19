import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

if (
  process.env.CONVEX_DEPLOY_KEY ||
  process.env.CONVEX_SELF_HOSTED_URL ||
  !/^dev:[a-z0-9-]+$/.test(process.env.CONVEX_DEPLOYMENT ?? "")
)
  throw Error("Configuration DEV requise");
function run(name, index) {
  return execFileSync(
    "./node_modules/.bin/convex",
    ["run", "--deployment", "dev", `fixtures:${name}`, JSON.stringify({ index })],
    { encoding: "utf8" },
  );
}
for (let index = 0; index < 16; index++) {
  const { url } = JSON.parse(run("upload", index));
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "image/png" },
    body: await readFile(`seed/flyers/${index}.png`),
  });
  if (!res.ok) throw Error(`R2 ${res.status}`);
  run("insert", index);
}
