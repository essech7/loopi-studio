import { useEffect, useState } from "react";
import {
  Sparkles,
  FolderKanban,
  ShoppingBag,
  Wallet,
  Bell,
  Clock3,
  AlertTriangle,
  BookOpen,
  SlidersHorizontal,
  GripVertical,
  Eye,
  EyeOff,
  ChevronRight,
  Check,
  ArrowUpRight,
  PiggyBank,
} from "lucide-react";
import {
  db,
  normalizeScoopStatus,
  type AppNotification,
  type CalendarEvent,
  type Order,
  type ScoopOrder,
  type CustomOrder,
  type Project,
  type Note,
  type Transaction,
  type Budget,
  type YarnLot,
  type YarnStockBatch,
  type YarnSkein,
  type YarnAllocation,
  type FinishedStockItem,
  type Product,
  type ActivityLog,
} from "../db/database";
import { formatTnd, todayIso, addDaysIso, formatDateShort, formatRelativeTime, currentMonthIso } from "../utils/format";
import { LOOPI_LOGO_URL, getLolaPoseUrl } from "../utils/lolaAssets";
import { LoopiTarotCardIcon, LoopiBunnyEarsIcon, BotanicalRule, BotanicalSprig, CornerFiligree } from "./LoopiIcons";
import TodoList from "./TodoList";
import { syncSmartNotifications } from "../utils/notifications";
import {
  computeFinishedStockAvailable,
  computeYarnLotStock,
  isUntouchedImportedBaselineZeroStock,
} from "../utils/inventoryAccounting";

type WidgetId =
  | "summary"
  | "quick-actions"
  | "todo"
  | "calendar"
  | "notifications"
  | "recent-orders"
  | "fulfillment"
  | "income-expenses"
  | "budget"
  | "low-inventory"
  | "projects"
  | "notes"
  | "scoop-activity";

type WidgetPref = {
  id: WidgetId;
  label: string;
  visible: boolean;
  wide?: boolean;
};

const DEFAULT_WIDGETS: WidgetPref[] = [
  { id: "summary", label: "Business summary", visible: true, wide: true },
  { id: "quick-actions", label: "Quick actions", visible: true },
  { id: "todo", label: "Today's to-do list", visible: true },
  { id: "calendar", label: "Upcoming calendar events", visible: true },
  { id: "notifications", label: "Smart notifications", visible: true },
  { id: "scoop-activity", label: "Mystery scoop activity", visible: true },
  { id: "recent-orders", label: "Recent orders", visible: true },
  { id: "fulfillment", label: "Pending fulfillment", visible: true },
  { id: "income-expenses", label: "Income & expenses", visible: true },
  { id: "budget", label: "Budget progress", visible: true },
  { id: "low-inventory", label: "Low inventory alerts", visible: true },
  { id: "projects", label: "Active projects", visible: true },
  { id: "notes", label: "Quick notes", visible: true },
];

type OverviewProps = {
  onNavigate: (page: string) => void;
  onOpenNotifications: () => void;
  onUnreadChange: (count: number) => void;
};

