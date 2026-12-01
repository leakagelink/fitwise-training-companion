import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Gift, Share2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const PENDING_REF_KEY = "mz-ref";

async function loadMine() {
  const { data: u } = await supabase.auth.getUser();
  const uid = u.user?.id;
  if (!uid) throw new Error("Sign in required");
  const [code, joined, used, comm, settings, override] = await Promise.all([
    supabase.from("referral_codes").select("code").eq("owner_user_id", uid).eq("created_by", uid).maybeSingle(),
    supabase.from("referral_signups").select("referred_user_id").eq("referrer_user_id", uid),
    supabase.from("referral_signups").select("code").eq("referred_user_id", uid).maybeSingle(),
    supabase.from("referral_commissions").select("amount_minor, currency, status").eq("referrer_user_id", uid),
    supabase.rpc("get_referral_program").maybeSingle(),
    supabase.from("affiliate_commission_overrides").select("commission_pct").eq("user_id", uid).maybeSingle(),
  ]);
  const earned = (comm.data ?? []).filter(c => c.status !== "cancelled").reduce((s, c) => s + c.amount_minor, 0);
  return { code: code.data?.code ?? null, joins: joined.data?.length ?? 0, usedCode: used.data?.code ?? null, earned, currency: comm.data?.[0]?.currency ?? "INR", settings: settings.data, rate: override.data?.commission_pct ?? settings.data?.default_commission_pct ?? 0 };
}

export function ReferralCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["my-referral"], queryFn: loadMine });
  const [code, setCode] = useState("");
  const [apply, setApply] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { try { const p = localStorage.getItem(PENDING_REF_KEY); if (p) setApply(p); } catch { /* storage unavailable */ } }, []);
  useEffect(() => { if (q.data?.code) setCode(q.data.code); }, [q.data?.code]);
  if (q.data?.settings && !q.data.settings.enabled) return null;
  const link = q.data?.code ? `${typeof window === "undefined" ? "" : window.location.origin}/auth?ref=${q.data.code}` : "";

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(ok);
    qc.invalidateQueries({ queryKey: ["my-referral"] });
    return true;
  }
  async function share() {
    const text = `Join Muscles Zone with my code ${q.data?.code}: ${link}`;
    if (navigator.share) { try { await navigator.share({ text }); } catch { /* cancelled */ } }
    else { await navigator.clipboard.writeText(text); toast.success("Copied"); }
  }
  return (
    <section className="card-premium space-y-4 p-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Gift className="size-5 text-primary" /> Refer &amp; earn</h2>
      <p className="text-sm text-muted-foreground">Share your code. You earn {Number(q.data?.rate ?? 0)}% commission when someone who joined with it buys a plan.</p>
      <div className="flex gap-2">
        <Input aria-label="Your referral code" value={code} maxLength={20} placeholder="e.g. RAHUL10" onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
        <Button disabled={busy || code.length < 4 || code === q.data?.code} onClick={() => run(() => supabase.rpc("create_my_referral_code", { _code: code }), "Code saved")}>{q.data?.code ? "Update" : "Create"}</Button>
      </div>
      {q.data?.code && <div className="flex gap-2"><Button variant="outline" className="flex-1" onClick={() => { navigator.clipboard.writeText(link); toast.success("Link copied"); }}><Copy /> Copy link</Button><Button className="flex-1" onClick={share}><Share2 /> Share</Button></div>}
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-md border border-border p-3"><p className="text-2xl font-bold">{q.data?.joins ?? 0}</p><p className="text-xs text-muted-foreground">Joined</p></div>
        <div className="rounded-md border border-border p-3"><p className="text-2xl font-bold">{q.data?.currency} {((q.data?.earned ?? 0) / 100).toFixed(2)}</p><p className="text-xs text-muted-foreground">Commission</p></div>
      </div>
      {q.data && (q.data.usedCode ? <p className="text-sm text-muted-foreground">You joined with code <b>{q.data.usedCode}</b>.</p> :
        <div className="flex gap-2">
          <Input aria-label="Have a code?" placeholder="Have a code or festival offer?" value={apply} onChange={e => setApply(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
          <Button variant="outline" disabled={busy || apply.length < 4} onClick={async () => { if (await run(() => supabase.rpc("apply_referral_code", { _code: apply }), "Code applied")) { try { localStorage.removeItem(PENDING_REF_KEY); } catch { /* ignore */ } } }}>Apply</Button>
        </div>)}
    </section>
  );
}

/** Applies a referral code saved at sign-up once the user has a session. */
export async function applyPendingReferral() {
  let code: string | null = null;
  try { code = localStorage.getItem(PENDING_REF_KEY); } catch { return; }
  if (!code || code.length < 4) return;
  const { error } = await supabase.rpc("apply_referral_code", { _code: code });
  try { localStorage.removeItem(PENDING_REF_KEY); } catch { /* ignore */ }
  if (error) { if (!/already/i.test(error.message)) toast.error(`Referral code: ${error.message}`); }
  else toast.success("Referral code applied");
}
