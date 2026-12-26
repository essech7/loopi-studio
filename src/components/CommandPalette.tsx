import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Search,
  X,
  Users,
  ShoppingBag,
  Sparkles,
  Boxes,
  FolderKanban,
  BookOpen,
  CheckSquare,
  NotebookPen,
  Truck,
  ArrowRight,
} from "lucide-react";
import { db } from "../db/database";
import { formatTnd } from "../utils/format";
import { playAtelierSound } from "../utils/lolaAssets";
import { ATELIER_SPRING } from "../utils/motionTokens";
import { LoopiTarotCardIcon, LoopiYarnBallIcon } from "./LoopiIcons";

type SearchResult = {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  page: string;
};

type CommandPaletteProps = {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: string) => void;
};

const QUICK_PAGES: SearchResult[] = [
  { id: "nav-overview", group: "Studio pages", title: "Overview", subtitle: "Atelier dashboard & quick desk", page: "Overview" },
  { id: "nav-scoops", group: "Studio pages", title: "Mystery scoops", subtitle: "Orders, tiers & Victorian card reveal", page: "Mystery scoops" },
  { id: "nav-cards", group: "Studio pages", title: "Card library", subtitle: "Tarot deck & Lola poses", page: "Card library" },
  { id: "nav-orders", group: "Studio pages", title: "All orders", subtitle: "Regular, custom & scoop orders", page: "All orders" },
  { id: "nav-brand", group: "Studio pages", title: "Brand atelier", subtitle: "Thank-you, loyalty & print studio", page: "Brand atelier" },
  { id: "nav-suppliers", group: "Studio pages", title: "Suppliers", subtitle: "Yarn, hardware & packaging partners", page: "Suppliers" },
  { id: "nav-finances", group: "Studio pages", title: "Finances", subtitle: "Ledger, budgets & analytics", page: "Finances" },
  { id: "nav-settings", group: "Studio pages", title: "Settings", subtitle: "Theme, sound, motion & backups", page: "Settings" },
];

