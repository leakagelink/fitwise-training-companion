import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Json } from "@/integrations/supabase/types";

async function loadAll() {
  const [settings, codes, overrides, signups, comm] = await Promise.all([
    supabase.from("referral_settings").select("*").eq("id", 1).single(),
    supabase.from("referral_codes").select("*").order("created_at", { ascending: false }),
    supabase.from("affiliate_commission_overrides").select("*"),
    supabase.from("referral_signups").select("code_id"),
    supabase.from("referral_commissions").select("*").order("created_at", { ascending: false }).limit(200),
  ]);
  const err = settings.error ?? codes.error ?? overrides.error ?? signups.error ?? comm.error;
  if (err) throw new Error(err.message);
  const uses = new Map<string, number>();
  for (const s of signups.data ?? []) if (s.code_id) uses.set(s.code_id, (uses.get(s.code_id) ?? 0) + 1);
  return { settings: settings.data!, codes: codes.data ?? [], overrides: overrides.data ?? [], uses, commissions: comm.data ?? [] };
}

const empty = { id: "", code: "", kind: "festival", title: "", discount_pct: "", commission_pct: "", starts_at: "", ends_at: "", max_uses: "" };
const field = "h-10 rounded-md border border-input bg-background px-3 text-sm";

export function AdminReferrals() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-referrals"], queryFn: loadAll });
  const [s, setS] = useState({ enabled: true, default_commission_pct: "10", referee_discount_pct: "10" });
  const [form, setForm] = useState(empty);
  const [ov, setOv] = useState<Record<string, string>>({});
  useEffect(() => { if (q.data) setS({ enabled: q.data.settings.enabled, default_commission_pct: String(q.data.settings.default_commission_pct), referee_discount_pct: String(q.data.settings.referee_discount_pct) }); }, [q.data]);

  async function act(action: string, payload: Record<string, unknown>, ok: string) {
    const { error } = await supabase.rpc("admin_referral", { _action: action, _payload: payload as Json });
    if (error) return toast.error(error.message);
    toast.success(ok); qc.invalidateQueries({ queryKey: ["admin-referrals"] }); return true;
  }
  if (q.error) return <p role="alert" className="text-destructive">{q.error.message}</p>;
  if (!q.data) return <p className="text-muted-foreground">Loading…</p>;
  const affiliates = q.data.codes.filter(c => c.owner_user_id);
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }));

  return <div className="space-y-8">
    <section className="space-y-3"><h2 className="text-xl font-semibold">Program settings</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.enabled} onChange={e => setS({ ...s, enabled: e.target.checked })} /> Referral program on</label>
        <label className="text-sm">Default commission %<Input type="number" min={0} max={100} value={s.default_commission_pct} onChange={e => setS({ ...s, default_commission_pct: e.target.value })} /></label>
        <label className="text-sm">New user discount %<Input type="number" min={0} max={100} value={s.referee_discount_pct} onChange={e => setS({ ...s, referee_discount_pct: e.target.value })} /></label>
      </div>
      <Button onClick={() => act("settings", s, "Settings saved")}>Save settings</Button>
    </section>

    <section className="space-y-3 border-t border-border pt-6"><h2 className="text-xl font-semibold">{form.id ? "Edit code" : "Create code / festival offer"}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">Code<Input value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") }))} placeholder="DIWALI25" /></label>
        <label className="text-sm">Type<select className={`${field} w-full`} value={form.kind} onChange={set("kind")}><option value="festival">Festival offer</option><option value="referral">Referral code</option></select></label>
        <label className="text-sm">Title<Input value={form.title} onChange={set("title")} placeholder="Diwali offer" /></label>
        <label className="text-sm">Discount %<Input type="number" value={form.discount_pct} onChange={set("discount_pct")} /></label>
        <label className="text-sm">Commission % (blank = default)<Input type="number" value={form.commission_pct} onChange={set("commission_pct")} /></label>
        <label className="text-sm">Max uses<Input type="number" value={form.max_uses} onChange={set("max_uses")} /></label>
        <label className="text-sm">Starts<Input type="datetime-local" value={form.starts_at} onChange={set("starts_at")} /></label>
        <label className="text-sm">Ends<Input type="datetime-local" value={form.ends_at} onChange={set("ends_at")} /></label>
      </div>
      <div className="flex gap-2"><Button disabled={form.code.length < 4} onClick={async () => { const p = { ...form, id: form.id || null, starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : "", ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : "" }; if (await act("save_code", p, "Code saved")) setForm(empty); }}>Save code</Button>{form.id && <Button variant="ghost" onClick={() => setForm(empty)}>Cancel</Button>}</div>
    </section>

    <section className="space-y-3 border-t border-border pt-6"><h2 className="text-xl font-semibold">All codes</h2>
      <div className="max-w-full overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Code", "Type", "Owner", "Discount", "Commission", "Uses", "Valid till", "Status", ""].map(h => <th key={h} className="border-b border-border p-2">{h}</th>)}</tr></thead><tbody>
        {q.data.codes.map(c => <tr key={c.id}>
          <td className="border-b border-border p-2 font-semibold">{c.code}</td><td className="border-b border-border p-2">{c.kind}</td>
          <td className="border-b border-border p-2 text-xs">{c.owner_user_id ? c.owner_user_id.slice(0, 8) : "Admin"}</td>
          <td className="border-b border-border p-2">{c.discount_pct ?? "default"}%</td><td className="border-b border-border p-2">{c.commission_pct ?? "default"}</td>
          <td className="border-b border-border p-2">{q.data.uses.get(c.id) ?? 0}{c.max_uses ? `/${c.max_uses}` : ""}</td>
          <td className="border-b border-border p-2">{c.ends_at ? new Date(c.ends_at).toLocaleDateString() : "—"}</td>
          <td className="border-b border-border p-2"><Button size="sm" variant="ghost" onClick={() => act("save_code", { ...c, is_active: !c.is_active }, c.is_active ? "Paused" : "Activated")}>{c.is_active ? "Active" : "Paused"}</Button></td>
          <td className="border-b border-border p-2 whitespace-nowrap"><Button size="sm" variant="outline" onClick={() => setForm({ id: c.id, code: c.code, kind: c.kind, title: c.title, discount_pct: c.discount_pct?.toString() ?? "", commission_pct: c.commission_pct?.toString() ?? "", starts_at: c.starts_at ? c.starts_at.slice(0, 16) : "", ends_at: c.ends_at ? c.ends_at.slice(0, 16) : "", max_uses: c.max_uses?.toString() ?? "" })}>Edit</Button> <Button size="sm" variant="ghost" onClick={() => act("delete_code", { id: c.id }, "Deleted")}>Delete</Button></td>
        </tr>)}
      </tbody></table></div>
    </section>

    <section className="space-y-3 border-t border-border pt-6"><h2 className="text-xl font-semibold">Special affiliate commission</h2>
      <p className="text-sm text-muted-foreground">Set a separate rate for one affiliate. Leave blank to use the default.</p>
      {affiliates.length ? affiliates.map(a => { const cur = q.data.overrides.find(o => o.user_id === a.owner_user_id); const v = ov[a.id] ?? cur?.commission_pct?.toString() ?? ""; return <div key={a.id} className="flex flex-wrap items-center gap-2"><span className="w-28 font-semibold">{a.code}</span><Input className="w-28" type="number" placeholder={`${q.data.settings.default_commission_pct}`} value={v} onChange={e => setOv({ ...ov, [a.id]: e.target.value })} /><span className="text-sm">%</span><Button size="sm" onClick={() => act("set_override", { user_id: a.owner_user_id, commission_pct: v }, "Commission saved")}>Save</Button></div>; }) : <p className="text-muted-foreground">No affiliates yet.</p>}
    </section>

    <section className="space-y-3 border-t border-border pt-6"><h2 className="text-xl font-semibold">Commissions</h2>
      {q.data.commissions.length ? <div className="max-w-full overflow-x-auto"><table className="w-full text-left text-sm"><tbody>{q.data.commissions.map(c => <tr key={c.id}><td className="border-b border-border p-2 text-xs">{c.referrer_user_id.slice(0, 8)}</td><td className="border-b border-border p-2">{c.currency} {(c.amount_minor / 100).toFixed(2)} ({c.commission_pct}%)</td><td className="border-b border-border p-2">{new Date(c.created_at).toLocaleDateString()}</td><td className="border-b border-border p-2"><select className={field} value={c.status} onChange={e => act("commission_status", { id: c.id, status: e.target.value }, "Updated")}>{["pending", "approved", "paid", "cancelled"].map(x => <option key={x}>{x}</option>)}</select></td></tr>)}</tbody></table></div> : <p className="text-muted-foreground">No commissions yet. They appear automatically when a referred user's payment is recorded.</p>}
    </section>
  </div>;
}
