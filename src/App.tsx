import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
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
  ClipboardList,
  WifiOff,
  Download,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Volume2,
  VolumeX,
  Vibrate,
  Sparkle,
  FileSpreadsheet,
} from "lucide-react";
import "./App.css";
import "./styles/loopi-upgrade.css";
import BackupSettings from "./components/BackupSettings";
import CloudAccountPanel from "./cloud/CloudAccountPanel";
import NotificationsCenter from "./components/NotificationsCenter";
import OverviewDashboard from "./components/OverviewDashboard";
import PWAInstallButton from "./components/PWAInstallButton";
import CommandPalette from "./components/CommandPalette";
import {
  LoopiYarnBallIcon,
  LoopiTarotCardIcon,
  LoopiBunnyEarsIcon,
} from "./components/LoopiIcons";
import {
  LOOPI_LOGO_URL,
  playAtelierSound,
  triggerHaptic,
  unlockAtelierAudio,
} from "./utils/lolaAssets";
import { syncSmartNotifications } from "./utils/notifications";
import { hashToPage, pageToHash } from "./utils/routing";
import {
  getCachedPreferences,
  loadAtelierPreferences,
  saveAtelierPreferences,
  subscribePreferences,
  type AtelierPreferences,
  type MotionIntensity,
} from "./utils/preferences";

// Code-split heavy studio modules for faster initial startup on mobile & tablets
const YarnInventory = lazy(() => import("./components/YarnInventory"));
const ProductCatalog = lazy(() => import("./components/ProductCatalog"));
const FinishedStock = lazy(() => import("./components/FinishedStock"));
const MysteryScoops = lazy(() => import("./components/MysteryScoops"));
const CardLibrary = lazy(() => import("./components/CardLibrary"));
const CustomOrdersManager = lazy(() => import("./components/CustomOrdersManager"));
const UnifiedOrdersOverview = lazy(() => import("./components/UnifiedOrdersOverview"));
const CustomersOrders = lazy(() => import("./components/CustomersOrders"));
const ProjectsManager = lazy(() => import("./components/ProjectsManager"));
const PatternLibrary = lazy(() => import("./components/PatternLibrary"));
const PlannerTasks = lazy(() => import("./components/PlannerTasks"));
const FinancesIdeas = lazy(() => import("./components/FinancesIdeas"));
const BrandAtelier = lazy(() => import("./components/BrandAtelier"));
const CalendarWorkspace = lazy(() => import("./components/CalendarWorkspace"));
const NotebookZone = lazy(() => import("./components/NotebookZone"));
const InspirationWishlist = lazy(() => import("./components/InspirationWishlist"));
const SuppliersManager = lazy(() => import("./components/SuppliersManager"));
const ImportMigration = lazy(() => import("./components/ImportMigration"));

type NavIconComponent = ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;

type NavItem = {
  label: string;
  icon: NavIconComponent;
  description: string;
};

const mainNavigation: NavItem[] = [
  { label: "Overview", icon: LayoutDashboard, description: "Your business at a glance" },
  { label: "Mystery scoops", icon: Sparkles, description: "Mystery scoop orders & card flipping" },
  { label: "Card library", icon: LoopiTarotCardIcon, description: "Victorian tarot deck & copies" },
  { label: "All orders", icon: ClipboardList, description: "Unified view of all orders" },
  { label: "Custom orders", icon: LoopiBunnyEarsIcon, description: "Made-to-order requests & approvals" },
  { label: "Orders & customers", icon: Users, description: "Regular orders & customer directory" },
  { label: "Projects", icon: FolderKanban, description: "Everything you're making" },
  { label: "Yarn inventory", icon: LoopiYarnBallIcon, description: "Your yarn collection" },
  { label: "Product catalog", icon: Boxes, description: "What Loopi can create" },
  { label: "Finished stock", icon: ShoppingBag, description: "Ready-made products" },
  { label: "Pattern library", icon: BookOpen, description: "Your crochet bookshelf & files" },
];

