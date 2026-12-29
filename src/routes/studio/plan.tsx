import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarDays, Check, Clock3, CreditCard, Download, ReceiptText, RefreshCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { billingApi, type AccessState, type Plan, type Transaction } from "@/lib/backend";
import { useSession } from "@/lib/session";
import { ApiError } from "@/services/api/errors";
import { naira } from "@/lib/format";
import { billingStatus, checkoutReference, formatBillingDate, remainingDays, receiptText } from "@/lib/billing-history";

export const Route = createFileRoute("/studio/plan")({ component: PlanPage });

type Filter = "ALL" | "SUCCESS" | "PENDING" | "FAILED";

const statusStyle: Record<string, string> = {
  SUCCESS: "bg-emerald-50 text-emerald-800",
  PENDING: "bg-amber-50 text-amber-800",
  FAILED: "bg-red-50 text-red-700",
  REFUNDED: "bg-soft text-muted",
};

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

function downloadReceipt(payment: Transaction) {
  const url = URL.createObjectURL(new Blob([receiptText(payment)], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `richmirabel-${payment.reference.replace(/[^a-zA-Z0-9_-]/g, "")}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PlanPage() {
  const refreshAccess = useSession((s) => s.refreshAccess);
  const refreshProfile = useSession((s) => s.refreshProfile);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [access, setAccess] = useState<AccessState | null>(null);
  const [transactions, setTransactions] = useState<Transaction[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [action, setAction] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [now, setNow] = useState(Date.now());
  const actionLock = useRef(false);
  const started = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const [planResult, accessResult, paymentResult] = await Promise.allSettled([
      billingApi.plans(), refreshAccess(), billingApi.transactions(),
    ]);
    const unavailable: string[] = [];
    if (planResult.status === "fulfilled") setPlans(planResult.value);
    else { setPlans([]); unavailable.push("plans"); }
    if (accessResult.status === "fulfilled" && accessResult.value) setAccess(accessResult.value);
    else { setAccess(null); unavailable.push("access status"); }
    if (paymentResult.status === "fulfilled") setTransactions(paymentResult.value);
    else { setTransactions(null); unavailable.push("payment history"); }
    if (unavailable.length) setLoadError(`Could not load ${unavailable.join(", ")}. Refresh to try again.`);
    setNow(Date.now());
    setLoading(false);
  }, [refreshAccess]);

  const verify = useCallback(async (reference: string) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setAction(reference);
    setError("");
    setNotice("");
    try {
      const result = await billingApi.verifyPayment(reference);
      if (result.status.toUpperCase() === "SUCCESS") {
        setNotice("Payment confirmed. Your access and payment history have been updated.");
        await Promise.allSettled([refreshAccess(), refreshProfile()]);
      } else if (!result.configured) {
        setError("Payment verification is temporarily unavailable. Contact support if you have already paid.");
      } else if (result.status.toUpperCase() === "FAILED") {
        setNotice("Paystack has not confirmed a successful payment. If you were debited, contact support with your reference before paying again.");
      } else {
        setNotice("Payment is not confirmed yet. Check its status again later; do not pay again if you were debited.");
      }
    } catch (err) {
      setError(errorMessage(err, "Could not verify the payment. Please check again later."));
    } finally {
      await load();
      setAction(null);
      actionLock.current = false;
    }
  }, [load, refreshAccess, refreshProfile]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const reference = checkoutReference(window.location.search);
    if (reference) {
      // A checkout callback is only a reference, never evidence of payment.
      // The authenticated backend verifies it against Paystack.
      void verify(reference).finally(() => {
        const url = new URL(window.location.href);
        url.searchParams.delete("reference");
        url.searchParams.delete("trxref");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      });
    } else {
      void load();
    }
  }, [load, verify]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const monthlyPlan = plans.find((p) => p.id === "plan_monthly_access");
  const subscription = access?.subscription;
  const subscribed = Boolean(subscription && remainingDays(subscription.ends_at, now) > 0);
  const trial = Boolean(!subscribed && access?.on_trial && remainingDays(access.trial_ends_at, now) > 0);
  const expiry = subscribed ? subscription?.ends_at : trial ? access?.trial_ends_at : undefined;
  const days = expiry ? remainingDays(expiry, now) : 0;
  const status = !access ? "Unavailable" : subscribed ? "Active" : trial ? "Free trial" : "Expired";
  const pending = transactions?.filter((payment) => billingStatus(payment.status).key === "PENDING") ?? [];
  const visible = transactions?.filter((payment) => filter === "ALL" || billingStatus(payment.status).key === filter) ?? [];

  async function initiatePayment() {
    if (!monthlyPlan?.active || actionLock.current) return;
    actionLock.current = true;
    setAction("checkout");
    setError("");
    setNotice("");
    try {
      const result = await billingApi.initPayment(monthlyPlan.id);
      if (!result.configured || !result.authorization_url) {
        setError("Checkout is not available right now. Please contact support or try again later.");
        await load();
        return;
      }
      // Same-tab checkout avoids pop-up blockers and returns to this page.
      window.location.assign(result.authorization_url);
    } catch (err) {
      setError(errorMessage(err, "Could not start payment. Please check your history before trying again."));
      await load();
    } finally {
      setAction(null);
      actionLock.current = false;
    }
  }

  return (
    <div className="mx-auto max-w-5xl pb-8 font-sans">
      <Link to="/studio/account" className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-primary">
        <ArrowLeft className="size-4" /> Account
      </Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl">Subscription &amp; Billing</h1>
          <p className="mt-1 text-sm text-muted">Manage your access, renew your plan and track your payments.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading || Boolean(action)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-semibold disabled:opacity-50">
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {loading && !access && !transactions ? (
        <div className="mt-6 grid animate-pulse gap-4 md:grid-cols-2" aria-label="Loading billing information">
          <div className="h-72 rounded-3xl bg-soft" />
          <div className="h-72 rounded-3xl bg-soft" />
          <div className="h-40 rounded-2xl bg-soft md:col-span-2" />
        </div>
      ) : (
        <>
          {loadError && <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{loadError}</p>}
          {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          {notice && <p role="status" className="mt-5 rounded-xl border border-line bg-surface p-3 text-sm text-ink">{notice}</p>}

          <div className="mt-6 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
            <section className="rounded-3xl bg-ink p-5 text-primary-fg sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm text-primary-fg/80"><CreditCard className="size-4" /> Current access</span>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${subscribed ? "bg-emerald-100 text-emerald-900" : trial ? "bg-amber-100 text-amber-900" : "bg-white/10 text-primary-fg"}`}>{status}</span>
              </div>
              <h2 className="mt-5 font-display text-3xl">{subscribed ? (plans.find((p) => p.id === subscription?.plan_id)?.name ?? "Active subscription") : trial ? "Free trial" : access ? "No active subscription" : "Access status unavailable"}</h2>
              <p className="mt-2 text-sm text-primary-fg/75">{subscribed ? "You have access to practice and CBT." : trial ? "Explore learning and exam preparation during your trial." : access ? "Notes remain available. Subscribe to unlock practice and CBT." : "Refresh to retrieve your current access."}</p>
              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/15 pt-5">
                <div>
                  <p className="flex items-center gap-1.5 text-xs text-primary-fg/70"><CalendarDays className="size-4" /> Expires on</p>
                  <p className="mt-1 break-words font-medium">{expiry ? formatBillingDate(expiry) : "—"}</p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-xs text-primary-fg/70"><Clock3 className="size-4" /> Days remaining</p>
                  <p className="mt-1 font-medium">{expiry ? days : "—"}</p>
                </div>
              </div>
              {subscribed && <p className="mt-5 text-xs text-primary-fg/70">{subscription?.source === "MANUAL" ? "Access granted by Richmirabel." : "Renew before expiry to keep your remaining access days."}</p>}
            </section>

            <section className="rounded-3xl border border-line bg-surface p-5 sm:p-7">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-2xl">{monthlyPlan?.name ?? "Monthly access"}</h2>
                <ShieldCheck className="size-6 shrink-0 text-primary" />
              </div>
              {monthlyPlan ? (
                <>
                  <p className="mt-3 flex flex-wrap items-baseline gap-2"><span className="font-display text-4xl">{naira(monthlyPlan.price)}</span><span className="text-sm text-muted">/ {monthlyPlan.duration_days} days</span></p>
                  <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                    {["JAMB & WAEC notes", "Topic quizzes", "Timed JAMB CBT", "Progress tracking"].map((feature) => <li key={feature} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-primary" />{feature}</li>)}
                  </ul>
                  {pending.length > 0 && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">You have an unconfirmed payment. Check its status below before starting another, especially if you were debited.</p>}
                  <button type="button" onClick={() => void initiatePayment()} disabled={loading || Boolean(action) || !monthlyPlan.active || !access || transactions === null}
                    className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-3 text-center text-sm font-semibold text-primary-fg disabled:opacity-50">
                    <CreditCard className="size-4" /> {action === "checkout" ? "Opening checkout…" : !monthlyPlan.active ? "Plan unavailable" : `${subscribed ? "Renew" : "Subscribe"} · ${naira(monthlyPlan.price)}`}
                  </button>
                  <p className="mt-3 text-center text-xs text-muted">One-time payment via Paystack. Renew manually when needed.</p>
                </>
              ) : <p className="mt-4 text-sm text-muted">The monthly plan is currently unavailable.</p>}
            </section>
          </div>

          <section className="mt-6 overflow-hidden rounded-3xl border border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5 sm:px-6">
              <div>
                <h2 className="font-display text-2xl">Payment history</h2>
                <p className="mt-1 text-sm text-muted">Your transactions and downloadable payment records.</p>
              </div>
              <label className="flex items-center gap-2 text-sm text-muted">
                Status
                <select value={filter} onChange={(event) => setFilter(event.target.value as Filter)}
                  className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm text-ink">
                  <option value="ALL">All</option><option value="SUCCESS">Successful</option>
                  <option value="PENDING">Pending</option><option value="FAILED">Failed</option>
                </select>
              </label>
            </div>
            {transactions === null ? (
              <p className="p-6 text-sm text-muted">Payment history is unavailable. Refresh to try again.</p>
            ) : visible.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-12 text-center">
                <ReceiptText className="size-9 text-muted" />
                <h3 className="mt-3 font-display text-xl">{transactions.length ? "No matching payments" : "No payments yet"}</h3>
                <p className="mt-1 text-sm text-muted">{transactions.length ? "Choose a different status to view other payments." : "Your payments will appear here once you start a checkout."}</p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {visible.map((payment) => {
                  const state = billingStatus(payment.status);
                  const test = payment.payment_mode === "test";
                  const canVerify = (state.key === "PENDING" || state.key === "FAILED") && !["not_configured", "initialization_failed"].includes(payment.gateway_status ?? "");
                  return (
                    <li key={payment.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:p-5">
                      <div className="flex min-w-0 flex-1 gap-3">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-paper text-primary"><ReceiptText className="size-5" /></div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold">{payment.plan_name || "Subscription payment"}</p>
                            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle[state.key] ?? "bg-soft text-muted"}`}>{state.label}</span>
                            {test && <span className="rounded-full bg-soft px-2.5 py-1 text-xs font-medium text-muted">Test payment</span>}
                          </div>
                          <p className="mt-1 text-sm text-muted">{payment.paid_at ? "Paid" : "Started"} {formatBillingDate(payment.paid_at || payment.created_at)} · {payment.provider === "paystack" ? "Paystack" : payment.provider}</p>
                          <p className="mt-1 break-all text-xs text-muted">Ref: {payment.reference}</p>
                          {payment.access_starts_at && payment.access_ends_at && <p className="mt-1 text-xs text-muted">Access: {formatBillingDate(payment.access_starts_at)} – {formatBillingDate(payment.access_ends_at)}</p>}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 sm:flex-col sm:items-end">
                        <p className="font-semibold tabular-nums">{naira(payment.amount)}</p>
                        {state.key === "SUCCESS" && <button type="button" onClick={() => downloadReceipt(payment)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-semibold text-primary hover:bg-paper"><Download className="size-4" /> Receipt</button>}
                        {canVerify && <button type="button" disabled={Boolean(action) || loading} onClick={() => void verify(payment.reference)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-semibold text-primary disabled:opacity-50"><RefreshCw className={`size-3.5 ${action === payment.reference ? "animate-spin" : ""}`} /> {action === payment.reference ? "Checking…" : "Check status"}</button>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <p className="mt-5 text-center text-sm text-muted">Need help with a payment? <Link to="/studio/help" className="font-medium text-primary underline">Contact support</Link> with your payment reference.</p>
        </>
      )}
    </div>
  );
}
