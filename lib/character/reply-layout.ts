// Keep the model's words intact, including punctuation. Never pad a short reply.
// Sentence boundaries make explanatory replies readable even if the model omits newlines.
export function formatCharacterReply(reply: string) {
  const sentences = reply.trim().split(/\n+|(?<=[.!?。！？])\s+/u).map(s => s.trim()).filter(Boolean);
  if (sentences.length <= 3) return sentences.join("\n");
  const groups = ["", "", ""];
  const target = Math.ceil(reply.length / 3);
  let group = 0;
  for (const sentence of sentences) {
    if (group < 2 && groups[group].length >= target) group++;
    groups[group] += (groups[group] ? " " : "") + sentence;
  }
  return groups.filter(Boolean).join("\n");
}
