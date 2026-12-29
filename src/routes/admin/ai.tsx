import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { aiRequest } from "../../services/api/ai";

export const Route = createFileRoute("/admin/ai")({ component: AiPage });

type Totals = {
  requests: number; success: number; failed: number; rateLimited: number;
  tokens: number; tokenReported: number; requestsLastMinute: number; tokensLastMinute: number; tokenReportedLastMinute: number; inputTokensLastMinute: number; inputReportedLastMinute: number;
};
type ModelUsage = Totals & { model: string; provider?: string; lastStatus: number | null; lastSuccess: boolean; lastAt: string };
type Event = { id: string; model: string; provider?: string; kind: string; at: string; success: boolean; status: number | null; latencyMs: number; totalTokens: number | null };
type Job = { id: string; kind: string; status: string; createdAt: number; updatedAt: number };
type GroqConfig = {
  configured: boolean; enabled: boolean; keyHint: string; keySource: string;
  model: string; visionModel: string;
};
type Monitor = {
  configuration: { configured: boolean; model: string; keyHint: string; keySource: string; provider: string };
  imageModel: string;
  groq?: GroqConfig;
  usage: { asOf: string; truncated: boolean; totals: Totals; models: ModelUsage[]; kinds: (Totals & { kind: string })[]; recent: Event[] };
  jobs: { counts: Record<"queued" | "running" | "done" | "error", number>; ttlSeconds: number; recent: Job[] };
};

