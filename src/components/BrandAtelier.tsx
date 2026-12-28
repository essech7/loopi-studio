import { useEffect, useState } from "react";
import {
  Palette,
  Plus,
  Copy,
  Trash2,
  Printer,
  Download,
  Save,
  Star,
  Sparkles,
  RotateCw,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Check,
  Gift,
  Heart,
  Layers,
  X,
  GripVertical,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  ImageDown,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  db,
  createId,
  createTimestamps,
  type BrandDesign,
  type BrandDesignElement,
  type BrandMaterialType,
} from "../db/database";
import { logActivity } from "../utils/format";
import { playAtelierSound } from "../utils/lolaAssets";
import { ATELIER_SPRING } from "../utils/motionTokens";
import LolaMascot from "./LolaMascot";
import ConfirmModal from "./ConfirmModal";

type AtelierSection = "thank-you" | "loyalty" | "other";

const OTHER_MATERIAL_TYPES: { value: BrandMaterialType; label: string }[] = [
  { value: "packaging-insert", label: "Packaging insert" },
  { value: "product-info", label: "Product info card" },
  { value: "care-card", label: "Care card" },
  { value: "business-card", label: "Business card" },
  { value: "sticker-label", label: "Sticker / label" },
  { value: "scoop-info", label: "Mystery scoop info card" },
  { value: "promo-material", label: "Promotional material" },
];

const MATERIAL_LABELS: Record<BrandMaterialType, string> = {
  "thank-you": "Thank-you card",
  loyalty: "Loyalty card",
  "packaging-insert": "Packaging insert",
  "product-info": "Product info card",
  "care-card": "Care card",
  "business-card": "Business card",
  "sticker-label": "Sticker / label",
  "scoop-info": "Mystery scoop info card",
  "promo-material": "Promotional material",
};

type TemplatePreset = {
  id: string;
  name: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  headingFont: BrandDesign["headingFont"];
  bodyFont: BrandDesign["bodyFont"];
};

const TEMPLATES: TemplatePreset[] = [
  {
    id: "parchment-botanical",
    name: "Parchment Botanical",
    primaryColor: "#44364D",
    accentColor: "#B39A6B",
    backgroundColor: "#F3EBDD",
    textColor: "#2F2633",
    headingFont: "Cormorant Garamond",
    bodyFont: "DM Sans",
  },
  {
    id: "lavender-cloud",
    name: "Lavender Cloud",
    primaryColor: "#49345e",
    accentColor: "#B99BCB",
    backgroundColor: "#f7f2fb",
    textColor: "#382447",
    headingFont: "Pacifico",
    bodyFont: "DM Sans",
  },
  {
    id: "warm-cream",
    name: "Warm Cream Blossom",
    primaryColor: "#5c3f59",
    accentColor: "#B98C91",
    backgroundColor: "#fcf8f2",
    textColor: "#40313d",
    headingFont: "Cormorant Garamond",
    bodyFont: "DM Sans",
  },
  {
    id: "plum-signature",
    name: "Conservatory Plum",
    primaryColor: "#F3EBDD",
    accentColor: "#B39A6B",
    backgroundColor: "#3E2F47",
    textColor: "#F6EFE2",
    headingFont: "Cormorant Garamond",
    bodyFont: "DM Sans",
  },
  {
    id: "minimal-stitch",
    name: "Minimal Stitch",
    primaryColor: "#3b2c49",
    accentColor: "#76518D",
    backgroundColor: "#ffffff",
    textColor: "#342b3b",
    headingFont: "DM Sans",
    bodyFont: "DM Sans",
  },
];

function defaultElements(materialType: BrandMaterialType): BrandDesignElement[] {
  const base: BrandDesignElement[] = [
    { id: "lola", type: "lola", label: "Lola bunny mascot", visible: true },
    { id: "sparkles", type: "sparkles", label: "Decorative sparkles", visible: true },
    { id: "heading", type: "heading", label: "Main heading", visible: true },
    { id: "subheading", type: "subheading", label: "Subheading / slogan", visible: true },
    { id: "divider", type: "divider", label: "Soft divider line", visible: true },
    { id: "body", type: "body", label: "Main message", visible: true },
  ];
  if (materialType === "loyalty") {
    base.push({ id: "stamps", type: "stamps", label: "Loyalty stamp grid", visible: true });
  }
  base.push({ id: "badge", type: "badge", label: "Loopi studio badge", visible: materialType !== "thank-you" });
  base.push({ id: "handle", type: "handle", label: "Social handle", visible: true });
  return base;
}

