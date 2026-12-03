// Structured Responses stream raw JSON. Expose only the reply field while it
// arrives; the full structured response is still validated before persistence.
export function partialCharacterReply(raw: string) {
  const start = /"reply"\s*:\s*"/.exec(raw);
  if (!start) return "";
  let value = "";
  for (let index = start.index + start[0].length; index < raw.length; index += 1) {
    const char = raw[index];
    if (char === '"') break;
    if (char !== "\\") { value += char; continue; }
    const escaped = raw[++index];
    if (!escaped) break;
    if (escaped === "u") {
      const code = raw.slice(index + 1, index + 5);
      if (!/^[0-9a-fA-F]{4}$/.test(code)) break;
      value += String.fromCharCode(Number.parseInt(code, 16));
      index += 4;
    } else {
      const escapes: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
      value += escapes[escaped] ?? escaped;
    }
  }
  return value;
}
