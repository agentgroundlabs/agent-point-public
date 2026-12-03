type HintMessage = { role: string; replyMode?: string | null; replySuggestions?: string[] };

// Old conversations and interrupted/legacy responses still get useful controls,
// without a model call on page load or copying hints between conversations.
export function replyHints(messages: HintMessage[], firstChoices: string[] = []): string[] {
  const latest = [...messages].reverse().find(message => message.role === "assistant");
  const hasUser = messages.some(message => message.role === "user");
  const fallbacks: Record<string, string[]> = {
    everyday: ["그 얘기 조금 더 듣고 싶어", "나는 오늘 이런 일이 있었어"],
    comfort: ["조금만 더 들어줄래?", "그 말 들으니까 마음이 놓여"],
    flirt: ["그 말, 나 조금 설레는데", "지금 무슨 생각 하는지 궁금해"],
    tease: ["너 지금 나 놀리는 거지? ㅎㅎ", "그 다음 말도 듣고 싶은데"],
    story_reveal: ["그래서 다음엔 어떻게 됐어?", "그때 네 마음은 어땠어?"],
  };
  const candidates = [...(latest?.replySuggestions ?? []), ...(!hasUser ? firstChoices : []), ...(fallbacks[latest?.replyMode ?? "everyday"] ?? fallbacks.everyday)];
  return [...new Set(candidates.map(value => value.trim()).filter(Boolean))].slice(0, 2);
}
