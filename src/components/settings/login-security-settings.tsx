import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { RefreshCw, LogOut, Smartphone, KeyRound } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useConfirm } from '@/hooks/use-confirm';
import { useUserAccess } from '@/hooks/use-user-access';
import { getLoginSecurity, forceLogoutUser } from '@/lib/settings-admin.functions';
import { changeMyPassword, adminSetPassword } from '@/lib/password.functions';

const when = (v?: string | null) => { if (!v) return 'Never'; const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toLocaleString() : '—'; };
const device = (ua?: string | null) => {
  if (!ua) return '—';
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iOS/i.test(ua) ? 'iPhone/iPad' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : 'Unknown';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${br} on ${os}`;
};

function MyPassword() {
  const change = useServerFn(changeMyPassword);
  const [cur, setCur] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => {
    if (pw.length < 6) return toast.error('At least 6 characters');
    if (pw !== pw2) return toast.error('Passwords do not match');
    setBusy(true);
    try { await change({ data: { current: cur, password: pw } }); toast.success('Password changed'); setCur(''); setPw(''); setPw2(''); }
    catch (e: any) { toast.error(e?.message ?? 'Failed'); } finally { setBusy(false); }
  };
  return <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
    <p className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="h-4 w-4" />Change my password</p>
    <Input type="password" name="cur-pw" autoComplete="current-password" placeholder="Current password" className="h-12 text-base" value={cur} onChange={e => setCur(e.target.value)} />
    <Input type="password" name="new-pw" autoComplete="new-password" placeholder="New password" className="h-12 text-base" value={pw} onChange={e => setPw(e.target.value)} />
    <Input type="password" name="new-pw2" autoComplete="new-password" placeholder="Repeat new password" className="h-12 text-base" value={pw2} onChange={e => setPw2(e.target.value)} />
    <Button className="h-12 w-full" disabled={busy || !cur || !pw} onClick={go}>Change password</Button>
  </div>;
}

function SetPassword({ userId, onDone }: { userId: string; onDone: () => void }) {
  const setFn = useServerFn(adminSetPassword);
  const [pw, setPw] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => {
    if (pw.length < 6) return toast.error('At least 6 characters');
    setBusy(true);
    try { await setFn({ data: { userId, password: pw } }); toast.success('Password saved'); setPw(''); onDone(); }
    catch (e: any) { toast.error(e?.message ?? 'Failed'); } finally { setBusy(false); }
  };
  return <div className="flex gap-2 pt-1">
    <Input type="password" name={`set-pw-${userId}`} autoComplete="new-password" placeholder="New password" className="h-11 text-base" value={pw} onChange={e => setPw(e.target.value)} />
    <Button className="h-11" disabled={busy || pw.length < 6} onClick={go}>Save</Button>
  </div>;
}

export function LoginSecuritySettings() {
  const [setFor, setSetFor] = useState<string | null>(null);
  const access = useUserAccess();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const get = useServerFn(getLoginSecurity);
  const kick = useServerFn(forceLogoutUser);
  const query = useQuery({ queryKey: ['login-security'], queryFn: () => get(), enabled: access.isAdmin, retry: false });
  if (!access.isAdmin) return <p className="text-sm text-muted-foreground">Administrator access is required.</p>;
  const logout = async (u: any) => {
    if (!await confirm({ title: 'Sign out this user?', description: `${u.full_name || u.email} will be signed out from all devices and must log in again.`, confirmText: 'Sign out', tone: 'warning', icon: 'warning' })) return;
    try { const r = await kick({ data: { userId: u.user_id } }); toast.success(`Signed out (${r.sessions} device${r.sessions === 1 ? '' : 's'})`); await qc.invalidateQueries({ queryKey: ['login-security'] }); }
    catch (e: any) { toast.error(e?.message ?? 'Failed'); }
  };
  const users = query.data?.users ?? [];
  return <div className="space-y-4">
    <MyPassword />
    <div className="flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{users.length} accounts</p><Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={query.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />Refresh</Button></div>
    {query.isLoading && <p role="status" className="text-sm text-muted-foreground">Loading…</p>}
    {query.isError && <p role="alert" className="text-sm text-destructive">Could not load login information.</p>}
    <div className="space-y-2">{users.map(u => <div key={u.user_id} className="space-y-1.5 rounded-2xl border border-border bg-card p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="truncate text-sm font-medium">{u.full_name || u.email}</p><p className="truncate text-xs text-muted-foreground">{u.email}</p></div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {u.banned && <Badge variant="destructive">Blocked</Badge>}
          <Badge variant="secondary">{u.sessions} active</Badge>
          {access.isSuperAdmin && <Button size="sm" variant="outline" onClick={() => setSetFor(setFor === u.user_id ? null : u.user_id)}><KeyRound className="h-4 w-4" />Password</Button>}
          {access.isSuperAdmin && u.user_id !== query.data?.me && u.sessions > 0 && <Button size="sm" variant="outline" onClick={() => logout(u)}><LogOut className="h-4 w-4" />Sign out</Button>}
        </div>
      </div>
      {setFor === u.user_id && <SetPassword userId={u.user_id} onDone={() => setSetFor(null)} />}
      <p className="text-xs text-muted-foreground">Last login: {when(u.last_sign_in_at)}</p>
      {u.sessions > 0 && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Smartphone className="h-3 w-3" />{device(u.last_agent)}{u.last_ip ? ` · ${u.last_ip}` : ''}</p>}
      {u.failed_logins > 0 && <p className="text-xs text-warning">Failed password attempts: {u.failed_logins}{u.last_failed_at ? ` (last ${when(u.last_failed_at)})` : ''}</p>}
    </div>)}</div>
    <p className="text-xs text-muted-foreground">Signing a user out ends their sessions on all devices. They can log in again with their password. To stop a person for good, deactivate them from Employees or Rules & Permission.</p>
  </div>;
}
