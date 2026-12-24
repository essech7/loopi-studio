import { useEffect, useState } from "react";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Package,
  FolderKanban,
  BookOpen,
  ShoppingBag,
  Wallet,
  CalendarDays,
  Lightbulb,
  Palette,
  Truck,
  Users,
  Settings,
  ChevronRight,
  Sparkles,
  Rabbit,
  Menu,
  X,
  Heart,
  Boxes,
  Sun,
  Moon,
  Monitor,
  Bell,
  NotebookPen,
  CheckSquare,
} from "lucide-react";
import "./App.css";
import BackupSettings from "./components/BackupSettings";
import YarnInventory from "./components/YarnInventory";
import ProductCatalog from "./components/ProductCatalog";
import FinishedStock from "./components/FinishedStock";
import MysteryScoops from "./components/MysteryScoops";
import CustomersOrders from "./components/CustomersOrders";
import ProjectsManager from "./components/ProjectsManager";
import PatternLibrary from "./components/PatternLibrary";
import PlannerTasks from "./components/PlannerTasks";
import FinancesIdeas from "./components/FinancesIdeas";
import BrandAtelier from "./components/BrandAtelier";
import CalendarWorkspace from "./components/CalendarWorkspace";
import NotebookZone from "./components/NotebookZone";
import InspirationWishlist from "./components/InspirationWishlist";
import NotificationsCenter from "./components/NotificationsCenter";
import OverviewDashboard from "./components/OverviewDashboard";
import { syncSmartNotifications } from "./utils/notifications";

type NavItem = {
  label: string;
  icon: LucideIcon;
  description: string;
};

const mainNavigation: NavItem[] = [
  { label: "Overview", icon: LayoutDashboard, description: "Your business at a glance" },
  { label: "Mystery scoops", icon: Sparkles, description: "Mystery scoop orders & card flipping" },
  { label: "Projects", icon: FolderKanban, description: "Everything you're making" },
  { label: "Yarn inventory", icon: Package, description: "Your yarn collection" },
  { label: "Product catalog", icon: Boxes, description: "What Loopi can create" },
  { label: "Finished stock", icon: ShoppingBag, description: "Ready-made products" },
  { label: "Orders & customers", icon: Users, description: "Orders and relationships" },
  { label: "Pattern library", icon: BookOpen, description: "Your crochet bookshelf" },
];

const workspaceNavigation: NavItem[] = [
  { label: "Brand atelier", icon: Palette, description: "Thank-you cards, loyalty & packaging" },
  { label: "Calendar", icon: CalendarDays, description: "Schedules, launches & deadlines" },
  { label: "Planner", icon: CheckSquare, description: "To-do list and task planning" },
  { label: "Notebook", icon: NotebookPen, description: "Free-form notes & studio thoughts" },
  { label: "Finances", icon: Wallet, description: "Income, expenses & budgets" },
  { label: "Wishlist", icon: Lightbulb, description: "Inspiration & planned purchases" },
  { label: "Suppliers", icon: Truck, description: "Your supply connections" },
];

const allNavigation = [...mainNavigation, ...workspaceNavigation];

const pageDescriptions: Record<string, string> = Object.fromEntries(
  allNavigation.map((item) => [item.label, item.description]),
);

