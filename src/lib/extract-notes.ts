import type { NoteDocument, NoteBlock, NoteSource } from "@/lib/note-schema";
import { aiRequest, AiRequestError, AI_TIMEOUT_MS } from "@/services/api/ai";

export type SelectedNotesFile = { name: string; mimeType: string; fileBase64: string };

export type ExtractNotesResult =
  | { ok: true; data: NoteDocument; summary?: unknown; checks?: unknown[]; warnings?: string[] }
  | { ok: false, message: string };

function fileSource(value: unknown): NoteSource | undefined {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : null;
  if (!record) return undefined;
  const file = typeof record.file === "string" ? record.file : "";
  const pages = Array.isArray(record.pages) ? record.pages.map(Number).filter(Number.isFinite) : [];
  return file ? { file, pages } : undefined;
}

function normalizeBlock(b: any, idx: number): NoteBlock | null {
  const id = typeof b?.id === "string" && b.id ? b.id : `gen-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
  const source = fileSource(b?.source);
  const uncertain = Boolean(b?.uncertain);
  const reviewNote = typeof b?.reviewNote === "string" ? b.reviewNote : undefined;

  switch (b?.type) {
    case "objectives":
      return { id, type: "objectives", items: Array.isArray(b.items) ? b.items.map(String).filter(Boolean) : [], provenance: b.provenance === "generated" ? "generated" : "extracted", uncertain, reviewNote };
    case "heading":
      return { id, type: "heading", level: b.level === 1 || b.level === 2 || b.level === 3 ? b.level : undefined, text: typeof b.text === "string" ? b.text : "", source, uncertain, reviewNote };
    case "paragraph":
      return { id, type: "paragraph", text: typeof b.text === "string" ? b.text : "", source, uncertain, reviewNote };
    case "list":
      return { id, type: "list", ordered: Boolean(b.ordered), items: Array.isArray(b.items) ? b.items.map(String).filter(Boolean) : [], source, uncertain, reviewNote };
    case "formula":
      return { id, type: "formula", latex: typeof b.latex === "string" ? b.latex : "", label: typeof b.label === "string" ? b.label : undefined, source, uncertain, reviewNote };
    case "definition":
      return { id, type: "definition", title: typeof b.title === "string" ? b.title : undefined, entries: Array.isArray(b.entries) ? b.entries.filter((e: any) => e && typeof e === "object").map((e: any) => ({ term: String(e.term || ""), definition: String(e.definition || "") })).filter((e: any) => e.term || e.definition) : [], source, uncertain, reviewNote };
    case "table":
      return { id, type: "table", headers: Array.isArray(b.headers) ? b.headers.map(String) : [], rows: Array.isArray(b.rows) ? b.rows.map((r: any) => Array.isArray(r) ? r.map(String) : []).filter((r: string[]) => r.length) : [], caption: typeof b.caption === "string" ? b.caption : undefined, source, uncertain, reviewNote };
    case "callout":
      return { id, type: "callout", kind: ["example", "warning", "key-idea"].includes(b.kind) ? b.kind : "note", title: typeof b.title === "string" ? b.title : undefined, text: typeof b.text === "string" ? b.text : "", source, uncertain, reviewNote };
    case "caption":
      return { id, type: "caption", text: typeof b.text === "string" ? b.text : "", source, uncertain, reviewNote };
    case "diagram":
      return { id, type: "diagram", diagramId: typeof b.diagramId === "string" ? b.diagramId : undefined, imageUrl: typeof b.imageUrl === "string" ? b.imageUrl : "", caption: typeof b.caption === "string" ? b.caption : "", alt: typeof b.alt === "string" ? b.alt : undefined, provenance: b.provenance === "generated" ? "generated" : "source", requiresReview: Boolean(b.requiresReview), reviewNote: typeof b.reviewNote === "string" ? b.reviewNote : undefined, originalImageUrl: typeof b.originalImageUrl === "string" ? b.originalImageUrl : undefined, originalAssetKey: typeof b.originalAssetKey === "string" ? b.originalAssetKey : undefined, assetKey: typeof b.assetKey === "string" ? b.assetKey : undefined, source };
    default:
      return typeof b?.text === "string" && b.text.trim() ? { id, type: "paragraph", text: b.text, source, uncertain, reviewNote } : null;
  }
}

export async function extractNotesFromFiles(
  files: SelectedNotesFile[],
  options: { generateDiagrams?: boolean; idempotencyKey?: string; onProgress?: (progress: any) => void } = {}
): Promise<ExtractNotesResult> {
  if (!files.length) return { ok: false, message: "Select at least one source file." };

  try {
    const created = await aiRequest<{ ok: boolean; data?: any; message?: string }>(
      "/ai/notes/jobs",
      {
        method: "POST",
        timeoutMs: 60_000,
        body: JSON.stringify({
          files: files.map((file) => ({ name: file.name, mimeType: file.mimeType, fileBase64: file.fileBase64 })),
          generateDiagrams: options.generateDiagrams,
          idempotencyKey: options.idempotencyKey,
        }),
      }
    );

    const jobId = created.data?.id;
    if (!created.ok || !jobId) {
      return { ok: false, message: created.message || "Couldn't start document processing." };
    }

    let job: any = created.data;
    const deadline = Date.now() + 300_000;
    while (job.status === "queued" || job.status === "running") {
      if (Date.now() > deadline) {
        return { ok: false, message: "Document processing timed out. You can retry this source set." };
      }
      await new Promise((resolve) => window.setTimeout(resolve, 750));
      const polled = await aiRequest<{ ok: boolean; data?: any; message?: string }>(
        `/ai/notes/jobs/${encodeURIComponent(jobId)}`,
        { method: "GET", timeoutMs: 30_000 }
      );
      job = polled.data || job;
      if (typeof options.onProgress === "function") options.onProgress(job.progress || {});
    }

    if (job.status === "failed" || job.status === "error") {
      return { ok: false, message: job.error?.message || job.error || "Couldn't process the uploaded documents." };
    }
    if (!job.result) {
      return { ok: false, message: "The processing job completed without a lesson result." };
    }

    const json = job.result;
    const raw = json.document || json;
    const blocks = Array.isArray(raw.blocks) ? raw.blocks.map(normalizeBlock).filter((block: NoteBlock | null): block is NoteBlock => block !== null) : [];
    const doc: NoteDocument = {
      subject: typeof raw.subject === "string" ? raw.subject : "",
      topic: typeof raw.topic === "string" ? raw.topic : "",
      title: typeof raw.title === "string" ? raw.title : "Untitled Lesson",
      subtitle: typeof raw.subtitle === "string" ? raw.subtitle : "",
      meta: typeof raw.meta === "string" ? raw.meta : "",
      blocks,
    };

    return { ok: true, data: doc, summary: json.summary, checks: Array.isArray(json.checks) ? json.checks : [], warnings: Array.isArray(json.warnings) ? json.warnings : [] };
  } catch (err: any) {
    const raw = String(err?.message || "");
    const isNetwork = err instanceof AiRequestError ? err.code === "network" : err instanceof TypeError || raw.includes("fetch failed") || raw.includes("Failed to fetch") || raw.includes("NetworkError");
    return { ok: false, message: isNetwork ? "Could not reach the extraction service. Check your connection and try again." : raw || "Couldn't read the note. Please try clearer source files." };
  }
}

export async function extractNotesFromImage(fileBase64: string, mimeType: string = "image/jpeg"): Promise<ExtractNotesResult> {
  return extractNotesFromFiles([{ name: "note", mimeType, fileBase64 }]);
}
