import { useState } from 'react';
import { Save, CheckCheck, Trash2, Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { useOrderNotifications } from '@/hooks/use-order-notifications';
import { useUserAccess } from '@/hooks/use-user-access';
import { NotificationRecipientsManager } from '@/components/notification-recipients-manager';
import { useFcmRegister } from '@/hooks/use-fcm';
import { showActionError } from '@/lib/permission-warning';
import { PreferenceSwitch } from './preference-controls';
import { toast } from 'sonner';

export function NotificationSettings() {
  const preferences = useGlobalPreferences();
  const orders = useOrderNotifications();
  const access = useUserAccess();
  const { register } = useFcmRegister();
  const [busy, setBusy] = useState(false);
  const change = async (field: 'enabled' | 'push' | 'transaction', value: boolean) => { setBusy(true); try { await preferences.updateUser({ ...preferences.user, notifications: { ...preferences.user.notifications, [field]: value } }); toast.success('Notification preference saved'); } catch (error) { showActionError(error); } finally { setBusy(false); } };
  return <div className="space-y-6"><div><PreferenceSwitch label="Enable notifications" checked={preferences.user.notifications.enabled} onChange={value => change('enabled', value)} disabled={busy} /><PreferenceSwitch label="Push notifications" checked={preferences.user.notifications.push} onChange={value => change('push', value)} disabled={busy} /><PreferenceSwitch label="Transaction alerts" checked={preferences.user.notifications.transaction} onChange={value => change('transaction', value)} disabled={busy} /></div>
    <div className="flex flex-wrap items-center gap-3"><Badge variant="secondary">Browser: {orders.permission}</Badge><Button variant="outline" disabled={busy || orders.permission === 'unsupported' || orders.permission === 'denied'} onClick={async () => { setBusy(true); try { const token = await register(); if (!token) toast.error('Device registration was not confirmed'); } finally { setBusy(false); } }}><Bell className="h-4 w-4" />Register this device</Button></div>
    <div className="border-t border-border pt-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Order notifications <Badge variant="secondary">{orders.unread} unread</Badge></h3><div className="flex gap-1"><Button variant="ghost" size="icon" title="Mark all as read" aria-label="Mark all as read" onClick={orders.markAllRead}><CheckCheck className="h-4 w-4" /></Button><Button variant="ghost" size="icon" title="Clear device notification history" aria-label="Clear device notification history" onClick={orders.clear}><Trash2 className="h-4 w-4" /></Button></div></div>
      <div className="divide-y divide-border">{orders.notifications.slice(0, 25).map(notification => <div key={notification.id} className="flex justify-between gap-3 py-3"><div><p className="text-sm font-medium">Order #{notification.orderNumber} · {notification.customer}</p><p className="text-xs text-muted-foreground">Transaction · {notification.read ? 'Read' : 'Unread'}</p></div><Button size="sm" variant="ghost" disabled={notification.read} onClick={() => orders.markRead(notification.id)}>Mark read</Button></div>)}</div>{!orders.notifications.length && <p className="py-4 text-sm text-muted-foreground">No order notifications on this device.</p>}
    </div>
    <p className="text-xs text-muted-foreground">Order alerts use existing authorized order events. Security, backup and system event subscriptions are not yet connected. Push provider delivery must be checked separately from browser permission.</p>
    {access.isAdmin && <div className="border-t border-border pt-5"><h3 className="mb-4 font-semibold">Email recipients & delivery logs</h3><NotificationRecipientsManager /></div>}
  </div>;
}