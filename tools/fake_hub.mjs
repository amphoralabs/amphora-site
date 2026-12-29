// Stands in for Hugging Face in review.test.mjs: every model has one .safetensors file, and in one model it is a zip.
const ids = ["org/secret-model", ...Array.from({ length: 99 }, (_, i) => `org/model-${i}`)];
globalThis.fetch = async (url) => {
  const { pathname, search } = new URL(url);
  if (pathname === "/api/models") return Response.json(ids.map((id) => ({ id })));
  if (pathname.startsWith("/api/models/"))
    return Response.json({ id: pathname.slice(12), sha: "a".repeat(40), downloads: 1, gated: false, tags: [], siblings: [{ rfilename: "model.safetensors" }] });
  if (search) throw new Error(`unexpected request: ${url}`);
  return new Response(pathname.includes("secret-model") ? "PK\x03\x04\0\0\0\0\0\0" : "\x40\0\0\0\0\0\0\0{\"t\":{\"", { status: 206 });
};
