const POLL_MS = 1000;
const MAX_MS = 50_000;

export function versionStream(
  request: Request,
  readVersion: () => Promise<number | null>,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      let last: number | null = null;
      let closed = false;
      const send = (version: number) => {
        controller.enqueue(encoder.encode(`data: ${version}\n\n`));
      };
      const tick = async () => {
        if (closed) return;
        try {
          const version = await readVersion();
          if (version == null) return;
          if (last !== version) {
            last = version;
            send(version);
          }
        } catch {
          // keep the stream alive; the client also polls
        }
      };
      void tick();
      const poll = setInterval(() => {
        void tick();
      }, POLL_MS);
      const heartbeat = setInterval(() => {
        if (!closed) controller.enqueue(encoder.encode(`: ping\n\n`));
      }, 15000);
      const stop = () => {
        if (closed) return;
        closed = true;
        clearInterval(poll);
        clearInterval(heartbeat);
        clearTimeout(limit);
        controller.close();
      };
      const limit = setTimeout(stop, MAX_MS);
      request.signal.addEventListener("abort", stop);
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