function createDefaultDesign(materialType: BrandMaterialType): BrandDesign {
  const now = createTimestamps();
  const base = TEMPLATES[0];

  const presets: Record<BrandMaterialType, Partial<BrandDesign>> = {
    "thank-you": {
      name: "Soft Lavender Thank-You",
      frontHeading: "Thank you!",
      frontSubheading: "Not just crochet, it's Loopi!",
      frontBody: "Every stitch in your order was made slowly by hand with lots of love. Thank you for supporting my little crochet studio!",
      backHeading: "Share your unboxing",
      backBody: "Tag us so Lola and I can admire your new handmade pieces. Leave a sweet note if you loved your order!",
      backFooter: "Care tip: gently spot clean and keep away from harsh tugging.",
    },
    loyalty: {
      name: "Bunny Stamp Loyalty Card",
      frontHeading: "Loopi Rewards",
      frontSubheading: "Collect stitches & earn a gift",
      frontBody: "Thank you for coming back to Loopi! Collect a stamp with every order.",
      backHeading: "Your Loyalty Stamps",
      backBody: "Show or mention this card when placing your next order on Instagram.",
      backFooter: "One stamp per qualifying order. Valid on custom orders & mystery scoops.",
      loyaltyStampsTotal: 10,
      loyaltyRewardText: "Free mini crochet charm or bonus scoop card!",
      loyaltyRuleText: "1 stamp per order · Reward unlocks on stamp #10",
    },
    "packaging-insert": {
      name: "Cozy Packaging Insert",
      frontHeading: "Made just for you",
      frontSubheading: "Not just crochet, it's Loopi!",
      frontBody: "Thank you for bringing a little loop of cozy handmade joy into your day. Unwrap slowly — there's love in every stitch.",
      backHeading: "Inside your parcel",
      backBody: "Each piece is handmade in small batches. Tiny variations make your Loopi creation completely one of a kind.",
      backFooter: "Follow drops & scoops at @by.loopi",
    },
    "product-info": {
      name: "Product Details Card",
      frontHeading: "Handmade Info",
      frontSubheading: "Small-batch crochet",
      frontBody: "Yarn: Soft cotton / milk cotton blend\nMade by hand in Tunisia\nItem name: _____________________",
      backHeading: "Notes from the studio",
      backBody: "Crafted carefully for everyday coziness and gifting. Always check safety for small parts around little ones.",
      backFooter: "Questions? Message @by.loopi anytime!",
    },
    "care-card": {
      name: "Crochet Care Guide",
      frontHeading: "Care for your Loopi",
      frontSubheading: "Keep it soft & happy",
      frontBody: "• Spot clean gently with cool water\n• Mild soap only — no bleach\n• Press lightly in a towel & air dry flat\n• Avoid direct high heat or machine wash",
      backHeading: "Made to last",
      backBody: "If a tiny fiber ever fuzzes up, gently smooth it with your fingertips or trim carefully with small scissors.",
      backFooter: "Thank you for caring for handmade art!",
    },
    "business-card": {
      name: "Loopi Business Card",
      frontHeading: "Loopi.",
      frontSubheading: "Not just crochet, it's Loopi!",
      frontBody: "Handmade crochet gifts, plushies & mystery scoops.",
      backHeading: "Let's stay connected",
      backBody: "Instagram: @by.loopi\nCustom orders & mystery scoop drops weekly!",
      backFooter: "Made slowly, with love.",
    },
    "sticker-label": {
      name: "Round Parcel Sticker",
      frontHeading: "handmade with love",
      frontSubheading: "loopi.",
      frontBody: "Thank you for supporting small!",
      backHeading: "Sticker Print Note",
      backBody: "Use this layout for 5cm circular or rounded-square parcel seals.",
      backFooter: "@by.loopi",
    },
    "scoop-info": {
      name: "Mystery Scoop Guide",
      frontHeading: "Mystery Scoop!",
      frontSubheading: "Card flipping magic",
      frontBody: "Standard card: 1 ready-made item\nPurple Lucky card: +1 FREE bonus item!\nGold card: Upgraded special treasure!",
      backHeading: "Ready for another scoop?",
      backBody: "Tell us your favorite color theme and skip list before your next live or recorded flip.",
      backFooter: "Book your scoop at @by.loopi",
    },
    "promo-material": {
      name: "Mini Promo Card",
      frontHeading: "10% Off Next Scoop!",
      frontSubheading: "Special thank-you treat",
      frontBody: "Use this little note on your next mystery scoop or custom order. Valid for 60 days!",
      backHeading: "Share with a friend",
      backBody: "Tag @by.loopi in your story for an extra surprise sparkle on your next order.",
      backFooter: "Code: LOOPI10",
    },
  };

  return {
    id: createId(),
    materialType,
    templateId: base.id,
    primaryColor: base.primaryColor,
    accentColor: base.accentColor,
    backgroundColor: base.backgroundColor,
    textColor: base.textColor,
    headingFont: base.headingFont,
    bodyFont: base.bodyFont,
    showLola: true,
    showSocialHandle: true,
    socialHandle: "@by.loopi",
    slogan: "Not just crochet, it's Loopi!",
    name: presets[materialType].name ?? MATERIAL_LABELS[materialType],
    frontHeading: presets[materialType].frontHeading ?? "Loopi.",
    frontSubheading: presets[materialType].frontSubheading ?? "Handmade with love",
    frontBody: presets[materialType].frontBody ?? "",
    backHeading: presets[materialType].backHeading ?? "Thank you",
    backBody: presets[materialType].backBody ?? "",
    backFooter: presets[materialType].backFooter ?? "@by.loopi",
    loyaltyStampsTotal: presets[materialType].loyaltyStampsTotal ?? 10,
    loyaltyRewardText: presets[materialType].loyaltyRewardText ?? "Free mini crochet gift!",
    loyaltyRuleText: presets[materialType].loyaltyRuleText ?? "1 stamp per qualifying order",
    elementsOrder: defaultElements(materialType),
    isFavorite: false,
    ...now,
  };
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function buildSvgExport(design: BrandDesign, side: "front" | "back"): string {
  const width = 600;
  const height = 380;
  const isFront = side === "front";
  const heading = escapeXml(isFront ? design.frontHeading : design.backHeading);
  const sub = escapeXml(isFront ? design.frontSubheading : design.slogan);
  const bodyLines = (isFront ? design.frontBody : design.backBody)
    .split("\n")
    .slice(0, 6)
    .map(
      (line, idx) =>
        `<tspan x="300" dy="${idx === 0 ? 0 : 22}">${escapeXml(line.slice(0, 72))}</tspan>`
    )
    .join("");
  const footer = escapeXml(isFront ? (design.showSocialHandle ? design.socialHandle : "") : design.backFooter);

  const lolaSvg =
    isFront && design.showLola
      ? `<g transform="translate(268 30) scale(0.54)">
          <ellipse cx="44" cy="30" rx="11" ry="24" transform="rotate(-10 44 30)" fill="#fff" stroke="${escapeXml(design.primaryColor)}" stroke-width="4"/>
          <ellipse cx="76" cy="30" rx="11" ry="24" transform="rotate(10 76 30)" fill="#fff" stroke="${escapeXml(design.primaryColor)}" stroke-width="4"/>
          <circle cx="60" cy="70" r="30" fill="#fff" stroke="${escapeXml(design.primaryColor)}" stroke-width="4"/>
          <circle cx="48" cy="67" r="3.8" fill="${escapeXml(design.primaryColor)}"/>
          <circle cx="72" cy="67" r="3.8" fill="${escapeXml(design.primaryColor)}"/>
          <path d="M54 78 Q60 83 66 78" stroke="${escapeXml(design.primaryColor)}" stroke-width="2.5" stroke-linecap="round" fill="none"/>
        </g>`
      : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect x="8" y="8" width="${width - 16}" height="${height - 16}" rx="22" fill="${escapeXml(design.backgroundColor)}" stroke="${escapeXml(design.accentColor)}" stroke-width="4"/>
  <rect x="20" y="20" width="${width - 40}" height="${height - 40}" rx="16" fill="none" stroke="${escapeXml(design.accentColor)}" stroke-dasharray="6 6" stroke-width="1.6"/>
  ${lolaSvg}
  <text x="300" y="${isFront && design.showLola ? 132 : 95}" text-anchor="middle" font-family="${escapeXml(design.headingFont)}, cursive, serif" font-size="38" fill="${escapeXml(design.primaryColor)}">${heading}</text>
  <text x="300" y="${isFront && design.showLola ? 162 : 128}" text-anchor="middle" font-family="${escapeXml(design.bodyFont)}, sans-serif" font-size="14" letter-spacing="1.4" fill="${escapeXml(design.accentColor)}">${sub}</text>
  <line x1="170" y1="${isFront && design.showLola ? 182 : 148}" x2="430" y2="${isFront && design.showLola ? 182 : 148}" stroke="${escapeXml(design.accentColor)}" stroke-width="1.5"/>
  <text x="300" y="${isFront && design.showLola ? 215 : 185}" text-anchor="middle" font-family="${escapeXml(design.bodyFont)}, sans-serif" font-size="15" fill="${escapeXml(design.textColor)}">${bodyLines}</text>
  ${footer ? `<text x="300" y="335" text-anchor="middle" font-family="${escapeXml(design.bodyFont)}, sans-serif" font-size="13" font-weight="700" fill="${escapeXml(design.primaryColor)}">${footer}</text>` : ""}
</svg>`;
}

export default function BrandAtelier() {
  const [section, setSection] = useState<AtelierSection>("thank-you");
  const [designs, setDesigns] = useState<BrandDesign[]>([]);
  const [activeDesign, setActiveDesign] = useState<BrandDesign | null>(null);
  const [previewSide, setPreviewSide] = useState<"front" | "back">("front");
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState("");
  const [otherType, setOtherType] = useState<BrandMaterialType>("packaging-insert");
  const [deleteTarget, setDeleteTarget] = useState<BrandDesign | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [undoStack, setUndoStack] = useState<BrandDesign[]>([]);
  const [redoStack, setRedoStack] = useState<BrandDesign[]>([]);
  const [zoom, setZoom] = useState<number>(1);

  async function refresh() {
    try {
      const items = await db.brandDesigns.orderBy("updatedAt").reverse().toArray();
      if (items.length === 0) {
        const starterThankYou = createDefaultDesign("thank-you");
        const starterLoyalty = createDefaultDesign("loyalty");
        const starterScoop = createDefaultDesign("scoop-info");
        await db.brandDesigns.bulkAdd([starterThankYou, starterLoyalty, starterScoop]);
        const seeded = [starterThankYou, starterLoyalty, starterScoop];
        setDesigns(seeded);
        setActiveDesign(starterThankYou);
      } else {
        setDesigns(items);
        if (!activeDesign) {
          setActiveDesign(items[0]);
        }
      }
    } catch (err) {
      console.error(err);
      setError("Could not load Brand Atelier designs.");
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function sectionDesigns(): BrandDesign[] {
    if (section === "thank-you") return designs.filter((d) => d.materialType === "thank-you");
    if (section === "loyalty") return designs.filter((d) => d.materialType === "loyalty");
    return designs.filter(
      (d) => d.materialType !== "thank-you" && d.materialType !== "loyalty"
    );
  }

  function pushHistory(prev: BrandDesign) {
    setUndoStack((s) => [...s.slice(-19), prev]);
    setRedoStack([]);
  }

  function handleUndo() {
    if (!activeDesign || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, activeDesign]);
    setActiveDesign(prev);
    playAtelierSound("button");
  }

  function handleRedo() {
    if (!activeDesign || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, activeDesign]);
    setActiveDesign(next);
    playAtelierSound("button");
  }

  function updateField<K extends keyof BrandDesign>(key: K, value: BrandDesign[K]) {
    if (!activeDesign) return;
    pushHistory(activeDesign);
    setActiveDesign({ ...activeDesign, [key]: value });
  }

  function applyTemplate(tpl: TemplatePreset) {
    if (!activeDesign) return;
    pushHistory(activeDesign);
    setActiveDesign({
      ...activeDesign,
      templateId: tpl.id,
      primaryColor: tpl.primaryColor,
      accentColor: tpl.accentColor,
      backgroundColor: tpl.backgroundColor,
      textColor: tpl.textColor,
      headingFont: tpl.headingFont,
      bodyFont: tpl.bodyFont,
    });
    playAtelierSound("select");
  }

  async function saveCurrentDesign() {
    if (!activeDesign) return;
    setError("");
    const updated: BrandDesign = {
      ...activeDesign,
      name: activeDesign.name.trim() || MATERIAL_LABELS[activeDesign.materialType],
      updatedAt: new Date().toISOString(),
    };
    try {
      await db.brandDesigns.put(updated);
      setActiveDesign(updated);
      await logActivity("update", "brandDesign", `Saved brand design "${updated.name}"`, updated.id);
      await refresh();
      setStatusMessage("Design saved locally.");
      window.setTimeout(() => setStatusMessage(""), 2500);
    } catch (err) {
      console.error(err);
      setError("Could not save design.");
    }
  }

  async function createNewDesign(type: BrandMaterialType) {
    const fresh = createDefaultDesign(type);
    await db.brandDesigns.add(fresh);
    await logActivity("create", "brandDesign", `Created "${fresh.name}"`, fresh.id);
    setActiveDesign(fresh);
    setPreviewSide("front");
    await refresh();
    setStatusMessage("New design created.");
    window.setTimeout(() => setStatusMessage(""), 2200);
  }

  async function duplicateDesign(source: BrandDesign) {
    const now = createTimestamps();
    const copy: BrandDesign = {
      ...source,
      id: createId(),
      name: `${source.name} (Copy)`,
      elementsOrder: source.elementsOrder.map((el) => ({ ...el })),
      ...now,
    };
    await db.brandDesigns.add(copy);
    await logActivity("duplicate", "brandDesign", `Duplicated "${source.name}"`, copy.id);
    setActiveDesign(copy);
    await refresh();
  }

  async function toggleFavorite(source: BrandDesign) {
    const nextFav = !source.isFavorite;
    await db.brandDesigns.update(source.id, { isFavorite: nextFav, updatedAt: new Date().toISOString() });
    if (activeDesign?.id === source.id) {
      setActiveDesign({ ...activeDesign, isFavorite: nextFav });
    }
    await refresh();
  }

  async function confirmDeleteDesign() {
    if (!deleteTarget) return;
    await db.brandDesigns.delete(deleteTarget.id);
    await logActivity("delete", "brandDesign", `Deleted design "${deleteTarget.name}"`, deleteTarget.id);
    const remaining = designs.filter((d) => d.id !== deleteTarget.id);
    setDeleteTarget(null);
    setDesigns(remaining);
    if (activeDesign?.id === deleteTarget.id) {
      setActiveDesign(remaining[0] ?? null);
    }
  }

  function exportSvg(side: "front" | "back") {
    if (!activeDesign) return;
    const svg = buildSvgExport(activeDesign, side);
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = activeDesign.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "loopi-card";
    a.href = url;
    a.download = `${slug}-${side}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    playAtelierSound("save");
  }

  function exportPng(side: "front" | "back") {
    if (!activeDesign) return;
    const svg = buildSvgExport(activeDesign, side);
    const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((blob) => {
          if (!blob) return;
          const pngUrl = URL.createObjectURL(blob);
          const a = document.createElement("a");
          const slug = activeDesign.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "loopi-card";
          a.href = pngUrl;
          a.download = `${slug}-${side}.png`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
          playAtelierSound("save");
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("Could not render PNG export. Try SVG export instead.");
    };
    img.src = url;
  }

  function exportJson() {
    if (!activeDesign) return;
    const blob = new Blob([JSON.stringify(activeDesign, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = activeDesign.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "loopi-design";
    a.href = url;
    a.download = `${slug}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function moveElement(fromIdx: number, toIdx: number) {
    if (!activeDesign) return;
    if (toIdx < 0 || toIdx >= activeDesign.elementsOrder.length) return;
    const next = [...activeDesign.elementsOrder];
    const [item] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, item);
    setActiveDesign({ ...activeDesign, elementsOrder: next });
  }

  function toggleElementVisible(idx: number) {
    if (!activeDesign) return;
    const next = activeDesign.elementsOrder.map((el, i) =>
      i === idx ? { ...el, visible: !el.visible } : el
    );
    setActiveDesign({ ...activeDesign, elementsOrder: next });
  }

  function renderCardFace(design: BrandDesign, side: "front" | "back") {
    const isSticker = design.materialType === "sticker-label";
    const cardStyle = {
      backgroundColor: design.backgroundColor,
      color: design.textColor,
      borderColor: design.accentColor,
      fontFamily: `"${design.bodyFont}", sans-serif`,
      borderRadius: isSticker ? "50%" : 22,
      aspectRatio: isSticker ? "1 / 1" : "1.58 / 1",
    };

    const headingStyle = {
      fontFamily: `"${design.headingFont}", cursive, serif`,
      color: design.primaryColor,
    };

    if (side === "back") {
      return (
        <div className="atelier-card-surface" style={cardStyle}>
          <div className="atelier-card-inner" style={{ borderColor: design.accentColor, borderRadius: isSticker ? "50%" : 15 }}>
            <div className="atelier-card-heading" style={headingStyle}>{design.backHeading}</div>
            <div className="atelier-divider" style={{ background: design.accentColor }} />
            <div className="atelier-card-body">{design.backBody}</div>
            {design.materialType === "loyalty" && (
              <div className="atelier-loyalty-wrap">
                <div className="atelier-stamps-grid">
                  {Array.from({ length: Math.min(12, Math.max(4, design.loyaltyStampsTotal ?? 10)) }).map((_, i) => (
                    <span
                      key={i}
                      className="atelier-stamp-slot"
                      style={{ borderColor: design.primaryColor, color: design.primaryColor }}
                    >
                      {i === (design.loyaltyStampsTotal ?? 10) - 1 ? <Gift size={13} /> : i + 1}
                    </span>
                  ))}
                </div>
                {design.loyaltyRewardText && (
                  <div className="atelier-reward-note" style={{ color: design.primaryColor }}>
                    Reward: {design.loyaltyRewardText}
                  </div>
                )}
                {design.loyaltyRuleText && (
                  <small className="atelier-rule-note">{design.loyaltyRuleText}</small>
                )}
              </div>
            )}
            <div className="atelier-card-footer" style={{ color: design.primaryColor }}>
              {design.backFooter}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="atelier-card-surface" style={cardStyle}>
        <div className="atelier-card-inner" style={{ borderColor: design.accentColor, borderRadius: isSticker ? "50%" : 15 }}>
          {design.elementsOrder.map((el) => {
            if (!el.visible) return null;
            if (el.type === "lola" && design.showLola) {
              return (
                <div key={el.id} className="atelier-el-lola">
                  <LolaMascot size={isSticker ? 54 : 58} color={design.primaryColor === "#f6eefb" ? "#49345e" : design.primaryColor} accent={design.accentColor} />
                </div>
              );
            }
            if (el.type === "sparkles") {
              return (
                <div key={el.id} className="atelier-sparkles" style={{ color: design.accentColor }}>
                  <span>✧</span><span>✳</span><span>✧</span>
                </div>
              );
            }
            if (el.type === "heading") {
              return (
                <div key={el.id} className="atelier-card-heading" style={headingStyle}>
                  {design.frontHeading}
                </div>
              );
            }
            if (el.type === "subheading") {
              return (
                <div key={el.id} className="atelier-card-subheading" style={{ color: design.accentColor }}>
                  {design.frontSubheading}
                </div>
              );
            }
            if (el.type === "divider") {
              return <div key={el.id} className="atelier-divider" style={{ background: design.accentColor }} />;
            }
            if (el.type === "body") {
              return (
                <div key={el.id} className="atelier-card-body">
                  {design.frontBody}
                </div>
              );
            }
            if (el.type === "stamps" && design.materialType === "loyalty") {
              return (
                <div key={el.id} className="atelier-stamps-mini">
                  {Array.from({ length: Math.min(12, Math.max(4, design.loyaltyStampsTotal ?? 10)) }).map((_, i) => (
                    <span key={i} className="atelier-stamp-dot" style={{ borderColor: design.accentColor }} />
                  ))}
                </div>
              );
            }
            if (el.type === "badge") {
              return (
                <div key={el.id} className="atelier-card-badge" style={{ borderColor: design.accentColor, color: design.primaryColor }}>
                  {MATERIAL_LABELS[design.materialType]}
                </div>
              );
            }
            if (el.type === "handle" && design.showSocialHandle) {
              return (
                <div key={el.id} className="atelier-card-handle" style={{ color: design.primaryColor }}>
                  {design.socialHandle}
                </div>
              );
            }
            return null;
          })}
        </div>
      </div>
    );
  }

  const visibleList = sectionDesigns();

  return (
    <section className="yarn-inventory atelier-root">
      <header className="yarn-heading no-print">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / BRAND ATELIER</span>
          <h1>Brand atelier</h1>
          <p>Design thank-you cards, loyalty cards, packaging inserts, stickers & scoop guides featuring Lola.</p>
        </div>

        <div className="yarn-heading-actions">
          <button
            type="button"
            className="yarn-button yarn-button-secondary"
            onClick={() => window.print()}
            disabled={!activeDesign}
          >
            <Printer size={16} /> Print sheet
          </button>
          <button
            type="button"
            className="yarn-button yarn-button-primary"
            onClick={() =>
              void createNewDesign(
                section === "thank-you"
                  ? "thank-you"
                  : section === "loyalty"
                  ? "loyalty"
                  : otherType
              )
            }
          >
            <Plus size={16} /> New design
          </button>
        </div>
      </header>

      {error && (
        <div className="yarn-error no-print" role="alert">
          {error}
          <button type="button" onClick={() => setError("")}><X size={16} /></button>
        </div>
      )}

      {statusMessage && (
        <div className="inline-success no-print">
          <Check size={16} /> {statusMessage}
        </div>
      )}

      <div className="yarn-tabs no-print">
        <button
          className={section === "thank-you" ? "active" : ""}
          onClick={() => {
            setSection("thank-you");
            const first = designs.find((d) => d.materialType === "thank-you");
            if (first) setActiveDesign(first);
          }}
          type="button"
        >
          <Heart size={16} /> Thank-you cards
        </button>
        <button
          className={section === "loyalty" ? "active" : ""}
          onClick={() => {
            setSection("loyalty");
            const first = designs.find((d) => d.materialType === "loyalty");
            if (first) setActiveDesign(first);
          }}
          type="button"
        >
          <Gift size={16} /> Loyalty cards
        </button>
        <button
          className={section === "other" ? "active" : ""}
          onClick={() => {
            setSection("other");
            const first = designs.find((d) => d.materialType !== "thank-you" && d.materialType !== "loyalty");
            if (first) setActiveDesign(first);
          }}
          type="button"
        >
          <Layers size={16} /> Other brand materials
        </button>
      </div>

      {section === "other" && (
        <div className="atelier-other-bar no-print">
          {OTHER_MATERIAL_TYPES.map((mt) => (
            <button
              key={mt.value}
              type="button"
              className={`filter-chip ${otherType === mt.value ? "active" : ""}`}
              onClick={() => setOtherType(mt.value)}
            >
              {mt.label}
            </button>
          ))}
          <button
            type="button"
            className="yarn-button yarn-button-secondary"
            onClick={() => void createNewDesign(otherType)}
          >
            <Plus size={14} /> Add {MATERIAL_LABELS[otherType]}
          </button>
        </div>
      )}

      <div className="atelier-layout no-print">
        {/* Saved designs library */}
        <aside className="atelier-library panel">
          <div className="section-heading" style={{ marginBottom: 12 }}>
            <div>
              <div className="eyebrow">SAVED LIBRARY</div>
              <h2 style={{ fontSize: 17 }}>Your designs ({visibleList.length})</h2>
            </div>
            <Palette size={18} className="heading-decoration" />
          </div>

          {visibleList.length === 0 ? (
            <div className="atelier-empty-lib">
              <p>No saved designs in this category yet.</p>
              <button
                type="button"
                className="yarn-button yarn-button-primary"
                onClick={() =>
                  void createNewDesign(
                    section === "thank-you"
                      ? "thank-you"
                      : section === "loyalty"
                      ? "loyalty"
                      : otherType
                  )
                }
              >
                <Plus size={15} /> Create first design
              </button>
            </div>
          ) : (
            <div className="atelier-saved-list">
              {visibleList.map((d) => (
                <article
                  key={d.id}
                  className={`atelier-saved-item ${activeDesign?.id === d.id ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="atelier-saved-select"
                    onClick={() => setActiveDesign(d)}
                  >
                    <span
                      className="atelier-mini-swatch"
                      style={{ background: d.backgroundColor, borderColor: d.accentColor }}
                    />
                    <span className="atelier-saved-meta">
                      <strong>{d.name}</strong>
                      <small>{MATERIAL_LABELS[d.materialType]}</small>
                    </span>
                  </button>
                  <div className="atelier-saved-actions">
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(d)}
                      title="Favorite"
                      aria-label="Favorite design"
                    >
                      <Star size={14} fill={d.isFavorite ? "currentColor" : "none"} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void duplicateDesign(d)}
                      title="Duplicate"
                      aria-label="Duplicate design"
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(d)}
                      title="Delete"
                      aria-label="Delete design"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </aside>

        {/* Preview + Editor */}
        {activeDesign ? (
          <div className="atelier-workspace">
            <section className="panel atelier-preview-panel">
              <div className="atelier-preview-bar">
                <div className="yarn-choice" style={{ width: 220 }}>
                  <button
                    type="button"
                    className={previewSide === "front" ? "active" : ""}
                    onClick={() => setPreviewSide("front")}
                  >
                    Front preview
                  </button>
                  <button
                    type="button"
                    className={previewSide === "back" ? "active" : ""}
                    onClick={() => setPreviewSide("back")}
                  >
                    Back preview
                  </button>
                </div>

                <div className="atelier-export-actions">
                  <button
                    type="button"
                    className="yarn-button yarn-button-secondary"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    aria-label="Undo last edit"
                    title="Undo"
                  >
                    <Undo2 size={14} />
                  </button>
                  <button
                    type="button"
                    className="yarn-button yarn-button-secondary"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    aria-label="Redo edit"
                    title="Redo"
                  >
                    <Redo2 size={14} />
                  </button>
                  <button
                    type="button"
                    className="yarn-button yarn-button-secondary"
                    onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.15) * 100) / 100))}
                    aria-label="Zoom out"
                    title="Zoom out"
                  >
                    <ZoomOut size={14} />
                  </button>
                  <span className="tabular-nums" style={{ fontSize: "0.78rem", color: "var(--text-soft)", minWidth: 38, textAlign: "center" }}>
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    className="yarn-button yarn-button-secondary"
                    onClick={() => setZoom((z) => Math.min(1.45, Math.round((z + 0.15) * 100) / 100))}
                    aria-label="Zoom in"
                    title="Zoom in"
                  >
                    <ZoomIn size={14} />
                  </button>
                  <button
                    type="button"
                    className="yarn-button yarn-button-secondary"
                    onClick={() => {
                      playAtelierSound("flip");
                      setPreviewSide(previewSide === "front" ? "back" : "front");
                    }}
                  >
                    <RotateCw size={15} /> Flip
                  </button>
                  <button
                    type="button"
                    className="yarn-button yarn-button-secondary"
                    onClick={() => exportPng(previewSide)}
                  >
                    <ImageDown size={15} /> PNG
                  </button>
                  <button
                    type="button"
                    className="yarn-button yarn-button-secondary"
                    onClick={() => exportSvg(previewSide)}
                  >
                    <Download size={15} /> SVG
                  </button>
                  <button
                    type="button"
                    className="yarn-button yarn-button-secondary"
                    onClick={exportJson}
                  >
                    <Download size={15} /> JSON
                  </button>
                  <button
                    type="button"
                    className="yarn-button yarn-button-primary"
                    onClick={() => void saveCurrentDesign()}
                  >
                    <Save size={15} /> Save
                  </button>
                </div>
              </div>

              <div className="atelier-stage" style={{ perspective: 1200, overflow: "hidden" }}>
                <div style={{ transform: `scale(${zoom})`, transformOrigin: "center center", transition: "transform 0.2s ease" }}>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={`${activeDesign.id}-${previewSide}`}
                      initial={{ rotateY: previewSide === "back" ? -85 : 85, opacity: 0.45 }}
                      animate={{ rotateY: 0, opacity: 1 }}
                      exit={{ rotateY: previewSide === "back" ? 85 : -85, opacity: 0.45 }}
                      transition={ATELIER_SPRING}
                      style={{ transformStyle: "preserve-3d" }}
                    >
                      {renderCardFace(activeDesign, previewSide)}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>

              <div className="atelier-template-row">
                <span className="yarn-eyebrow" style={{ marginRight: 8 }}>TEMPLATES</span>
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className={`atelier-template-chip ${activeDesign.templateId === tpl.id ? "active" : ""}`}
                    onClick={() => applyTemplate(tpl)}
                  >
                    <span
                      className="atelier-tpl-dot"
                      style={{ background: tpl.backgroundColor, borderColor: tpl.accentColor }}
                    />
                    {tpl.name}
                  </button>
                ))}
              </div>
            </section>

            <section className="panel atelier-controls-panel">
              <div className="yarn-form-grid">
                <label className="atelier-field">
                  Design name
                  <input
                    value={activeDesign.name}
                    onChange={(e) => updateField("name", e.target.value)}
                  />
                </label>
                <label className="atelier-field">
                  Material type
                  <select
                    value={activeDesign.materialType}
                    onChange={(e) =>
                      updateField("materialType", e.target.value as BrandMaterialType)
                    }
                  >
                    <option value="thank-you">Thank-you card</option>
                    <option value="loyalty">Loyalty card</option>
                    {OTHER_MATERIAL_TYPES.map((mt) => (
                      <option key={mt.value} value={mt.value}>
                        {mt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="atelier-color-grid">
                <label className="atelier-field">
                  Background
                  <input
                    type="color"
                    value={activeDesign.backgroundColor}
                    onChange={(e) => updateField("backgroundColor", e.target.value)}
                  />
                </label>
                <label className="atelier-field">
                  Primary / Heading
                  <input
                    type="color"
                    value={activeDesign.primaryColor}
                    onChange={(e) => updateField("primaryColor", e.target.value)}
                  />
                </label>
                <label className="atelier-field">
                  Accent / Border
                  <input
                    type="color"
                    value={activeDesign.accentColor}
                    onChange={(e) => updateField("accentColor", e.target.value)}
                  />
                </label>
                <label className="atelier-field">
                  Body text
                  <input
                    type="color"
                    value={activeDesign.textColor}
                    onChange={(e) => updateField("textColor", e.target.value)}
                  />
                </label>
              </div>

              <div className="yarn-form-grid">
                <label className="atelier-field">
                  Heading font
                  <select
                    value={activeDesign.headingFont}
                    onChange={(e) =>
                      updateField("headingFont", e.target.value as BrandDesign["headingFont"])
                    }
                  >
                    <option value="Cormorant Garamond">Cormorant Garamond (Victorian editorial)</option>
                    <option value="Pacifico">Pacifico (Loopi signature)</option>
                    <option value="DM Sans">DM Sans (clean modern)</option>
                  </select>
                </label>
                <label className="atelier-field">
                  Body font
                  <select
                    value={activeDesign.bodyFont}
                    onChange={(e) =>
                      updateField("bodyFont", e.target.value as BrandDesign["bodyFont"])
                    }
                  >
                    <option value="DM Sans">DM Sans (atelier body)</option>
                    <option value="Cormorant Garamond">Cormorant Garamond (editorial)</option>
                  </select>
                </label>
              </div>

              <div className="atelier-toggles">
                <label className="atelier-checkbox">
                  <input
                    type="checkbox"
                    checked={activeDesign.showLola}
                    onChange={(e) => updateField("showLola", e.target.checked)}
                  />
                  Include Lola the bunny mascot
                </label>
                <label className="atelier-checkbox">
                  <input
                    type="checkbox"
                    checked={activeDesign.showSocialHandle}
                    onChange={(e) => updateField("showSocialHandle", e.target.checked)}
                  />
                  Show social handle
                </label>
              </div>

              <div className="yarn-form-grid">
                <label className="atelier-field">
                  Front heading
                  <input
                    value={activeDesign.frontHeading}
                    onChange={(e) => updateField("frontHeading", e.target.value)}
                  />
                </label>
                <label className="atelier-field">
                  Front subheading
                  <input
                    value={activeDesign.frontSubheading}
                    onChange={(e) => updateField("frontSubheading", e.target.value)}
                  />
                </label>
              </div>

              <label className="atelier-field">
                Front message
                <textarea
                  rows={3}
                  value={activeDesign.frontBody}
                  onChange={(e) => updateField("frontBody", e.target.value)}
                />
              </label>

              <div className="yarn-form-grid">
                <label className="atelier-field">
                  Back heading
                  <input
                    value={activeDesign.backHeading}
                    onChange={(e) => updateField("backHeading", e.target.value)}
                  />
                </label>
                <label className="atelier-field">
                  Social handle
                  <input
                    value={activeDesign.socialHandle}
                    onChange={(e) => updateField("socialHandle", e.target.value)}
                  />
                </label>
              </div>

              <label className="atelier-field">
                Back message
                <textarea
                  rows={2}
                  value={activeDesign.backBody}
                  onChange={(e) => updateField("backBody", e.target.value)}
                />
              </label>

              <label className="atelier-field">
                Back footer / note
                <input
                  value={activeDesign.backFooter}
                  onChange={(e) => updateField("backFooter", e.target.value)}
                />
              </label>

              {activeDesign.materialType === "loyalty" && (
                <div className="atelier-loyalty-editor">
                  <div className="eyebrow"><Sparkles size={13} /> LOYALTY RULES</div>
                  <div className="yarn-form-grid">
                    <label className="atelier-field">
                      Number of stamps (4–12)
                      <input
                        type="number"
                        min={4}
                        max={12}
                        value={activeDesign.loyaltyStampsTotal ?? 10}
                        onChange={(e) =>
                          updateField(
                            "loyaltyStampsTotal",
                            Math.min(12, Math.max(4, Number(e.target.value) || 10))
                          )
                        }
                      />
                    </label>
                    <label className="atelier-field">
                      Reward description
                      <input
                        value={activeDesign.loyaltyRewardText ?? ""}
                        onChange={(e) => updateField("loyaltyRewardText", e.target.value)}
                      />
                    </label>
                  </div>
                  <label className="atelier-field">
                    Collection rule text
                    <input
                      value={activeDesign.loyaltyRuleText ?? ""}
                      onChange={(e) => updateField("loyaltyRuleText", e.target.value)}
                    />
                  </label>
                </div>
              )}

              <div className="atelier-elements-editor">
                <div className="eyebrow">FRONT ELEMENT ORDER (DRAG OR USE ARROWS)</div>
                <div className="atelier-elements-list">
                  {activeDesign.elementsOrder.map((el, idx) => (
                    <div
                      key={el.id}
                      className="atelier-element-row"
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIndex !== null && dragIndex !== idx) {
                          moveElement(dragIndex, idx);
                        }
                        setDragIndex(null);
                      }}
                    >
                      <GripVertical size={15} className="drag-handle-icon" />
                      <span>{el.label}</span>
                      <div className="atelier-element-actions">
                        <button
                          type="button"
                          onClick={() => moveElement(idx, idx - 1)}
                          disabled={idx === 0}
                          aria-label="Move element up"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveElement(idx, idx + 1)}
                          disabled={idx === activeDesign.elementsOrder.length - 1}
                          aria-label="Move element down"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleElementVisible(idx)}
                          aria-label={el.visible ? "Hide element" : "Show element"}
                        >
                          {el.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        ) : (
          <div className="yarn-empty">
            <Palette size={32} />
            <h3>Select or create a brand design</h3>
            <p>Start building Loopi thank-you cards, loyalty cards, and packaging inserts.</p>
          </div>
        )}
      </div>

      {/* Dedicated Print Sheet */}
      {activeDesign && (
        <div className="atelier-print-sheet print-only">
          <div className="atelier-print-pair">
            <div>
              <p className="print-label">{activeDesign.name} — Front</p>
              {renderCardFace(activeDesign, "front")}
            </div>
            <div>
              <p className="print-label">{activeDesign.name} — Back</p>
              {renderCardFace(activeDesign, "back")}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete brand design"
        message={`Are you sure you want to delete "${deleteTarget?.name ?? ""}"? This cannot be undone.`}
        confirmLabel="Delete design"
        danger
        onConfirm={() => void confirmDeleteDesign()}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
