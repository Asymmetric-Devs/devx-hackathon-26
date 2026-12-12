/**
 * A vault ring with a gate in its wall. The line is a payment entering through the gate and
 * stopping at the dot, the vault. Ring and line follow the text color; the dot is the brand blue.
 */
export function LogoMark({ size = 24, mono = false }: { size?: number; mono?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="logo-mark">
      <path d="M6.3 10.8A11 11 0 1 1 6.3 21.2" stroke="currentColor" strokeWidth="3.2" strokeLinecap="butt" />
      <path d="M2 16h11" stroke="currentColor" strokeWidth="3.2" strokeLinecap="butt" />
      <circle cx="16" cy="16" r="4" fill={mono ? "currentColor" : "#1F3BD8"} />
    </svg>
  );
}

export function Logo({ size = 24 }: { size?: number }) {
  return (
    <span className="logo">
      <LogoMark size={size} />
      <span className="wordmark" style={{ fontSize: size * 0.78 }}>AgentVault</span>
    </span>
  );
}
