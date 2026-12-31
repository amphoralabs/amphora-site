import assert from "node:assert/strict";
import { test } from "node:test";
import { format, inspect, modelName, parse, refusals } from "../check/rules.js";

const text = (s) => Uint8Array.from(Buffer.from(s, "latin1"));
const SAFE = "\x40\0\0\0\0\0\0\0{\"t\":{\"", ZIP = "PK\x03\x04\0\0", OLD = "\x80\x02\x8a\x0a";

test("model names", () => {
  for (const [input, want] of [["Qwen/Qwen3-0.6B", "Qwen/Qwen3-0.6B"], [" gpt2 ", "gpt2"],
    ["https://huggingface.co/BAAI/bge-m3", "BAAI/bge-m3"], ["hf.co/BAAI/bge-m3/tree/main?x=1#y", "BAAI/bge-m3"],
    ["https://huggingface.co/datasets/a/b", null], ["../x", null], ["a/..", null], ["a/b/c", null], ["a b", null], ["", null],
    ["https://evil.example/a/b", null], ["<img src=x>", null]]) assert.equal(modelName(input), want, input);
});

test("config.json with Python's numbers", () => {
  assert.deepEqual(parse('{"a": Infinity, "b": [NaN, -Infinity], "c": "x: NaN"}'), { a: null, b: [null, null], c: "x: NaN" });
  assert.throws(() => parse("{a}"));
});

test("formats", () => {
  for (const [bytes, want] of [[SAFE, "safetensors"], ["\x80\x04\0\0\0\0\0\0{\"", "safetensors"], [ZIP, "pickle"], [OLD, "pickle"],
    ["\x80\x05}.", "pickle"], ["\x80\x02G\0\0\0\0\0{\"x", "pickle"], ["GGUF\x03\0\0\0", "other"], ["", "other"], ["\xff\xff\xff\xff\xff\xff\xff\xff{", "other"]])
    assert.equal(format(text(bytes)), want, JSON.stringify(bytes));
});

function fakeHub(files, config, gated) {
  return {
    async json(url) {
      if (url.endsWith("config.json")) return config ? { status: 200, body: config } : { status: 401 };
      return { status: 200, body: { id: "a/b", sha: "abc", downloads: 5, gated, tags: ["x", "license:mit"], siblings: Object.keys(files).map((rfilename) => ({ rfilename })) } };
    },
    async head(url) {
      const file = decodeURIComponent(url.split("/resolve/abc/")[1]);
      return files[file] === null ? null : text(files[file]);
    },
  };
}

test("a model with every finding", async () => {
  const r = await inspect("a/b", fakeHub({ "config.json": "", "model.safetensors": SAFE, "x #1.safetensors": ZIP, "pytorch_model.bin": ZIP,
    "openvino/m.bin": "\0\0", "code/m.py": "", "model.sig": "", "w.gguf": "", "locked.pt": null }, { auto_map: { A: "m.X", B: ["other/repo--m.Y", null] } }, "manual"));
  assert.deepEqual([r.pickle, r.otherContent, r.disguised, r.python, r.signature, r.codeFrom],
    [["pytorch_model.bin"], ["openvino/m.bin"], ["x #1.safetensors"], ["code/m.py"], ["model.sig"], ["a/b", "other/repo"]]);
  assert.deepEqual([r.safetensors, r.gguf, r.unreadable, r.opened, r.notOpened, r.gated, r.license], [1, 1, 1, 4, 0, true, "mit"]);
  assert.deepEqual(refusals(r), ["1 Python file", "3 pickle files (by content or ending) beside safetensors", "1 file named .safetensors that is something else"]);
  assert.deepEqual(r.unknown, ["locked.pt"]);
});

test("limits, unreadable config and missing models", async () => {
  const r = await inspect("a/b", fakeHub({ "config.json": "", "a.safetensors": SAFE, "b.safetensors": SAFE, "c.pt": ZIP }, null), 2);
  assert.deepEqual([r.codeFrom, r.opened, r.notOpened, r.pickle], [null, 2, 1, ["c.pt"]]);
  const only = await inspect("a/b", fakeHub({ "c.pt": ZIP }, null));
  assert.deepEqual([only.codeFrom, refusals(only)], [[], []]);
  assert.deepEqual(await inspect("a/c", { json: async () => ({ status: 401 }) }), { id: "a/c", error: 401 });
});

test("pickle under .ot, and custom code named by the tokenizer", async () => {
  const hub = fakeHub({ "tokenizer_config.json": "", "model.safetensors": SAFE, "rust_model.ot": ZIP }, { auto_map: { AutoTokenizer: ["a.T", null] } });
  const r = await inspect("a/b", hub);
  assert.deepEqual([r.pickle, r.codeFrom, refusals(r)], [["rust_model.ot"], ["a/b"], ["1 pickle file (by content or ending) beside safetensors"]]);
});
