/**
 * OPEN MIND AI (Claude build) - static Next.js export plus a small API.
 * Chats are answered by the MO.AI backend through a service binding, so no
 * provider key lives in this project. Conversations persist in a Durable Object
 * because the account token has no KV permission.
 */
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  MOAI: { fetch(request: Request): Promise<Response> };
  STORE: DurableObjectNamespace;
}

type Conversation = { id: string; title: string; created_at: string; updated_at: string };
type Msg = { role: string; content: string; created_at: string };
type Data = { conversations: Conversation[]; messages: Record<string, Msg[]> };

const now = () => new Date().toISOString();

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "*",
    },
  });
}

export class Store {
  private state: DurableObjectState;
  private data: Data | null = null;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  private async load(): Promise<Data> {
    if (!this.data) {
      this.data = (await this.state.storage.get<Data>("data")) ?? { conversations: [], messages: {} };
    }
    return this.data;
  }

  async fetch(request: Request): Promise<Response> {
    const body = (await request.json()) as Record<string, any>;
    const data = await this.load();
    const save = async () => this.state.storage.put("data", data);

    switch (body.op) {
      case "list":
        return Response.json(data.conversations);

      case "create": {
        const stamp = now();
        const conversation: Conversation = {
          id: crypto.randomUUID(),
          title: "New conversation",
          created_at: stamp,
          updated_at: stamp,
        };
        data.conversations.unshift(conversation);
        data.conversations = data.conversations.slice(0, 100);
        data.messages[conversation.id] = [];
        await save();
        return Response.json(conversation);
      }

      case "messages":
        return Response.json(data.messages[body.id] ?? []);

      case "exists":
        return Response.json({ exists: data.conversations.some((c) => c.id === body.id) });

      case "append": {
        const conversation = data.conversations.find((c) => c.id === body.id);
        if (!conversation) return Response.json({ ok: false });
        const stamp = now();
        const list = data.messages[body.id] ?? [];
        list.push({ role: "user", content: body.user, created_at: stamp });
        list.push({ role: "assistant", content: body.reply, created_at: stamp });
        data.messages[body.id] = list.slice(-200);
        if (conversation.title === "New conversation") {
          conversation.title = String(body.user).replace(/\s+/g, " ").slice(0, 48);
        }
        conversation.updated_at = stamp;
        await save();
        return Response.json({ ok: true });
      }

      case "delete": {
        data.conversations = data.conversations.filter((c) => c.id !== body.id);
        delete data.messages[body.id];
        await save();
        return Response.json({ deleted: true });
      }

      case "rename": {
        const conversation = data.conversations.find((c) => c.id === body.id);
        if (!conversation) return Response.json({ ok: false }, { status: 404 });
        conversation.title = body.title;
        conversation.updated_at = now();
        await save();
        return Response.json({ id: body.id, title: body.title });
      }

      default:
        return Response.json({ detail: "Unknown operation" }, { status: 400 });
    }
  }
}

async function store(env: Env, payload: Record<string, unknown>): Promise<any> {
  const stub = env.STORE.get(env.STORE.idFromName("main"));
  const response = await stub.fetch("https://store/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  return response.json();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") return json({}, 204);
    if (path === "/api/health") return json({ status: "ok", time: now() });

    if (path === "/api/providers") {
      return json({ configured: true, provider: "MO.AI", model: "mo-ai", models: ["mo-ai", "mo-ai-pro"] });
    }

    if (path === "/api/conversations" && request.method === "GET") {
      return json(await store(env, { op: "list" }));
    }

    if (path === "/api/conversations" && request.method === "POST") {
      return json(await store(env, { op: "create" }));
    }

    const match = path.match(/^\/api\/conversations\/([^/]+)(\/messages)?$/);
    if (match) {
      const id = decodeURIComponent(match[1]);
      const found = (await store(env, { op: "exists", id })).exists as boolean;

      if (match[2] && request.method === "GET") {
        if (!found) return json({ detail: "Conversation not found" }, 404);
        return json(await store(env, { op: "messages", id }));
      }

      if (request.method === "DELETE") {
        if (!found) return json({ detail: "Conversation not found" }, 404);
        return json(await store(env, { op: "delete", id }));
      }

      if (request.method === "PATCH") {
        const body = (await request.json().catch(() => ({}))) as { title?: string };
        const title = String(body.title ?? "").trim().slice(0, 120);
        if (!title) return json({ detail: "Title required" }, 422);
        if (!found) return json({ detail: "Conversation not found" }, 404);
        return json(await store(env, { op: "rename", id, title }));
      }
    }

    if (path === "/api/chat" && request.method === "POST") {
      const body = (await request.json().catch(() => null)) as
        | { conversation_id?: string; model?: string; messages?: Msg[] }
        | null;
      if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
        return json({ detail: "messages are required" }, 422);
      }
      const lastUser = [...body.messages].reverse().find((m) => m.role === "user");
      if (!lastUser) return json({ detail: "A user message is required" }, 422);

      const upstream = await env.MOAI.fetch(
        new Request("https://moai/api/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message: lastUser.content, conversationId: null }),
        }),
      );
      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => "");
        return json({ detail: `Backend returned HTTP ${upstream.status} ${detail.slice(0, 200)}` }, 502);
      }
      const answer = (await upstream.json()) as { text?: string };
      const reply = (answer.text ?? "").trim();
      if (!reply) return json({ detail: "Could not obtain a valid response." }, 502);

      if (body.conversation_id) {
        await store(env, { op: "append", id: body.conversation_id, user: lastUser.content, reply });
      }
      return json({ reply, model: body.model || "mo-ai" });
    }

    return env.ASSETS.fetch(request);
  },
};
