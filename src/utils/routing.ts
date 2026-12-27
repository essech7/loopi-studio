export const ROUTE_MAP: Record<string, string> = {
  Overview: "overview",
  "Mystery scoops": "mystery-scoops",
  "Card library": "card-library",
  "All orders": "all-orders",
  "Custom orders": "custom-orders",
  "Orders & customers": "orders",
  Projects: "projects",
  "Yarn inventory": "yarn-inventory",
  "Product catalog": "product-catalog",
  "Finished stock": "finished-stock",
  "Pattern library": "pattern-library",
  "Brand atelier": "brand-atelier",
  Calendar: "calendar",
  Planner: "planner",
  Notebook: "notebook",
  Finances: "finances",
  "Idea garden": "idea-garden",
  Wishlist: "wishlist",
  Suppliers: "suppliers",
  "Import & migration": "import-migration",
  Settings: "settings",
};

const SLUG_TO_PAGE: Record<string, string> = Object.fromEntries(
  Object.entries(ROUTE_MAP).map(([page, slug]) => [slug, page])
);

export function pageToHash(page: string): string {
  const slug = ROUTE_MAP[page] ?? "overview";
  return `#/${slug}`;
}

export function hashToPage(hash?: string): string {
  const raw = (hash ?? (typeof window !== "undefined" ? window.location.hash : "")).trim();
  if (!raw || raw === "#" || raw === "#/") return "Overview";
  const cleaned = raw.replace(/^#\/?/, "").split("?")[0].toLowerCase();
  return SLUG_TO_PAGE[cleaned] ?? "Overview";
}
