import os, sqlite3, uuid
from datetime import datetime, timezone
from typing import Literal
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB_PATH=os.getenv("DB_PATH","open_mind.db")
app=FastAPI(title="OPEN MIND AI API",version="0.2.0")
app.add_middleware(CORSMiddleware,allow_origins=os.getenv("CORS_ORIGINS","http://localhost:3000").split(","),allow_methods=["*"],allow_headers=["*"])

def db():
    c=sqlite3.connect(DB_PATH); c.row_factory=sqlite3.Row; return c
def now(): return datetime.now(timezone.utc).isoformat()
def init_db():
    with db() as c:
        c.execute("CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY,title TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL)")
        c.execute("CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL,role TEXT NOT NULL,content TEXT NOT NULL,created_at TEXT NOT NULL)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id,created_at)")
init_db()
class Msg(BaseModel):
    role: Literal["user","assistant","system"]
    content: str=Field(min_length=1,max_length=100000)
class ChatRequest(BaseModel):
    messages:list[Msg]=Field(min_length=1,max_length=100)
    conversation_id:str|None=None
    model:str|None=None
def models():
    primary=os.getenv("AI_MODEL","").strip()
    extras=[x.strip() for x in os.getenv("AI_MODELS","").split(",") if x.strip()]
    return list(dict.fromkeys(([primary] if primary else [])+extras))

@app.get("/")
def root(): return {"name":"OPEN MIND AI","version":"0.2.0","docs":"/docs"}
@app.get("/api/health")
def health(): return {"status":"ok","time":now()}
@app.get("/api/providers")
def providers():
    available=models()
    return {"configured":bool(os.getenv("AI_BASE_URL") and available),"provider":"OpenAI-compatible","model":available[0] if available else "Not configured","models":available}
@app.get("/api/conversations")
def list_conversations():
    with db() as c: return [dict(r) for r in c.execute("SELECT * FROM conversations ORDER BY updated_at DESC LIMIT 100")]
@app.post("/api/conversations")
def create_conversation():
    cid,stamp=str(uuid.uuid4()),now()
    with db() as c: c.execute("INSERT INTO conversations VALUES(?,?,?,?)",(cid,"New conversation",stamp,stamp))
    return {"id":cid,"title":"New conversation","created_at":stamp,"updated_at":stamp}
@app.get("/api/conversations/{cid}/messages")
def get_messages(cid:str):
    with db() as c:
        if not c.execute("SELECT id FROM conversations WHERE id=?",(cid,)).fetchone(): raise HTTPException(404,"Conversation not found")
        return [dict(r) for r in c.execute("SELECT role,content,created_at FROM messages WHERE conversation_id=? ORDER BY created_at,rowid",(cid,))]
@app.delete("/api/conversations/{cid}")
def delete_conversation(cid:str):
    with db() as c:
        if not c.execute("SELECT id FROM conversations WHERE id=?",(cid,)).fetchone(): raise HTTPException(404,"Conversation not found")
        c.execute("DELETE FROM messages WHERE conversation_id=?",(cid,)); c.execute("DELETE FROM conversations WHERE id=?",(cid,))
    return {"deleted":True}
@app.patch("/api/conversations/{cid}")
def rename_conversation(cid:str,payload:dict):
    title=str(payload.get("title","")).strip()[:120]
    if not title: raise HTTPException(422,"Title required")
    with db() as c:
        cur=c.execute("UPDATE conversations SET title=?,updated_at=? WHERE id=?",(title,now(),cid))
        if not cur.rowcount: raise HTTPException(404,"Conversation not found")
    return {"id":cid,"title":title}
@app.post("/api/chat")
async def chat(req:ChatRequest):
    base=os.getenv("AI_BASE_URL","").rstrip("/"); allowed=models()
    if not base or not allowed: raise HTTPException(503,"Configure AI_BASE_URL and AI_MODEL in the backend environment.")
    model=req.model or allowed[0]
    if model not in allowed: raise HTTPException(400,"Requested model is not in AI_MODELS allowlist.")
    key=os.getenv("AI_API_KEY",""); headers={"Authorization":f"Bearer {key}"} if key else {}
    try:
        async with httpx.AsyncClient(timeout=float(os.getenv("AI_TIMEOUT_SECONDS","90"))) as client:
            r=await client.post(base+"/chat/completions",json={"model":model,"messages":[m.model_dump() for m in req.messages],"stream":False},headers=headers)
            r.raise_for_status(); reply=r.json()["choices"][0]["message"]["content"]
        if not isinstance(reply,str): raise ValueError()
    except httpx.HTTPStatusError as e: raise HTTPException(502,f"Provider returned HTTP {e.response.status_code}")
    except (httpx.HTTPError,KeyError,IndexError,ValueError): raise HTTPException(502,"Could not obtain a valid response from the configured provider.")
    if req.conversation_id:
        stamp=now()
        with db() as c:
            if not c.execute("SELECT id FROM conversations WHERE id=?",(req.conversation_id,)).fetchone(): raise HTTPException(404,"Conversation not found")
            user=next((m for m in reversed(req.messages) if m.role=="user"),None)
            if user: c.execute("INSERT INTO messages VALUES(?,?,?,?,?)",(str(uuid.uuid4()),req.conversation_id,"user",user.content,stamp))
            c.execute("INSERT INTO messages VALUES(?,?,?,?,?)",(str(uuid.uuid4()),req.conversation_id,"assistant",reply,stamp))
            row=c.execute("SELECT title FROM conversations WHERE id=?",(req.conversation_id,)).fetchone()
            title=user.content.replace("\\n"," ")[:48] if user and row["title"]=="New conversation" else row["title"]
            c.execute("UPDATE conversations SET title=?,updated_at=? WHERE id=?",(title,stamp,req.conversation_id))
    return {"reply":reply,"model":model}
