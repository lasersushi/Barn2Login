import Image from "next/image";
import logo from "../../public/brand/barn2-logo.png";

// The team's own logo. Its lettering is black, so it only ever sits on white.
export function Logo({ height, priority }: { height: number; priority?: boolean }) {
  return (
    <Image
      src={logo}
      alt="Barn 2 Robotics"
      height={height}
      style={{ width: "auto", height }}
      priority={priority}
    />
  );
}
