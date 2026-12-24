type LolaMascotProps = {
  size?: number;
  color?: string;
  accent?: string;
  className?: string;
};

export default function LolaMascot({
  size = 64,
  color = "#49345e",
  accent = "#e7b9ce",
  className = "",
}: LolaMascotProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Lola the bunny mascot"
      role="img"
    >
      {/* Left ear */}
      <ellipse cx="44" cy="30" rx="11" ry="24" transform="rotate(-10 44 30)" fill="#ffffff" stroke={color} strokeWidth="3.5" />
      <ellipse cx="44" cy="32" rx="5.5" ry="15" transform="rotate(-10 44 32)" fill={accent} />
      {/* Right ear */}
      <ellipse cx="76" cy="30" rx="11" ry="24" transform="rotate(10 76 30)" fill="#ffffff" stroke={color} strokeWidth="3.5" />
      <ellipse cx="76" cy="32" rx="5.5" ry="15" transform="rotate(10 76 32)" fill={accent} />
      {/* Head */}
      <circle cx="60" cy="70" r="31" fill="#ffffff" stroke={color} strokeWidth="3.5" />
      {/* Cheeks */}
      <ellipse cx="41" cy="76" rx="6" ry="4" fill={accent} opacity="0.7" />
      <ellipse cx="79" cy="76" rx="6" ry="4" fill={accent} opacity="0.7" />
      {/* Eyes */}
      <circle cx="48" cy="67" r="3.6" fill={color} />
      <circle cx="72" cy="67" r="3.6" fill={color} />
      <circle cx="49.2" cy="65.7" r="1.2" fill="#ffffff" />
      <circle cx="73.2" cy="65.7" r="1.2" fill="#ffffff" />
      {/* Nose & smile */}
      <ellipse cx="60" cy="73" rx="3.4" ry="2.4" fill={accent} stroke={color} strokeWidth="1.8" />
      <path d="M54 78 Q60 83 66 78" stroke={color} strokeWidth="2.4" strokeLinecap="round" fill="none" />
      {/* Cute tiny bow */}
      <g transform="translate(76 48) rotate(14)">
        <path d="M0 0 C-7 -5 -10 5 0 2 C10 5 7 -5 0 0Z" fill={accent} stroke={color} strokeWidth="1.8" />
        <circle cx="0" cy="1" r="2.2" fill="#ffffff" stroke={color} strokeWidth="1.4" />
      </g>
    </svg>
  );
}