const workspaceNavigation: NavItem[] = [
  { label: "Brand atelier", icon: Palette, description: "Thank-you cards, loyalty & packaging" },
  { label: "Calendar", icon: CalendarDays, description: "Schedules, launches & deadlines" },
  { label: "Planner", icon: CheckSquare, description: "To-do list and task planning" },
  { label: "Notebook", icon: NotebookPen, description: "Free-form notes & studio thoughts" },
  { label: "Finances", icon: Wallet, description: "Income, expenses & budgets" },
  { label: "Wishlist", icon: Lightbulb, description: "Inspiration & planned purchases" },
  { label: "Suppliers", icon: Truck, description: "Your supply connections" },
  { label: "Import & migration", icon: FileSpreadsheet, description: "Preview & map Excel workbooks" },
];

function ModuleLoadingFallback() {
  return (
    <div className="module-loading-state" role="status" aria-live="polite">
      <img
        src={LOOPI_LOGO_URL}
        alt="Lola loading"
        className="loading-emblem"
        width={56}
        height={56}
      />
      <span>Preparing atelier folio…</span>
    </div>
  );
}

function Sidebar({
  activePage,
  onNavigate,
  isOpen,
  onClose,
  collapsed,
  onToggleCollapse,
}: {
  activePage: string;
  onNavigate: (page: string) => void;
  isOpen: boolean;
  onClose: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const renderItems = (items: NavItem[]) =>
    items.map(({ label, icon: Icon }) => {
      const isActive = activePage === label;
      return (
        <button
          key={label}
          type="button"
          className={`nav-item ${isActive ? "active" : ""}`}
          onClick={() => {
            onNavigate(label);
            onClose();
          }}
          aria-current={isActive ? "page" : undefined}
          title={collapsed ? label : undefined}
        >
          <Icon size={17} strokeWidth={1.55} />
          <span className="sidebar-collapsible-text">{label}</span>
          {isActive && (
            <motion.span
              className="active-indicator"
              layoutId="atelier-active-nav"
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
            />
          )}
        </button>
      );
    });

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.button
            type="button"
            className="mobile-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-label="Close menu"
          />
        )}
      </AnimatePresence>
      <aside
        className={`sidebar ${isOpen ? "sidebar-open" : ""} ${collapsed ? "sidebar-collapsed" : ""}`}
        aria-label="Studio navigation"
      >
        <div className="brand-lockup">
          <img
            src={LOOPI_LOGO_URL}
            alt="Loopi Studio"
            className="brand-mark-img"
            width={44}
            height={44}
          />
          <div className="sidebar-collapsible-text">
            <div className="brand-name">loopi<span>.</span></div>
            <div className="brand-caption">CROCHET ATELIER</div>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <button type="button" className="mobile-close" onClick={onClose} aria-label="Close menu">
            <X size={19} />
          </button>
        </div>

        <div className="sidebar-scroll">
          <div className="nav-group">
            <div className="nav-heading sidebar-collapsible-text">YOUR STUDIO</div>
            {renderItems(mainNavigation)}
          </div>

          <div className="nav-group workspace-group">
            <div className="nav-heading sidebar-collapsible-text">WORKSPACE</div>
            {renderItems(workspaceNavigation)}
          </div>
        </div>

        <div className="sidebar-bottom">
          <button
            type="button"
            className={`nav-item settings-link ${activePage === "Settings" ? "active" : ""}`}
            onClick={() => {
              onNavigate("Settings");
              onClose();
            }}
            title={collapsed ? "Settings" : undefined}
          >
            <Settings size={17} strokeWidth={1.55} />
            <span className="sidebar-collapsible-text">Settings</span>
          </button>
          <div className="sidebar-note sidebar-collapsible-text">
            <Heart size={13} strokeWidth={1.5} />
            <span>Made slowly, with love.</span>
          </div>
          <div className="sidebar-version sidebar-collapsible-text">@by.loopi · Est. Atelier</div>
        </div>
      </aside>
    </>
  );
}

type ThemePreference = "light" | "dark" | "system";

