export type NoteSource = { file: string; pages: number[] };

export type NoteBlock =
  | { id: string; type: 'objectives'; items: string[]; provenance?: 'extracted' | 'generated'; uncertain?: boolean; reviewNote?: string }
  | { id: string; type: 'heading'; level?: 1 | 2 | 3; text: string; source?: NoteSource; uncertain?: boolean; reviewNote?: string }
  | { id: string; type: 'paragraph'; text: string; source?: NoteSource; uncertain?: boolean; reviewNote?: string }
  | { id: string; type: 'list'; ordered: boolean; items: string[]; source?: NoteSource; uncertain?: boolean; reviewNote?: string }
  | { id: string; type: 'formula'; latex: string; label?: string; source?: NoteSource; uncertain?: boolean; reviewNote?: string }
  | { id: string; type: 'definition'; title?: string; entries: { term: string; definition: string }[]; source?: NoteSource; uncertain?: boolean; reviewNote?: string }
  | { id: string; type: 'diagram'; diagramId?: string; imageUrl: string; caption: string; alt?: string; provenance?: 'source' | 'generated'; requiresReview?: boolean; reviewNote?: string; originalImageUrl?: string; originalAssetKey?: string; assetKey?: string; source?: NoteSource }
  | { id: string; type: 'table'; headers: string[]; rows: string[][]; caption?: string; source?: NoteSource; uncertain?: boolean; reviewNote?: string }
  | { id: string; type: 'callout'; kind: 'note' | 'example' | 'warning' | 'key-idea'; title?: string; text: string; source?: NoteSource; uncertain?: boolean; reviewNote?: string }
  | { id: string; type: 'caption'; text: string; source?: NoteSource; uncertain?: boolean; reviewNote?: string };

export type BlockType = NoteBlock['type'];

export type NoteDocument = {
  subject: string;
  topic: string;
  title: string;
  subtitle: string;
  meta: string;
  blocks: NoteBlock[];
};
