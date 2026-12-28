import {
  db,
  createId,
  createTimestamps,
  normalizeScoopStatus,
  type AppNotification,
  type NotificationType,
} from "../db/database";
import { todayIso, addDaysIso } from "./format";
import {
  computeFinishedStockAvailable,
  computeYarnLotStock,
  isUntouchedImportedBaselineZeroStock,
} from "./inventoryAccounting";

export type NotificationPrefs = {
  enabled: boolean;
  lowYarnThresholdGrams: number;
  lowFinishedThresholdQty: number;
  upcomingDaysWindow: number;
  browserAlerts: boolean;
  quietTypes: NotificationType[];
};

export const DEFAULT_PREFS: NotificationPrefs = {
  enabled: true,
  lowYarnThresholdGrams: 100,
  lowFinishedThresholdQty: 2,
  upcomingDaysWindow: 3,
  browserAlerts: false,
  quietTypes: [],
};

export async function loadNotificationPrefs(): Promise<NotificationPrefs> {
  const row = await db.settings.get("notification-prefs");
  if (!row || !row.value || typeof row.value !== "object") return DEFAULT_PREFS;
  return { ...DEFAULT_PREFS, ...(row.value as Partial<NotificationPrefs>) };
}

export async function saveNotificationPrefs(prefs: NotificationPrefs): Promise<void> {
  await db.settings.put({ key: "notification-prefs", value: prefs });
}

/**
 * Rule-based reminder scanner with deduplication by dedupeKey.
 * Safe to call repeatedly — never duplicates existing reminders.
 */
