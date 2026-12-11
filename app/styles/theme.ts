import type React from "react";

export const colors = {
  bg: "#ffffff",
  sidebarBg: "#f7f7f5",
  surface: "#ffffff",
  surfaceSubtle: "#f4f4f1",
  border: "#e6e5e0",
  borderStrong: "#d4d3cd",
  text: "#18181b",
  textMuted: "#52525b",
  textFaint: "#8e8e93",
  primary: "#18181b",
  primaryHover: "#27272a",
  primarySoft: "#ecebe6",
  primaryText: "#ffffff",
  accent: "#d97706",
  danger: "#b91c1c",
  dangerBg: "#fef2f2",
  dangerBorder: "#fecaca",
  successBg: "#ecfdf5",
  successBorder: "#bae6c7",
  successText: "#166534",
  errorBg: "#fff1f2",
  errorBorder: "#fecdd3",
  errorText: "#9f1239",
  disabled: "#d4d4d8",
  overlay: "rgba(24, 24, 27, 0.45)",
};

export const shadowCard = "0 1px 2px rgba(24, 24, 27, 0.04)";

export const shadowModal = "0 20px 50px rgba(24, 24, 27, 0.18)";

export const fontStack =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

export const cardStyle: React.CSSProperties = {
  background: colors.surface,
  borderRadius: "14px",
  padding: "20px",
  marginBottom: "16px",
  border: `1px solid ${colors.border}`,
  boxShadow: shadowCard,
};

export const sectionTitleStyle: React.CSSProperties = {
  marginTop: 0,
  marginBottom: "6px",
  fontSize: "17px",
  fontWeight: 600,
  color: colors.text,
  letterSpacing: "-0.015em",
};

export const sectionSubtitleStyle: React.CSSProperties = {
  color: colors.textMuted,
  marginTop: 0,
  marginBottom: "16px",
  fontSize: "13.5px",
  lineHeight: 1.55,
};

export const ghostButtonStyle: React.CSSProperties = {
  border: `1px solid ${colors.borderStrong}`,
  background: colors.surface,
  color: colors.text,
  padding: "7px 12px",
  borderRadius: "8px",
  fontSize: "13px",
  fontWeight: 500,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
};