export default function CommandPalette({ open, onClose, onNavigate }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [records, setRecords] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const t = window.setTimeout(() => {
      if (!active) return;
      setQuery("");
      setActiveIndex(0);
      setLoading(true);
      inputRef.current?.focus();
    }, 10);

    Promise.all([
      db.customers.toArray(),
      db.orders.toArray(),
      db.scoopOrders.toArray(),
      db.customOrders.toArray(),
      db.products.toArray(),
      db.scoopCards.toArray(),
      db.yarnLots.toArray(),
      db.patterns.toArray(),
      db.projects.toArray(),
      db.tasks.toArray(),
      db.notes.toArray(),
      db.suppliers.toArray(),
    ])
      .then(
        ([
          customers,
          orders,
          scoopOrders,
          customOrders,
          products,
          cards,
          yarns,
          patterns,
          projects,
          tasks,
          notes,
          suppliers,
        ]) => {
          if (!active) return;
          const items: SearchResult[] = [
            ...customers.map((c) => ({
              id: `cust-${c.id}`,
              group: "Customers",
              title: c.name,
              subtitle: [c.instagram, c.phone, c.email].filter(Boolean).join(" · ") || "Customer profile",
              page: "Orders & customers",
            })),
            ...orders.map((o) => ({
              id: `ord-${o.id}`,
              group: "Orders",
              title: o.orderNumber,
              subtitle: `${o.status} · ${formatTnd(o.totalMillimes)}`,
              page: "Orders & customers",
            })),
            ...scoopOrders.map((o) => ({
              id: `scoop-${o.id}`,
              group: "Mystery scoops",
              title: o.orderNumber,
              subtitle: `${o.tierSnapshotName ?? "Scoop"} · ${o.status} · ${formatTnd(o.totalMillimes)}`,
              page: "Mystery scoops",
            })),
            ...customOrders.map((o) => ({
              id: `custom-${o.id}`,
              group: "Orders",
              title: o.requestNumber,
              subtitle: `${o.reviewStatus} · ${o.description?.slice(0, 48) || "Custom request"}`,
              page: "Custom orders",
            })),
            ...products.map((p) => ({
              id: `prod-${p.id}`,
              group: "Products",
              title: p.name,
              subtitle: [p.sku, p.category, formatTnd(p.basePriceMillimes)].filter(Boolean).join(" · "),
              page: "Product catalog",
            })),
            ...cards.map((c) => ({
              id: `card-${c.id}`,
              group: "Cards",
              title: c.name,
              subtitle: `${c.rarity} · ${c.category}${c.romanNumeral ? ` · ${c.romanNumeral}` : ""}`,
              page: "Card library",
            })),
            ...yarns.map((y) => ({
              id: `yarn-${y.id}`,
              group: "Yarn inventory",
              title: `${y.brand} · ${y.yarnName}`,
              subtitle: `${y.color}${y.isArchived ? " (archived)" : ""}`,
              page: "Yarn inventory",
            })),
            ...patterns.map((p) => ({
              id: `pat-${p.id}`,
              group: "Patterns",
              title: p.title,
              subtitle: `${p.category || "Pattern"} · ${p.difficulty}`,
              page: "Pattern library",
            })),
            ...projects.map((p) => ({
              id: `proj-${p.id}`,
              group: "Projects",
              title: p.name,
              subtitle: `${p.status}${p.deadline ? ` · due ${p.deadline}` : ""}`,
              page: "Projects",
            })),
            ...tasks.map((tk) => ({
              id: `task-${tk.id}`,
              group: "Tasks",
              title: tk.title,
              subtitle: `${tk.status} · ${tk.priority}${tk.dueDate ? ` · ${tk.dueDate}` : ""}`,
              page: "Planner",
            })),
            ...notes.map((n) => ({
              id: `note-${n.id}`,
              group: "Notes",
              title: n.title || "Untitled note",
              subtitle: n.category || n.content?.slice(0, 50) || "Atelier note",
              page: "Notebook",
            })),
            ...suppliers.map((s) => ({
              id: `sup-${s.id}`,
              group: "Suppliers",
              title: s.name,
              subtitle: `${s.category}${s.location ? ` · ${s.location}` : ""}`,
              page: "Suppliers",
            })),
          ];
          setRecords(items);
          setLoading(false);
        }
      )
      .catch(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return QUICK_PAGES;
    const all = [...QUICK_PAGES, ...records];
    return all
      .filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.subtitle.toLowerCase().includes(q) ||
          r.group.toLowerCase().includes(q)
      )
      .slice(0, 28);
  }, [query, records]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchResult[]>();
    for (const item of filtered) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((idx) => (filtered.length ? (idx + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((idx) => (filtered.length ? (idx - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        playAtelierSound("select");
        onNavigate(filtered[activeIndex].page);
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, filtered, activeIndex, onNavigate, onClose]);

  function groupIcon(group: string) {
    switch (group) {
      case "Customers": return <Users size={14} />;
      case "Orders": return <ShoppingBag size={14} />;
      case "Mystery scoops": return <Sparkles size={14} />;
      case "Products": return <Boxes size={14} />;
      case "Cards": return <LoopiTarotCardIcon size={14} />;
      case "Yarn inventory": return <LoopiYarnBallIcon size={14} />;
      case "Patterns": return <BookOpen size={14} />;
      case "Projects": return <FolderKanban size={14} />;
      case "Tasks": return <CheckSquare size={14} />;
      case "Notes": return <NotebookPen size={14} />;
      case "Suppliers": return <Truck size={14} />;
      default: return <ArrowRight size={14} />;
    }
  }

  let runningIndex = -1;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onMouseDown={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Global studio search"
        >
          <motion.div
            className="cmd-dialog"
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={ATELIER_SPRING}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="cmd-input-row">
              <Search size={17} />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder="Search orders, customers, yarns, cards, patterns, notes, suppliers…"
                aria-label="Search studio records"
              />
              <button type="button" className="cmd-close" onClick={onClose} aria-label="Close search">
                <X size={16} />
              </button>
            </div>

            <div className="cmd-results">
              {loading && query.trim() && (
                <div className="cmd-empty">Consulting the atelier ledger…</div>
              )}
              {!loading && filtered.length === 0 && (
                <div className="cmd-empty">
                  No studio records matched &ldquo;{query.trim()}&rdquo;.
                </div>
              )}
              {grouped.map(([group, items]) => (
                <div className="cmd-group" key={group}>
                  <div className="cmd-group-label">
                    {groupIcon(group)}
                    <span>{group}</span>
                  </div>
                  {items.map((item) => {
                    runningIndex += 1;
                    const idx = runningIndex;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        type="button"
                        key={item.id}
                        className={`cmd-item ${isActive ? "active" : ""}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          playAtelierSound("select");
                          onNavigate(item.page);
                          onClose();
                        }}
                      >
                        <div className="cmd-item-copy">
                          <strong>{item.title}</strong>
                          <span>{item.subtitle}</span>
                        </div>
                        <small>{item.page}</small>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="cmd-footer">
              <span>↑↓ Navigate</span>
              <span>↵ Open</span>
              <span>Esc Close</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
