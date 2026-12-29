import { HUB, inspect, modelName, parse, refusals } from "/check/rules.js?v=a7854769";

const form = document.getElementById("check"), input = document.getElementById("model"), out = document.getElementById("result");
const MAX_FILES = 200;

// A link to a result carries the model after "#", which browsers do not send. Take it out of the address before the
// analytics script runs, and wait for a click: nothing is requested from Hugging Face before that.
function takeName() {
  if (location.hash.length < 2) return;
  let name = "";
  try { name = decodeURIComponent(location.hash.slice(1)); } catch (e) { /* not a valid address */ }
  input.value = name;
  history.replaceState(null, "", location.pathname);
}
takeName();
addEventListener("hashchange", takeName);

function el(tag, text, children = []) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  e.append(...children);
  return e;
}
function link(text, href) { const a = el("a", text); a.href = href; return a; }
function some(files) { return files.slice(0, 5).join(", ") + (files.length > 5 ? ` and ${files.length - 5} more` : ""); }

const options = { credentials: "omit", referrerPolicy: "no-referrer" };
const hub = {
  async json(url) {
    const r = await fetch(url, options);
    return { status: r.status, body: r.ok ? parse(await r.text()) : null };
  },
  async head(url) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await fetch(url, { ...options, headers: { Range: "bytes=0-15" } });
        if (r.status === 206) return new Uint8Array(await r.arrayBuffer());
        if (r.body) await r.body.cancel(); // never download a whole file
        if (r.status !== 429 && r.status < 500) return null;
      } catch (e) { /* try again */ }
    }
    return null;
  },
};

function row(label, value, detail) {
  return el("tr", "", [el("td", label), el("td", "", detail ? [el("strong", value), document.createElement("br"), detail] : [el("strong", value)])]);
}

function show(r) {
  const rows = [
    row("Signature file", r.signature.length ? "Yes" : "None",
      r.signature.length ? `${some(r.signature)}. This page does not check whether it is valid.` : ""),
    row("Pickle files (can run code when loaded)", String(r.pickle.length), some(r.pickle)),
    row("Safetensors files (cannot run code)", String(r.safetensors), r.unreadable > r.unknown.length ? "Counted by name, not all could be opened" : ""),
    row("Python files", String(r.python.length), some(r.python)),
    row("Custom code named in the configuration", r.codeFrom === null ? "Could not be read" : r.codeFrom.length ? "Yes" : "No",
      r.codeFrom && r.codeFrom.some((c) => c !== r.id) ? `Taken from another repository: ${r.codeFrom.join(", ")}` : ""),
  ];
  if (r.otherContent.length) rows.push(row("Pickle ending, other content", String(r.otherContent.length), some(r.otherContent)));
  if (r.unknown.length) rows.push(row("Pickle ending, not opened", String(r.unknown.length), some(r.unknown)));
  if (r.disguised.length) rows.push(row("Named .safetensors, other content", String(r.disguised.length), some(r.disguised)));
  if (r.gguf) rows.push(row("GGUF files (not opened)", String(r.gguf)));
  const table = el("table", "", [el("tbody", "", rows)]);
  table.className = "spec";

  const version = el("p", "Version checked: ", [link(r.sha.slice(0, 12), `${HUB}/${r.id}/tree/${r.sha}`),
    `, on ${new Date().toISOString().slice(0, 10)}. ${r.opened} weight files opened, first 16 bytes each.`]);
  if (r.unreadable) version.append(` ${r.unreadable} could not be read${r.gated ? " (this model needs approval)" : ""}.`);
  if (r.notOpened) version.append(` ${r.notOpened} more were not opened.`);

  const why = refusals(r), next = [];
  next.push(el("p", why.length
    ? `Even if it were signed, Amphora's model file check would by default refuse the whole folder: ${why.join("; ")}. Download only what your server needs.`
    : r.disguised.length ? "A file named .safetensors holds something else. Find out what it is before you load this model."
    : r.pickle.length && r.safetensors ? "This model has pickle files beside the safetensors ones. Leave them out when you download it."
    : "Amphora's model file check has no reason to refuse these file types. Set up with the signers you trust, it also needs a signature by one of them."));
  next.push(el("p", "", [link("How to download a fixed version and sign it yourself", "/blog/2026-12-24-sign-hugging-face-model/")]));

  const share = el("button", "Copy a link to this check");
  share.type = "button"; share.className = "btn";
  share.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/check/#${r.id}`); share.textContent = "Copied"; }
    catch (e) { share.textContent = `${location.origin}/check/#${r.id}`; }
  });
  out.replaceChildren(el("h2", r.id), table, version, el("h3", "What this means for you"), ...next, share);
}

const ERRORS = {
  401: "Hugging Face has no public model with this name. Check the spelling, including the part before the slash.",
  404: "Hugging Face has no public model with this name. Check the spelling, including the part before the slash.",
  429: "Hugging Face is limiting requests from your network. Try again in a few minutes.",
};
let running = false;
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (running) return;
  const name = modelName(input.value);
  if (!name) return out.replaceChildren(el("p", "Enter a model name such as Qwen/Qwen3-0.6B, or paste its Hugging Face link."));
  running = true;
  out.replaceChildren(el("p", "Reading the file list and the first bytes of the weight files…"));
  try {
    const r = await inspect(name, hub, MAX_FILES);
    if (r.error) out.replaceChildren(el("p", ERRORS[r.error] || `Hugging Face answered with error ${r.error}. Try again later.`));
    else show(r);
  } catch (e) {
    out.replaceChildren(el("p", "Hugging Face could not be reached. Check your connection or content blocker, and try again."));
  }
  running = false;
});
