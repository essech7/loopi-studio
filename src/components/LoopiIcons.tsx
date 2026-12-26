// Refined Victorian atelier line icons & restrained botanical ornaments (1.55px hairline stroke)
type IconProps = {
  size?: number;
  strokeWidth?: number;
  className?: string;
};

export function LoopiYarnBallIcon({ size = 18, strokeWidth = 1.55, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.2" />
      <path d="M5.6 8.8c3.8 1 8.2 3.8 11.2 8.6" />
      <path d="M4.5 13.2c4 .5 8.5 2.2 12.8 4.9" />
      <path d="M8.6 4.6c3.4 3 6.6 3.5 10.6 2.1" />
      <path d="M18.4 16.8c1.3 1.1 2.2 2.2 1.6 3.7" />
    </svg>
  );
}

export function LoopiTarotCardIcon({ size = 18, strokeWidth = 1.55, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="5" y="2.5" width="14" height="19" rx="1.8" />
      <rect x="8" y="5.5" width="8" height="13" rx="0.8" strokeWidth={strokeWidth * 0.78} />
      <path d="M12 8.8l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function LoopiBunnyEarsIcon({ size = 18, strokeWidth = 1.55, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <ellipse cx="9.2" cy="7.5" rx="2.4" ry="4.9" transform="rotate(-11 9.2 7.5)" />
      <ellipse cx="14.8" cy="7.5" rx="2.4" ry="4.9" transform="rotate(11 14.8 7.5)" />
      <path d="M5.7 15.6c0-3 2.8-4.8 6.3-4.8s6.3 1.8 6.3 4.8c0 3.1-2.8 4.9-6.3 4.9s-6.3-1.8-6.3-4.9z" />
      <circle cx="9.8" cy="15.3" r="0.85" fill="currentColor" stroke="none" />
      <circle cx="14.2" cy="15.3" r="0.85" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function LoopiSparkleIcon({ size = 18, strokeWidth = 1.5, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 3.5c.45 4.4 4.1 8.05 8.5 8.5-4.4.45-8.05 4.1-8.5 8.5-.45-4.4-4.1-8.05-8.5-8.5 4.4-.45 8.05-4.1 8.5-8.5z" />
    </svg>
  );
}

// Delicate Victorian botanical horizontal divider (use sparingly between major editorial sections)
export function BotanicalRule({ className = "" }: { className?: string }) {
  return (
    <div className={`botanical-rule ${className}`} aria-hidden="true">
      <span className="botanical-rule-line" />
      <svg width="28" height="12" viewBox="0 0 28 12" fill="none">
        <path d="M14 1.5L17 6L14 10.5L11 6L14 1.5Z" stroke="currentColor" strokeWidth="1" />
        <path d="M2 6C5 6 7 3.8 9.2 6C7 8.2 5 6 2 6Z" stroke="currentColor" strokeWidth="0.9" />
        <path d="M26 6C23 6 21 3.8 18.8 6C21 8.2 23 6 26 6Z" stroke="currentColor" strokeWidth="0.9" />
      </svg>
      <span className="botanical-rule-line" />
    </div>
  );
}

// Fine-line pressed botanical sprig for welcome folio & select empty states
export function BotanicalSprig({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="96" viewBox="0 0 64 96" fill="none" className={className} aria-hidden="true">
      <path d="M32 92C30 68 31 44 36 8" stroke="currentColor" strokeWidth="1.05" strokeLinecap="round" />
      <path d="M32 70C20 66 13 58 12 49C22 50 28 57 32 70Z" stroke="currentColor" strokeWidth="0.95" strokeLinejoin="round" />
      <path d="M31 58C43 54 51 45 52 36C41 37 35 45 31 58Z" stroke="currentColor" strokeWidth="0.95" strokeLinejoin="round" />
      <path d="M33 41C22 37 16 29 16 21C25 22 30 30 33 41Z" stroke="currentColor" strokeWidth="0.95" strokeLinejoin="round" />
      <path d="M34 26C43 23 48 16 49 10C41 11 37 18 34 26Z" stroke="currentColor" strokeWidth="0.9" strokeLinejoin="round" />
      <circle cx="36.5" cy="7" r="2.2" stroke="currentColor" strokeWidth="0.9" />
    </svg>
  );
}

// Restrained L-shaped antique bookplate corner flourish
export function CornerFiligree({ position = "tl", className = "" }: { position?: "tl" | "tr" | "bl" | "br"; className?: string }) {
  const transforms: Record<"tl" | "tr" | "bl" | "br", string> = {
    tl: "",
    tr: "scale(-1, 1)",
    bl: "scale(1, -1)",
    br: "scale(-1, -1)",
  };
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 22 22"
      fill="none"
      className={`corner-filigree corner-${position} ${className}`}
      style={{ transform: transforms[position] }}
      aria-hidden="true"
    >
      <path d="M1 21V6.5C1 3.4 3.4 1 6.5 1H21" stroke="currentColor" strokeWidth="1" />
      <path d="M5 12V7.5C5 6.1 6.1 5 7.5 5H12" stroke="currentColor" strokeWidth="0.85" />
      <circle cx="5.2" cy="5.2" r="1" fill="currentColor" />
    </svg>
  );
}
