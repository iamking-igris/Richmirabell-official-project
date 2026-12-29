import type { Transaction } from "./backend";

export function billingStatus(status: string): { key: string; label: string } {
  const key = status.toUpperCase();
  if (key === "SUCCESS" || key === "SUCCESSFUL") return { key: "SUCCESS", label: "Successful" };
  if (key === "FAILED" || key === "ABANDONED") return { key: "FAILED", label: "Failed" };
  if (key === "PENDING") return { key, label: "Pending" };
  if (key === "REFUNDED") return { key, label: "Refunded" };
  return { key, label: "Unconfirmed" };
}

export function checkoutReference(search: string): string | null {
  const params = new URLSearchParams(search);
  const reference = params.get("reference") || params.get("trxref");
  return reference && /^RM-[0-9A-F]{16}$/i.test(reference) ? reference : null;
}

export function remainingDays(expiry: string, now = Date.now()): number {
  const end = Date.parse(expiry);
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 86_400_000)) : 0;
}

export function formatBillingDate(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString("en-NG", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos",
  }) : "Unavailable";
}

export function receiptText(payment: Transaction): string {
  if (billingStatus(payment.status).key !== "SUCCESS") throw new Error("Payment is not confirmed.");
  return [
    "RICHMIRABEL — PAYMENT RECORD",
    payment.payment_mode === "test" ? "TEST TRANSACTION — not a real payment" :
      payment.payment_mode === "live" ? "Live transaction" : "Payment environment not recorded",
    "",
    `Plan: ${payment.plan_name || "Subscription payment"}`,
    `Amount: NGN ${payment.amount.toLocaleString("en-NG")}`,
    `Reference: ${payment.reference}`,
    "Status: Successful",
    `Provider: ${payment.provider}`,
    `Checkout started: ${formatBillingDate(payment.created_at)}`,
    `Payment date: ${payment.paid_at ? formatBillingDate(payment.paid_at) : "Not recorded"}`,
    ...(payment.access_starts_at && payment.access_ends_at ? [
      `Access period: ${formatBillingDate(payment.access_starts_at)} – ${formatBillingDate(payment.access_ends_at)}`,
    ] : []),
    "", "For payment support, contact Richmirabel with the reference above.",
  ].join("\n");
}
