import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LayoutDashboard, Users, CreditCard, CalendarDays, SlidersHorizontal, FileClock, RefreshCw, ArrowLeft, ShieldCheck, Dumbbell, Menu, LogOut, MoreHorizontal, Sun, Moon, ChevronRight, MessageSquare, Bell, BarChart3, Activity as ActivityIcon, Languages, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { getAdminIdentity, getAdminOverview } from "./admin.functions";
import { UserManager } from "./user-manager";
import { RecordManager } from "./record-manager";
import { resourceNames, resourceConfig, type ResourceName } from "./resources";
import { OperationsPanel } from "./operations-panel";
import { AdminOverview } from "./overview";
import { Logo } from "@/components/brand/logo";
import { AdminReferrals } from "@/features/referral/admin-referrals";
const sections = [{ id: "overview", label: "Overview", icon: LayoutDashboard }, { id: "users", label: "Users", icon: Users }, { id: "plans", label: "Plans & purchases", icon: CreditCard }, { id: "referrals", label: "Referrals & offers", icon: Gift }, { id: "coaches", label: "Coaches & bookings", icon: CalendarDays }, { id: "records", label: "App records", icon: Dumbbell }, { id: "settings", label: "Settings", icon: SlidersHorizontal }, { id: "audit", label: "Admin activity", icon: FileClock }, { id: "support", label: "Support & notes", icon: MessageSquare }, { id: "staff", label: "Staff permissions", icon: ShieldCheck }, { id: "notifications", label: "Notifications", icon: Bell }, { id: "privacy", label: "Privacy requests", icon: ShieldCheck }, { id: "reports", label: "Reports & access log", icon: FileClock }, { id: "usage", label: "Model usage", icon: BarChart3 }] as const;
export function AdminPanel() {
  const identify = useServerFn(getAdminIdentity); const overview = useServerFn(getAdminOverview); const qc = useQueryClient();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [light, setLight] = useState(false);
  useEffect(() => { setLight(document.documentElement.classList.contains("light")); }, []);
  function toggleTheme() { const next = !light; setLight(next); document.documentElement.classList.toggle("light", next); try { localStorage.setItem("fa-theme", next ? "light" : "dark"); } catch { /* Theme remains available without storage. */ } }
  async function signOut() {
    setSigningOut(true);
    try {
      await qc.cancelQueries(); qc.clear();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      await navigate({ to: "/auth", replace: true });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not sign out"); }
    finally { setSigningOut(false); }
  }
  const [menuOpen, setMenuOpen] = useState(false);
  const [section, setSection] = useState<string>("overview"); const [resource, setResource] = useState<ResourceName>("coach_bookings");
  const identity = useQuery({ queryKey: ["admin-identity"], queryFn: () => identify(), staleTime: 0 });
  const data = useQuery({ queryKey: ["admin-overview"], queryFn: () => overview(), enabled: identity.data?.isAdmin === true });
  if (identity.isPending) return <p className="p-8 text-muted-foreground">Checking administrator access…</p>;
  if (!identity.data?.isAdmin) return <div className="mx-auto max-w-lg px-6 py-16"><ShieldCheck className="mb-5 size-10 text-primary" /><h1 className="text-2xl font-semibold">Administrator access required</h1><p className="mt-3 text-muted-foreground">This account does not have permission to manage the app.</p><Button asChild variant="outline" className="mt-6"><Link to="/home"><ArrowLeft /> Back to app</Link></Button></div>;
  const currentSection = sections.find(s => s.id === section);
  function selectSection(id: string) { setSection(id); setMenuOpen(false); if(id === "coaches") setResource("coach_bookings"); if(id === "records") setResource("nutrition_plans"); window.scrollTo({ top: 0, behavior: "instant" }); }
  const bottomSections = [{ id: "overview", label: "Overview", icon: LayoutDashboard }, { id: "users", label: "Users", icon: Users }, { id: "plans", label: "Plans", icon: CreditCard }, { id: "support", label: "Support", icon: MessageSquare }];
  const groups = [{ label: "Workspace", ids: ["overview", "users", "plans", "referrals", "coaches", "records"] }, { label: "Operations", ids: ["support", "notifications", "staff", "privacy"] }, { label: "Insights & settings", ids: ["reports", "usage", "audit", "settings"] }];
  const navigation = <nav aria-label="Administration" className="flex flex-col">{groups.map(group => <div key={group.label}><p className="admin-group-title">{group.label}</p><div className="space-y-1">{sections.filter(s => group.ids.includes(s.id)).map(s => <Button key={s.id} variant="ghost" aria-current={section === s.id ? "page" : undefined} className="admin-nav-item h-10 w-full shrink-0 justify-start gap-3 text-muted-foreground" onClick={() => selectSection(s.id)}><s.icon className="size-[18px]" /> {s.label}{section === s.id && <ChevronRight className="ml-auto size-3" />}</Button>)}</div></div>)}</nav>;
  return <div className="admin-workspace min-h-screen bg-background lg:flex">
    <aside className="admin-sidebar app-safe-sidebar hidden border-border p-5 lg:sticky lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-2 pb-5"><Logo /><p className="text-xs font-semibold text-muted-foreground">Administration</p></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1">{navigation}</div>
      <div className="mt-5 flex shrink-0 items-center gap-3 border-t border-border px-2 pt-5"><span className="grid size-9 place-items-center rounded-full bg-accent text-accent-foreground"><ShieldCheck className="size-4" /></span><div><p className="text-sm font-semibold">Administrator</p><p className="text-xs text-muted-foreground">Full access</p></div></div><Button variant="ghost" className="mt-3 shrink-0 justify-start text-muted-foreground" disabled={signingOut} onClick={signOut}><LogOut /> Sign out</Button>
    </aside>
    <div className="app-safe-sticky sticky z-30 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border bg-sidebar px-4 py-3 lg:hidden">
      <div className="flex min-w-0 items-center gap-2"><Logo className="size-12" /><p className="truncate text-sm text-muted-foreground">Admin</p></div>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}><SheetTrigger asChild><Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="Open admin menu"><Menu /></Button></SheetTrigger><SheetContent side="left" className="admin-workspace app-safe-sheet flex w-[min(20rem,90vw)] flex-col p-4"><SheetHeader className="shrink-0 pr-8 text-left"><Logo /><SheetTitle>Muscles Zone Administration</SheetTitle><SheetDescription>{currentSection?.label}</SheetDescription></SheetHeader><div className="mt-4 min-h-0 flex-1 overflow-y-auto">{navigation}</div><Button variant="ghost" className="shrink-0 justify-start" disabled={signingOut} onClick={signOut}><LogOut /> Sign out</Button></SheetContent></Sheet>
    </div>
    <main className="min-w-0 flex-1 px-4 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-8 sm:pt-6 lg:pb-6"><div className="mx-auto max-w-6xl"><header className="mb-7 border-b border-border pb-6"><div className="mb-5 flex items-center justify-between gap-3"><p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-3.5 shrink-0" />Administration <ChevronRight className="size-3 shrink-0" /><span className="truncate text-foreground">{currentSection?.label}</span></p><div className="flex shrink-0 gap-1"><Button asChild variant="ghost" size="icon" title="Change language"><Link to="/language" aria-label="Change language"><Languages /></Link></Button><Button variant="ghost" size="icon" title={light ? "Switch to dark theme" : "Switch to light theme"} aria-label={light ? "Switch to dark theme" : "Switch to light theme"} onClick={toggleTheme}>{light ? <Moon /> : <Sun />}</Button><Button variant="ghost" size="icon" title="Refresh records" aria-label="Refresh records" onClick={() => qc.invalidateQueries()}><RefreshCw className={data.isFetching ? "animate-spin motion-reduce:animate-none" : ""} /></Button></div></div><div className="flex items-center justify-between gap-3"><div className="min-w-0"><h1 className="break-words font-display text-2xl font-semibold sm:text-3xl">{section === "overview" ? "Workspace overview" : currentSection?.label}</h1><p className="mt-2 text-sm text-muted-foreground">{section === "overview" ? "Your Muscles Zone community, at a glance." : "Muscles Zone administration"}</p></div><span className="hidden items-center gap-2 rounded-md border border-border px-3 py-2 text-xs text-muted-foreground sm:flex"><ShieldCheck className="size-3.5 text-primary" />Admin access</span></div></header>{data.error && <p role="alert" className="mb-5 text-destructive">{data.error.message}</p>}
    {section === "overview" && <AdminOverview data={data.data} pending={data.isPending} selectSection={selectSection}><Activity rows={data.data?.audit.slice(0, 10) ?? []} /></AdminOverview>}
    {section === "users" && <UserManager />}
    {section === "plans" && <div className="space-y-8"><RecordManager resource="membership_plans" /><section className="border-t border-border pt-6"><h2 className="mb-4 text-xl font-semibold">Verified purchase history</h2><p className="mb-4 text-sm text-muted-foreground">Payments are disconnected. Manual plan activations appear in user access history, not as purchases.</p>{data.data?.purchases.length ? <div className="max-w-full overflow-x-auto" tabIndex={0} aria-label="Purchase history"><table className="w-full text-left text-sm"><thead><tr>{["Plan", "User", "Amount", "Status", "Date"].map(h => <th key={h} className="border-b border-border p-3">{h}</th>)}</tr></thead><tbody>{data.data.purchases.map(p => <tr key={p.id}>{[p.plan_name, p.user_id ?? "Deleted account", `${p.currency} ${(p.amount_minor/100).toFixed(2)}`, p.status, new Date(p.purchased_at).toLocaleString()].map((v,i) => <td key={i} className="border-b border-border p-3">{v}</td>)}</tr>)}</tbody></table></div> : <p className="py-4 text-muted-foreground">No verified purchases recorded.</p>}</section></div>}
    {(section === "coaches" || section === "records") && <div><select aria-label="Record category" className="mb-6 h-10 max-w-full rounded-md border border-input bg-background px-3 text-sm" value={resource} onChange={e => setResource(e.target.value as ResourceName)}>{resourceNames.filter(n => section === "coaches" ? n.startsWith("coach_") : !n.startsWith("coach_") && n !== "membership_plans" && n !== "app_controls").map(n => <option key={n} value={n}>{resourceConfig(n).label}</option>)}</select><RecordManager key={resource} resource={resource} /></div>}
    {section === "referrals" && <AdminReferrals />}
    {section === "settings" && <RecordManager resource="app_controls" />}
    {section === "audit" && <Activity rows={data.data?.audit ?? []} />}
    {(["support", "staff", "notifications", "privacy", "reports", "usage"] as const).map(id => section === id && <OperationsPanel key={id} section={id} />)}
  </div></main><nav aria-label="Admin bottom navigation" className="admin-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"><div className="mx-auto grid max-w-xl grid-cols-5 gap-1 px-2 py-2">{bottomSections.map(s => <Button key={s.id} variant="ghost" aria-label={`Admin ${s.label}`} aria-current={section === s.id ? "page" : undefined} className={`h-14 min-w-0 flex-col gap-1 rounded-md px-1 text-[11px] ${section === s.id ? "bg-accent text-primary" : "text-muted-foreground"}`} onClick={() => selectSection(s.id)}><s.icon className="size-5" />{s.label}</Button>)}<Button variant="ghost" aria-label="More admin sections" aria-expanded={menuOpen} className={`h-14 min-w-0 flex-col gap-1 rounded-md px-1 text-[11px] ${!bottomSections.some(s => s.id === section) ? "bg-accent text-primary" : "text-muted-foreground"}`} onClick={() => setMenuOpen(true)}><MoreHorizontal className="size-5" />More</Button></div></nav></div>;
}
function Activity({ rows }: { rows: { id: string; action: string; resource: string; actor_id: string | null; reason: string; created_at: string }[] }) {
  return <div className="divide-y divide-border">{rows.map(r => <div key={r.id} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-3 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]"><span className="mt-1 grid size-8 place-items-center rounded-full bg-muted text-muted-foreground"><ActivityIcon className="size-3.5" /></span><div className="min-w-0 break-words"><p className="text-sm font-medium capitalize">{r.action.replaceAll("_", " ")} · {r.resource.replaceAll("_", " ")}</p><p className="mt-1 text-xs text-muted-foreground">{r.reason || "—"}</p><p className="mt-1 break-all text-[10px] text-muted-foreground">Admin {r.actor_id ?? "Deleted account"}</p></div><time className="col-start-2 text-[11px] text-muted-foreground sm:col-start-auto">{new Date(r.created_at).toLocaleString()}</time></div>)}{!rows.length && <div className="flex items-center gap-3 border-y border-border py-8 text-sm text-muted-foreground"><FileClock className="size-5" />No admin activity recorded.</div>}</div>;
}
