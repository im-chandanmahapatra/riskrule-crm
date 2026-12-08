/* Lightweight Server-Sent Events (SSE) broadcaster for real-time workspace updates.
   On serverless hosts (VERCEL=1), clients gracefully fall back to conditional ETag polling. */

export function createEventBus() {
  const clients = new Set();

  function subscribe(res, userId) {
    const entry = { res, userId };
    clients.add(entry);
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    const heartbeat = setInterval(() => {
      try {
        res.write(": ping\n\n");
      } catch {
        cleanup();
      }
    }, 25000).unref();
    const cleanup = () => {
      clearInterval(heartbeat);
      clients.delete(entry);
    };
    res.on("close", cleanup);
    res.on("error", cleanup);
    return cleanup;
  }

  function broadcast(kind = "update", payload = {}) {
    const line = `event: ${kind}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const entry of clients) {
      try {
        entry.res.write(line);
      } catch {
        clients.delete(entry);
      }
    }
  }

  function closeAll() {
    for (const entry of clients) {
      try {
        entry.res.end();
      } catch {}
    }
    clients.clear();
  }

  return { subscribe, broadcast, closeAll, size: () => clients.size };
}
