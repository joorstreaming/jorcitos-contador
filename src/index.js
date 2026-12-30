
import { DurableObject } from "cloudflare:workers";

export class WatchCounter extends DurableObject {
  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ lastSeen: Date.now() });

    this.broadcast();

    return new Response(null, {
      status: 101,
      webSocket: client
    });
  }

  webSocketMessage(ws, message) {
    ws.serializeAttachment({ lastSeen: Date.now() });
    this.broadcast();

    this.ctx.storage.setAlarm(Date.now() + 45000);
  }

  async alarm() {
    const now = Date.now();

    for (const ws of this.ctx.getWebSockets()) {
      const data = ws.deserializeAttachment();

      if (!data || now - data.lastSeen > 45000) {
        ws.close(1000, "Disconnected");
      }
    }

    if (this.ctx.getWebSockets().length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + 45000);
    }

    this.broadcast();
  }

  webSocketClose() {
    this.broadcast();
  }

  webSocketError() {
    this.broadcast();
  }

  broadcast() {
    const count = this.ctx.getWebSockets().length;
    const message = JSON.stringify({ count });

    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(message);
      } catch {}
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== "/connect") {
      return new Response("Jorcito Watch Counter OK");
    }

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket required", { status: 426 });
    }

    const id = env.WATCH_COUNTER.idFromName("jorcito-watch");
    return env.WATCH_COUNTER.get(id).fetch(request);
  }
};
