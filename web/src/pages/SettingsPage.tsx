import { useEffect, useState } from "react";
import { Bell, LogOut, Send, Timer } from "lucide-react";
import { useAuth, useRole, useUser } from "@/auth/AuthProvider";
import { People } from "@/components/People";
import { ScreenHeader } from "@/components/ScreenHeader";
import { ConnectedAssistants } from "@/components/ConnectedAssistants";
import {
  enablePush,
  listenForForegroundPush,
  pushSupported,
  scheduleReminder,
  sendTestPush,
} from "@/lib/notifications";
import { Button, Card, SectionLabel } from "@/ui";

export function SettingsPage() {
  const user = useUser();
  const { signOut } = useAuth();
  const role = useRole();
  const [supported, setSupported] = useState<boolean | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | null>(
    "Notification" in window ? Notification.permission : null,
  );
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void pushSupported().then(setSupported);
  }, []);

  useEffect(() => {
    let unsubscribe = () => {};
    if (permission === "granted") void listenForForegroundPush().then((u) => (unsubscribe = u));
    return () => unsubscribe();
  }, [permission]);

  const run = async (label: string, fn: () => Promise<string>) => {
    setMessage(`${label}…`);
    try {
      setMessage(await fn());
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <>
      <ScreenHeader title="Settings" back={false} />
      <main className="flex flex-col gap-7 px-5 pt-3">
        <section className="flex flex-col gap-2.5">
          <SectionLabel>Account</SectionLabel>
          <Card className="flex items-center gap-3 p-4">
            {user.photoURL && <img src={user.photoURL} alt="" className="size-10 rounded-full" />}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{user.displayName}</p>
              <p className="truncate text-[13px] text-muted">{user.email}</p>
            </div>
          </Card>
          <Button variant="secondary" onClick={signOut} className="self-start">
            <LogOut className="size-4" /> Sign out
          </Button>
        </section>

        <section className="flex flex-col gap-2.5">
          <SectionLabel>Notifications</SectionLabel>
          {supported === false && (
            <p className="px-1 text-[15px] text-amber">
              Push isn’t supported here. On Android, open the app in Chrome and use “Install app”.
            </p>
          )}
          <p className="px-1 text-[15px] text-muted">Permission on this device: {permission ?? "unavailable"}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={supported === false}
              onClick={() =>
                run("Enabling", async () => {
                  const result = await enablePush(user.uid, setMessage);
                  setPermission(result);
                  return result === "granted"
                    ? "This device will receive notifications."
                    : "Notifications are blocked. Allow them in Android Settings → Apps → Toolbox → Notifications, then try again.";
                })
              }
            >
              <Bell className="size-4" /> Enable on this device
            </Button>
            <Button
              variant="secondary"
              disabled={permission !== "granted"}
              onClick={() =>
                run("Sending", async () => {
                  const { sent, failed } = await sendTestPush();
                  return `Sent to ${sent} device(s), ${failed} failed.`;
                })
              }
            >
              <Send className="size-4" /> Send test now
            </Button>
            <Button
              variant="secondary"
              disabled={permission !== "granted"}
              onClick={() =>
                run("Scheduling", async () => {
                  await scheduleReminder(user.uid, {
                    toolId: "settings",
                    title: "Scheduled test",
                    body: "Reminders are working.",
                    url: "/settings",
                    dueAt: Date.now() + 60_000,
                  });
                  return "Reminder scheduled. Expect it within about 5 minutes.";
                })
              }
            >
              <Timer className="size-4" /> Test reminder
            </Button>
          </div>
          {message && (
            <p role="status" className="px-1 text-[15px] text-ink">
              {message}
            </p>
          )}
        </section>

        {role === "admin" && <People myEmail={user.email ?? ""} />}

        <ConnectedAssistants uid={user.uid} />
      </main>
    </>
  );
}