function Sidebar({
  activePage,
  onNavigate,
  isOpen,
  onClose,
}: {
  activePage: string;
  onNavigate: (page: string) => void;
  isOpen: boolean;
  onClose: () => void;
}) {
  const renderItems = (items: NavItem[]) =>
    items.map(({ label, icon: Icon }) => (
      <button
        key={label}
        className={`nav-item ${activePage === label ? "active" : ""}`}
        onClick={() => {
          onNavigate(label);
          onClose();
        }}
      >
        <Icon size={18} strokeWidth={1.8} />
        <span>{label}</span>
        {activePage === label && <span className="active-indicator" />}
      </button>
    ));

  return (
    <>
      {isOpen && <button className="mobile-scrim" onClick={onClose} aria-label="Close menu" />}
      <aside className={`sidebar ${isOpen ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><Rabbit size={25} strokeWidth={1.7} /></div>
          <div>
            <div className="brand-name">loopi<span>.</span></div>
            <div className="brand-caption">STUDIO</div>
          </div>
          <button className="mobile-close" onClick={onClose} aria-label="Close menu">
            <X size={19} />
          </button>
        </div>

        <div className="sidebar-scroll">
          <div className="nav-group">
            <div className="nav-heading">YOUR STUDIO</div>
            {renderItems(mainNavigation)}
          </div>

          <div className="nav-group workspace-group">
            <div className="nav-heading">WORKSPACE</div>
            {renderItems(workspaceNavigation)}
          </div>
        </div>

        <div className="sidebar-bottom">
          <button
            className={`nav-item settings-link ${activePage === "Settings" ? "active" : ""}`}
            onClick={() => {
              onNavigate("Settings");
              onClose();
            }}
          >
            <Settings size={18} strokeWidth={1.8} />
            <span>Settings</span>
          </button>
          <div className="sidebar-note">
            <Heart size={14} />
            <span>Made slowly, with love.</span>
          </div>
          <div className="sidebar-version">LOOPI STUDIO · @BY.LOOPI</div>
        </div>
      </aside>
    </>
  );
}

function EmptyModule({ page }: { page: string }) {
  const current = allNavigation.find((item) => item.label === page);
  const Icon = current?.icon ?? Settings;

  return (
    <div className="module-empty">
      <div className="module-icon"><Icon size={31} strokeWidth={1.5} /></div>
      <div className="eyebrow">A NEW CORNER OF YOUR STUDIO</div>
      <h1>{page}</h1>
      <p>{pageDescriptions[page] ?? "Make your workspace feel just right."}</p>
      <div className="coming-note">
        <Sparkles size={16} />
        <span>Supplier directory management is reserved for a future update.</span>
      </div>
    </div>
  );
}

type ThemePreference = "light" | "dark" | "system";

function ThemeSettings({
  theme,
  onThemeChange,
}: {
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
}) {
  const options: {
    value: ThemePreference;
    label: string;
    description: string;
    icon: LucideIcon;
  }[] = [
    { value: "light", label: "Light", description: "Soft lilac, cream and white", icon: Sun },
    { value: "dark", label: "Dark", description: "Deep plum and muted lavender", icon: Moon },
    { value: "system", label: "System", description: "Follow your device appearance", icon: Monitor },
  ];

  return (
    <div className="theme-settings">
      <div className="module-empty settings-intro">
        <div className="module-icon"><Settings size={31} strokeWidth={1.5} /></div>
        <div className="eyebrow">MAKE YOURSELF AT HOME</div>
        <h1>Settings</h1>
        <p>Little details that make your studio feel like yours.</p>
      </div>

      <section className="panel theme-panel">
        <div className="section-heading">
          <div>
            <div className="eyebrow">YOUR STUDIO, YOUR STYLE</div>
            <h2>Appearance</h2>
          </div>
          <Sparkles className="heading-decoration" size={20} />
        </div>

        <p className="theme-description">Choose the look and atmosphere of Loopi Studio.</p>

        <div className="theme-options">
          {options.map(({ value, label, description, icon: Icon }) => (
            <button
              key={value}
              className={`theme-option ${theme === value ? "selected" : ""}`}
              onClick={() => onThemeChange(value)}
              aria-pressed={theme === value}
            >
              <span className="theme-option-icon"><Icon size={21} /></span>
              <span className="theme-option-copy">
                <strong>{label}</strong>
                <small>{description}</small>
              </span>
              <span className="theme-option-check">{theme === value ? "✓" : ""}</span>
            </button>
          ))}
        </div>
      </section>

      <BackupSettings />
    </div>
  );
}

function App() {
  const [activePage, setActivePage] = useState("Overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const [theme, setTheme] = useState<ThemePreference>(() => {
    const savedTheme = localStorage.getItem("loopi-studio-theme");
    if (savedTheme === "light" || savedTheme === "dark" || savedTheme === "system") {
      return savedTheme;
    }
    return "light";
  });

  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    localStorage.setItem("loopi-studio-theme", theme);
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    const applyTheme = () => {
      const nextTheme =
        theme === "system" ? (mediaQuery.matches ? "dark" : "light") : theme;
      setResolvedTheme(nextTheme);
      document.documentElement.setAttribute("data-theme", nextTheme);
    };

    applyTheme();
    if (theme === "system") {
      mediaQuery.addEventListener("change", applyTheme);
      return () => mediaQuery.removeEventListener("change", applyTheme);
    }
  }, [theme]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void syncSmartNotifications().then((list) => {
        const nowIso = new Date().toISOString();
        setUnreadCount(
          list.filter((n) => !n.isRead && !n.isDismissed && !n.isArchived && (!n.snoozedUntil || n.snoozedUntil <= nowIso)).length
        );
      });
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  const navigate = (page: string) => setActivePage(page);

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
        <Sidebar
          activePage={activePage}
          onNavigate={navigate}
          isOpen={menuOpen}
          onClose={() => setMenuOpen(false)}
        />

        <main className="main-area">
          <header className="topbar no-print">
            <div className="topbar-left">
              <button
                className="mobile-menu"
                onClick={() => setMenuOpen(true)}
                aria-label="Open menu"
              >
                <Menu size={21} />
              </button>
              <div className="breadcrumb">
                My studio <ChevronRight size={14} /> <strong>{activePage}</strong>
              </div>
            </div>

            <div className="topbar-right">
              <button
                className="theme-toggle notif-bell-btn"
                onClick={() => setNotifOpen(true)}
                aria-label="Open notifications"
                title="Smart reminders & notifications"
              >
                <Bell size={18} />
                {unreadCount > 0 && <span className="notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>}
              </button>

              <button
                className="theme-toggle"
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
                title={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
              >
                {resolvedTheme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
              </button>

              <div className="local-indicator"><span /> LOCAL WORKSPACE</div>
              <div className="topbar-divider" />
              <div className="profile-avatar"><Rabbit size={19} /></div>
            </div>
          </header>

          <div className="page-scroll">
            <AnimatePresence mode="wait">
              <motion.div
                key={activePage}
                initial={{ opacity: 0, y: 9 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
              >
                {activePage === "Overview" ? (
                  <OverviewDashboard
                    onNavigate={navigate}
                    onOpenNotifications={() => setNotifOpen(true)}
                    onUnreadChange={setUnreadCount}
                  />
                ) : activePage === "Settings" ? (
                  <ThemeSettings theme={theme} onThemeChange={setTheme} />
                ) : activePage === "Yarn inventory" ? (
                  <YarnInventory />
                ) : activePage === "Product catalog" ? (
                  <ProductCatalog />
                ) : activePage === "Finished stock" ? (
                  <FinishedStock />
                ) : activePage === "Mystery scoops" ? (
                  <MysteryScoops />
                ) : activePage === "Orders & customers" ? (
                  <CustomersOrders />
                ) : activePage === "Projects" ? (
                  <ProjectsManager />
                ) : activePage === "Pattern library" ? (
                  <PatternLibrary />
                ) : activePage === "Brand atelier" ? (
                  <BrandAtelier />
                ) : activePage === "Calendar" ? (
                  <CalendarWorkspace />
                ) : activePage === "Planner" ? (
                  <PlannerTasks />
                ) : activePage === "Notebook" ? (
                  <NotebookZone />
                ) : activePage === "Wishlist" ? (
                  <InspirationWishlist />
                ) : activePage === "Finances" ? (
                  <FinancesIdeas initialTab="ledger" />
                ) : activePage === "Idea garden" ? (
                  <FinancesIdeas initialTab="ideas" />
                ) : (
                  <EmptyModule page={activePage} />
                )}
              </motion.div>
            </AnimatePresence>

            <footer className="page-footer no-print">
              <span>LOOPI STUDIO</span>
              <span>Not just crochet, it&apos;s Loopi!</span>
            </footer>
          </div>
        </main>

        <NotificationsCenter
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          onUnreadChange={setUnreadCount}
        />
      </div>
    </MotionConfig>
  );
}

export default App;