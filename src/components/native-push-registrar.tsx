import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Capacitor } from "@capacitor/core";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/use-auth";
import { registerNativeToken } from "@/lib/push.functions";

/**
 * Android app only: asks for notification permission, gets this phone's Firebase token and gives it to the server.
 * Nothing happens in a normal browser. While the app is open the alert is shown as a normal system notification.
 */
export function NativePushRegistrar() {
  const { user } = useAuth();
  const router = useRouter();
  const register = useServerFn(registerNativeToken);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const again = () => setAttempt(n => n + 1);
    window.addEventListener("native-push-retry", again);
    return () => window.removeEventListener("native-push-retry", again);
  }, []);

  useEffect(() => {
    if (!user?.id || !Capacitor.isNativePlatform()) return;
    let cancelled = false;
    const handles: Array<{ remove: () => Promise<void> }> = [];
    (async () => {
      try {
        const { PushNotifications } = await import("@capacitor/push-notifications");
        const { LocalNotifications } = await import("@capacitor/local-notifications");
        await PushNotifications.createChannel({ id: "erp-alerts", name: "ShRiAh alerts", importance: 5, visibility: 1, vibration: true }).catch(() => {});
        let perm = await PushNotifications.checkPermissions();
        if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await PushNotifications.requestPermissions();
        if (perm.receive !== "granted") { if (attempt > 0) toast.error("Notifications are blocked. Allow them in the phone's app settings."); return; }
        if (cancelled) return;
        handles.push(await PushNotifications.addListener("registration", t => {
          void register({ data: { token: t.value, platform: "android", userAgent: navigator.userAgent.slice(0, 280) } })
            .then(() => { if (attempt > 0) toast.success("Phone is ready for push"); window.dispatchEvent(new Event("native-push-registered")); })
            .catch(() => { if (attempt > 0) toast.error("Could not save this phone"); });
        }));
        handles.push(await PushNotifications.addListener("registrationError", e => { console.warn("[NativePush] registration error", e); if (attempt > 0) toast.error("Phone push setup failed. Install the latest app version."); }));
        // App is open: Android does not show a banner by itself, so show one.
        handles.push(await PushNotifications.addListener("pushNotificationReceived", async n => {
          try {
            await LocalNotifications.schedule({ notifications: [{ id: Math.floor(Math.random() * 2_000_000_000), title: n.title ?? "ShRiAh ERP", body: n.body ?? "", channelId: "erp-alerts", extra: n.data }] });
          } catch { /* ignore */ }
        }));
        handles.push(await PushNotifications.addListener("pushNotificationActionPerformed", a => {
          const url = (a.notification.data as { url?: string } | undefined)?.url;
          if (url && url.startsWith("/")) void router.history.push(url);
        }));
        handles.push(await LocalNotifications.addListener("localNotificationActionPerformed", a => {
          const url = (a.notification.extra as { url?: string } | undefined)?.url;
          if (url && url.startsWith("/")) void router.history.push(url);
        }));
        await PushNotifications.register();
      } catch (e) {
        console.warn("[NativePush] setup failed", e);
        if (attempt > 0) toast.error("This app version cannot receive push. Install the latest app.");
      }
    })();
    return () => { cancelled = true; handles.forEach(h => { void h.remove().catch(() => {}); }); };
  }, [user?.id, register, attempt]);

  return null;
}
