// Shared refined Victorian atelier motion physics tokens
export const ATELIER_SPRING = {
  type: "spring" as const,
  stiffness: 340,
  damping: 30,
  mass: 0.85,
};

export const ATELIER_SNAPPY = {
  type: "spring" as const,
  stiffness: 460,
  damping: 34,
  mass: 0.7,
};

export const ATELIER_EASE = [0.22, 1, 0.36, 1] as const;
