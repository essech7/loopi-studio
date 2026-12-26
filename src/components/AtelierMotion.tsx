import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useTransform,
  animate,
} from "motion/react";
import { getLolaPoseUrl } from "../utils/lolaAssets";
import { ATELIER_SPRING, ATELIER_EASE } from "../utils/motionTokens";

type AtelierModalProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  maxWidth?: number;
  ariaLabel?: string;
  closeOnBackdrop?: boolean;
};

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function AtelierModal({
  open,
  onClose,
  children,
  className = "",
  maxWidth,
  ariaLabel,
  closeOnBackdrop = true,
}: AtelierModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      const root = containerRef.current;
      if (!root) return;
      const first = root.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      first?.focus();
    }, 20);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === "Tab" && containerRef.current) {
        const nodes = Array.from(
          containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="yarn-modal-backdrop atelier-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          onMouseDown={() => {
            if (closeOnBackdrop) onClose();
          }}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
        >
          <motion.div
            ref={containerRef}
            className={`yarn-modal atelier-modal-panel ${className}`}
            style={maxWidth ? { maxWidth } : undefined}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={ATELIER_SPRING}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

type AtelierDrawerProps = {
  open: boolean;
  onClose: () => void;
  side?: "left" | "right";
  className?: string;
  ariaLabel: string;
  children: ReactNode;
};

export function AtelierDrawer({
  open,
  onClose,
  side = "right",
  className = "",
  ariaLabel,
  children,
}: AtelierDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const offset = side === "left" ? "-100%" : "100%";

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="atelier-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.aside
            className={`atelier-drawer atelier-drawer-${side} ${className}`}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            initial={{ x: offset }}
            animate={{ x: 0 }}
            exit={{ x: offset }}
            transition={ATELIER_SPRING}
            drag="x"
            dragConstraints={{ left: side === "left" ? -320 : 0, right: side === "right" ? 320 : 0 }}
            dragElastic={0.12}
            onDragEnd={(_, info) => {
              const threshold = 90;
              if (side === "left" && (info.offset.x < -threshold || info.velocity.x < -420)) {
                onClose();
              } else if (side === "right" && (info.offset.x > threshold || info.velocity.x > 420)) {
                onClose();
              }
            }}
          >
            {children}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

type AtelierAnimatedNumberProps = {
  value: number;
  format?: (n: number) => string;
  className?: string;
};

export function AtelierAnimatedNumber({
  value,
  format = (n) => String(Math.round(n)),
  className = "",
}: AtelierAnimatedNumberProps) {
  const mv = useMotionValue(value);
  const rounded = useTransform(mv, (latest) => format(latest));
  const [display, setDisplay] = useState(() => format(value));
  const prevRef = useRef(value);

  useEffect(() => {
    const unsubscribe = rounded.on("change", (v) => setDisplay(v));
    const controls = animate(mv, value, {
      duration: Math.abs(value - prevRef.current) > 0 ? 0.55 : 0,
      ease: ATELIER_EASE,
    });
    prevRef.current = value;
    return () => {
      unsubscribe();
      controls.stop();
    };
  }, [value, mv, rounded]);

  return <span className={`tabular-nums ${className}`}>{display}</span>;
}

export function AtelierStagger({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.045,
          },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function AtelierStaggerItem({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 10 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.32, ease: ATELIER_EASE },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export type LolaMood = "float" | "hop" | "peek" | "breathe" | "settle";

export function LolaMoment({
  poseId = "pose-06",
  alt = "Lola, the Loopi mascot",
  size = 84,
  mood = "settle",
  className = "",
}: {
  poseId?: string;
  alt?: string;
  size?: number;
  mood?: LolaMood;
  className?: string;
}) {
  const animateProp =
    mood === "float"
      ? { opacity: 1, y: [0, -5, 0] }
      : mood === "hop"
      ? { opacity: 1, y: [0, -10, 0], scale: [1, 1.04, 1] }
      : mood === "breathe"
      ? { opacity: 1, scale: [1, 1.02, 1] }
      : { opacity: 1, y: 0, scale: 1 };

  const initialProp =
    mood === "peek"
      ? { opacity: 0, y: 14, rotate: -3 }
      : { opacity: 0, y: 8, scale: 0.96 };

  const transitionProp =
    mood === "float"
      ? { duration: 4.2, repeat: Infinity, ease: "easeInOut" as const }
      : mood === "breathe"
      ? { duration: 5.2, repeat: Infinity, ease: "easeInOut" as const }
      : mood === "hop"
      ? { duration: 0.55, ease: ATELIER_EASE }
      : ATELIER_SPRING;

  return (
    <motion.img
      src={getLolaPoseUrl(poseId)}
      alt={alt}
      width={size}
      height={size}
      className={`lola-moment ${className}`}
      initial={initialProp}
      animate={animateProp}
      transition={transitionProp}
      style={{ width: size, height: "auto", objectFit: "contain", pointerEvents: "none", userSelect: "none" }}
      decoding="async"
    />
  );
}
