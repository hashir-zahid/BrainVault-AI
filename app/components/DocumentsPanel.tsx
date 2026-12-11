"use client";

import type { DocumentItem } from "../types";
import { colors } from "../styles/theme";

type DocumentsPanelProps = {
  documents: DocumentItem[];
  loadingDocuments: boolean;
  deletingDocumentId: string;
  expandedDocumentIds: string[];
  onToggleExpand: (id: string) => void;
  onDeleteDocument: (document: DocumentItem) => void;
  getDocumentType: (document: DocumentItem) => string;
  formatFileSize: (bytes: number) => string;
};

export function DocumentsPanel({
  documents,
  loadingDocuments,
  deletingDocumentId,
  expandedDocumentIds,
  onToggleExpand,
  onDeleteDocument,
  getDocumentType,
  formatFileSize,
}: DocumentsPanelProps) {
  return (
    <div
      id="uploaded-documents-panel"
      aria-label="Library documents"
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        borderTop: `1px solid ${colors.border}`,
        paddingTop: "12px",
        maxHeight: "42vh",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "8px",
          marginBottom: "8px",
          padding: "0 4px",
        }}
      >
        <span
          style={{
            fontSize: "11.5px",
            fontWeight: 600,
            color: colors.textMuted,
          }}
        >
          Library ({documents.length})
        </span>
      </div>

      <div style={{ overflowY: "auto", flex: 1, paddingRight: "2px" }}>
        {loadingDocuments ? (
          <p style={{ color: colors.textMuted, fontSize: "12.5px", padding: "6px 4px" }}>
            Loading library…
          </p>
        ) : documents.length === 0 ? (
          <div style={{ padding: "10px 4px", color: colors.textFaint, fontSize: "12.5px" }}>
            No documents in your library yet.
          </div>
        ) : (
          documents.map((document) => {
            const chunks = document.chunks || [];
            const expanded = expandedDocumentIds.includes(document._id);

            return (
              <div
                key={document._id}
                className="wm-doc-row"
                style={{
                  padding: "10px",
                  borderRadius: "10px",
                  marginBottom: "6px",
                  background: colors.surface,
                  border: `1px solid ${colors.border}`,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <div
                    style={{
                      width: "32px",
                      height: "32px",
                      borderRadius: "6px",
                      background: colors.primarySoft,
                      color: colors.primary,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "9px",
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {getDocumentType(document)}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      title={document.name}
                      style={{
                        color: colors.text,
                        fontSize: "13px",
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {document.name}
                    </div>
                    <div style={{ color: colors.textFaint, fontSize: "11.5px" }}>
                      {formatFileSize(document.size)} · {chunks.length} chunks
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteDocument(document)}
                    disabled={Boolean(deletingDocumentId)}
                    aria-label={`Delete ${document.name}`}
                    title="Delete document"
                    style={{
                      border: 0,
                      background: "transparent",
                      color: colors.textFaint,
                      fontSize: "17px",
                      cursor: deletingDocumentId ? "not-allowed" : "pointer",
                      width: "28px",
                      height: "28px",
                      borderRadius: "6px",
                      flexShrink: 0,
                    }}
                  >
                    {deletingDocumentId === document._id ? "…" : "×"}
                  </button>
                </div>

                {chunks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onToggleExpand(document._id)}
                    aria-expanded={expanded}
                    aria-controls={`document-chunks-${document._id}`}
                    style={{
                      width: "100%",
                      marginTop: "4px",
                      padding: "2px 0 0",
                      border: 0,
                      background: "transparent",
                      color: colors.textMuted,
                      textAlign: "left",
                      fontSize: "11px",
                      fontWeight: 500,
                      cursor: "pointer",
                    }}
                  >
                    {expanded ? "▾ Hide chunks" : "▸ View chunks"}
                  </button>
                )}

                {expanded && chunks.length > 0 && (
                  <div
                    id={`document-chunks-${document._id}`}
                    style={{
                      display: "grid",
                      gap: "4px",
                      maxHeight: "160px",
                      overflowY: "auto",
                      marginTop: "6px",
                    }}
                  >
                    {chunks.map((chunk, index) => {
                      const title =
                        typeof chunk === "string"
                          ? `Chunk ${index + 1}`
                          : chunk.title || `Chunk ${chunk.index ?? index + 1}`;

                      return (
                        <div
                          key={`${document._id}-chunk-${index}`}
                          style={{
                            padding: "5px 7px",
                            borderRadius: "5px",
                            background: colors.surfaceSubtle,
                            color: colors.textMuted,
                            fontSize: "11px",
                          }}
                        >
                          {index + 1}. {title}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
