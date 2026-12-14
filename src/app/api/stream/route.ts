// Server-Sent Events: pushes readings, risk changes, alerts, deliveries, chat and simulator updates.
import { bus } from "@/server/bus";
import { currentSession } from "@/server/http";
import { ensureWatchdog } from "@/server/engine/service";
import { maybeAutostart } from "@/server/sim-controller";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  if (!(await currentSession())) return new Response("unauthenticated", { status: 401 });
  ensureWatchdog();
  maybeAutostart();
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (chunk: string) => { try { controller.enqueue(enc.encode(chunk)); } catch { cleanup(); } };
      const onMsg = (m: { type: string; data: unknown }) => send(`event: ${m.type}\ndata: ${JSON.stringify(m.data)}\n\n`);
      bus().on("msg", onMsg);
      send(`event: hello\ndata: {"ok":true}\n\n`);
      const ping = setInterval(() => send(`: ping\n\n`), 15000);
      cleanup = () => { clearInterval(ping); bus().off("msg", onMsg); };
      req.signal.addEventListener("abort", () => { cleanup(); try { controller.close(); } catch { /* closed */ } });
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
