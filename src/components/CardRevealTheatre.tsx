import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useMotionValue, useTransform, type PanInfo } from "motion/react";
import {
  Sparkles,
  Shuffle,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  RotateCcw,
  EyeOff,
  Eye,
  X,
  Layers,
  Hand,
} from "lucide-react";
import {
  db,
  createId,
  createTimestamps,
  type ScoopOrder,
  type ScoopSelectionSnapshot,
} from "../db/database";
import {
  LOOPI_LOGO_URL,
  playAtelierSound,
  playCardChime,
  triggerHaptic,
  unlockAtelierAudio,
} from "../utils/lolaAssets";
import {
  getCachedPreferences,
  saveAtelierPreferences,
  subscribePreferences,
} from "../utils/preferences";
import { VictorianTarotBack, VictorianTarotFace } from "./VictorianTarotCard";

type DeckPhase =
  | "idle"
  | "shuffling"
  | "spread"
  | "selection"
  | "drawn"
  | "revealed"
  | "complete";

type CardRevealTheatreProps = {
  order: ScoopOrder;
  snapshot: ScoopSelectionSnapshot;
  onClose?: () => void;
  defaultPresentationMode?: boolean;
  onFlipPersisted?: () => void;
};

const DRAG_OFFSET_THRESHOLD = 95;
const DRAG_VELOCITY_THRESHOLD = 460;

