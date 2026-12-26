import { useEffect, useState } from "react";
import {
  Bell,
  X,
  Check,
  Archive,
  Clock3,
  AlertTriangle,
  Settings as SettingsIcon,
  Trash2,
} from "lucide-react";
import { db, type AppNotification } from "../db/database";
import { formatRelativeTime } from "../utils/format";
import {
  DEFAULT_PREFS,
  loadNotificationPrefs,
  saveNotificationPrefs,
  syncSmartNotifications,
  type NotificationPrefs,
} from "../utils/notifications";
import { AtelierDrawer, LolaMoment } from "./AtelierMotion";

type DrawerProps = {
  open: boolean;
  onClose: () => void;
  onUnreadChange?: (count: number) => void;
};

export default function NotificationsCenter({ open, onClose, onUnreadChange }: DrawerProps) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [tab, setTab] = useState<"active" | "history" | "prefs">("active");
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_PREFS);
  const [permMessage, setPermMessage] = useState("");

  async function refresh() {
    const [list, loadedPrefs] = await Promise.all([
      syncSmartNotifications(),
      loadNotificationPrefs(),
    ]);
    setItems(list);
    setPrefs(loadedPrefs);
    const nowIso = new Date().toISOString();
    const unread = list.filter(
      (n) => !n.isRead && !n.isDismissed && !n.isArchived && (!n.snoozedUntil || n.snoozedUntil <= nowIso)
    ).length;
    onUnreadChange?.(unread);
  }

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const nowIso = new Date().toISOString();
  const activeItems = items.filter(
    (n) => !n.isDismissed && !n.isArchived && (!n.snoozedUntil || n.snoozedUntil <= nowIso)
  );
  const historyItems = items.filter((n) => n.isDismissed || n.isArchived || (n.snoozedUntil && n.snoozedUntil > nowIso));

  async function markRead(n: AppNotification) {
    await db.notifications.update(n.id, { isRead: !n.isRead, updatedAt: new Date().toISOString() });
    await refresh();
  }

  async function archiveNote(n: AppNotification) {
    await db.notifications.update(n.id, { isArchived: true, isRead: true, updatedAt: new Date().toISOString() });
    await refresh();
  }

  async function snoozeNote(n: AppNotification, hours: number) {
    const until = new Date(Date.now() + hours * 3600 * 1000).toISOString();
    await db.notifications.update(n.id, { snoozedUntil: until, updatedAt: new Date().toISOString() });
    await refresh();
  }

  async function markAllRead() {
    await db.transaction("rw", db.notifications, async () => {
      await Promise.all(
        activeItems.map((n) => db.notifications.update(n.id, { isRead: true, updatedAt: new Date().toISOString() }))
      );
    });
    await refresh();
  }

  async function deleteNote(id: string) {
    await db.notifications.delete(id);
    await refresh();
  }

  async function updatePrefs(next: NotificationPrefs) {
    setPrefs(next);
    await saveNotificationPrefs(next);
  }

  async function requestBrowserPermission() {
    if (!("Notification" in window)) {
      setPermMessage("This browser does not support desktop notifications.");
      return;
    }
    const result = await Notification.requestPermission();
    if (result === "granted") {
      await updatePrefs({ ...prefs, browserAlerts: true });
      setPermMessage("Browser alerts enabled while Loopi Studio is open.");
    } else {
      await updatePrefs({ ...prefs, browserAlerts: false });
      setPermMessage("Permission declined. In-app reminders remain active.");
    }
  }

  return (
    <AtelierDrawer open={open} onClose={onClose} side="right" className="notif-drawer" ariaLabel="Notifications center">
      <div className="notif-drawer-head">
          <div>
            <span className="yarn-eyebrow">SMART REMINDERS</span>
            <h2>Notifications</h2>
          </div>
          <button type="button" className="icon-chip" onClick={onClose} aria-label="Close notifications">
            <X size={18} />
          </button>
        </div>

        <div className="yarn-tabs" style={{ marginBottom: 12 }}>
          <button type="button" className={tab === "active" ? "active" : ""} onClick={() => setTab("active")}>
            <Bell size={14} /> Active ({activeItems.length})
          </button>
          <button type="button" className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>
            <Clock3 size={14} /> History ({historyItems.length})
          </button>
          <button type="button" className={tab === "prefs" ? "active" : ""} onClick={() => setTab("prefs")}>
            <SettingsIcon size={14} /> Preferences
          </button>
        </div>

        {tab === "active" && (
          <div className="notif-list">
            {activeItems.length > 0 && (
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
                <button type="button" className="yarn-text-button" onClick={() => void markAllRead()}>
                  Mark all read
                </button>
              </div>
            )}
            {activeItems.length === 0 ? (
              <div className="atelier-empty-lola" style={{ padding: "28px 16px" }}>
                <LolaMoment poseId="pose-10" size={86} mood="breathe" alt="Lola resting peacefully" />
                <strong>All caught up</strong>
                <p>No active alerts right now — the atelier is calm.</p>
              </div>
            ) : (
              activeItems.map((n) => (
                <article key={n.id} className={`notif-card severity-${n.severity} ${n.isRead ? "is-read" : ""}`}>
                  <div className="notif-card-top">
                    <AlertTriangle size={14} />
                    <strong>{n.title}</strong>
                    <small>{formatRelativeTime(n.triggeredAt)}</small>
                  </div>
                  <p>{n.message}</p>
                  <div className="notif-actions">
                    <button type="button" onClick={() => void markRead(n)}>
                      <Check size={12} /> {n.isRead ? "Unread" : "Read"}
                    </button>
                    <button type="button" onClick={() => void snoozeNote(n, 24)}>
                      <Clock3 size={12} /> Snooze 1d
                    </button>
                    <button type="button" onClick={() => void archiveNote(n)}>
                      <Archive size={12} /> Archive
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        )}

        {tab === "history" && (
          <div className="notif-list">
            {historyItems.length === 0 ? (
              <div className="todo-empty">No archived or snoozed notifications yet.</div>
            ) : (
              historyItems.map((n) => (
                <article key={n.id} className="notif-card is-read">
                  <div className="notif-card-top">
                    <strong>{n.title}</strong>
                    <small>{formatRelativeTime(n.triggeredAt)}</small>
                  </div>
                  <p>{n.message}</p>
                  <div className="notif-actions">
                    {n.snoozedUntil && <small>Snoozed until {n.snoozedUntil.slice(0, 10)}</small>}
                    <button type="button" onClick={() => void deleteNote(n.id)}>
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        )}

        {tab === "prefs" && (
          <div className="notif-prefs">
            <label className="atelier-checkbox">
              <input
                type="checkbox"
                checked={prefs.enabled}
                onChange={(e) => void updatePrefs({ ...prefs, enabled: e.target.checked })}
              />
              Enable smart in-app reminders
            </label>
            <label className="atelier-field">
              Low yarn threshold (grams)
              <input
                type="number"
                min="0"
                step="10"
                value={prefs.lowYarnThresholdGrams}
                onChange={(e) => void updatePrefs({ ...prefs, lowYarnThresholdGrams: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="atelier-field">
              Low finished stock threshold (units)
              <input
                type="number"
                min="0"
                value={prefs.lowFinishedThresholdQty}
                onChange={(e) => void updatePrefs({ ...prefs, lowFinishedThresholdQty: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="atelier-field">
              Upcoming deadline window (days)
              <input
                type="number"
                min="1"
                max="30"
                value={prefs.upcomingDaysWindow}
                onChange={(e) => void updatePrefs({ ...prefs, upcomingDaysWindow: Number(e.target.value) || 3 })}
              />
            </label>

            <div className="notif-browser-box">
              <strong>Browser notifications (optional)</strong>
              <p>
                Because Loopi Studio is local-first with no cloud server, browser alerts only fire while the app tab is open. Reminders are always deduplicated inside the app.
              </p>
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => void requestBrowserPermission()}>
                {prefs.browserAlerts ? "Browser alerts enabled" : "Enable browser notifications"}
              </button>
              {permMessage && <small>{permMessage}</small>}
            </div>
          </div>
        )}
    </AtelierDrawer>
  );
}