export async function syncSmartNotifications(): Promise<AppNotification[]> {
  const prefs = await loadNotificationPrefs();
  if (!prefs.enabled) {
    return db.notifications.orderBy("triggeredAt").reverse().toArray();
  }

  const [
    existing,
    tasks,
    orders,
    scoopOrders,
    yarnLots,
    yarnStockBatches,
    yarnSkeins,
    yarnAllocations,
    finishedStock,
    products,
    events,
  ] = await Promise.all([
    db.notifications.toArray(),
    db.tasks.toArray(),
    db.orders.toArray(),
    db.scoopOrders.toArray(),
    db.yarnLots.toArray(),
    db.yarnStockBatches.toArray(),
    db.yarnSkeins.toArray(),
    db.yarnAllocations.toArray(),
    db.finishedStock.toArray(),
    db.products.toArray(),
    db.calendarEvents.toArray(),
  ]);

  const byKey = new Set(existing.map((n) => n.dedupeKey));
  const today = todayIso();
  const soon = addDaysIso(today, prefs.upcomingDaysWindow);
  const now = new Date().toISOString();
  const toAdd: AppNotification[] = [];

  function queue(
    dedupeKey: string,
    type: NotificationType,
    severity: AppNotification["severity"],
    title: string,
    message: string,
    entityType?: string,
    entityId?: string
  ) {
    if (byKey.has(dedupeKey) || prefs.quietTypes.includes(type)) return;
    byKey.add(dedupeKey);
    toAdd.push({
      id: createId(),
      dedupeKey,
      type,
      title,
      message,
      severity,
      entityType,
      entityId,
      isRead: false,
      isDismissed: false,
      isArchived: false,
      triggeredAt: now,
      ...createTimestamps(),
    });
  }

  for (const t of tasks) {
    if (t.status === "done" || !t.dueDate) continue;
    if (t.dueDate < today) {
      queue(`task-overdue:${t.id}:${t.dueDate}`, "task-overdue", "urgent", "Overdue task", `"${t.title}" was due on ${t.dueDate}.`, "task", t.id);
    } else if (t.dueDate <= soon) {
      queue(`task-upcoming:${t.id}:${t.dueDate}`, "task-upcoming", "info", "Upcoming task", `"${t.title}" is due on ${t.dueDate}.`, "task", t.id);
    }
  }

  for (const o of orders) {
    if (o.status === "cancelled" || o.status === "delivered" || o.status === "refunded" || o.status === "legacy-imported") continue;
    if (o.deadline && o.deadline <= soon) {
      queue(`order-deadline:${o.id}:${o.deadline}`, "order-deadline", o.deadline < today ? "urgent" : "warning", "Custom order deadline", `Order ${o.orderNumber} is due ${o.deadline}.`, "order", o.id);
    }
    if (o.status === "ready") {
      queue(`order-fulfill:${o.id}`, "order-fulfillment", "warning", "Order ready to ship", `Order ${o.orderNumber} is awaiting delivery/fulfillment.`, "order", o.id);
    }
    if (o.paymentStatus === "unpaid" || o.paymentStatus === "partial") {
      queue(`order-unpaid:${o.id}:${o.paymentStatus}`, "unpaid-order", "warning", "Pending order payment", `Order ${o.orderNumber} has an ${o.paymentStatus} balance.`, "order", o.id);
    }
  }

  for (const so of scoopOrders) {
    const status = normalizeScoopStatus(so.status);
    if (status === "cancelled" || status === "delivered") continue;
    if (status === "pending" || status === "approved" || status === "preparing" || status === "packaged" || status === "ready-for-delivery") {
      queue(`scoop-fulfill:${so.id}:${status}`, "order-fulfillment", "info", "Scoop awaiting fulfillment", `Mystery Scoop ${so.orderNumber} is currently "${status}".`, "scoopOrder", so.id);
    }
    if (so.paymentStatus === "unpaid" || so.paymentStatus === "partial") {
      queue(`scoop-unpaid:${so.id}:${so.paymentStatus}`, "unpaid-order", "warning", "Pending scoop payment", `Scoop ${so.orderNumber} has an ${so.paymentStatus} balance.`, "scoopOrder", so.id);
    }
    if (so.deadline && so.deadline <= soon) {
      queue(`scoop-deadline:${so.id}:${so.deadline}`, "order-deadline", so.deadline < today ? "urgent" : "warning", "Scoop deadline", `Scoop ${so.orderNumber} is due ${so.deadline}.`, "scoopOrder", so.id);
    }
  }

  for (const lot of yarnLots) {
    if (lot.isArchived) continue;
    const stock = computeYarnLotStock(lot, yarnStockBatches, yarnSkeins, yarnAllocations);
    if (stock.physical <= prefs.lowYarnThresholdGrams) {
      queue(`low-yarn:${lot.id}:${Math.floor(stock.physical / 50)}`, "low-yarn", "warning", "Low yarn stock", `${lot.brand} ${lot.yarnName} (${lot.color}) has ${stock.physical}g left.`, "yarnLot", lot.id);
    }
  }

  for (const fs of finishedStock) {
    if (isUntouchedImportedBaselineZeroStock(fs)) continue;
    const available = computeFinishedStockAvailable(fs);
    if (available <= prefs.lowFinishedThresholdQty) {
      const prod = products.find((p) => p.id === fs.productId);
      queue(`low-fs:${fs.id}:${available}`, "low-finished-stock", "warning", "Low finished stock", `${prod?.name ?? "Product"} has only ${available} available.`, "finishedStock", fs.id);
    }
  }

  for (const ev of events) {
    if (ev.date >= today && ev.date <= soon) {
      queue(
        `event:${ev.id}:${ev.date}`,
        ev.category === "launch" ? "launch" : "event-reminder",
        "info",
        ev.category === "launch" ? "Scheduled launch" : "Upcoming event",
        `${ev.title} on ${ev.date}${ev.startTime ? ` at ${ev.startTime}` : ""}.`,
        "calendarEvent",
        ev.id
      );
    }
  }

  if (toAdd.length > 0) {
    await db.notifications.bulkAdd(toAdd);
    if (prefs.browserAlerts && "Notification" in window && Notification.permission === "granted") {
      const latest = toAdd[0];
      new Notification(`Loopi Studio — ${latest.title}`, { body: latest.message });
    }
  }

  const refreshed = await db.notifications.toArray();
  refreshed.sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt));
  return refreshed;
}