// Dedicated draggable top-card component so rotation couples tightly to horizontal drag
function DraggableTopCard({
  cardIndex,
  cardTitle,
  category,
  rarity,
  lolaPoseId,
  artworkMediaId,
  frameTheme,
  bonusLabel,
  isTop,
  isFlipped,
  stackOffset,
  onFlip,
  onFlickDismiss,
  totalRemaining,
}: {
  cardIndex: number;
  cardTitle: string;
  category?: string;
  rarity: ScoopSelectionSnapshot["cards"][number]["cardType"];
  lolaPoseId?: string;
  artworkMediaId?: string;
  frameTheme?: ScoopSelectionSnapshot["cards"][number]["frameTheme"];
  bonusLabel?: string;
  isTop: boolean;
  isFlipped: boolean;
  stackOffset: number;
  onFlip: () => void;
  onFlickDismiss: () => void;
  totalRemaining: number;
}) {
  const dragX = useMotionValue(0);
  const rotate = useTransform(dragX, [-220, 0, 220], [-17, 0, 17]);
  const dragOpacity = useTransform(dragX, [-260, -140, 0, 140, 260], [0.55, 0.96, 1, 0.96, 0.55]);
  const [exitingDir, setExitingDir] = useState<number>(0);

  function handleDragEnd(_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    const passedOffset = Math.abs(info.offset.x) > DRAG_OFFSET_THRESHOLD;
    const passedVelocity = Math.abs(info.velocity.x) > DRAG_VELOCITY_THRESHOLD;
    if (passedOffset || passedVelocity) {
      const dir = info.offset.x >= 0 ? 1 : -1;
      setExitingDir(dir);
      window.setTimeout(() => {
        onFlickDismiss();
      }, 240);
    }
  }

  return (
    <motion.div
      className={`stack-card-slot ${isTop ? "is-top-card" : ""}`}
      style={{
        zIndex: 30 - stackOffset,
        x: isTop ? dragX : 0,
        rotate: isTop ? rotate : (stackOffset % 2 === 0 ? 1 : -1) * Math.min(stackOffset * 0.65, 2.2),
        opacity: isTop ? dragOpacity : 1,
        touchAction: isTop ? "pan-y" : "auto",
      }}
      initial={{
        scale: 1 - Math.min(stackOffset * 0.025, 0.1),
        y: stackOffset * 3.5,
      }}
      animate={
        exitingDir !== 0
          ? {
              x: exitingDir * 420,
              rotate: exitingDir * 24,
              opacity: 0,
              scale: 0.94,
            }
          : {
              x: stackOffset * 1.4,
              y: stackOffset * 3.8,
              scale: 1 - Math.min(stackOffset * 0.028, 0.12),
              opacity: 1,
            }
      }
      transition={{
        type: "spring",
        mass: 0.9,
        stiffness: 240,
        damping: 22,
      }}
      drag={isTop && exitingDir === 0 ? "x" : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.85}
      dragTransition={{ bounceStiffness: 320, bounceDamping: 24 }}
      onDragEnd={isTop ? handleDragEnd : undefined}
      onClick={() => {
        if (isTop && exitingDir === 0) onFlip();
      }}
      whileTap={isTop ? { scale: 1.02 } : undefined}
      role={isTop ? "button" : undefined}
      tabIndex={isTop ? 0 : -1}
      onKeyDown={
        isTop
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (!isFlipped) onFlip();
                else onFlickDismiss();
              } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                setExitingDir(e.key === "ArrowRight" ? 1 : -1);
                window.setTimeout(() => onFlickDismiss(), 220);
              }
            }
          : undefined
      }
      aria-label={
        isTop
          ? isFlipped
            ? `${cardTitle} revealed. Drag or press arrow key for next card (${totalRemaining} remaining).`
            : `Top card ${cardIndex + 1}. Tap to flip or drag to draw.`
          : undefined
      }
    >
      <div className="tarot-flip-perspective stack-card-inner">
        <div className={`tarot-flip-card ${isFlipped ? "is-flipped" : ""}`}>
          <div className="tarot-face">
            <VictorianTarotBack maxWidth={230} />
          </div>
          <div className="tarot-face tarot-face-front">
            <VictorianTarotFace
              title={cardTitle}
              category={category}
              rarity={rarity}
              lolaPoseId={lolaPoseId}
              artworkMediaId={artworkMediaId}
              frameTheme={frameTheme}
              bonusLabel={bonusLabel}
              maxWidth={230}
            />
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default function CardRevealTheatre({
  order,
  snapshot,
  onClose,
  defaultPresentationMode = false,
  onFlipPersisted,
}: CardRevealTheatreProps) {
  const [phase, setPhase] = useState<DeckPhase>("idle");
  const [presentationMode, setPresentationMode] = useState(defaultPresentationMode);
  const [fullscreen, setFullscreen] = useState(defaultPresentationMode);
  const [soundEnabled, setSoundEnabled] = useState(() => getCachedPreferences().soundEnabled);
  const [flippedIndices, setFlippedIndices] = useState<Set<number>>(new Set());
  const [drawnIndex, setDrawnIndex] = useState<number>(0);
  const [shuffleStep, setShuffleStep] = useState<number>(0);
  const [gleamKey, setGleamKey] = useState<number>(0);
  const [gleamColor, setGleamColor] = useState<string>("#D9BA74");
  const [sparkKey, setSparkKey] = useState<number>(0);
  const [sparkColor, setSparkColor] = useState<string>("#DFBE74");
  const timersRef = useRef<number[]>([]);
  const persistedRef = useRef<Set<number>>(new Set());

  const cards = snapshot.cards;
  const visibleStackCount = Math.min(cards.length, 11);

  // Sync sound state with global Atelier preferences
  useEffect(() => {
    return subscribePreferences((prefs) => setSoundEnabled(prefs.soundEnabled));
  }, []);

  // Restore already-flipped cards from Dexie so closing/refreshing never loses progress
  useEffect(() => {
    let active = true;
    db.scoopCardFlips
      .where("scoopOrderId")
      .equals(order.id)
      .toArray()
      .then((flips) => {
        if (!active) return;
        const matched = new Set<number>();
        for (const f of flips) {
          if (f.snapshotId && f.snapshotId !== snapshot.id) continue;
          if (f.flippedAt) {
            matched.add(f.cardIndex);
            persistedRef.current.add(f.cardIndex);
          }
        }
        if (matched.size > 0) {
          setFlippedIndices(matched);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [order.id, snapshot.id]);

  // Persist a single card flip idempotently without mutating the pre-generated snapshot result
  async function persistCardFlip(cardIndex: number) {
    const card = cards[cardIndex];
    if (!card || persistedRef.current.has(cardIndex)) return;
    persistedRef.current.add(cardIndex);
    try {
      const existing = await db.scoopCardFlips
        .where("scoopOrderId")
        .equals(order.id)
        .toArray();
      const found = existing.find(
        (f) => f.cardIndex === cardIndex && (!f.snapshotId || f.snapshotId === snapshot.id)
      );
      const flippedAt = new Date().toISOString();
      if (found) {
        if (!found.flippedAt) {
          await db.scoopCardFlips.update(found.id, {
            flippedAt,
            snapshotId: snapshot.id,
            updatedAt: flippedAt,
          });
        }
      } else {
        const now = createTimestamps();
        await db.scoopCardFlips.add({
          id: createId(),
          scoopOrderId: order.id,
          cardIndex,
          cardType: card.cardType,
          isUpgraded: card.isUpgraded,
          scoopCardId: card.scoopCardId,
          cardTitleSnapshot: card.cardTitle,
          cardCategorySnapshot: card.category,
          lolaPoseIdSnapshot: card.lolaPoseId,
          artworkMediaIdSnapshot: card.artworkMediaId,
          frameThemeSnapshot: card.frameTheme,
          productIdSnapshot: card.productId,
          productNameSnapshot: card.productName,
          allocationReason: card.allocationReason,
          snapshotId: snapshot.id,
          flippedAt,
          ...now,
        });
      }
      onFlipPersisted?.();
    } catch {
      persistedRef.current.delete(cardIndex);
    }
  }

  function clearTimers() {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }

  function schedule(fn: () => void, ms: number) {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && fullscreen) {
        setFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen]);

  function triggerMeaningfulGleam(rarity: string) {
    if (rarity !== "gold" && rarity !== "purple") return;
    const hex = rarity === "gold" ? "#DFBE74" : "#C1A4D1";
    setGleamColor(hex);
    setGleamKey((k) => k + 1);
    setSparkColor(hex);
    setSparkKey((k) => k + 1);
    triggerHaptic(rarity === "gold" ? "gold" : "lucky");
  }

  function playSoundForRarity(rarity: string) {
    if (!soundEnabled) return;
    if (rarity === "gold") playCardChime("gold");
    else if (rarity === "purple") playCardChime("lucky");
    else playCardChime("flip");
  }

  // Polished 3-beat Overhand Shuffle -> Cut -> Fanned Spread -> Selection
  function startOverhandShuffle() {
    if (phase === "shuffling") return;
    clearTimers();
    setFlippedIndices(new Set());
    setDrawnIndex(0);
    setPhase("shuffling");
    setShuffleStep(1);
    if (soundEnabled) playCardChime("shuffle");

    schedule(() => {
      setShuffleStep(2);
      if (soundEnabled) playCardChime("shuffle");
    }, 460);

    schedule(() => {
      setShuffleStep(3);
    }, 920);

    schedule(() => {
      setShuffleStep(0);
      setPhase("spread");
    }, 1360);

    schedule(() => {
      setPhase("selection");
    }, 2050);
  }

  // Enter tactile single-card draw & flick stack mode
  function enterDrawnStack() {
    if (phase === "shuffling") return;
    clearTimers();
    setDrawnIndex(0);
    setFlippedIndices(new Set());
    setPhase("drawn");
  }

  function flipTopCard() {
    if (drawnIndex >= cards.length) return;
    const card = cards[drawnIndex];
    if (!flippedIndices.has(drawnIndex)) {
      setFlippedIndices((prev) => {
        const next = new Set(prev);
        next.add(drawnIndex);
        return next;
      });
      void persistCardFlip(drawnIndex);
      playSoundForRarity(card.cardType);
      triggerMeaningfulGleam(card.cardType);
      if (card.cardType === "standard") triggerHaptic("tap");
    }
  }

  function advanceFromTopCard() {
    const nextIdx = drawnIndex + 1;
    // Mark current as revealed in summary history & persist
    setFlippedIndices((prev) => {
      const next = new Set(prev);
      next.add(drawnIndex);
      return next;
    });
    void persistCardFlip(drawnIndex);
    playAtelierSound("flick");
    if (nextIdx >= cards.length) {
      setPhase("complete");
      if (soundEnabled) playCardChime("complete");
      triggerHaptic("complete");
    } else {
      setDrawnIndex(nextIdx);
    }
  }

  function revealAllGallery() {
    if (phase === "shuffling") return;
    clearTimers();
    setPhase("revealed");
    cards.forEach((card, i) => {
      schedule(() => {
        setFlippedIndices((prev) => {
          const next = new Set(prev);
          next.add(i);
          return next;
        });
        void persistCardFlip(i);
        if (i < 6 || card.cardType !== "standard") {
          playSoundForRarity(card.cardType);
          triggerMeaningfulGleam(card.cardType);
        }
        if (i === cards.length - 1) {
          schedule(() => {
            setPhase("complete");
            if (soundEnabled) playCardChime("complete");
            triggerHaptic("complete");
          }, 560);
        }
      }, i * (cards.length > 20 ? 85 : 170));
    });
  }

  function toggleGalleryCardFlip(index: number) {
    const card = cards[index];
    if (!card) return;
    setFlippedIndices((prev) => {
      const next = new Set(prev);
      if (!next.has(index)) {
        next.add(index);
        void persistCardFlip(index);
        playSoundForRarity(card.cardType);
        triggerMeaningfulGleam(card.cardType);
        if (card.cardType === "standard") triggerHaptic("tap");
        if (next.size === cards.length) {
          schedule(() => {
            setPhase("complete");
            triggerHaptic("complete");
          }, 420);
        }
      }
      return next;
    });
  }

  function replaySaved() {
    clearTimers();
    setFlippedIndices(new Set());
    setDrawnIndex(0);
    setShuffleStep(0);
    setPhase("idle");
    schedule(() => startOverhandShuffle(), 100);
  }

  const activeStackSlice = cards.slice(drawnIndex, drawnIndex + 5);

  return (
    <div
      className={`recording-theatre ${fullscreen ? "is-fullscreen" : ""}`}
      role="region"
      aria-label="Mystery Scoop Victorian Card Reveal"
    >
      {/* Subtle antique-gold radial gleam reserved strictly for Gold & Lucky Purple reveals */}
      <AnimatePresence>
        {gleamKey > 0 && (
          <motion.div
            key={gleamKey}
            className="theatre-reveal-gleam"
            initial={{ opacity: 0, scale: 0.72 }}
            animate={{ opacity: [0, 0.34, 0], scale: [0.72, 1.18, 1.28] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.85, ease: "easeOut" }}
            style={{
              background: `radial-gradient(circle, ${gleamColor} 0%, transparent 66%)`,
            }}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Restrained foil spark burst reserved strictly for Gold & Lucky Purple reveals */}
      <AnimatePresence>
        {sparkKey > 0 && (
          <div key={`spark-${sparkKey}`} className="theatre-spark-burst" aria-hidden="true">
            {Array.from({ length: 12 }).map((_, i) => {
              const angle = (i / 12) * Math.PI * 2;
              const dist = 110 + (i % 3) * 38;
              const tx = Math.cos(angle) * dist;
              const ty = Math.sin(angle) * dist;
              return (
                <motion.span
                  key={i}
                  className="theatre-spark-dot"
                  style={{ background: sparkColor }}
                  initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                  animate={{ x: tx, y: ty, opacity: 0, scale: 0.25 }}
                  transition={{ duration: 0.72, ease: "easeOut" }}
                />
              );
            })}
          </div>
        )}
      </AnimatePresence>

      {/* Top Controls */}
      <div className="theatre-topbar">
        <div className="theatre-brand">
          <img
            src={LOOPI_LOGO_URL}
            alt="Loopi"
            width={34}
            height={34}
            className="theatre-logo"
          />
          <div>
            <strong>Loopi</strong>
            {!presentationMode && (
              <div className="theatre-meta">
                {order.orderNumber} · {snapshot.tierName} · Snapshot v{snapshot.version}
                {snapshot.isLocked ? " · Locked" : " · Draft"}
              </div>
            )}
          </div>
        </div>

        <div className="theatre-controls-row">
          <button
            type="button"
            className="theatre-btn"
            onClick={() => setPresentationMode((v) => !v)}
            title="Hide customer and studio metadata for screen recording"
          >
            {presentationMode ? <Eye size={14} /> : <EyeOff size={14} />}
            <span>{presentationMode ? "Show details" : "Recording mode"}</span>
          </button>

          <button
            type="button"
            className="theatre-btn"
            onClick={() => {
              const next = !soundEnabled;
              if (next) {
                unlockAtelierAudio();
                playAtelierSound("select", true);
              }
              setSoundEnabled(next);
              void saveAtelierPreferences({ soundEnabled: next });
            }}
            aria-label={soundEnabled ? "Mute sound effects" : "Enable gentle chimes"}
            title={soundEnabled ? "Mute sound effects" : "Enable gentle chimes"}
          >
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>

          <button
            type="button"
            className="theatre-btn"
            onClick={() => setFullscreen((v) => !v)}
            aria-label={fullscreen ? "Exit full screen" : "Full screen presentation"}
            title={fullscreen ? "Exit full screen" : "Full screen presentation"}
          >
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          {onClose && (
            <button type="button" className="theatre-btn" onClick={onClose} aria-label="Close card reveal">
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Main Stage */}
      <div className="deck-stage">
        <AnimatePresence mode="wait">
          {/* IDLE, OVERHAND SHUFFLE, FANNED SPREAD, SELECTION */}
          {(phase === "idle" || phase === "shuffling" || phase === "spread" || phase === "selection") && (
            <motion.div
              key="deck-arena"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.28 }}
              className="deck-arena"
            >
              {Array.from({ length: visibleStackCount }).map((_, idx) => {
                const center = (visibleStackCount - 1) / 2;
                const offset = idx - center;
                const isUpperPacket = idx >= Math.floor(visibleStackCount / 2);

                // Stacked resting deck with physical thickness offset
                let target = {
                  x: offset * 1.15,
                  y: -idx * 1.5,
                  rotate: offset * 0.28,
                  scale: 1,
                };

                if (phase === "shuffling") {
                  // Genuine overhand shuffle: lift top packet, slide laterally, cascade past bottom packet, rejoin
                  if (shuffleStep === 1) {
                    target = {
                      x: isUpperPacket ? -108 - (idx % 3) * 8 : 34 + (idx % 2) * 5,
                      y: isUpperPacket ? -28 + (idx - center) * 2 : idx * 0.8,
                      rotate: isUpperPacket ? -11 : 3.5,
                      scale: isUpperPacket ? 1.02 : 0.985,
                    };
                  } else if (shuffleStep === 2) {
                    target = {
                      x: isUpperPacket ? 96 + (idx % 2) * 6 : -48 - (idx % 3) * 6,
                      y: isUpperPacket ? -14 + (idx % 3) * 4 : 10 - (idx % 2) * 5,
                      rotate: isUpperPacket ? 9.5 : -6.5,
                      scale: 0.99,
                    };
                  } else {
                    target = {
                      x: offset * 6.5,
                      y: -idx * 1.6,
                      rotate: offset * 1.2,
                      scale: 1,
                    };
                  }
                } else if (phase === "spread" || phase === "selection") {
                  const spreadAngle = offset * (visibleStackCount > 8 ? 5.6 : 7.8);
                  const spreadX = offset * (visibleStackCount > 8 ? 38 : 48);
                  const arcY = Math.abs(offset) * Math.abs(offset) * 1.65;
                  target = {
                    x: spreadX,
                    y: arcY - (phase === "selection" ? 10 : 0),
                    rotate: spreadAngle,
                    scale: phase === "selection" && Math.abs(offset) < 1.2 ? 1.04 : 1,
                  };
                }

                return (
                  <motion.div
                    key={idx}
                    className="deck-fan-card"
                    style={{
                      zIndex: phase === "shuffling" && shuffleStep === 2 && !isUpperPacket ? 25 + idx : idx + 1,
                      cursor: phase === "selection" || phase === "spread" ? "pointer" : "default",
                      transformOrigin: "50% 118%",
                    }}
                    animate={target}
                    whileHover={
                      phase === "spread" || phase === "selection"
                        ? { y: target.y - 24, scale: 1.07, zIndex: 40 }
                        : undefined
                    }
                    transition={{
                      type: "spring",
                      mass: phase === "shuffling" ? 0.78 : 0.92,
                      stiffness: phase === "shuffling" ? 215 : 195,
                      damping: phase === "shuffling" ? 19 : 21,
                    }}
                    onClick={() => {
                      if (phase === "spread" || phase === "selection") {
                        enterDrawnStack();
                      }
                    }}
                  >
                    <VictorianTarotBack maxWidth={154} />
                  </motion.div>
                );
              })}
            </motion.div>
          )}

          {/* DRAWN — TACTILE DRAG & FLICK STACK */}
          {phase === "drawn" && (
            <motion.div
              key="drawn-stack"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ type: "spring", stiffness: 220, damping: 24 }}
              className="drawn-stack-wrap"
            >
              <div className="drawn-stack-stage">
                {activeStackSlice.map((card, localIdx) => {
                  const globalIdx = drawnIndex + localIdx;
                  return (
                    <DraggableTopCard
                      key={`${globalIdx}-${card.cardTitle}`}
                      cardIndex={globalIdx}
                      cardTitle={card.cardTitle}
                      category={card.category}
                      rarity={card.cardType}
                      lolaPoseId={card.lolaPoseId}
                      artworkMediaId={card.artworkMediaId}
                      frameTheme={card.frameTheme}
                      bonusLabel={card.bonusLabel}
                      isTop={localIdx === 0}
                      isFlipped={flippedIndices.has(globalIdx)}
                      stackOffset={localIdx}
                      onFlip={flipTopCard}
                      onFlickDismiss={advanceFromTopCard}
                      totalRemaining={cards.length - drawnIndex}
                    />
                  );
                })}
              </div>
              <div className="drawn-stack-hint">
                <Hand size={14} strokeWidth={1.6} />
                <span>
                  Card {drawnIndex + 1} of {cards.length} · Tap to flip · Drag left or right for next card
                </span>
              </div>
            </motion.div>
          )}

          {/* REVEALED / COMPLETE GALLERY */}
          {(phase === "revealed" || phase === "complete") && (
            <motion.div
              key="reveal-grid"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="reveal-summary-grid"
            >
              {cards.map((card, i) => {
                const isFlipped = flippedIndices.has(i);
                return (
                  <motion.div
                    key={`${card.cardIndex}-${card.cardTitle}`}
                    initial={{ opacity: 0, y: 18, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: "spring", stiffness: 210, damping: 22, delay: Math.min(i * 0.035, 0.42) }}
                    whileHover={{ y: -5 }}
                    className="tarot-flip-perspective"
                    style={{ width: "100%", maxWidth: 168, aspectRatio: "2 / 3.2", cursor: "pointer" }}
                    onClick={() => toggleGalleryCardFlip(i)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && toggleGalleryCardFlip(i)}
                    aria-label={isFlipped ? `${card.cardTitle} revealed` : `Flip card ${i + 1}`}
                  >
                    <div className={`tarot-flip-card ${isFlipped ? "is-flipped" : ""}`}>
                      <div className="tarot-face">
                        <VictorianTarotBack maxWidth={168} />
                      </div>
                      <div className="tarot-face tarot-face-front">
                        <VictorianTarotFace
                          title={card.cardTitle}
                          category={card.category}
                          rarity={card.cardType}
                          lolaPoseId={card.lolaPoseId}
                          artworkMediaId={card.artworkMediaId}
                          frameTheme={card.frameTheme}
                          bonusLabel={card.bonusLabel}
                          maxWidth={168}
                        />
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Stage Controls */}
      <div className="theatre-footer">
        {!presentationMode && (
          <div className="theatre-tally">
            {cards.length} Cards · {snapshot.purpleCount} Lucky Bonus · {snapshot.goldCount} Gold Upgrades
            {snapshot.wishColorCount > 0 ? ` · ${snapshot.wishColorCount} Wish Color` : ""}
          </div>
        )}

        <div className="theatre-controls-row" style={{ justifyContent: "center" }}>
          {phase === "idle" && (
            <>
              <button type="button" className="theatre-btn primary" onClick={startOverhandShuffle}>
                <Shuffle size={15} /> Shuffle &amp; spread deck
              </button>
              <button type="button" className="theatre-btn" onClick={revealAllGallery}>
                <Sparkles size={14} /> Open full spread
              </button>
            </>
          )}
          {phase === "shuffling" && (
            <span className="theatre-status-text" role="status">
              Overhand shuffling saved deck…
            </span>
          )}
          {(phase === "spread" || phase === "selection") && (
            <>
              <button type="button" className="theatre-btn primary" onClick={enterDrawnStack}>
                <Hand size={15} /> Draw &amp; flick one by one
              </button>
              <button type="button" className="theatre-btn" onClick={revealAllGallery}>
                <Layers size={14} /> Reveal all {cards.length} cards
              </button>
            </>
          )}
          {phase === "drawn" && (
            <>
              {!flippedIndices.has(drawnIndex) ? (
                <button type="button" className="theatre-btn primary" onClick={flipTopCard}>
                  <Sparkles size={15} /> Flip card {drawnIndex + 1}
                </button>
              ) : (
                <button type="button" className="theatre-btn primary" onClick={advanceFromTopCard}>
                  {drawnIndex + 1 < cards.length ? "Next card" : "View full spread"}
                </button>
              )}
              <button type="button" className="theatre-btn" onClick={revealAllGallery}>
                <Layers size={14} /> Reveal all
              </button>
            </>
          )}
          {phase !== "idle" && phase !== "shuffling" && (
            <button type="button" className="theatre-btn" onClick={replaySaved}>
              <RotateCcw size={14} /> Replay saved reveal
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
