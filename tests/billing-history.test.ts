import { test } from "node:test";
import assert from "node:assert/strict";
import { billingStatus, checkoutReference, remainingDays, receiptText } from "../src/lib/billing-history.ts";
import type { Transaction } from "../src/lib/backend";

const payment: Transaction = {
  id: "p1", reference: "RM-0123456789ABCDEF", amount: 4500, status: "SUCCESS",
  provider: "paystack", plan_id: "plan_monthly_access", plan_name: "Monthly access",
  created_at: "2026-12-29T12:00:00Z", paid_at: "2026-12-29T12:05:00Z",
  student_id: "student", student_name: "Student", student_email: null,
};

test("only accepts valid checkout references", () => {
  assert.equal(checkoutReference("?reference=RM-0123456789ABCDEF"), payment.reference);
  assert.equal(checkoutReference("?trxref=RM-0123456789ABCDEF"), payment.reference);
  assert.equal(checkoutReference("?reference=../../other"), null);
  assert.equal(checkoutReference(""), null);
});

test("counts down without negative days", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  assert.equal(remainingDays("2027-01-01T12:00:00Z", now), 3);
  assert.equal(remainingDays("2026-12-29T12:01:00Z", now), 1);
  assert.equal(remainingDays("2026-12-28T12:00:00Z", now), 0);
  assert.equal(remainingDays("invalid", now), 0);
});

test("normalizes statuses and rejects receipts for unconfirmed payments", () => {
  assert.equal(billingStatus("success").key, "SUCCESS");
  assert.equal(billingStatus("abandoned").key, "FAILED");
  assert.equal(billingStatus("pending").label, "Pending");
  assert.throws(() => receiptText({ ...payment, status: "PENDING" }));
  assert.match(receiptText({ ...payment, payment_mode: "test" }), /TEST TRANSACTION/);
  assert.match(receiptText(payment), /Payment environment not recorded/);
  assert.match(receiptText(payment), /RM-0123456789ABCDEF/);
});
