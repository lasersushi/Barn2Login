import { ALREADY_REPLIED, handleCommand } from "@/discord/commands";
import type { Interaction, InteractionResponse } from "@/discord/types";

// For commands that answer with a plain JSON reply. Fails the test if the
// command instead replied through Discord's callback endpoint (a file).
export async function commandReply(interaction: Interaction): Promise<InteractionResponse> {
  const res = await handleCommand(interaction);
  if (res === ALREADY_REPLIED) throw new Error("expected a JSON reply, but the command replied with a file");
  return res;
}
