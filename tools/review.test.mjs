import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { reviewMessage, toReview } from "./review.mjs";

test("only findings nobody looked at need a review", () => {
  const results = [{ id: "a/b", disguised: ["x.safetensors", "y.safetensors"] }, { id: "c/d", disguised: [] }];
  assert.deepEqual(toReview(results, []), ["a/b/x.safetensors", "a/b/y.safetensors"]);
  assert.deepEqual(toReview(results, ["a/b/x.safetensors"]), ["a/b/y.safetensors"]);
  assert.match(reviewMessage(["a/b/x.safetensors"], false), /a\/b\/x/);
  assert.doesNotMatch(reviewMessage(["a/b/x.safetensors"], true), /a\/b/);
});

test("the daily job writes nothing and names nothing when a finding needs a review", () => {
  const file = new URL("../data/models.json", import.meta.url);
  const before = readFileSync(file, "utf8");
  const run = spawnSync(process.execPath, ["--import", new URL("./fake_hub.mjs", import.meta.url).href,
    fileURLToPath(new URL("./collect.mjs", import.meta.url))], { env: { ...process.env, GITHUB_ACTIONS: "true" }, encoding: "utf8" });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /needs a private review/);
  assert.doesNotMatch(run.stdout + run.stderr, /secret-model/);
  assert.equal(readFileSync(file, "utf8"), before);
});
