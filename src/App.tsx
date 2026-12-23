
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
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
  ArrowUpRight,
  ChevronRight,
  Sparkles,
  Rabbit,
  Menu,
  X,
  Clock3,
  Heart,
  Boxes,
  Sun,
  Moon,
  Monitor,

} from "lucide-react";
import "./App.css";
import { db } from "./db/database";
import BackupSettings from "./components/BackupSettings";

type NavItem = {
  label: string;
  icon: LucideIcon;
  description: string;
};

const mainNavigation: NavItem[] = [
  { label: "Overview", icon: LayoutDashboard, description: "Your business at a glance" },
  { label: "Projects", icon: FolderKanban, description: "Everything you're making" },
  { label: "Yarn inventory", icon: Package, description: "Your yarn collection" },
  { label: "Product catalog", icon: Boxes, description: "What Loopi can create" },
  { label: "Finished stock", icon: ShoppingBag, description: "Ready-made products" },
  { label: "Orders & customers", icon: Users, description: "Orders and relationships" },
  { label: "Pattern library", icon: BookOpen, description: "Your crochet bookshelf" },
];

const workspaceNavigation: NavItem[] = [
  { label: "Planner", icon: CalendarDays, description: "Plans, tasks and deadlines" },
  { label: "Finances", icon: Wallet, description: "Money in and money out" },
  { label: "Suppliers", icon: Truck, description: "Your supply connections" },
  { label: "Idea garden", icon: Lightbulb, description: "Ideas waiting to bloom" },
  { label: "Brand atelier", icon: Palette, description: "The world of Loopi" },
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
          <div className="sidebar-version">LOOPI STUDIO · LOCAL WORKSPACE</div>
        </div>
      </aside>
    </>
  );
}

function Dashboard({
  onNavigate,
}: {
  onNavigate: (page: string) => void;
}) {
  const quickActions = [
    { label: "Start a project", icon: FolderKanban, target: "Projects" },
    { label: "Add yarn", icon: Package, target: "Yarn inventory" },
    { label: "Explore patterns", icon: BookOpen, target: "Pattern library" },
    { label: "Capture an idea", icon: Lightbulb, target: "Idea garden" },
  ];

  return (
    <div className="dashboard-content">
      <section className="welcome-section">
        <div className="welcome-copy">
          <div className="eyebrow"><Sparkles size={14} /> YOUR LITTLE CREATIVE HEADQUARTERS</div>
          <h1>A lovely day to<br /><span>make something.</span></h1>
          <p>Your ideas, materials and little business moments — all in one place.</p>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-sparkle sparkle-one">✳</div>
          <div className="art-sparkle sparkle-two">✧</div>
          <div className="art-circle">
            <Rabbit size={83} strokeWidth={1.1} />
          </div>
          <div className="art-caption">a little loop of creativity</div>
        </div>
      </section>

      <section className="stats-grid" aria-label="Business overview">
        <article className="stat-card">
          <div className="stat-top"><span>Active orders</span><ShoppingBag size={17} /></div>
          <div className="stat-value">—</div>
          <div className="stat-foot">Waiting for your order data</div>
        </article>
        <article className="stat-card">
          <div className="stat-top"><span>Ongoing projects</span><FolderKanban size={17} /></div>
          <div className="stat-value">—</div>
          <div className="stat-foot">Your current crochet projects</div>
        </article>
        <article className="stat-card">
          <div className="stat-top"><span>Finished stock</span><Package size={17} /></div>
          <div className="stat-value">—</div>
          <div className="stat-foot">Ready-to-go creations</div>
        </article>
        <article className="stat-card">
          <div className="stat-top"><span>Monthly revenue</span><Wallet size={17} /></div>
          <div className="stat-value">— <small>TND</small></div>
          <div className="stat-foot">Calculated from recorded sales</div>
        </article>
      </section>

      <div className="dashboard-columns">
        <section className="panel quick-panel">
          <div className="section-heading">
            <div>
              <div className="eyebrow">A LITTLE HEAD START</div>
              <h2>Quick actions</h2>
            </div>
            <Sparkles className="heading-decoration" size={20} />
          </div>
          <div className="quick-action-grid">
            {quickActions.map(({ label, icon: Icon, target }) => (
              <button className="quick-action" key={label} onClick={() => onNavigate(target)}>
                <span className="quick-icon"><Icon size={19} strokeWidth={1.8} /></span>
                <span>{label}</span>
                <ArrowUpRight className="quick-arrow" size={16} />
              </button>
            ))}
          </div>
        </section>

        <section className="panel activity-panel">
          <div className="section-heading">
            <div>
              <div className="eyebrow">YOUR STUDIO JOURNAL</div>
              <h2>Recent activity</h2>
            </div>
            <Clock3 className="heading-decoration" size={19} />
          </div>
          <div className="empty-activity">
            <div className="empty-icon"><Heart size={21} /></div>
            <p>Your story starts here.</p>
            <span>Once you add projects, orders or materials, your recent activity will appear here.</span>
          </div>
        </section>
      </div>

      <section className="bottom-banner">
        <div className="banner-icon"><Rabbit size={25} /></div>
        <div className="banner-copy">
          <strong>Every little loop adds up.</strong>
          <span>Your studio is ready when you are. No rush, just creativity.</span>
        </div>
        <button onClick={() => onNavigate("Idea garden")} className="banner-link">
          Visit the idea garden <ChevronRight size={16} />
        </button>
      </section>
    </div>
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
        <span>This space is ready for us to build. We'll connect it to your real business data as we develop each module.</span>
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
    {
      value: "light",
      label: "Light",
      description: "Soft lilac, cream and white",
      icon: Sun,
    },
    {
      value: "dark",
      label: "Dark",
      description: "Deep plum and muted lavender",
      icon: Moon,
    },
    {
      value: "system",
      label: "System",
      description: "Follow your device appearance",
      icon: Monitor,
    },
  ];

  return (
    <div className="theme-settings">
      <div className="module-empty settings-intro">
        <div className="module-icon">
          <Settings size={31} strokeWidth={1.5} />
        </div>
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

        <p className="theme-description">
          Choose the look and atmosphere of Loopi Studio.
        </p>

        <div className="theme-options">
          {options.map(({ value, label, description, icon: Icon }) => (
            <button
              key={value}
              className={`theme-option ${theme === value ? "selected" : ""}`}
              onClick={() => onThemeChange(value)}
              aria-pressed={theme === value}
            >
              <span className="theme-option-icon">
                <Icon size={21} />
              </span>
              <span className="theme-option-copy">
                <strong>{label}</strong>
                <small>{description}</small>
              </span>
              <span className="theme-option-check">
                {theme === value ? "✓" : ""}
              </span>
            </button>
          ))}
        </div>
      </section>

      <BackupSettings />
    </div>
  );
}

