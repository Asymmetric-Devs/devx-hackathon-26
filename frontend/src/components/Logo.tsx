/** A shield with a keyhole: the vault that keeps the money inside the rules. */
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M16 2.5 27 6.6v8.2c0 6.6-4.4 11.7-11 14.7C9.4 26.5 5 21.4 5 14.8V6.6L16 2.5Z" fill="#1F3BD8" />
      <circle cx="16" cy="13.5" r="3.6" fill="#fff" />
      <path d="M14.6 16.4h2.8l.9 6h-4.6l.9-6Z" fill="#fff" />
    </svg>
  );
}

export function Logo({ size = 24 }: { size?: number }) {
  return (
    <span className="logo">
      <LogoMark size={size} />
      <span className="wordmark" style={{ fontSize: size * 0.72 }}>AgentVault</span>
    </span>
  );
}
