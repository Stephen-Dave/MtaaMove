// Glue between transport (simulator UI or WhatsApp webhook) and the chatbot engine.
import * as repo from "../repo";
import { handleInbound, liveDeps, type Inbound } from "./engine";
import type { MessagingAdapter } from "../messaging/adapter";
import { rateLimit } from "../security";
import { ensureWatchdog } from "../engine/service";

export async function processInbound(adapter: MessagingAdapter, msg: Inbound): Promise<{ replies: number; error?: string }> {
  ensureWatchdog();
  repo.insertChatMessage({
    phone: msg.from, direction: "IN", kind: msg.location ? "location" : "text",
    body: msg.location ? `📍 Location shared${msg.location.name ? `: ${msg.location.name}` : ""} (${msg.location.lat.toFixed(5)}, ${msg.location.lng.toFixed(5)})` : msg.text ?? "",
    meta: msg.location ? { location: msg.location } : undefined, channel: adapter.channel,
  });
  repo.touchInbound(msg.from);
  if (!rateLimit(`chat:${msg.from}`, 20, 0.5)) {
    await adapter.send(msg.from, { text: "You're sending messages too quickly. Please wait a moment and try again." });
    return { replies: 1, error: "rate_limited" };
  }
  let replies: string[];
  try {
    replies = await handleInbound(await liveDeps(), msg);
  } catch (e) {
    repo.logEvent("chatbot_error", "error", "chatbot", e instanceof Error ? e.message : String(e));
    replies = ["Sorry — MtaaMove is having a technical problem and could not complete your request. Flood information may be unavailable right now; please stay away from floodwater and try again shortly."];
  }
  repo.touchInbound(msg.from); // again, in case this message created the subscriber (24h window tracking)
  for (const text of replies) {
    const r = await adapter.send(msg.from, { text, kind: "text" });
    if (!r.ok) repo.logEvent("chat_reply_failed", "error", "chatbot", `Reply to ${msg.from.slice(0, 7)}… failed: ${r.error}`);
  }
  return { replies: replies.length };
}
