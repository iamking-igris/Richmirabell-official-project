import React, { useEffect, useState } from "react";
import type { NoteBlock } from "@/lib/note-schema";
import { contentApi } from "@/lib/backend";
import { aiRequest } from "@/services/api/ai";

type Diagram = Extract<NoteBlock, { type: "diagram" }>;
type Figure = Pick<Diagram, "assetKey" | "imageUrl" | "caption" | "alt">;
type Candidate = Figure & Pick<Diagram, "provenance">;

function keyFor(figure: Figure) {
  return figure.assetKey || figure.imageUrl?.match(/^(?:https?:\/\/[^/]+)?\/api\/v1\/content\/assets\/([^?#]+)/)?.[1];
}

function useDiagram(figure: Figure) {
  const key = keyFor(figure);
  const [asset, setAsset] = useState<{ key: string; url?: string }>();
  useEffect(() => {
    if (!key) return;
    let disposed = false;
    let url = "";
    contentApi.getAsset(key).then(blob => {
      if (disposed) return;
      url = URL.createObjectURL(blob);
      setAsset({ key, url });
    }).catch(() => { if (!disposed) setAsset({ key }); });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key]);
  if (key) return asset?.key === key ? asset.url : null;
  return /^(https?:\/\/|\/(?!\/)|blob:|data:image\/(png|jpeg|webp);base64,)/i.test(figure.imageUrl)
    ? figure.imageUrl : undefined;
}

export function DiagramImage(figure: Figure & { onLoaded?: () => void }) {
  const url = useDiagram(figure);
  const [broken, setBroken] = useState("");
  if (url === null) return <p role="status">Loading diagram…</p>;
  if (!url || url === broken) return <p role="status">Diagram unavailable. {figure.alt}</p>;
  return <img src={url} alt={figure.alt || figure.caption || "Lesson diagram"}
    onLoad={figure.onLoaded} onError={() => setBroken(url)} className="mx-auto max-h-[32rem] max-w-full object-contain" />;
}

const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold disabled:opacity-50";
const input = "mt-1 w-full rounded-lg border border-line p-2 text-sm";
const sides = ["Left", "Top", "Right", "Bottom"];

export function DiagramEditor({ block, onUpdate }: {
  block: Diagram; onUpdate: (updates: Partial<NoteBlock>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [url, setUrl] = useState("");
  const [candidate, setCandidate] = useState<Candidate>();
  const [loaded, setLoaded] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [trim, setTrim] = useState([0, 0, 0, 0]);
  const current = useDiagram(open ? block : { imageUrl: "", caption: "" });

  async function preview(make: () => Promise<Candidate>) {
    setBusy(true);
    setCandidate(undefined);
    setError("");
    try {
      setCandidate(await make());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not prepare a replacement.");
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File): Promise<Candidate> {
    const asset = await contentApi.uploadAsset(file);
    return { assetKey: asset.key, imageUrl: asset.url, caption: block.caption, provenance: "source" };
  }

  async function crop() {
    if (!current) throw new Error("Wait for the current diagram to load.");
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = current;
    await image.decode();
    const [l,t,r,b] = trim.map(v => v/100);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * (1-l-r));
    canvas.height = Math.round(image.naturalHeight * (1-t-b));
    canvas.getContext("2d")!.drawImage(image, image.naturalWidth*l, image.naturalHeight*t,
      canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Could not crop this image.");
    return upload(new File([blob], "crop.png", { type: "image/png" }));
  }

  async function redraw(): Promise<Candidate> {
    const { data } = await aiRequest<{ data: { key: string; url: string } }>("/ai/notes/diagrams/redraw", {
      method: "POST", timeoutMs: 180000,
      body: JSON.stringify({ assetKey: keyFor(block) || block.originalAssetKey,
        caption: block.caption, instructions: prompt }),
    });
    return { imageUrl: data.url, assetKey: data.key, caption: block.caption, provenance: "generated" };
  }

  return <section className="mb-6 space-y-3 rounded-xl border border-line bg-white p-4">
    <DiagramImage {...block} />
    {block.requiresReview && <p className="text-sm text-amber-800">{block.reviewNote || "Check the labels against the original."}</p>}
    <label className="block text-sm">Caption<input className={input} value={block.caption}
      onChange={e => onUpdate({ caption: e.target.value })} /></label>
    <label className="block text-sm">Alternative text<input className={input} value={block.alt || ""}
      onChange={e => onUpdate({ alt: e.target.value })} /></label>
    <button className={btn} type="button" disabled={busy} onClick={() => setOpen(!open)}>
      {open ? "Close editor" : "Edit diagram"}
    </button>
    {block.requiresReview && (block.assetKey || block.imageUrl) && <button type="button" className={btn}
      onClick={() => onUpdate({ requiresReview: false, reviewNote: undefined })}>Mark reviewed</button>}
    {open && <fieldset disabled={busy} className="min-w-0 space-y-3">
      <textarea className={input} aria-label="Diagram changes" value={prompt} maxLength={1500}
        placeholder="Describe any changes to the drawing or labels" onChange={e => setPrompt(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => preview(redraw)}>{prompt.trim() ? "Edit with AI" : "Regenerate"}</button>
        {(block.originalAssetKey || block.originalImageUrl) && <button type="button" className={btn}
          onClick={() => setCandidate({ assetKey: block.originalAssetKey, imageUrl: block.originalImageUrl || "",
            caption: block.caption, provenance: "source" })}>Use original</button>}
      </div>
      <label className="block text-sm">Upload replacement<input type="file" className={input}
        accept="image/png,image/jpeg,image/webp" onChange={e => {
          const file = e.target.files?.[0];
          if (file) void preview(() => upload(file));
          e.target.value = "";
        }} /></label>
      <details><summary>Use an image URL</summary>
        <input className={input} aria-label="Replacement URL" value={url} onChange={e => setUrl(e.target.value)} />
        <button type="button" className={btn} disabled={!/^(https:\/\/|\/(?!\/))/.test(url)}
          onClick={() => setCandidate({ imageUrl: url, assetKey: undefined, caption: block.caption, provenance: "source" })}>Preview URL</button>
      </details>
      {current && <details><summary>Crop current diagram</summary>
        {sides.map((side,i) => <label key={side} className="block text-sm">{side} {trim[i]}%
          <input className="w-full" type="range" min={0} max={45} value={trim[i]}
            onChange={e => setTrim(trim.map((v,j) => j === i ? Number(e.target.value) : v))} /></label>)}
        <button type="button" className={btn} onClick={() => preview(crop)}>Preview crop</button>
      </details>}
      {busy && <p role="status">Preparing replacement…</p>}
      {error && <p role="alert">{error}</p>}
      {candidate && <div className="space-y-3 rounded-lg bg-stone-50 p-3">
        <p>Check labels and measurements before accepting.</p>
        <DiagramImage key={candidate.imageUrl + String(candidate.assetKey)} {...candidate} onLoaded={() => setLoaded(candidate.assetKey || candidate.imageUrl)} />
        <button className={btn} type="button" disabled={!loaded || loaded !== (candidate.assetKey || candidate.imageUrl)} onClick={() => {
          onUpdate({ ...candidate, caption: block.caption, requiresReview: false, reviewNote: undefined,
            originalAssetKey: block.originalAssetKey || keyFor(block),
            originalImageUrl: block.originalImageUrl || block.imageUrl });
          setCandidate(undefined); setOpen(false); setPrompt("");
        }}>Use replacement</button>
        <button className={btn} type="button" onClick={() => setCandidate(undefined)}>Discard</button>
      </div>}
    </fieldset>}
  </section>;
}