export default function OverviewDashboard({ onNavigate, onOpenNotifications, onUnreadChange }: OverviewProps) {
  const [widgets, setWidgets] = useState<WidgetPref[]>(DEFAULT_WIDGETS);
  const [customizing, setCustomizing] = useState(false);
  const [dragId, setDragId] = useState<WidgetId | null>(null);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [scoopOrders, setScoopOrders] = useState<ScoopOrder[]>([]);
  const [customOrders, setCustomOrders] = useState<CustomOrder[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [yarnLots, setYarnLots] = useState<YarnLot[]>([]);
  const [yarnStockBatches, setYarnStockBatches] = useState<YarnStockBatch[]>([]);
  const [yarnSkeins, setYarnSkeins] = useState<YarnSkein[]>([]);
  const [yarnAllocations, setYarnAllocations] = useState<YarnAllocation[]>([]);
  const [finishedStock, setFinishedStock] = useState<FinishedStockItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  async function refreshAll() {
    const [
      savedLayout,
      notifs,
      ev,
      ord,
      scOrd,
      cuOrd,
      proj,
      nt,
      tx,
      bg,
      yl,
      yb,
      ys,
      ya,
      fs,
      prod,
      act,
    ] = await Promise.all([
      db.settings.get("dashboard-widgets"),
      syncSmartNotifications(),
      db.calendarEvents.toArray(),
      db.orders.toArray(),
      db.scoopOrders.toArray(),
      db.customOrders.toArray(),
      db.projects.toArray(),
      db.notes.toArray(),
      db.transactions.toArray(),
      db.budgets.toArray(),
      db.yarnLots.toArray(),
      db.yarnStockBatches.toArray(),
      db.yarnSkeins.toArray(),
      db.yarnAllocations.toArray(),
      db.finishedStock.toArray(),
      db.products.toArray(),
      db.activityLogs.toArray(),
    ]);

    if (savedLayout && Array.isArray(savedLayout.value)) {
      const saved = savedLayout.value as WidgetPref[];
      const map = new Map(saved.map((w) => [w.id, w]));
      const merged = [
        ...saved.filter((w) => DEFAULT_WIDGETS.some((d) => d.id === w.id)),
        ...DEFAULT_WIDGETS.filter((d) => !map.has(d.id)),
      ];
      setWidgets(merged);
    }

    setNotifications(notifs);
    const nowIso = new Date().toISOString();
    onUnreadChange(
      notifs.filter((n) => !n.isRead && !n.isDismissed && !n.isArchived && (!n.snoozedUntil || n.snoozedUntil <= nowIso)).length
    );
    setEvents(ev.sort((a, b) => a.date.localeCompare(b.date)));
    setOrders(ord.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setScoopOrders(scOrd.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setCustomOrders(cuOrd.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setProjects(proj);
    setNotes(nt.sort((a, b) => (a.isPinned !== b.isPinned ? (a.isPinned ? -1 : 1) : b.updatedAt.localeCompare(a.updatedAt))));
    setTransactions(tx);
    setBudgets(bg);
    setYarnLots(yl.filter((y) => !y.isArchived));
    setYarnStockBatches(yb);
    setYarnSkeins(ys);
    setYarnAllocations(ya);
    setFinishedStock(fs);
    setProducts(prod);
    setLogs(act.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5));
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshAll();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveWidgetLayout(next: WidgetPref[]) {
    setWidgets(next);
    await db.settings.put({ key: "dashboard-widgets", value: next });
  }

  function toggleWidget(id: WidgetId) {
    const next = widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w));
    void saveWidgetLayout(next);
  }

  function reorderWidget(sourceId: WidgetId, targetId: WidgetId) {
    const from = widgets.findIndex((w) => w.id === sourceId);
    const to = widgets.findIndex((w) => w.id === targetId);
    if (from === -1 || to === -1 || from === to) return;
    const next = [...widgets];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    void saveWidgetLayout(next);
  }

  const today = todayIso();
  const nextWeek = addDaysIso(today, 7);
  const thisMonth = currentMonthIso();

  const totalIncome = transactions.filter((t) => t.type === "income").reduce((s, t) => s + t.amountMillimes, 0);
  const totalExpense = transactions.filter((t) => t.type === "expense").reduce((s, t) => s + t.amountMillimes, 0);
  const totalFinishedAvail = finishedStock.reduce((s, f) => s + Math.max(0, f.quantityOnHand - f.quantityReserved), 0);
  const activeProjects = projects.filter((p) => p.status === "in-progress" || p.status === "planned");
  const pendingScoops = scoopOrders.filter((o) => {
    const s = normalizeScoopStatus(o.status);
    return s !== "delivered" && s !== "cancelled";
  });
  const pendingCustom = customOrders.filter((o) => o.reviewStatus !== "rejected" && o.deliveryStatus !== "delivered");
  const pendingOrders = orders.filter(
    (o) =>
      o.status !== "delivered" &&
      o.status !== "cancelled" &&
      o.status !== "refunded" &&
      o.status !== "legacy-imported"
  );
  const upcomingEvents = events.filter((e) => e.date >= today && e.date <= nextWeek).slice(0, 4);
  const activeNotifs = notifications.filter((n) => !n.isDismissed && !n.isArchived).slice(0, 4);
  const lowYarn = yarnLots
    .map((lot) => ({
      lot,
      stock: computeYarnLotStock(lot, yarnStockBatches, yarnSkeins, yarnAllocations),
    }))
    .filter((entry) => entry.stock.physical <= 100);
  const lowFinished = finishedStock.filter(
    (f) => !isUntouchedImportedBaselineZeroStock(f) && computeFinishedStockAvailable(f) <= 2
  );
  const monthBudgets = budgets.filter((b) => b.periodMonth === thisMonth);

  const quickActions = [
    { label: "New scoop order", icon: Sparkles, target: "Mystery scoops" },
    { label: "Card library", icon: LoopiTarotCardIcon, target: "Card library" },
    { label: "Custom orders", icon: LoopiBunnyEarsIcon, target: "Custom orders" },
    { label: "All orders", icon: ShoppingBag, target: "All orders" },
  ];

  function renderWidget(w: WidgetPref) {
    if (!w.visible) return null;

    if (w.id === "summary") {
      return (
        <section key={w.id} className="stats-grid widget-wide" aria-label="Business summary">
          <article className="stat-card" onClick={() => onNavigate("Mystery scoops")} style={{ cursor: "pointer" }}>
            <div className="stat-top"><span>Mystery Scoops</span><Sparkles size={17} /></div>
            <div className="stat-value">{pendingScoops.length}</div>
            <div className="stat-foot">Active scoop orders · {scoopOrders.length} total</div>
          </article>
          <article className="stat-card" onClick={() => onNavigate("Projects")} style={{ cursor: "pointer" }}>
            <div className="stat-top"><span>Active projects</span><FolderKanban size={17} /></div>
            <div className="stat-value">{activeProjects.length}</div>
            <div className="stat-foot">{projects.length} total projects in studio</div>
          </article>
          <article className="stat-card" onClick={() => onNavigate("Finished stock")} style={{ cursor: "pointer" }}>
            <div className="stat-top"><span>Finished stock</span><ShoppingBag size={17} /></div>
            <div className="stat-value">{totalFinishedAvail}</div>
            <div className="stat-foot">Ready-to-ship units available</div>
          </article>
          <article className="stat-card" onClick={() => onNavigate("Finances")} style={{ cursor: "pointer" }}>
            <div className="stat-top"><span>Net profit</span><Wallet size={17} /></div>
            <div className="stat-value" style={{ fontSize: 22 }}>{formatTnd(totalIncome - totalExpense)}</div>
            <div className="stat-foot">Income {formatTnd(totalIncome)}</div>
          </article>
        </section>
      );
    }

    return (
      <section
        key={w.id}
        className={`panel overview-widget ${customizing ? "is-customizing" : ""}`}
        draggable={customizing}
        onDragStart={() => setDragId(w.id)}
        onDragOver={(e) => customizing && e.preventDefault()}
        onDrop={() => {
          if (dragId && dragId !== w.id) reorderWidget(dragId, w.id);
          setDragId(null);
        }}
      >
        {customizing && (
          <div className="widget-drag-bar">
            <GripVertical size={14} /> <span>Drag to reorder</span>
            <button type="button" onClick={() => toggleWidget(w.id)} aria-label={`Hide ${w.label}`}>
              <EyeOff size={13} /> Hide
            </button>
          </div>
        )}

        {w.id === "quick-actions" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">A LITTLE HEAD START</div><h2>Quick actions</h2></div>
              <Sparkles className="heading-decoration" size={18} />
            </div>
            <div className="quick-action-grid">
              {quickActions.map(({ label, icon: Icon, target }) => (
                <button className="quick-action" key={label} onClick={() => onNavigate(target)}>
                  <span className="quick-icon"><Icon size={18} strokeWidth={1.8} /></span>
                  <span>{label}</span>
                  <ArrowUpRight className="quick-arrow" size={15} />
                </button>
              ))}
            </div>
          </>
        )}

        {w.id === "todo" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">TODAY&apos;S PLAN</div><h2>To-do list</h2></div>
              <button type="button" className="yarn-text-button" onClick={() => onNavigate("Planner")}>Full list</button>
            </div>
            <TodoList compact maxItems={5} onChanged={() => void refreshAll()} />
          </>
        )}

        {w.id === "calendar" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">NEXT 7 DAYS</div><h2>Upcoming events</h2></div>
              <button type="button" className="yarn-text-button" onClick={() => onNavigate("Calendar")}>Calendar</button>
            </div>
            {upcomingEvents.length === 0 ? (
              <div className="todo-empty">No calendar events in the next 7 days.</div>
            ) : (
              <div className="overview-mini-list">
                {upcomingEvents.map((ev) => (
                  <div key={ev.id} className="overview-mini-row">
                    <span className="cat-dot" style={{ background: ev.color ?? "#9270b3" }} />
                    <div>
                      <strong>{ev.title}</strong>
                      <small>{formatDateShort(ev.date)}{ev.startTime ? ` · ${ev.startTime}` : ""}</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {w.id === "notifications" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">REMINDERS</div><h2>Smart notifications</h2></div>
              <button type="button" className="yarn-text-button" onClick={onOpenNotifications}>Open all</button>
            </div>
            {activeNotifs.length === 0 ? (
              <div className="todo-empty">Everything looks cozy and up to date!</div>
            ) : (
              <div className="overview-mini-list">
                {activeNotifs.map((n) => (
                  <button key={n.id} type="button" className="overview-mini-row clickable" onClick={onOpenNotifications}>
                    <Bell size={14} className={n.severity === "urgent" ? "danger-text" : ""} />
                    <div>
                      <strong>{n.title}</strong>
                      <small>{n.message}</small>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {w.id === "scoop-activity" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">MAIN WORKFLOW</div><h2>Mystery scoop activity</h2></div>
              <button type="button" className="yarn-text-button" onClick={() => onNavigate("Mystery scoops")}>Open</button>
            </div>
            {scoopOrders.length === 0 ? (
              <div className="todo-empty">No mystery scoop orders recorded yet.</div>
            ) : (
              <div className="overview-mini-list">
                {scoopOrders.slice(0, 4).map((so) => (
                  <div key={so.id} className="overview-mini-row">
                    <Sparkles size={14} />
                    <div>
                      <strong>{so.orderNumber} — {so.tierSnapshotName ?? "Scoop"}</strong>
                      <small>{normalizeScoopStatus(so.status)} · {formatTnd(so.totalMillimes)}</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {w.id === "recent-orders" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">RECENT</div><h2>Recent orders</h2></div>
              <button type="button" className="yarn-text-button" onClick={() => onNavigate("All orders")}>View all</button>
            </div>
            {orders.length === 0 && scoopOrders.length === 0 && customOrders.length === 0 ? (
              <div className="todo-empty">No orders yet.</div>
            ) : (
              <div className="overview-mini-list">
                {[
                  ...orders.map((o) => ({
                    id: `reg-${o.id}`,
                    title: o.orderNumber,
                    meta: `Regular · ${o.orderDate ?? "Unknown date"} · ${o.status} · ${formatTnd(o.totalMillimes)}`,
                    sortKey: o.createdAt,
                  })),
                  ...scoopOrders.map((s) => ({
                    id: `sc-${s.id}`,
                    title: s.orderNumber,
                    meta: `Scoop · ${normalizeScoopStatus(s.status)} · ${formatTnd(s.totalMillimes)}`,
                    sortKey: s.createdAt,
                  })),
                  ...customOrders.map((c) => ({
                    id: `cu-${c.id}`,
                    title: c.requestNumber,
                    meta: `Custom · ${c.reviewStatus} · ${c.agreedTotalMillimes ? formatTnd(c.agreedTotalMillimes) : "Quote pending"}`,
                    sortKey: c.createdAt,
                  })),
                ]
                  .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
                  .slice(0, 4)
                  .map((item) => (
                    <div key={item.id} className="overview-mini-row">
                      <ShoppingBag size={14} />
                      <div>
                        <strong>{item.title}</strong>
                        <small>{item.meta}</small>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </>
        )}

        {w.id === "fulfillment" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">QUEUE</div><h2>Pending fulfillment</h2></div>
              <Clock3 size={18} className="heading-decoration" />
            </div>
            <div className="overview-stat-pair">
              <div>
                <strong>{pendingScoops.length}</strong>
                <small>Scoops awaiting flip / pack</small>
              </div>
              <div>
                <strong>{pendingCustom.length + pendingOrders.length}</strong>
                <small>{pendingCustom.length} custom · {pendingOrders.length} regular</small>
              </div>
            </div>
          </>
        )}

        {w.id === "income-expenses" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">FINANCES</div><h2>Income & expenses</h2></div>
              <button type="button" className="yarn-text-button" onClick={() => onNavigate("Finances")}>Details</button>
            </div>
            <div className="overview-stat-pair">
              <div>
                <strong className="good-text">{formatTnd(totalIncome)}</strong>
                <small>Collected income</small>
              </div>
              <div>
                <strong className="danger-text">{formatTnd(totalExpense)}</strong>
                <small>Expenses</small>
              </div>
            </div>
          </>
        )}

        {w.id === "budget" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">THIS MONTH</div><h2>Budget progress</h2></div>
              <PiggyBank size={18} className="heading-decoration" />
            </div>
            {monthBudgets.length === 0 ? (
              <div className="todo-empty">No monthly budgets set yet. Add one in Finances → Budget tracker.</div>
            ) : (
              <div className="overview-mini-list">
                {monthBudgets.slice(0, 3).map((b) => {
                  const spent = transactions
                    .filter((t) => t.type === "expense" && Boolean(t.date) && (t.date ?? "") >= b.startDate && (t.date ?? "") <= b.endDate)
                    .reduce((s, t) => s + t.amountMillimes, 0);
                  const pct = Math.min(100, b.limitMillimes > 0 ? Math.round((spent / b.limitMillimes) * 100) : 0);
                  return (
                    <div key={b.id}>
                      <div className="source-bar-label">
                        <span>{b.name}</span>
                        <strong>{pct}%</strong>
                      </div>
                      <div className="budget-progress-track">
                        <div className={`budget-progress-fill ${pct >= 100 ? "exceeded" : pct >= 80 ? "warning" : "good"}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {w.id === "low-inventory" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">STOCK WATCH</div><h2>Low inventory alerts</h2></div>
              <AlertTriangle size={18} className="heading-decoration" />
            </div>
            {lowYarn.length === 0 && lowFinished.length === 0 ? (
              <div className="todo-empty">All stocked up! No low yarn or finished stock alerts.</div>
            ) : (
              <div className="overview-mini-list">
                {lowYarn.slice(0, 3).map(({ lot, stock }) => (
                  <div key={lot.id} className="overview-mini-row">
                    <AlertTriangle size={13} className="warn-text" />
                    <div>
                      <strong>{lot.brand} {lot.yarnName}</strong>
                      <small>{lot.color} · {stock.physical}g remaining</small>
                    </div>
                  </div>
                ))}
                {lowFinished.slice(0, 2).map((f) => {
                  const prod = products.find((p) => p.id === f.productId);
                  return (
                    <div key={f.id} className="overview-mini-row">
                      <AlertTriangle size={13} className="warn-text" />
                      <div>
                        <strong>{prod?.name ?? "Finished item"}</strong>
                        <small>{computeFinishedStockAvailable(f)} available</small>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {w.id === "projects" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">WORK IN PROGRESS</div><h2>Active projects</h2></div>
              <button type="button" className="yarn-text-button" onClick={() => onNavigate("Projects")}>Open</button>
            </div>
            {activeProjects.length === 0 ? (
              <div className="todo-empty">No active projects right now.</div>
            ) : (
              <div className="overview-mini-list">
                {activeProjects.slice(0, 4).map((p) => (
                  <div key={p.id} className="overview-mini-row">
                    <FolderKanban size={14} />
                    <div>
                      <strong>{p.name}</strong>
                      <small>{p.status}{p.deadline ? ` · Due ${formatDateShort(p.deadline)}` : ""}</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {w.id === "notes" && (
          <>
            <div className="section-heading">
              <div><div className="eyebrow">NOTEBOOK</div><h2>Quick notes</h2></div>
              <button type="button" className="yarn-text-button" onClick={() => onNavigate("Notebook")}>Notebook</button>
            </div>
            {notes.length === 0 ? (
              <div className="todo-empty">No notes yet. Jot down ideas in Notebook zone.</div>
            ) : (
              <div className="overview-mini-list">
                {notes.slice(0, 3).map((n) => (
                  <div key={n.id} className="overview-mini-row">
                    <BookOpen size={14} />
                    <div>
                      <strong>{n.title || "Untitled note"}</strong>
                      <small>{n.content.slice(0, 60) || "Empty note"} · {formatRelativeTime(n.updatedAt)}</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    );
  }

  return (
    <div className="dashboard-content">
      <section className="welcome-section atelier-folio-hero">
        <CornerFiligree position="tl" />
        <CornerFiligree position="tr" />
        <CornerFiligree position="bl" />
        <CornerFiligree position="br" />
        <div className="welcome-copy">
          <div className="eyebrow">Atelier journal · Local edition</div>
          <h1>A quiet hour to<br /><em>make something lovely.</em></h1>
          <p>Mystery scoop orders, the Victorian tarot deck, patterns, custom commissions, and studio accounts — bound together in one calm desk.</p>
          <div className="hero-actions-row">
            <button
              type="button"
              className="yarn-button yarn-button-primary"
              onClick={() => onNavigate("Mystery scoops")}
            >
              <Sparkles size={15} strokeWidth={1.6} /> Open mystery scoops
            </button>
            <button
              type="button"
              className="yarn-button yarn-button-secondary"
              onClick={() => setCustomizing((v) => !v)}
            >
              {customizing ? <Check size={15} strokeWidth={1.6} /> : <SlidersHorizontal size={15} strokeWidth={1.6} />}
              {customizing ? "Done arranging" : "Arrange desk"}
            </button>
          </div>
        </div>
        <figure className="welcome-art-atelier">
          <BotanicalSprig className="atelier-sprig atelier-sprig-left" />
          <div className="atelier-arch-plate">
            <img
              src={getLolaPoseUrl("pose-06")}
              alt="Lola with crochet hook and yarn"
              className="welcome-lola-img"
              width={168}
              height={168}
            />
          </div>
          <BotanicalSprig className="atelier-sprig atelier-sprig-right" />
          <figcaption className="atelier-plate-caption">Fig. I — Lola at the hook</figcaption>
        </figure>
      </section>

      {customizing && (
        <section className="panel widget-picker">
          <div className="eyebrow" style={{ marginBottom: 10 }}>SHOW OR HIDE WIDGETS (SAVED LOCALLY)</div>
          <div className="widget-picker-grid">
            {widgets.map((w) => (
              <button
                key={w.id}
                type="button"
                className={`filter-chip ${w.visible ? "active" : ""}`}
                onClick={() => toggleWidget(w.id)}
              >
                {w.visible ? <Eye size={13} /> : <EyeOff size={13} />} {w.label}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="overview-grid">
        {widgets.map(renderWidget)}
      </div>

      {logs.length > 0 && (
        <section className="panel">
          <div className="section-heading">
            <div><div className="eyebrow">YOUR STUDIO JOURNAL</div><h2>Recent activity</h2></div>
            <Clock3 className="heading-decoration" size={18} />
          </div>
          <div className="overview-mini-list">
            {logs.map((l) => (
              <div key={l.id} className="overview-mini-row">
                <Sparkles size={13} />
                <div>
                  <strong>{l.description}</strong>
                  <small>{formatRelativeTime(l.createdAt)}</small>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <BotanicalRule />

      <section className="bottom-banner atelier-colophon">
        <img
          src={LOOPI_LOGO_URL}
          alt="Loopi Studio emblem"
          className="colophon-emblem"
          width={42}
          height={42}
        />
        <div className="banner-copy">
          <strong>Not just crochet, it&apos;s Loopi!</strong>
          <span>Handcrafted mystery scoops, botanical tarot cards, custom orders, and studio records.</span>
        </div>
        <button type="button" onClick={() => onNavigate("Card library")} className="banner-link">
          Browse card deck <ChevronRight size={15} strokeWidth={1.6} />
        </button>
      </section>
    </div>
  );
}
