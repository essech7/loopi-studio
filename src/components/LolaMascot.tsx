import { getLolaPoseUrl } from "../utils/lolaAssets";

type LolaMascotProps = {
  size?: number;
  poseId?: string;
  color?: string;
  accent?: string;
  className?: string;
  useIllustrated?: boolean;
};

export default function LolaMascot({
  size = 64,
  poseId = "pose-06",
  className = "",
  useIllustrated = true,
}: LolaMascotProps) {
  if (useIllustrated) {
    return (
      <img
        src={getLolaPoseUrl(poseId)}
        alt="Lola, the Loopi bunny mascot"
        width={size}
        height={size}
        className={className}
        style={{
          width: size,
          height: size,
          objectFit: "contain",
          userSelect: "none",
          pointerEvents: "none",
        }}
        loading="lazy"
      />
    );
  }

  return (
    <img
      src={getLolaPoseUrl("pose-01")}
      alt="Lola, the Loopi bunny mascot"
      width={size}
      height={size}
      className={className}
      style={{ width: size, height: size, objectFit: "contain" }}
      loading="lazy"
    />
  );
}
