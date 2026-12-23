"use client";

import { useState } from "react";
import { Bot, Send, ShieldCheck, User, AlertCircle } from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import type { AssistantMessage } from "@/types";

const QUICK_PROMPTS = [
  "Compare India and Japan economic and demographic indicators",
  "Where is the International Space Station right now?",
  "What are the latest verified global news headlines?",
  "Summarize active natural events reported by NASA EONET",
];

export default function AssistantPage() {
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      mode: "DATA_MODE",
      content:
        "Welcome to the ATLAS PRIME Intelligence Analyst. Ask about any country, compare nations, inspect live weather, query active NASA natural events, check ISS telemetry, or summarize current verified news.\n\nEvery answer cites its upstream source and clearly communicates uncertainty.",
      citations: [],
      createdAt: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: AssistantMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: json.reply,
          mode: json.mode,
          citations: json.citations ?? [],
          uncertainty: json.uncertainty,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? `Unable to reach analysis service: ${err.message}`
              : "Analysis request failed. Please retry.",
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 flex flex-col gap-6 min-h-[calc(100vh-4rem)]">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Source-Grounded Intelligence
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Bot className="h-7 w-7 text-cyan-400" aria-hidden="true" />
            AI Intelligence Assistant
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Server-side API integration keeping all keys secret, grounded in live public datasets with explicit citations.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[10px] font-mono uppercase tracking-[0.14em] text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Zero Client Key Exposure
        </span>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => sendMessage(q)}
            disabled={loading}
            className="rounded-xl border border-white/12 bg-white/[0.03] px-3 py-2 text-xs text-slate-300 hover:border-cyan-400/45 hover:text-cyan-200 transition disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="glass-panel rounded-2xl p-5 flex-1 space-y-5 max-h-[540px] overflow-y-auto" role="log" aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            {m.role === "assistant" && (
              <span className="h-8 w-8 shrink-0 rounded-lg border border-cyan-400/30 bg-cyan-500/10 flex items-center justify-center text-cyan-300">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <div
              className={`max-w-2xl rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-3 ${
                m.role === "user"
                  ? "bg-blue-600/25 border border-blue-400/35 text-white"
                  : "bg-[#060f22]/90 border border-white/[0.08] text-slate-200"
              }`}
            >
              {m.mode && (
                <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                  <span>{m.mode === "AI_SYNTHESIS" ? "LLM Synthesis + Live Data" : "Grounded Data Mode"}</span>
                </div>
              )}
              <div className="whitespace-pre-wrap">{m.content}</div>

              {m.citations && m.citations.length > 0 && (
                <div className="border-t border-white/[0.08] pt-2.5 flex flex-wrap gap-1.5">
                  {m.citations.map((c, idx) => (
                    <span key={`${c.label}-${idx}`}>
                      <ProvenanceBadge status={c.provenance} source={c.label} />
                    </span>
                  ))}
                </div>
              )}

              {m.uncertainty && (
                <p className="flex items-start gap-1.5 text-[11px] text-amber-300/85">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{m.uncertainty}</span>
                </p>
              )}
            </div>
            {m.role === "user" && (
              <span className="h-8 w-8 shrink-0 rounded-lg border border-white/15 bg-white/5 flex items-center justify-center text-slate-200">
                <User className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-3 text-xs font-mono text-cyan-300">
            <span className="h-2 w-2 rounded-full bg-cyan-400 animate-ping" aria-hidden="true" />
            Querying verified datasets & synthesizing analysis…
          </div>
        )}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="glass-panel rounded-2xl p-3 flex items-center gap-2.5"
      >
        <label htmlFor="assistant-input" className="visually-hidden">
          Ask ATLAS PRIME Intelligence Assistant
        </label>
        <input
          id="assistant-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about a country, compare economies, check ISS telemetry, or summarize news…"
          className="flex-1 bg-transparent px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#020814] hover:bg-cyan-300 disabled:opacity-40 transition"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Analyze</span>
        </button>
      </form>
    </div>
  );
}
