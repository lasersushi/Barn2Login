import Image from "next/image";
import logo from "../../public/brand/barn2-logo.png";

// The team's own logo. Its lettering is black, so it only ever sits on white.
// The width is set from the file's own proportions rather than left as auto:
// a flex column stretches an auto-width child to the column's full width,
// which squashed the logo flat on the stacked pages.
export function Logo({ height, priority }: { height: number; priority?: boolean }) {
  const width = Math.round((height * logo.width) / logo.height);
  return (
    <Image
      src={logo}
      alt="Barn 2 Robotics"
      width={width}
      height={height}
      style={{ width, height, maxWidth: "100%", objectFit: "contain" }}
      priority={priority}
    />
  );
}
