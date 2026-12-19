import { useState } from "react";
import { Building2 } from "lucide-react";
import { societyLogoSrc } from "@/lib/societyLogo";

interface SocietyLogoProps {
  shortName?: string;
  size?: number;
  className?: string;
}

// Society logo from /public/logos, falling back to a generic icon when there is none or it fails to load.
export default function SocietyLogo({
  shortName,
  size = 16,
  className = "",
}: SocietyLogoProps) {
  // Remember WHICH source failed, so switching to another society retries instead of staying on the fallback.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = societyLogoSrc(shortName);
  if (!src || failedSrc === src) {
    return (
      <Building2
        size={size}
        className={`text-primary flex-shrink-0 ${className}`}
      />
    );
  }
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      className={`object-contain flex-shrink-0 ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
