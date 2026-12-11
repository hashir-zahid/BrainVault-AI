import Link from "next/link";
import { colors } from "../styles/theme";

export function BackToChat() {
  return (
    <Link
      href="/"
      className="wm-back"
      style={{
        padding: "8px 14px 8px 11px",
        borderRadius: "999px",
        border: `1px solid ${colors.borderStrong}`,
        background: colors.surface,
        color: colors.text,
        fontSize: "13px",
        fontWeight: 600,
      }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 12H5M11 18l-6-6 6-6" />
      </svg>
      Back to chat
    </Link>
  );
}
