// Maps a society's shortName (as seeded) to its logo in public/logos/. Societies without a
// bundled logo return null so the caller shows a generic icon. No imports: testable without React.

const LOGO_FILES: Record<string, string> = {
  aess: "aess_logo.png",
  aps: "aps_logo.png",
  cis: "cis_logo.png",
  "ieee cs": "cs_logo.png",
  cs: "cs_logo.png",
  grss: "grss_logo.png",
  "mtt-s": "mtts_logo.webp",
  mtts: "mtts_logo.webp",
  pels: "pels_logo.png",
  pes: "pes_logo.webp",
  ras: "ras_logo.png",
  sight: "sight_logo.webp",
  wie: "wie_logo.webp",
};

export function societyLogoSrc(shortName: unknown): string | null {
  if (typeof shortName !== "string") return null;
  const key = shortName.trim().toLowerCase();
  // Own keys only: "constructor", "__proto__", "toString" must not resolve to inherited members.
  if (!Object.prototype.hasOwnProperty.call(LOGO_FILES, key)) return null;
  return `/logos/${LOGO_FILES[key]}`;
}
