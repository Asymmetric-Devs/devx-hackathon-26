/** Vault door with a limit dial: ~70% of the dial is filled, a tick marks the limit. */
export function LogoMark({ size = 24, tone = "dark" }: { size?: number; tone?: "dark" | "light" }) {
  // tone "dark" = shown on an ink background (adds a paper hairline); "light" = on paper.
  const edge = tone === "dark" ? "#F7F6F2" : "#0B0D10";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#0B0D10" stroke={edge} strokeWidth="2" />
      <circle cx="16" cy="17" r="7" stroke="#F7F6F2" strokeOpacity=".22" strokeWidth="3" />
      <circle cx="16" cy="17" r="7" stroke="#C8F54A" strokeWidth="3" strokeDasharray="30.8 44" transform="rotate(-90 16 17)" />
      <path d="M16 6v6" stroke="#F7F6F2" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ tone = "dark", size = 24 }: { tone?: "dark" | "light"; size?: number }) {
  return (
    <span className={`logo logo-${tone}`}>
      <LogoMark size={size} tone={tone} />
      <span className="wordmark" style={{ fontSize: size * 0.75 }}>agentvault</span>
    </span>
  );
}
