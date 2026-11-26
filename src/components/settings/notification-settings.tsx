import { useState } from 'react';
import { CheckCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { useOrderNotifications } from '@/hooks/use-order-notifications';
import { useUserAccess } from '@/hooks/use-user-access';
import { showActionError } from '@/lib/permission-warning';
import { useTr } from '@/lib/use-tr';
import { PreferenceSwitch } from './preference-controls';
import { PushAlertsPanel, PushUsersPanel } from './push-entry-settings';
import { toast } from 'sonner';

export function NotificationSettings() {
  const tr = useTr();
  const preferences = useGlobalPreferences();
  const orders = useOrderNotifications();
  const isAdmin = useUserAccess().isAdmin;
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('alerts');
  const change = async (field: 'enabled' | 'push' | 'transaction', value: boolean) => { setBusy(true); try { await preferences.updateUser({ ...preferences.user, notifications: { ...preferences.user.notifications, [field]: value } }); toast.success(tr('Notification preference saved', 'Notification preference saved')); } catch (error) { showActionError(error); } finally { setBusy(false); } };
  return <div className="space-y-5">
    <Tabs value={tab} onValueChange={setTab}>
      {isAdmin && <TabsList className="grid h-auto w-full grid-cols-2 rounded-2xl bg-muted p-1"><TabsTrigger value="alerts" className="h-11 rounded-xl text-base">{tr('Alerts', 'অ্যালার্ট')}</TabsTrigger><TabsTrigger value="users" className="h-11 rounded-xl text-base">{tr('People', 'মানুষ')}</TabsTrigger></TabsList>}
      <TabsContent value="alerts" className="mt-4 space-y-6"><PushAlertsPanel />
        <div className="rounded-2xl border border-border bg-card px-4 shadow-sm"><PreferenceSwitch label={tr('Enable notifications', 'Enable notifications')} checked={preferences.user.notifications.enabled} onChange={value => change('enabled', value)} disabled={busy} /><PreferenceSwitch label={tr('Transaction alerts', 'Transaction alerts')} checked={preferences.user.notifications.transaction} onChange={value => change('transaction', value)} disabled={busy} /></div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{tr('Order notifications', 'Order notifications')} <Badge variant="secondary">{orders.unread} {tr('unread', 'unread')}</Badge></h3><div className="flex gap-1"><Button variant="ghost" size="icon" title="Mark all as read" aria-label="Mark all as read" onClick={orders.markAllRead}><CheckCheck className="h-4 w-4" /></Button><Button variant="ghost" size="icon" title="Clear device notification history" aria-label="Clear device notification history" onClick={orders.clear}><Trash2 className="h-4 w-4" /></Button></div></div>
          <div className="divide-y divide-border">{orders.notifications.slice(0, 25).map(notification => <div key={notification.id} className="flex justify-between gap-3 py-3"><div><p className="text-sm font-medium">Order #{notification.orderNumber} · {notification.customer}</p><p className="text-xs text-muted-foreground">Transaction · {notification.read ? 'Read' : 'Unread'}</p></div><Button size="sm" variant="ghost" disabled={notification.read} onClick={() => orders.markRead(notification.id)}>Mark read</Button></div>)}</div>{!orders.notifications.length && <p className="py-4 text-sm text-muted-foreground">{tr('No order notifications on this device.', 'No order notifications on this device.')}</p>}
        </div>
      </TabsContent>
      {isAdmin && <TabsContent value="users" className="mt-4"><PushUsersPanel /></TabsContent>}
    </Tabs>
  </div>;
}
