export type PilotEvent = {
  eventName: string;
  userId: string | null;
  sourceEndpointId: string | null;
  metadata: unknown;
};

export function summarizePilot(events: PilotEvent[]) {
  const count = (name: string) => events.filter((event) => event.eventName === name).length;
  const users = (name: string) => new Set(events.filter((event) => event.eventName === name).flatMap((event) => event.userId ? [event.userId] : [])).size;
  const started = users("character_chat_started");
  const firstReply = users("first_reply");
  const milestoneUsers = new Map<number, Set<string>>();
  const priceOptions: Record<string, number> = {};
  const replyReactions: Record<string, number> = {};
  for (const event of events) {
    const metadata = event.metadata && typeof event.metadata === "object" && !Array.isArray(event.metadata)
      ? event.metadata as Record<string, unknown>
      : {};
    if (event.eventName === "conversation_milestone" && event.userId && typeof metadata.turnCount === "number") {
      const set = milestoneUsers.get(metadata.turnCount) ?? new Set<string>();
      set.add(event.userId);
      milestoneUsers.set(metadata.turnCount, set);
    }
    if (event.eventName === "pricing_intent_selected" && typeof metadata.option === "string") {
      priceOptions[metadata.option] = (priceOptions[metadata.option] ?? 0) + 1;
    }
    if (event.eventName === "character_reply_reacted" && typeof metadata.replyMode === "string" && typeof metadata.reaction === "string") {
      const key = `${metadata.replyMode}:${metadata.reaction}`;
      replyReactions[key] = (replyReactions[key] ?? 0) + 1;
    }
  }
  const rate = (numerator: number, denominator: number) => denominator ? Math.round((numerator / denominator) * 1_000) / 10 : 0;
  return {
    startedUsers: started,
    firstReplyUsers: firstReply,
    activationToFirstReplyPct: rate(firstReply, started),
    turnMilestones: Object.fromEntries([...milestoneUsers].sort(([a], [b]) => a - b).map(([turn, set]) => [turn, { users: set.size, pctOfStarted: rate(set.size, started) }])),
    photoActions: count("photo_action_clicked"),
    presetViews: count("preset_image_viewed"),
    presetExpands: count("preset_image_expanded"),
    generatedImageRequests: count("image_requested"),
    replySuggestionUses: count("reply_suggestion_used"),
    episodeZeroCompletions: count("episode_zero_completed"),
    replyReactions,
    pricingIntent: priceOptions,
  };
}
