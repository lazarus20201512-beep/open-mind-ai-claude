"use client";
import { useEffect, useRef, useState } from "react";

type Message = { role: "user" | "assistant"; content: string };
type Conversation = { id: string; title: string; updated_at: string };

const API = process.env.NEXT_PUBLIC_API_URL || "";

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState("");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Checking backend…");
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const end = useRef<HTMLDivElement | null>(null);

  async function refresh() {
    try {
      const response = await fetch(API + "/api/conversations");
      if (response.ok) {
        const data = await response.json();
        setConversations(Array.isArray(data) ? data : []);
      }
    } catch {
      setStatus("Backend offline");
    }
  }

  async function create(): Promise<string> {
    const response = await fetch(API + "/api/conversations", { method: "POST" });
    if (!response.ok) throw new Error("Backend unavailable");
    const data = await response.json();
    const id = String(data.id || "");
    setConversationId(id);
    setMessages([]);
    await refresh();
    return id;
  }

  async function open(id: string) {
    setConversationId(id);
    setBusy(true);
    try {
      const response = await fetch(`${API}/api/conversations/${id}/messages`);
      if (!response.ok) throw new Error("Could not load chat");
      const data = await response.json();
      const list: { role?: string; content?: string }[] = Array.isArray(data) ? data : [];
      setMessages(
        list
          .filter((m) => m.role !== "system")
          .map((m) => ({
            role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
            content: String(m.content ?? ""),
          })),
      );
    } catch (error) {
      setMessages([{ role: "assistant", content: error instanceof Error ? error.message : "Load failed" }]);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this conversation?")) return;
    const response = await fetch(`${API}/api/conversations/${id}`, { method: "DELETE" });
    if (response.ok) {
      if (id === conversationId) {
        setConversationId("");
        setMessages([]);
      }
      await refresh();
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const health = await fetch(API + "/api/health");
        if (!cancelled && health.ok) setStatus("Backend online");
      } catch {
        if (!cancelled) setStatus("Backend offline");
      }
      try {
        const providers = await fetch(API + "/api/providers");
        const data = await providers.json();
        const list = Array.isArray(data.models) ? data.models : [];
        if (!cancelled) {
          setModels(list);
          setModel(list[0] || "");
        }
      } catch {
        /* no models is fine, the chat still works */
      }
      await refresh();
      try {
        const response = await fetch(API + "/api/conversations", { method: "POST" });
        const data = await response.json();
        if (!cancelled && data && data.id) setConversationId(String(data.id));
        await refresh();
      } catch {
        if (!cancelled) setStatus("Backend offline");
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (end.current) end.current.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    let id = conversationId;
    if (!id) {
      try {
        id = await create();
      } catch {
        setStatus("Backend offline");
        return;
      }
    }
    const next: Message[] = messages.concat([{ role: "user", content: text }]);
    setInput("");
    setMessages(next);
    setBusy(true);
    try {
      const response = await fetch(API + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: id, model: model || undefined, messages: next }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Request failed");
      setMessages(next.concat([{ role: "assistant", content: String(data.reply || "") }]));
      await refresh();
    } catch (error) {
      setMessages(
        next.concat([
          { role: "assistant", content: "Connection notice: " + (error instanceof Error ? error.message : "Unexpected error") },
        ]),
      );
    } finally {
      setBusy(false);
    }
  }

  const suggestions = ["Explain a complex idea simply", "Design a software architecture", "Analyze a document or dataset"];

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brandMark">◎</div>
          <div>
            <b>OPEN MIND</b>
            <small>INTELLIGENCE WORKSPACE</small>
          </div>
        </div>
        <button className="newChat" onClick={() => { void create().catch(() => setStatus("Backend offline")); }}>
          ＋ <span>New conversation</span>
        </button>
        <div className="navLabel">WORKSPACE</div>
        <div className="navItem active">◈ <span>AI Chat</span></div>
        <div className="navItem muted">⌘ <span>Model Gateway</span><em>Active</em></div>
        <div className="navItem muted">✧ <span>Agent Studio</span><em>Next</em></div>
        <div className="navItem muted">▤ <span>Knowledge Base</span><em>Next</em></div>
        <div className="navItem muted">⌕ <span>Research Lab</span><em>Next</em></div>
        <div className="historyTitle">RECENT CHATS</div>
        <div className="history">
          {conversations.map((conversation) => (
            <div className={"historyRow " + (conversation.id === conversationId ? "selected" : "")} key={conversation.id}>
              <button onClick={() => { void open(conversation.id); }} title={conversation.title}>
                {conversation.title}
              </button>
              <button className="delete" onClick={() => { void remove(conversation.id); }} aria-label="Delete chat">
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="sidebarBottom">
          <span className="statusDot" />
          <div>
            <b>{status}</b>
            <small>{models.length ? models.length + " model(s) available" : "No model configured"}</small>
          </div>
        </div>
      </aside>

      <section className="main">
        <header className="topbar">
          <div>
            <span className="eyebrow">YOUR PRIVATE AI WORKSPACE</span>
            <h1>Think beyond limits<span>.</span></h1>
          </div>
          <div className="modelPicker">
            <label>MODEL</label>
            <select value={model} onChange={(event) => setModel(event.target.value)} disabled={models.length === 0}>
              {models.length === 0 ? <option>No model configured</option> : null}
              {models.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>
        </header>

        <div className="conversation">
          {messages.length === 0 ? (
            <div className="hero">
              <div className="orb">✧</div>
              <h2>What are we building today?</h2>
              <p>Research deeply. Think clearly. Create something meaningful.</p>
              <div className="suggestions">
                {suggestions.map((suggestion) => (
                  <button key={suggestion} onClick={() => setInput(suggestion)}>
                    {suggestion}<span>↗</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="messages">
            {messages.map((message, index) => (
              <article className={"message " + message.role} key={index}>
                <div className="avatar">{message.role === "user" ? "Y" : "✧"}</div>
                <div className="bubble">
                  <div className="role">{message.role === "user" ? "YOU" : "OPEN MIND"}</div>
                  <p>{message.content}</p>
                </div>
              </article>
            ))}
            {busy ? (
              <article className="message assistant">
                <div className="avatar">✧</div>
                <div className="bubble">
                  <div className="role">OPEN MIND</div>
                  <p>Thinking…</p>
                </div>
              </article>
            ) : null}
            <div ref={end} />
          </div>
        </div>

        <div className="composerWrap">
          <div className="composer">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
              placeholder="Message OPEN MIND AI…"
              rows={1}
            />
            <button disabled={busy || input.trim().length === 0} onClick={() => { void send(); }}>
              {busy ? "…" : "↑"}
            </button>
          </div>
          <div className="disclaimer">AI can make mistakes. Verify important information. Provider terms apply.</div>
        </div>
      </section>
    </main>
  );
}
