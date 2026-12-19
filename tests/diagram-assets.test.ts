import test from "node:test";
import assert from "node:assert/strict";
import { mapTopic, noteDocumentToNotes } from "../src/lib/mappers";

test("two figures keep their individual assets, captions and order", () => {
  const notes = noteDocumentToNotes({blocks: [
    {type:"heading", text:"Graphs"},
    {type:"diagram", assetKey:"a.png", imageUrl:"/api/v1/content/assets/a.png", caption:"First"},
    {type:"diagram", assetKey:"b.png", imageUrl:"/api/v1/content/assets/b.png", caption:"Second"},
  ]});
  assert.deepEqual(notes[0].diagrams?.map(d => [d.assetKey,d.caption]), [["a.png","First"],["b.png","Second"]]);
  assert.equal(notes[0].diagramSvg, undefined);
});

test("a caption-only diagram survives as a visible placeholder", () => {
  const notes = noteDocumentToNotes([{type:"diagram", caption:"A missing image"}]);
  assert.equal(notes[0].diagrams?.[0].caption, "A missing image");
});

test("reopening a topic retains the original crop and review state", () => {
  const body = { blocks: [{ id: "d1", type: "diagram", originalAssetKey: "crop.jpg", requiresReview: true }] };
  const saved = { body, title: "Plot", subject_id: "mathematics", id: "test" };
  assert.deepEqual(mapTopic(saved as Parameters<typeof mapTopic>[0]).body, body);
});
