"use client";

import { useEffect } from "react";
import { colors, fontStack, ghostButtonStyle, shadowModal } from "../styles/theme";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Delete",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open || loading) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={() => !loading && onCancel()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        background: colors.overlay,
        backdropFilter: "blur(2px)",
        fontFamily: fontStack,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "420px",
          background: colors.surface,
          borderRadius: "14px",
          border: `1px solid ${colors.border}`,
          boxShadow: shadowModal,
          padding: "22px 24px",
        }}
      >
        <h2
          id="confirm-dialog-title"
          style={{
            margin: 0,
            fontSize: "17px",
            fontWeight: 700,
            color: colors.text,
            letterSpacing: "-0.015em",
          }}
        >
          {title}
        </h2>
        <p
          style={{
            margin: "8px 0 22px",
            overflowWrap: "anywhere",
            fontSize: "13.5px",
            lineHeight: 1.55,
            color: colors.textMuted,
          }}
        >
          {description}
        </p>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            disabled={loading}
            style={{
              ...ghostButtonStyle,
              cursor: loading ? "not-allowed" : "pointer",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            style={{
              border: "none",
              background: colors.danger,
              color: "#ffffff",
              padding: "8px 16px",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: 600,
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.75 : 1,
            }}
          >
            {loading ? "Deleting…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
