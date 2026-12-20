import assert from "node:assert/strict";
import { test } from "node:test";
import { buildReviewSubjects, matchesReviewFilter, normalizeReviewSubject, reviewState } from "../src/lib/cbt-review.ts";

test("groups the actual 180 questions by registered subject, with stable numbering", () => {
  const items = ["english", "physics", "chemistry", "mathematics"].flatMap((subjectId, s) =>
    Array.from({ length: s === 0 ? 60 : 40 }, (_, i) => ({
      id: subjectId + i, subjectId, answer: "A", pick: i % 2 ? "B" : "A",
    })));
  const groups = buildReviewSubjects(items);
  assert.deepEqual(groups.map(g => [g.label, g.counts.all, g.counts.correct, g.counts.incorrect]),
    [["Use of English", 60, 30, 30], ["Physics", 40, 20, 20], ["Chemistry", 40, 20, 20], ["Mathematics", 40, 20, 20]]);
  assert.equal(groups[1].questions[0].number, 1);
  assert.equal(groups[1].questions[0].originalNumber, 61);
  assert.equal(groups[3].questions[39].originalNumber, 180);
  assert.equal(groups[1].questions.filter(q => matchesReviewFilter(q.state, "incorrect")).length, 20);
});

test("missing answers are not presented as incorrect; skipped and unmarked remain separate", () => {
  assert.equal(reviewState({ id: "a", pick: "A", answer: null, status: "answered" }), "unscored");
  assert.equal(reviewState({ id: "a", pick: null, answer: null, status: "unanswered" }), "skipped");
  assert.equal(reviewState({ id: "a", theory: true, written: "a response", status: "answered" }), "answered");
  assert.ok(matchesReviewFilter("unscored", "unmarked"));
  assert.equal(matchesReviewFilter("unscored", "incorrect"), false);
});

test("legacy subjects and topic fallback are grouped without dropping questions", () => {
  assert.equal(normalizeReviewSubject("Use of English"), "english");
  const groups = buildReviewSubjects([{ id: "1", subject: "Maths" }, { id: "2", subjectId: "mathematics" }, { id: "3" }]);
  assert.equal(groups[0].counts.all, 2);
  assert.equal(groups[1].label, "Other questions");
  assert.equal(buildReviewSubjects([{ id: "1" }], "physics")[0].id, "physics");
});