const format = (n: number) => n.toLocaleString();
const date = (value: string | number) => new Date(value).toLocaleString();
const kindName = (kind: string) => ({ text: "Text & reasoning", image_ocr: "Image OCR", document_analysis: "Document analysis", diagram_generation: "Diagram generation", connection_test: "Connection test" }[kind] ?? kind.replace(/_/g, " "));
const outcome = (success: boolean, status: number | null) => success ? "Responded" : status === 429 ? "Rate limited" : status ? `HTTP ${status}` : "Request failed";
const providerName = (provider?: string) => provider === "groq" ? "Groq" : "Gemini";
const button = "rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-ink/5 disabled:opacity-50";
function Panel({ children, title, subtitle }: { children: ReactNode; title: string; subtitle?: string }) {
  return <section className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-6">
    <h2 className="font-display text-xl">{title}</h2>
    {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
    <div className="mt-4">{children}</div>
  </section>;
}
function Metric({ title, value, detail }: { title: string; value: string | number; detail: string }) {
  return <div className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-5">
    <p className="text-sm text-muted">{title}</p>
    <p className="mt-2 font-display text-3xl tabular-nums">{value}</p>
    <p className="mt-2 text-xs text-muted">{detail}</p>
  </div>;
}

export function AiPage() {
  const [data, setData] = useState<Monitor | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [groqKey, setGroqKey] = useState("");
  const [groqModel, setGroqModel] = useState("");
  const [visionModel, setVisionModel] = useState("");
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [groqBusy, setGroqBusy] = useState(false);
  const [groqResult, setGroqResult] = useState<{ ok: boolean; message: string } | null>(null);
  const inFlight = useRef(false);
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    try {
      const result = await aiRequest<Monitor>("/ai/admin/monitor", { timeoutMs: 20000, cache: "no-store" });
      if (!result?.usage || !result?.jobs) throw new Error("The monitoring endpoint returned an invalid response.");
      if (alive.current) { setData(result); setError(""); }
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : "Unable to load AI monitoring.");
    } finally {
      inFlight.current = false;
      if (alive.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 30000);
    return () => { alive.current = false; window.clearInterval(timer); };
  }, [refresh]);

  async function testConnection(vision = false) {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await aiRequest<{ message: string }>(`/ai/admin/test?vision=${vision}`, { method: "POST", timeoutMs: 40000 });
      if (alive.current) setTestResult({ ok: true, message: result.message });
    } catch (err) {
      if (alive.current) setTestResult({ ok: false, message: err instanceof Error ? err.message : "Connection test failed." });
    } finally {
      if (alive.current) { setTesting(false); void refresh(); }
    }
  }

  async function saveGroq(clearKey = false) {
    if (groqBusy) return;
    setGroqBusy(true);
    setGroqResult(null);
    try {
      const result = await aiRequest<{ groq: GroqConfig }>("/ai/admin/groq/config", {
        method: "POST",
        body: JSON.stringify({
          ...(clearKey ? { clearKey: true } : groqKey.trim() ? { apiKey: groqKey.trim() } : {}),
          ...(groqModel.trim() ? { model: groqModel.trim() } : {}),
          ...(visionModel.trim() ? { visionModel: visionModel.trim() } : {}),
          enabled: enabled ?? data?.groq?.enabled ?? false,
        }),
      });
      if (alive.current) {
        setData(prev => prev ? { ...prev, groq: result.groq } : prev);
        setGroqKey(""); setGroqModel(""); setVisionModel(""); setEnabled(null);
        setGroqResult({ ok: true, message: clearKey ? "Saved credential cleared. The environment key, if present, remains available." : "Groq fallback settings saved." });
      }
    } catch (err) {
      if (alive.current) setGroqResult({ ok: false, message: err instanceof Error ? err.message : "Could not save fallback settings." });
    } finally {
      if (alive.current) { setGroqBusy(false); void refresh(); }
    }
  }

  async function testGroq(vision = false) {
    if (groqBusy) return;
    setGroqBusy(true);
    setGroqResult(null);
    try {
      const result = await aiRequest<{ message: string }>(`/ai/admin/groq/test?vision=${vision}`, { method: "POST", timeoutMs: 40000 });
      if (alive.current) setGroqResult({ ok: true, message: result.message });
    } catch (err) {
      if (alive.current) setGroqResult({ ok: false, message: err instanceof Error ? err.message : "Groq connection failed." });
    } finally {
      if (alive.current) { setGroqBusy(false); void refresh(); }
    }
  }

  const totals = data?.usage.totals;
  const primary = data?.usage.models.find(m => m.provider !== "groq" && m.model === data.configuration.model);
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="font-display text-3xl sm:text-4xl">AI &amp; OCR</h1>
          <p className="mt-2 text-muted">Monitor AI providers, requests, token usage and document extraction jobs.</p>
          <p className="mt-2 text-xs text-muted">{data ? `Updated ${date(data.usage.asOf)} · ` : ""}Refreshes every 30 seconds without making provider requests.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={button} onClick={() => void refresh()} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
          <button className={button} onClick={() => void testConnection()} disabled={testing || !data?.configuration.configured}>{testing ? "Testing…" : "Test Gemini text"}</button>
          <button className={button} onClick={() => void testConnection(true)} disabled={testing || !data?.configuration.configured}>Test Gemini vision</button>
          <a className={button} href="/admin/settings">AI settings</a>
        </div>
      </header>
      {error && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">{data ? "Showing last available data. " : ""}{error}</div>}
      {testResult && <div role="status" className={`rounded-xl border p-4 text-sm ${testResult.ok ? "border-green-300 bg-green-50 text-green-800" : "border-red-300 bg-red-50 text-red-800"}`}>{testResult.message}</div>}
      {!data && !error && <p role="status" className="text-sm text-muted">Loading AI monitoring…</p>}
      {data && totals && <>
        <Panel title="Provider status" subtitle="Configuration and the latest recorded response, not a continuous uptime probe.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-xs text-muted">Gemini API</p><p className="mt-1 font-medium">{data.configuration.configured ? "Key configured" : "Not configured"}</p><p className="text-xs text-muted">{data.configuration.keyHint || "No key"}</p></div>
            <div><p className="text-xs text-muted">Text model</p><p className="mt-1 break-all font-medium">{data.configuration.model}</p></div>
            <div><p className="text-xs text-muted">Diagram image model</p><p className="mt-1 break-all font-medium">{data.imageModel}</p></div>
            <div><p className="text-xs text-muted">Text model's last response</p><p className="mt-1 font-medium">{primary ? outcome(primary.lastSuccess, primary.lastStatus) : "No recent requests"}</p>{primary && <p className="text-xs text-muted">{date(primary.lastAt)}</p>}</div>
          </div>
          <p className="mt-4 text-xs text-muted">Text and vision tests each use one direct Gemini request without Groq fallback. The vision test checks structured JSON using a synthetic image.</p>
        </Panel>
        {data.groq && <Panel title="Groq fallback" subtitle="Automatically handles supported text and vision requests when Gemini is unavailable. Nano Banana remains the image-generation provider.">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${data.groq.configured && data.groq.enabled ? "bg-emerald-100 text-emerald-800" : "bg-soft text-muted"}`}>
              {data.groq.configured ? data.groq.enabled ? "Fallback enabled" : "Fallback disabled" : "Key not configured"}
            </span>
            <span className="text-xs text-muted">{data.groq.keyHint || "No key"}{data.groq.configured ? ` · ${data.groq.keySource}` : ""}</span>
            <label className="ml-auto flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={enabled ?? data.groq.enabled} onChange={e => setEnabled(e.target.checked)} disabled={groqBusy} className="size-4 accent-primary" /> Enable automatic failover
            </label>
          </div>
          <form className="mt-4 space-y-4" onSubmit={e => { e.preventDefault(); void saveGroq(); }}>
            <label className="block text-sm font-medium">Groq API key
              <input type="password" value={groqKey} onChange={e => setGroqKey(e.target.value)} placeholder={data.groq.configured ? "Leave blank to keep current key" : "Enter API key"} autoComplete="off" spellCheck={false} disabled={groqBusy}
                className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">Text model
                <input value={groqModel} onChange={e => setGroqModel(e.target.value)} placeholder={data.groq.model} disabled={groqBusy} spellCheck={false} className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm" />
              </label>
              <label className="block text-sm font-medium">Vision model
                <input value={visionModel} onChange={e => setVisionModel(e.target.value)} placeholder={data.groq.visionModel} disabled={groqBusy} spellCheck={false} className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm" />
              </label>
            </div>
            <p className="text-xs text-muted">Leave model fields blank to retain the saved model IDs. Vision must support image input. If enabled, failed Gemini tasks may send the same educational content to Groq; the credential is stored server-side and never returned in full.</p>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={groqBusy} className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-fg disabled:opacity-50">{groqBusy ? "Working…" : "Save settings"}</button>
              <button type="button" disabled={groqBusy || !data.groq.configured} onClick={() => void testGroq()} className={button}>Test text</button>
              <button type="button" disabled={groqBusy || !data.groq.configured} onClick={() => void testGroq(true)} className={button}>Test vision</button>
              {data.groq.keySource === "saved" && <button type="button" disabled={groqBusy} onClick={() => { if (window.confirm("Clear the saved Groq key? An environment key, if configured, will still be used.")) void saveGroq(true); }} className={button}>Clear saved key</button>}
            </div>
          </form>
          {groqResult && <p role="status" className={`mt-3 rounded-xl border p-3 text-sm ${groqResult.ok ? "border-green-300 bg-green-50 text-green-800" : "border-red-300 bg-red-50 text-red-800"}`}>{groqResult.message}</p>}
        </Panel>}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric title="Requests" value={format(totals.requests)} detail="Completed provider attempts · last 24h" />
          <Metric title="Success rate" value={totals.requests ? `${(100 * totals.success / totals.requests).toFixed(1)}%` : "—"} detail="Provider response, not OCR quality" />
          <Metric title="Reported tokens" value={totals.tokenReported ? format(totals.tokens) : "—"} detail={`${totals.tokenReported} of ${totals.requests} attempts reported tokens`} />
          <Metric title="Rate-limited requests" value={format(totals.rateLimited)} detail="HTTP 429 · last 24h" />
        </div>
        <Panel title="Quota & rate limits" subtitle="Observed Richmirabel activity, not providers’ full project quotas.">
          {totals.rateLimited > 0 && <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">An AI provider returned rate-limit or quota errors in the last 24 hours. Check the affected model and provider limits before retrying.</div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Metric title="Requests in last minute" value={format(totals.requestsLastMinute)} detail="All models · completed calls" />
            <Metric title="Input tokens in last minute" value={totals.inputReportedLastMinute ? format(totals.inputTokensLastMinute) : "—"} detail="All models · available token metadata" />
          </div>
          <p className="mt-4 text-sm text-muted">Exact remaining RPM, TPM and daily quota are not returned by these requests. Other apps using the same provider account and SDK-internal retries may not be represented here.</p>
          <a href="https://aistudio.google.com/rate-limit" target="_blank" rel="noreferrer" className="mt-3 inline-block rounded-xl border border-line px-4 py-2 text-sm font-medium">View Google AI Studio quota ↗</a>
          {data.usage.truncated && <p className="mt-3 text-sm text-muted">Showing the latest 20,000 attempts; totals are lower bounds.</p>}
        </Panel>
        <Panel title="Usage by model" subtitle="Rolling 24 hours · fallback models are counted separately.">
          <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-muted"><tr>{["Model", "Requests (24h)", "Requests (1m)", "Tokens (24h)", "Input tokens (1m)", "429", "Latest response"].map(h => <th key={h} className="whitespace-nowrap p-2 font-medium">{h}</th>)}</tr></thead><tbody>
            {data.usage.models.map(m => <tr key={`${m.provider ?? "gemini"}:${m.model}`} className="border-t border-line"><td className="p-2 font-medium">{m.model}<div className="text-xs font-normal text-muted">{providerName(m.provider)}</div></td><td className="p-2">{format(m.requests)}</td><td className="p-2">{format(m.requestsLastMinute)}</td><td className="p-2">{m.tokenReported ? format(m.tokens) : "—"}</td><td className="p-2">{m.inputReportedLastMinute ? format(m.inputTokensLastMinute) : "—"}</td><td className="p-2">{m.rateLimited}</td><td className="whitespace-nowrap p-2">{outcome(m.lastSuccess, m.lastStatus)}</td></tr>)}
            {!data.usage.models.length && <tr><td colSpan={7} className="p-3 text-muted">No measured requests yet. History begins when monitoring is deployed.</td></tr>}
          </tbody></table></div>
        </Panel>
        <Panel title="Usage by operation" subtitle="Each provider attempt is counted, including explicit retries and fallbacks.">
          <div className="divide-y divide-line">{data.usage.kinds.map(k => <div key={k.kind} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span className="font-medium">{kindName(k.kind)}</span><span className="text-muted">{format(k.requests)} requests · {k.failed} failed · {k.rateLimited} rate limited</span></div>)}
          {!data.usage.kinds.length && <p className="text-sm text-muted">No operations recorded yet.</p>}</div>
        </Panel>
        <Panel title="OCR jobs" subtitle="Current backend process only. Completed jobs expire and restarts clear this list.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{(["queued", "running", "done", "error"] as const).map(s => <Metric key={s} title={({ queued: "Queued", running: "Processing", done: "Completed", error: "Failed" })[s]} value={data.jobs.counts[s]} detail="Current job registry" />)}</div>
          <div className="mt-4 divide-y divide-line">{data.jobs.recent.map(j => <div key={j.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{kindName(j.kind)} · <span className="font-medium">{j.status}</span></span><span className="text-xs text-muted">{date(j.updatedAt * 1000)}</span></div>)}
          {!data.jobs.recent.length && <p className="text-sm text-muted">No recent OCR jobs.</p>}</div>
        </Panel>
        <Panel title="Recent AI requests" subtitle="Latest 25 provider responses and failures; no source content or API keys are logged.">
          <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-muted"><tr>{["Time", "Model / operation", "Result", "Latency", "Tokens"].map(h => <th key={h} className="whitespace-nowrap p-2 font-medium">{h}</th>)}</tr></thead><tbody>
          {data.usage.recent.map(e => <tr className="border-t border-line" key={e.id}><td className="whitespace-nowrap p-2">{date(e.at)}</td><td className="p-2"><div>{e.model}</div><div className="text-xs text-muted">{providerName(e.provider)} · {kindName(e.kind)}</div></td><td className="whitespace-nowrap p-2">{outcome(e.success, e.status)}</td><td className="whitespace-nowrap p-2">{(e.latencyMs / 1000).toFixed(1)}s</td><td className="p-2">{e.totalTokens == null ? "—" : format(e.totalTokens)}</td></tr>)}
          {!data.usage.recent.length && <tr><td colSpan={5} className="p-3 text-muted">No requests recorded yet.</td></tr>}
          </tbody></table></div>
        </Panel>
      </>}
      <p className="text-xs text-muted">AI-extracted lessons are saved as drafts; only an administrator can publish them.</p>
    </div>
  );
}

