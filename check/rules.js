// What a model repository on Hugging Face contains: file names, configuration and the first bytes of weight files.
// Used by the checker page in the browser and by tools/collect.mjs in the daily job, so both apply the same rules.
export const HUB = "https://huggingface.co";
const PICKLE_NAME = /\.(bin|pt|pth|pkl|pickle|ckpt|ot|ptl|joblib)$/i;
const REFUSED_NAME = /\.(bin|pt|pth|pkl|pickle|ckpt)$/i; // pickle to Amphora's file check whatever they hold
const CONFIGS = ["config.json", "tokenizer_config.json", "processor_config.json", "preprocessor_config.json"]; // may name custom code
const CODE_NAME = /\.(py|pyc)$/i;
const SIGNATURE_NAME = /signature|sigstore|\.(sig|bundle|asc|p7s|minisig|intoto\.jsonl)$/i;
const MAX_HEADER = 100000000;

// The model name in what someone typed or pasted: "org/name", an old single name, or a link. Null if there is none.
export function modelName(text) {
  const path = text.trim().replace(/^(https?:\/\/)?(www\.)?(huggingface\.co|hf\.co)\//i, "").split(/[?#]/)[0].replace(/\/+$/, "");
  const parts = path.split("/");
  if (["datasets", "spaces", "docs", "models"].includes(parts[0]) && parts.length > 1) return null;
  const name = parts.length > 2 && ["tree", "blob", "resolve", "commit", "discussions"].includes(parts[2]) ? parts.slice(0, 2).join("/") : path;
  return /^[\w.-]{1,96}(\/[\w.-]{1,96})?$/.test(name) && !/(^|\/)\.+($|\/)/.test(name) ? name : null;
}

// The format the first 16 bytes show, whatever the file is called.
export function format(bytes) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4) return "pickle"; // PyTorch's zip format
  // A pickle's marker and an instruction, none of which is below "(". The third byte of a safetensors file is, unless its
  // header is over 2.6 MB, so an ordinary one whose first two bytes look like the marker does not match.
  if (bytes[0] === 0x80 && bytes[1] <= 5 && bytes[2] >= 0x28) return "pickle";
  if (bytes.length > 8 && bytes[8] === 0x7b) {
    let length = 0;
    for (let i = 7; i >= 0; i--) length = length * 256 + bytes[i];
    if (length >= 2 && length <= MAX_HEADER) return "safetensors";
  }
  return "other";
}

// JSON as model repositories hold it: Python also writes the numbers NaN and Infinity, which JSON does not have.
export function parse(text) {
  try { return JSON.parse(text); } catch (e) { return JSON.parse(text.replace(/([:[,]\s*)(NaN|-?Infinity)(?=\s*[,\]}])/g, "$1null")); }
}

async function inTurn(items, workers, work) {
  const queue = items.slice();
  await Promise.all(Array.from({ length: Math.min(workers, queue.length) }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

const encode = (path) => path.split("/").map(encodeURIComponent).join("/");

// hub.json(url) returns {status, body}; hub.head(url) returns the first 16 bytes, or null if they cannot be read.
export async function inspect(name, hub, maxFiles = Infinity) {
  const info = await hub.json(`${HUB}/api/models/${name}`);
  if (info.status !== 200) return { id: name, error: info.status };
  const { id, sha, siblings, downloads, gated, tags } = info.body;
  const files = siblings.map((s) => s.rfilename);
  const resolve = (file) => `${HUB}/${id}/resolve/${sha}/${encode(file)}`;

  let codeFrom = new Set(); // where the configuration says code comes from; null if a part of it cannot be read
  for (const file of CONFIGS.filter((f) => files.includes(f))) {
    const config = await hub.json(resolve(file));
    if (config.status !== 200) { codeFrom = null; break; }
    const names = Object.values(config.body?.auto_map || {}).flat().filter((v) => typeof v === "string");
    for (const v of names) codeFrom.add(v.includes("--") ? v.split("--")[0] : id);
  }
  codeFrom = codeFrom && [...codeFrom];

  const named = files.filter((f) => PICKLE_NAME.test(f));
  const safetensors = files.filter((f) => /\.safetensors$/i.test(f));
  const open = [...named, ...safetensors].slice(0, maxFiles);
  const pickle = [], otherContent = [], disguised = [], unreadable = [];
  await inTurn(open, 8, async (file) => {
    const bytes = await hub.head(resolve(file));
    if (!bytes) return unreadable.push(file);
    const kind = format(bytes);
    if (PICKLE_NAME.test(file)) (kind === "pickle" ? pickle : otherContent).push(file);
    else if (kind !== "safetensors") disguised.push(file);
  });
  const license = (tags || []).find((t) => t.startsWith("license:"));
  return {
    id, sha, downloads, gated: Boolean(gated), license: license ? license.slice(8) : null, files: files.length,
    signature: files.filter((f) => SIGNATURE_NAME.test(f)), python: files.filter((f) => CODE_NAME.test(f)), codeFrom,
    safetensors: safetensors.length - disguised.length, gguf: files.filter((f) => /\.gguf$/i.test(f)).length,
    pickle: pickle.sort(), otherContent: otherContent.sort(), disguised: disguised.sort(), unreadable: unreadable.length,
    unknown: named.filter((f) => !open.includes(f) || unreadable.includes(f)).sort(), // a pickle ending, content not seen
    opened: open.length - unreadable.length, notOpened: named.length + safetensors.length - open.length,
  };
}

// Why Amphora's model file check would refuse the whole folder even if it were signed. As in v0.1.0-beta.2: pickle by name and content. Any zip counts as pickle here; Amphora looks inside it.
export function refusals(r) {
  const reasons = [];
  if (r.python.length) reasons.push(`${r.python.length} Python file${r.python.length > 1 ? "s" : ""}`);
  const pickle = r.pickle.length + [...r.otherContent, ...r.unknown].filter((f) => REFUSED_NAME.test(f)).length;
  if (pickle && r.safetensors + r.disguised.length) reasons.push(`${pickle} pickle file${pickle > 1 ? "s" : ""} (by content or ending) beside safetensors`);
  const other = r.disguised.length;
  if (other) reasons.push(`${other} file${other > 1 ? "s" : ""} named .safetensors that ${other > 1 ? "are" : "is"} something else`);
  return reasons;
}
