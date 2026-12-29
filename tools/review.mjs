// Findings a person must look at before anything is published: a .safetensors file that holds something else may be an
// attack, and its publisher or Hugging Face should hear first. data/reviewed.json lists the ones already looked at.
export function toReview(results, reviewed) {
  return results.flatMap((r) => r.disguised.map((file) => `${r.id}/${file}`)).filter((name) => !reviewed.includes(name));
}

// The daily job's log is public, so there it gives no names and no number.
export function reviewMessage(names, publicLog) {
  return "a finding needs a private review; nothing was written, the old data stays. " +
    (publicLog ? "Run tools/collect.mjs on your own computer to see it" : `To look at:\n${names.join("\n")}`);
}
