import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useMemo, useState } from 'react';
import { RefreshCw, LogOut, Smartphone, KeyRound, Search, Eye, EyeOff, Copy, Lock, ChevronDown, Monitor } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useConfirm } from '@/hooks/use-confirm';
import { useUserAccess } from '@/hooks/use-user-access';
import { getLoginSecurity, forceLogoutUser } from '@/lib/settings-admin.functions';
import { changeMyPassword, adminSetPassword, revealUserPassword } from '@/lib/password.functions';

type Dev = { agent?: string | null; ip?: string | null; since?: string | null; last?: string | null };

const ago = (v?: string | null) => {
  if (!v) return 'never';
  const t = new Date(v).getTime();
  if (!Number.isFinite(t)) return '—';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 2) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const online = (v?: string | null) => !!v && Date.now() - new Date(v).getTime() < 10 * 60000;
const device = (ua?: string | null) => {
  if (!ua) return 'Unknown device';
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iOS/i.test(ua) ? 'iPhone' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : 'Unknown';
  const app = /; wv\)|Capacitor/i.test(ua) ? 'ShRiAh app' : /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${app} · ${os}`;
};
const isPhone = (ua?: string | null) => !!ua && /Android|iPhone|iPad/i.test(ua);
const initials = (s: string) => s.trim().split(/[\s@._]+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?';

function PasswordSheet({ open, onClose, title, mine, userId, onDone }: { open: boolean; onClose: () => void; title: string; mine: boolean; userId?: string; onDone: () => void }) {
  const change = useServerFn(changeMyPassword);
  const setFn = useServerFn(adminSetPassword);
  const kick = useServerFn(forceLogoutUser);
  const [cur, setCur] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [out, setOut] = useState(true); const [busy, setBusy] = useState(false);
  const reset = () => { setCur(''); setPw(''); setPw2(''); };
  const go = async () => {
    if (pw.length < 6) return toast.error('At least 6 characters');
    if (pw !== pw2) return toast.error('Passwords do not match');
    setBusy(true);
    try {
      if (mine) await change({ data: { current: cur, password: pw } });
      else {
        await setFn({ data: { userId: userId!, password: pw } });
        if (out) { try { await kick({ data: { userId: userId! } }); } catch { /* not super admin or no sessions */ } }
      }
      toast.success('Password saved'); reset(); onDone(); onClose();
    } catch (e: any) { toast.error(e?.message ?? 'Failed'); } finally { setBusy(false); }
  };
  return <Sheet open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
    <SheetContent side="bottom" className="mx-auto max-w-lg rounded-t-3xl">
      <SheetHeader><SheetTitle>{title}</SheetTitle></SheetHeader>
      <div className="mt-3 space-y-2.5">
        {mine && <Input type="password" autoComplete="current-password" placeholder="Current password" className="h-12 rounded-xl text-base" value={cur} onChange={e => setCur(e.target.value)} />}
        <Input type="password" autoComplete="new-password" placeholder="New password" className="h-12 rounded-xl text-base" value={pw} onChange={e => setPw(e.target.value)} />
        <Input type="password" autoComplete="new-password" placeholder="Repeat new password" className="h-12 rounded-xl text-base" value={pw2} onChange={e => setPw2(e.target.value)} />
        {!mine && <label className="flex items-center gap-2.5 py-1 text-sm"><input type="checkbox" className="h-5 w-5 accent-[var(--primary)]" checked={out} onChange={e => setOut(e.target.checked)} />Sign out from all devices</label>}
        <Button className="h-12 w-full rounded-xl" disabled={busy || pw.length < 6 || (mine && !cur)} onClick={go}>Save password</Button>
        {!mine && <p className="rounded-xl bg-amber-50 p-2.5 text-[11px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">Only a Super Admin can see it. Passwords set from now on can be shown; older ones are locked and nobody can read them.</p>}
      </div>
    </SheetContent>
  </Sheet>;
}

function PasswordView({ userId, has, canSee }: { userId: string; has: boolean; canSee: boolean }) {
  const reveal = useServerFn(revealUserPassword);
  const [pw, setPw] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  if (!has) return <div className="flex items-center gap-2 rounded-xl bg-muted/60 px-2.5 py-2 text-[11px] text-muted-foreground"><Lock className="h-3.5 w-3.5" />Not saved yet — set a new password once</div>;
  const show = async () => {
    if (pw) { setPw(null); return; }
    setBusy(true);
    try { const r = await reveal({ data: { userId } }); if (!r.password) toast.error('Not saved yet'); setPw(r.password); }
    catch (e: any) { toast.error(e?.message ?? 'Failed'); } finally { setBusy(false); }
  };
  return <div className="flex items-center gap-2 rounded-xl bg-muted/60 px-2.5 py-1.5">
    <Lock className="h-3.5 w-3.5 text-muted-foreground" />
    <code className="min-w-0 flex-1 truncate font-mono text-sm tracking-wider">{pw ?? '••••••••'}</code>
    {canSee && <Button type="button" variant="outline" size="icon" className="h-8 w-8 rounded-lg" disabled={busy} aria-label={pw ? 'Hide password' : 'Show password'} onClick={show}>{pw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button>}
    {pw && <Button type="button" variant="outline" size="icon" className="h-8 w-8 rounded-lg" aria-label="Copy password" onClick={() => navigator.clipboard.writeText(pw).then(() => toast.success('Copied'), () => toast.error('Copy failed'))}><Copy className="h-4 w-4" /></Button>}
  </div>;
}

export function LoginSecuritySettings() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const get = useServerFn(getLoginSecurity);
  const kick = useServerFn(forceLogoutUser);
  const query = useQuery({ queryKey: ['login-security'], queryFn: () => get(), enabled: access.isAdmin, retry: false, refetchInterval: 60_000 });
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<{ mine: boolean; userId?: string; title: string } | null>(null);
  const [openDev, setOpenDev] = useState<string | null>(null);
  const users: any[] = query.data?.users ?? [];
  const me = users.find(u => u.user_id === query.data?.me);
  const ql = q.trim().toLowerCase();
  const list = useMemo(() => users.filter(u => u.user_id !== query.data?.me && (!ql || `${u.full_name ?? ''} ${u.email ?? ''}`.toLowerCase().includes(ql))), [users, ql, query.data?.me]);
  if (!access.isAdmin) return <p className="text-sm text-muted-foreground">Administrator access is required.</p>;
  const refresh = () => qc.invalidateQueries({ queryKey: ['login-security'] });
  const logout = async (u: any) => {
    if (!await confirm({ title: 'Sign out this user?', description: `${u.full_name || u.email} will be signed out from all devices and must log in again.`, confirmText: 'Sign out', tone: 'warning', icon: 'warning' })) return;
    try { const r = await kick({ data: { userId: u.user_id } }); toast.success(`Signed out (${r.sessions} device${r.sessions === 1 ? '' : 's'})`); await refresh(); }
    catch (e: any) { toast.error(e?.message ?? 'Failed'); }
  };
  const onlineCount = users.filter(u => online(u.last_active)).length;
  const devCount = users.reduce((a, u) => a + (u.sessions || 0), 0);

  return <div className="space-y-3">
    <div className="grid grid-cols-3 gap-2">
      <div className="rounded-2xl border bg-card px-3 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Accounts</p><p className="text-lg font-bold">{users.length}</p></div>
      <div className="rounded-2xl border bg-card px-3 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Online now</p><p className="text-lg font-bold text-emerald-600">{onlineCount}</p></div>
      <div className="rounded-2xl border bg-card px-3 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Devices</p><p className="text-lg font-bold">{devCount}</p></div>
    </div>

    <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-primary to-primary/75 p-3.5 text-primary-foreground">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-bold">{initials(me?.full_name || me?.email || 'Me')}</span>
      <div className="min-w-0 flex-1"><p className="text-sm font-semibold">My account</p><p className="truncate text-[11px] opacity-85">{me?.email ?? ''}{me ? ` · ${me.sessions} device${me.sessions === 1 ? '' : 's'}` : ''}</p></div>
      <Button type="button" size="sm" variant="secondary" className="h-9 shrink-0 rounded-xl bg-white/20 text-primary-foreground hover:bg-white/30" onClick={() => setSheet({ mine: true, title: 'Change my password' })}><KeyRound className="mr-1.5 h-4 w-4" />Change password</Button>
    </div>

    <div className="flex gap-2">
      <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="h-11 rounded-xl pl-9" placeholder="Search staff name or email…" value={q} onChange={e => setQ(e.target.value)} /></div>
      <Button variant="outline" size="icon" className="h-11 w-11 shrink-0 rounded-xl" aria-label="Refresh" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={query.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /></Button>
    </div>
    {query.isLoading && <p role="status" className="text-sm text-muted-foreground">Loading…</p>}
    {query.isError && <p role="alert" className="text-sm text-destructive">Could not load login information.</p>}

    <div className="space-y-2">{list.map(u => {
      const on = online(u.last_active);
      const devs: Dev[] = Array.isArray(u.devices) ? u.devices : [];
      const name = u.full_name || u.email;
      return <div key={u.user_id} className="space-y-2.5 rounded-2xl border bg-card p-3">
        <div className="flex items-center gap-3">
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[13px] font-bold text-primary">{initials(name)}
            <i className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card ${on ? 'bg-emerald-500' : 'bg-muted-foreground/40'}`} /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{on ? 'Active now' : `Last activity ${ago(u.last_active)}`}{devs[0] ? ` · ${device(devs[0].agent)}` : ''}</p>
          </div>
          {u.banned ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">Blocked</span>
            : <button type="button" disabled={!devs.length} onClick={() => setOpenDev(openDev === u.user_id ? null : u.user_id)} className={`flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${devs.length ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-muted text-muted-foreground'}`}>
                {devs.length ? `${devs.length} device${devs.length === 1 ? '' : 's'}` : 'offline'}{devs.length > 0 && <ChevronDown className={`h-3 w-3 transition ${openDev === u.user_id ? 'rotate-180' : ''}`} />}</button>}
        </div>

        {openDev === u.user_id && devs.length > 0 && <div className="space-y-1.5 rounded-xl border border-dashed p-2">
          {devs.map((d, i) => <div key={i} className="flex items-center gap-2 text-[11px]">
            {isPhone(d.agent) ? <Smartphone className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <Monitor className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
            <span className="min-w-0 flex-1 truncate"><b className="font-medium">{device(d.agent)}</b>{d.ip ? <span className="text-muted-foreground"> · {d.ip}</span> : null}</span>
            <span className="shrink-0 text-muted-foreground">{ago(d.last)}</span>
          </div>)}
        </div>}

        <PasswordView userId={u.user_id} has={!!u.has_password_copy} canSee={access.isSuperAdmin} />
        {u.locked_until && <p className="text-[11px] font-semibold text-destructive">Login locked until {new Date(u.locked_until).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' })} (3 wrong passwords)</p>}
        {u.failed_logins > 0 && <p className="text-[11px] text-warning">Failed password attempts: {u.failed_logins}{u.last_failed_at ? ` (last ${ago(u.last_failed_at)})` : ''}</p>}

        {access.isSuperAdmin && <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-10 flex-1 rounded-xl" onClick={() => setSheet({ mine: false, userId: u.user_id, title: `New password — ${name}` })}><KeyRound className="mr-1.5 h-4 w-4" />New password</Button>
          {u.sessions > 0 && <Button type="button" variant="outline" className="h-10 flex-1 rounded-xl text-destructive" onClick={() => logout(u)}><LogOut className="mr-1.5 h-4 w-4" />Sign out</Button>}
        </div>}
      </div>;
    })}</div>
    {!query.isLoading && !list.length && <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">No match</p>}
    <p className="text-[11px] text-muted-foreground">Signing a user out ends their sessions on all devices. They can log in again with their password. To stop a person for good, deactivate them from Employees or Rules & Permission.</p>

    {sheet && <PasswordSheet open onClose={() => setSheet(null)} title={sheet.title} mine={sheet.mine} userId={sheet.userId} onDone={refresh} />}
  </div>;
}