function ThemeSettings({
  theme,
  onThemeChange,
  prefs,
  onPrefsChange,
}: {
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  prefs: AtelierPreferences;
  onPrefsChange: (patch: Partial<AtelierPreferences>) => void;
}) {
  const options: {
    value: ThemePreference;
    label: string;
    description: string;
    icon: LucideIcon;
  }[] = [
    { value: "light", label: "Parchment", description: "Warm pressed paper, dusty rose & plum", icon: Sun },
    { value: "dark", label: "Conservatory", description: "Deep aubergine, muted plum & antique gold", icon: Moon },
    { value: "system", label: "System", description: "Follow your device appearance", icon: Monitor },
  ];

  const motionOptions: { value: MotionIntensity; label: string; desc: string }[] = [
    { value: "full", label: "Full atelier", desc: "Springs, card shuffles & subtle hops" },
    { value: "subtle", label: "Subtle", desc: "Restrained fades & soft transitions" },
    { value: "off", label: "Reduced", desc: "Instant state swaps (no optional motion)" },
  ];

  const supportsVibrate = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

  return (
    <div className="theme-settings">
      <div className="module-empty settings-intro">
        <div className="module-icon"><Settings size={29} strokeWidth={1.4} /></div>
        <div className="eyebrow">Atelier preferences</div>
        <h1>Settings</h1>
        <p>Quiet details that shape your studio atmosphere.</p>
      </div>

      <section className="panel theme-panel">
        <div className="section-heading">
          <div>
            <div className="eyebrow">Appearance</div>
            <h2>Theme atmosphere</h2>
          </div>
        </div>

        <p className="theme-description">Two editions of the same Victorian atelier — warm daylight parchment or candlelit botanical evening.</p>

        <div className="theme-options">
          {options.map(({ value, label, description, icon: Icon }) => (
            <button
              key={value}
              type="button"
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

      <section className="panel theme-panel">
        <div className="section-heading">
          <div>
            <div className="eyebrow">Sound &amp; Tactility</div>
            <h2>Audio chimes &amp; haptics</h2>
          </div>
          {prefs.soundEnabled ? <Volume2 className="heading-decoration" size={20} /> : <VolumeX className="heading-decoration" size={20} />}
        </div>
        <p className="theme-description">
          Gentle synthesized chimes remain muted by default until you turn them on. Preferences persist across sessions.
        </p>

        <div className="pref-rows">
          <div className="pref-row">
            <div>
              <strong>Enable atelier sounds</strong>
              <small>Soft Web Audio cues for card reveals, saves &amp; milestones</small>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button
                type="button"
                className="yarn-button yarn-button-secondary"
                onClick={() => {
                  unlockAtelierAudio();
                  playAtelierSound("lucky", true);
                }}
              >
                Preview chime
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.soundEnabled}
                className={`pref-switch ${prefs.soundEnabled ? "on" : ""}`}
                onClick={() => {
                  const next = !prefs.soundEnabled;
                  if (next) {
                    unlockAtelierAudio();
                    playAtelierSound("select", true);
                  }
                  onPrefsChange({ soundEnabled: next });
                }}
              >
                <span />
              </button>
            </div>
          </div>

          <div className="pref-row">
            <div>
              <strong>Master volume</strong>
              <small>{Math.round(prefs.soundVolume * 100)}%</small>
            </div>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={prefs.soundVolume}
              onChange={(e) => onPrefsChange({ soundVolume: Number(e.target.value) })}
              className="pref-range"
              aria-label="Master sound volume"
            />
          </div>

          <div className="pref-cat-grid">
            {(
              [
                ["cards", "Card shuffle & flips"],
                ["celebrations", "Gold/Purple & order wins"],
                ["saves", "Save confirmations"],
                ["ui", "Navigation & button clicks"],
              ] as const
            ).map(([key, label]) => (
              <label className="pref-cat-toggle" key={key}>
                <input
                  type="checkbox"
                  checked={prefs.soundCategories[key]}
                  disabled={!prefs.soundEnabled}
                  onChange={(e) =>
                    onPrefsChange({
                      soundCategories: {
                        ...prefs.soundCategories,
                        [key]: e.target.checked,
                      },
                    })
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div className="pref-row">
            <div>
              <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Vibrate size={15} /> Android haptic feedback
              </strong>
              <small>
                {supportsVibrate
                  ? "Subtle vibration pulses on card reveals and completions"
                  : "Not supported on this device browser (gracefully inactive)"}
              </small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.hapticsEnabled}
              className={`pref-switch ${prefs.hapticsEnabled ? "on" : ""}`}
              onClick={() => {
                const next = !prefs.hapticsEnabled;
                onPrefsChange({ hapticsEnabled: next });
                if (next) triggerHaptic("select");
              }}
            >
              <span />
            </button>
          </div>
        </div>
      </section>

      <section className="panel theme-panel">
        <div className="section-heading">
          <div>
            <div className="eyebrow">Motion &amp; Comfort</div>
            <h2>Animation intensity</h2>
          </div>
          <Sparkle className="heading-decoration" size={20} />
        </div>
        <p className="theme-description">
          Respects your device&apos;s reduced-motion setting automatically. Every feature works identically with animations turned off.
        </p>
        <div className="theme-options">
          {motionOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`theme-option ${prefs.motionIntensity === opt.value ? "selected" : ""}`}
              onClick={() => onPrefsChange({ motionIntensity: opt.value })}
              aria-pressed={prefs.motionIntensity === opt.value}
            >
              <span className="theme-option-copy">
                <strong>{opt.label}</strong>
                <small>{opt.desc}</small>
              </span>
              <span className="theme-option-check">{prefs.motionIntensity === opt.value ? "✓" : ""}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="panel theme-panel">
        <div className="section-heading">
          <div>
            <div className="eyebrow">ANDROID, TABLET &amp; DESKTOP</div>
            <h2>Install as App (PWA)</h2>
          </div>
          <Download className="heading-decoration" size={20} />
        </div>
        <p className="theme-description">
          Install Loopi Studio to your phone, tablet, or computer home screen for full-screen access and offline use. Your data stays locally on this device.
        </p>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <PWAInstallButton />
        </div>
      </section>

      <CloudAccountPanel />

      <BackupSettings />
    </div>
  );
}

function App() {
  const [activePage, setActivePage] = useState<string>(() => hashToPage());
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<AtelierPreferences>(() => getCachedPreferences());
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  const [theme, setTheme] = useState<ThemePreference>(() => {
    const savedTheme = localStorage.getItem("loopi-studio-theme");
    if (savedTheme === "light" || savedTheme === "dark" || savedTheme === "system") {
      return savedTheme;
    }
    return "light";
  });

  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");

  // Load persisted preferences from Dexie & stay subscribed
  useEffect(() => {
    const unsub = subscribePreferences((next) => setPrefs(next));
    void loadAtelierPreferences().then((loaded) => setPrefs(loaded));
    return unsub;
  }, []);

  // Hash-based History routing for browser Back/Forward & Android hardware Back
  useEffect(() => {
    const syncFromHash = () => setActivePage(hashToPage());
    window.addEventListener("hashchange", syncFromHash);
    if (!window.location.hash) {
      window.history.replaceState(null, "", pageToHash(activePage));
    }
    return () => window.removeEventListener("hashchange", syncFromHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Global Ctrl/Cmd + K search shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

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

  // Apply motion intensity dataset attribute for CSS rules
  useEffect(() => {
    document.documentElement.setAttribute("data-motion", prefs.motionIntensity);
  }, [prefs.motionIntensity]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void syncSmartNotifications().then((list) => {
        const nowIso = new Date().toISOString();
        setUnreadCount(
          list.filter(
            (n) => !n.isRead && !n.isDismissed && !n.isArchived && (!n.snoozedUntil || n.snoozedUntil <= nowIso),
          ).length,
        );
      });
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  const navigate = (page: string) => {
    if (page === activePage) return;
    playAtelierSound("page");
    setActivePage(page);
    const targetHash = pageToHash(page);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  const updatePrefs = (patch: Partial<AtelierPreferences>) => {
    void saveAtelierPreferences(patch);
  };

  return (
    <MotionConfig reducedMotion={prefs.motionIntensity === "off" ? "always" : "user"}>
      <div className={`app-shell ${prefs.sidebarCollapsed ? "shell-sidebar-collapsed" : ""}`}>
        <Sidebar
          activePage={activePage}
          onNavigate={navigate}
          isOpen={menuOpen}
          onClose={() => setMenuOpen(false)}
          collapsed={prefs.sidebarCollapsed}
          onToggleCollapse={() => updatePrefs({ sidebarCollapsed: !prefs.sidebarCollapsed })}
        />

        <main className="main-area">
          {!isOnline && (
            <div className="offline-banner no-print" role="status" aria-live="polite">
              <WifiOff size={14} />
              <span>Offline mode — Loopi Studio is running from your local cache & IndexedDB.</span>
            </div>
          )}

          <header className="topbar no-print">
            <div className="topbar-left">
              <button
                type="button"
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
                type="button"
                className="topbar-search-btn"
                onClick={() => setSearchOpen(true)}
                aria-label="Search studio (Ctrl+K)"
                title="Search studio (Ctrl+K)"
              >
                <Search size={15} />
                <span className="topbar-search-label">Search…</span>
                <kbd className="topbar-kbd">⌘K</kbd>
              </button>

              <PWAInstallButton compact />

              <button
                type="button"
                className="theme-toggle notif-bell-btn"
                onClick={() => {
                  playAtelierSound("drawer");
                  setNotifOpen(true);
                }}
                aria-label="Open notifications"
                title="Smart reminders & notifications"
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>
                )}
              </button>

              <button
                type="button"
                className="theme-toggle"
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
                title={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
              >
                {resolvedTheme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
              </button>

              <div className="local-indicator">Local atelier</div>
              <div className="topbar-divider" />
              <img
                src={LOOPI_LOGO_URL}
                alt="Loopi profile"
                className="profile-avatar-img"
                width={36}
                height={36}
              />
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
                <Suspense fallback={<ModuleLoadingFallback />}>
                  {activePage === "Overview" ? (
                    <OverviewDashboard
                      onNavigate={navigate}
                      onOpenNotifications={() => setNotifOpen(true)}
                      onUnreadChange={setUnreadCount}
                    />
                  ) : activePage === "Settings" ? (
                    <ThemeSettings
                      theme={theme}
                      onThemeChange={setTheme}
                      prefs={prefs}
                      onPrefsChange={updatePrefs}
                    />
                  ) : activePage === "Yarn inventory" ? (
                    <YarnInventory />
                  ) : activePage === "Product catalog" ? (
                    <ProductCatalog />
                  ) : activePage === "Finished stock" ? (
                    <FinishedStock />
                  ) : activePage === "Mystery scoops" ? (
                    <MysteryScoops />
                  ) : activePage === "Card library" ? (
                    <CardLibrary />
                  ) : activePage === "All orders" ? (
                    <UnifiedOrdersOverview onNavigate={navigate} />
                  ) : activePage === "Custom orders" ? (
                    <CustomOrdersManager />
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
                  ) : activePage === "Suppliers" ? (
                    <SuppliersManager />
                  ) : activePage === "Import & migration" ? (
                    <ImportMigration />
                  ) : activePage === "Finances" ? (
                    <FinancesIdeas initialTab="ledger" />
                  ) : activePage === "Idea garden" ? (
                    <FinancesIdeas initialTab="ideas" />
                  ) : (
                    <OverviewDashboard
                      onNavigate={navigate}
                      onOpenNotifications={() => setNotifOpen(true)}
                      onUnreadChange={setUnreadCount}
                    />
                  )}
                </Suspense>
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

        <CommandPalette
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          onNavigate={navigate}
        />
      </div>
    </MotionConfig>
  );
}

export default App;