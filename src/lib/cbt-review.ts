export type ReviewState = "correct" | "incorrect" | "skipped" | "answered" | "unscored";
export type ReviewFilter = "all" | "correct" | "incorrect" | "skipped" | "unmarked";

export type ReviewQuestion = {
  id: string;
  status?: string;
  theory?: boolean;
  written?: string;
  pick?: string | null;
  answer?: string | null;
  correct?: boolean | null;
  subjectId?: string | null;
  subject?: string | null;
};

export function reviewState(item: ReviewQuestion): ReviewState {
  const status = String(item.status || "").toLowerCase();
  if (status === "unanswered") return "skipped";
  if (item.theory) {
    if (status === "correct" || status === "incorrect" || status === "skipped") return status;
    return item.written?.trim() ? "answered" : "skipped";
  }
  // An absent answer key is never a wrong answer.
  if (item.pick == null || item.pick === "") return "skipped";
  if (item.answer == null || item.answer === "") return "unscored";
  if (status === "correct" || status === "incorrect" || status === "skipped") return status;
  return item.pick === item.answer ? "correct" : "incorrect";
}

export function normalizeReviewSubject(value: string | null | undefined): string {
  const id = (value || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (id === "use-of-english") return "english";
  if (id === "math" || id === "maths") return "mathematics";
  return id || "unassigned";
}

export function reviewSubjectLabel(id: string): string {
  if (id === "english") return "Use of English";
  if (id === "unassigned") return "Other questions";
  return id.replace(/[-_]+/g, " ").replace(/\b\w/g, ch => ch.toUpperCase());
}

export function buildReviewSubjects<T extends ReviewQuestion>(items: T[], fallbackSubject?: string | null) {
  type Entry = { item: T; number: number; originalNumber: number; state: ReviewState };
  const groups = new Map<string, { id: string; label: string; questions: Entry[]; counts: Record<ReviewFilter, number> }>();
  items.forEach((item, index) => {
    const id = normalizeReviewSubject(item.subjectId || item.subject || fallbackSubject);
    let group = groups.get(id);
    if (!group) {
      group = { id, label: reviewSubjectLabel(id), questions: [], counts: { all: 0, correct: 0, incorrect: 0, skipped: 0, unmarked: 0 } };
      groups.set(id, group);
    }
    const state = reviewState(item);
    group.questions.push({ item, number: group.questions.length + 1, originalNumber: index + 1, state });
    group.counts.all++;
    if (state === "answered" || state === "unscored") group.counts.unmarked++;
    else group.counts[state]++;
  });
  return Array.from(groups.values());
}

export function matchesReviewFilter(state: ReviewState, filter: ReviewFilter) {
  return filter === "all" || (filter === "unmarked" ? state === "answered" || state === "unscored" : state === filter);
}
