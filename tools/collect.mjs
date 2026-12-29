// Reads what the most downloaded Hugging Face models contain and writes data/models.json. Run daily by
// .github/workflows/models.yml; by hand: node tools/collect.mjs. On any doubt it fails and leaves the old file.
import { readFile, rename, writeFile } from "node:fs/promises";
import { HUB, inspect, parse } from "../check/rules.js";
import { reviewMessage, toReview } from "./review.mjs";

const OUT = new URL("../data/models.json", import.meta.url);
const HEADERS = { "User-Agent": "amphora.sh model table" };
const sleep = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));

async function get(url, headers, read) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { headers: { ...HEADERS, ...headers }, signal: AbortSignal.timeout(30000) });
      if (r.status !== 429 && r.status < 500) return await read(r);
      await r.body?.cancel();
      if (attempt === 4) throw new Error(`${url}: status ${r.status}`);
      await sleep(r.status === 429 ? 60 : 3);
    } catch (e) {
      if (attempt >= 4) throw e;
      await sleep(3);
    }
  }
}
const hub = {
  json: (url) => get(url, {}, async (r) => ({ status: r.status, body: r.ok ? parse(await r.text()) : (await r.body?.cancel(), null) })),
  head: (url) => get(url, { Range: "bytes=0-15" }, async (r) => {
    if (r.status === 206) return new Uint8Array(await r.arrayBuffer());
    await r.body?.cancel(); // no access, or an empty file: never read a whole file
    return null;
  }),
};

async function top(filter) {
  const { status, body } = await hub.json(`${HUB}/api/models?sort=downloads&limit=100${filter}`);
  if (status !== 200 || body.length !== 100) throw new Error(`the list of top models: status ${status}, ${body?.length} models`);
  return body.map((m) => m.id);
}

// Lists in the file are cut to 5 names; the count is kept.
const endings = (files) => [...new Set(files.map((f) => f.slice(f.lastIndexOf("."))))].sort();
const short = (files) => ({ count: files.length, first: files.slice(0, 5) });

const lists = { overall: await top(""), text: await top("&pipeline_tag=text-generation") };
const featured = JSON.parse(await readFile(new URL("../data/models/featured.json", import.meta.url)));
const queue = [...new Set([...lists.overall, ...lists.text, ...featured])];
const reviewed = JSON.parse(await readFile(new URL("../data/reviewed.json", import.meta.url)));
const wanted = queue.length, models = [], failed = [], review = [];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (queue.length) {
    const id = queue.shift();
    const r = await inspect(id, hub).catch((e) => ({ error: e.message }));
    if (r.error) { failed.push(`${id}: ${r.error}`); continue; }
    // A list may use an old name of a renamed model; keep the name it was listed under.
    review.push(...toReview([{ ...r, id }], reviewed));
    models.push({ ...r, id, leaveOut: endings([...r.python, ...r.pickle, ...r.otherContent, ...r.unknown]), signature: short(r.signature), python: short(r.python), pickle: short(r.pickle), otherContent: short(r.otherContent), unknown: short(r.unknown), disguised: short(r.disguised) });
  }
}));
if (review.length) throw new Error(reviewMessage(review, Boolean(process.env.GITHUB_ACTIONS)));
if (failed.length) console.error(`not read:\n${failed.join("\n")}`);
if (failed.length > wanted * 0.03 || featured.some((id) => !models.some((m) => m.id === id))) throw new Error(`${failed.length} of ${wanted} models could not be read; the old data stays`);
models.sort((a, b) => b.downloads - a.downloads || (a.id < b.id ? -1 : 1));
const data = { checked: new Date().toISOString().slice(0, 16) + "Z", lists: { overall: lists.overall.length, text: lists.text.length }, featured, models };
await writeFile(new URL(OUT.href + ".tmp"), JSON.stringify(data, null, 1) + "\n");
await rename(new URL(OUT.href + ".tmp"), OUT);
console.log(`${models.length} models, ${models.reduce((n, m) => n + m.opened, 0)} weight files opened; signature files in ${models.filter((m) => m.signature.count).length}`);
for (const m of models) if (m.signature.count) console.log(`has a signature file: ${m.id}`);