let databaseCheckStarted = false;

function App() {
    const [activePage, setActivePage] = useState("Overview");
  const [menuOpen, setMenuOpen] = useState(false);

  const [theme, setTheme] = useState<ThemePreference>(() => {
    const savedTheme = localStorage.getItem("loopi-studio-theme");

    if (
      savedTheme === "light" ||
      savedTheme === "dark" ||
      savedTheme === "system"
    ) {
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
        theme === "system"
          ? mediaQuery.matches ? "dark" : "light"
          : theme;

      setResolvedTheme(nextTheme);
      document.documentElement.setAttribute("data-theme", nextTheme);
    };

    applyTheme();

    if (theme === "system") {
      mediaQuery.addEventListener("change", applyTheme);

      return () => {
        mediaQuery.removeEventListener("change", applyTheme);
      };
    }
  }, [theme]);

  useEffect(() => {
    if (databaseCheckStarted) return;
    databaseCheckStarted = true;

    async function checkDatabase() {
      try {
        await db.open();

        const expectedTables = [
          "customers",
          "yarnLots",
          "projects",
          "products",
          "orders",
          "orderItems",
          "patterns",
          "tasks",
          "transactions",
          "activityLogs",
          "settings",
        ];

        const actualTables = db.tables.map((table) => table.name);
        const missingTables = expectedTables.filter(
          (table) => !actualTables.includes(table)
        );

        if (missingTables.length > 0) {
          throw new Error(`Missing tables: ${missingTables.join(", ")}`);
        }

        await db.settings.put({
          key: "__loopi_database_test__",
          value: "working",
        });

        const testRecord = await db.settings.get(
          "__loopi_database_test__"
        );

        await db.settings.delete("__loopi_database_test__");

        if (testRecord?.value !== "working") {
          throw new Error("Database read/write test failed.");
        }

        console.info("Loopi Studio database: SUCCESS", actualTables);
      } catch (error) {
        console.error("Loopi Studio database: FAILED", error);
      }
    }

    void checkDatabase();
  }, []);

  const navigate = (page: string) => setActivePage(page);

  return (
    <div className="app-shell">
      <Sidebar
        activePage={activePage}
        onNavigate={navigate}
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
      />

      <main className="main-area">
        <header className="topbar">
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
              className="theme-toggle"
              onClick={() =>
                setTheme(resolvedTheme === "dark" ? "light" : "dark")
              }
              aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
              title={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
            >
              {resolvedTheme === "dark"
                ? <Sun size={19} />
                : <Moon size={19} />}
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
                <Dashboard onNavigate={navigate} />
              ) : activePage === "Settings" ? (
                <ThemeSettings
                  theme={theme}
                  onThemeChange={setTheme}
                />
              ) : (
                <EmptyModule page={activePage} />
              )}
            </motion.div>
          </AnimatePresence>

          <footer className="page-footer">
            <span>LOOPI STUDIO</span>
            <span>Made with care, one stitch at a time.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;