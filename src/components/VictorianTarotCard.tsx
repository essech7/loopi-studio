import { useEffect, useId, useState } from "react";
import { db, type ScoopCard, type ScoopCardRarity } from "../db/database";
import { LOOPI_LOGO_URL, getLolaPoseUrl } from "../utils/lolaAssets";

type FrameTheme = NonNullable<ScoopCard["frameTheme"]>;

type VictorianTarotCardProps = {
  title: string;
  category?: string;
  romanNumeral?: string;
  rarity: ScoopCardRarity;
  lolaPoseId?: string;
  artworkMediaId?: string;
  frameTheme?: FrameTheme;
  bonusLabel?: string;
  className?: string;
  maxWidth?: number;
};

const ROMAN_DEFAULTS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export function VictorianTarotFace({
  title,
  category = "Crochet Treasure",
  romanNumeral,
  rarity,
  lolaPoseId,
  artworkMediaId,
  frameTheme = "dusty-rose",
  bonusLabel,
  className = "",
  maxWidth = 220,
}: VictorianTarotCardProps) {
  const [customUrl, setCustomUrl] = useState<string | null>(null);
  const gradId = useId().replace(/:/g, "");

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (!artworkMediaId) {
      const t = setTimeout(() => {
        if (active) setCustomUrl(null);
      }, 0);
      return () => {
        active = false;
        clearTimeout(t);
      };
    }
    void db.mediaAssets.get(artworkMediaId).then((asset) => {
      if (!active || !asset) return;
      objectUrl = URL.createObjectURL(asset.blob);
      setCustomUrl(objectUrl);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [artworkMediaId]);

  const effectiveTheme: FrameTheme = rarity === "gold" ? "royal-gold" : frameTheme;

  const ribbon =
    bonusLabel ??
    (rarity === "gold"
      ? "Gold"
      : rarity === "purple"
      ? "Lucky +1"
      : rarity === "wish-color"
      ? "Wish"
      : undefined);

  const numeral =
    romanNumeral ??
    ROMAN_DEFAULTS[
      Math.abs(title.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0)) % ROMAN_DEFAULTS.length
    ];

  return (
    <div
      className={`tarot-card-shell tarot-theme-${effectiveTheme} ${className}`}
      style={{ maxWidth }}
    >
      <div className="tarot-inner-frame">
        {/* Unique-ID antique brass engraving & pressed botanical rose corners */}
        <svg className="tarot-corner-svg" viewBox="0 0 200 320" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={`brass-${gradId}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#EAD7AF" />
              <stop offset="50%" stopColor="#B89762" />
              <stop offset="100%" stopColor="#85653B" />
            </linearGradient>
          </defs>
          {/* Double hairline engraving frame */}
          <rect x="6" y="6" width="188" height="308" rx="6" fill="none" stroke={`url(#brass-${gradId})`} strokeWidth="1.2" opacity="0.82" />
          <rect x="10.5" y="10.5" width="179" height="299" rx="4" fill="none" stroke={`url(#brass-${gradId})`} strokeWidth="0.65" opacity="0.52" />

          {/* Corner Victorian scrolls */}
          <path d="M10 38 C10 18, 18 10, 38 10 M10 22 C19 22, 22 19, 22 10" fill="none" stroke={`url(#brass-${gradId})`} strokeWidth="1.3" />
          <path d="M190 38 C190 18, 182 10, 162 10 M190 22 C181 22, 178 19, 178 10" fill="none" stroke={`url(#brass-${gradId})`} strokeWidth="1.3" />
          <path d="M10 282 C10 302, 18 310, 38 310" fill="none" stroke={`url(#brass-${gradId})`} strokeWidth="1.1" opacity="0.7" />
          <path d="M190 282 C190 302, 182 310, 162 310" fill="none" stroke={`url(#brass-${gradId})`} strokeWidth="1.1" opacity="0.7" />

          {/* Delicate arched sanctuary crest */}
          <path d="M30 224 L30 96 C30 50, 62 30, 100 30 C138 30, 170 50, 170 96 L170 224" fill="none" stroke={`url(#brass-${gradId})`} strokeWidth="0.9" opacity="0.58" />

          {/* Left pressed botanical sprig & antique roses */}
          <path d="M16 244 Q24 226 22 204 M19 234 Q30 228 34 220 M16 240 Q10 232 10 223" fill="none" stroke="#6E8266" strokeWidth="1.1" opacity="0.78" />
          <circle cx="23" cy="244" r="6" fill="#B98C91" opacity="0.8" />
          <circle cx="23" cy="244" r="3" fill="#D8B3B5" opacity="0.72" />
          <circle cx="33" cy="252" r="4.2" fill="#CFA5A9" opacity="0.72" />
          <circle cx="17" cy="255" r="3.6" fill="#8C5F6A" opacity="0.68" />

          {/* Right pressed botanical sprig & antique roses */}
          <path d="M184 244 Q176 226 178 204 M181 234 Q170 228 166 220 M184 240 Q190 232 190 223" fill="none" stroke="#6E8266" strokeWidth="1.1" opacity="0.78" />
          <circle cx="177" cy="244" r="6" fill="#B98C91" opacity="0.8" />
          <circle cx="177" cy="244" r="3" fill="#D8B3B5" opacity="0.72" />
          <circle cx="167" cy="252" r="4.2" fill="#CFA5A9" opacity="0.72" />
          <circle cx="183" cy="255" r="3.6" fill="#8C5F6A" opacity="0.68" />

          {/* Top delicate compass stars */}
          <path d="M36 28 l1.2 3.2 3.2 1.2 -3.2 1.2 -1.2 3.2 -1.2 -3.2 -3.2 -1.2 3.2 -1.2z" fill="#EAD7AF" opacity="0.78" />
          <path d="M164 28 l1.2 3.2 3.2 1.2 -3.2 1.2 -1.2 3.2 -1.2 -3.2 -3.2 -1.2 3.2 -1.2z" fill="#EAD7AF" opacity="0.78" />
        </svg>

        <div className="tarot-arch-halo" aria-hidden="true" />
        <div className="tarot-numeral">{numeral}</div>

        {ribbon && (
          <span className={`tarot-rarity-ribbon ${rarity}`}>
            {ribbon}
          </span>
        )}

        <div className="tarot-artwork-stage">
          {customUrl ? (
            <img src={customUrl} alt={title} className="tarot-artwork-custom" referrerPolicy="no-referrer" />
          ) : (
            <img src={getLolaPoseUrl(lolaPoseId)} alt={`Lola presenting ${title}`} referrerPolicy="no-referrer" />
          )}
        </div>

        <div className="tarot-title-banner">
          <strong title={title}>{title}</strong>
          <span title={category}>{category}</span>
        </div>
      </div>
    </div>
  );
}

export function VictorianTarotBack({ maxWidth = 220, className = "" }: { maxWidth?: number; className?: string }) {
  const gradId = useId().replace(/:/g, "");
  return (
    <div className={`tarot-card-back ${className}`} style={{ maxWidth, aspectRatio: "2 / 3.2" }}>
      <div className="tarot-back-inner">
        <svg className="tarot-back-filigree" viewBox="0 0 200 320" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={`back-brass-${gradId}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#EAD7AF" />
              <stop offset="50%" stopColor="#B89762" />
              <stop offset="100%" stopColor="#85653B" />
            </linearGradient>
          </defs>
          <rect x="8" y="8" width="184" height="304" rx="5" fill="none" stroke={`url(#back-brass-${gradId})`} strokeWidth="1" opacity="0.72" />
          <rect x="14" y="14" width="172" height="292" rx="3" fill="none" stroke={`url(#back-brass-${gradId})`} strokeWidth="0.6" opacity="0.45" />
          {/* Top & bottom botanical symmetry */}
          <path d="M100 32 L103 42 L113 45 L103 48 L100 58 L97 48 L87 45 L97 42 Z" fill="none" stroke={`url(#back-brass-${gradId})`} strokeWidth="0.9" opacity="0.82" />
          <path d="M100 262 L103 272 L113 275 L103 278 L100 288 L97 278 L87 275 L97 272 Z" fill="none" stroke={`url(#back-brass-${gradId})`} strokeWidth="0.9" opacity="0.82" />
          <path d="M60 45 H82 M118 45 H140 M60 275 H82 M118 275 H140" stroke={`url(#back-brass-${gradId})`} strokeWidth="0.7" opacity="0.55" />
          <path d="M24 24 Q42 24 42 42 M176 24 Q158 24 158 42 M24 296 Q42 296 42 278 M176 296 Q158 296 158 278" fill="none" stroke={`url(#back-brass-${gradId})`} strokeWidth="0.95" opacity="0.65" />
        </svg>

        <div className="tarot-back-medallion">
          <img src={LOOPI_LOGO_URL} alt="Loopi tarot emblem" referrerPolicy="no-referrer" />
        </div>
        <span className="tarot-back-label">Loopi</span>
        <span className="tarot-back-sublabel">Atelier Tarot</span>
      </div>
    </div>
  );
}
