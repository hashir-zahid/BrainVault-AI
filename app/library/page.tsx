"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { DocumentItem } from "../types";
import { colors, fontStack, ghostButtonStyle, shadowCard } from "../styles/theme";
import { ConfirmDialog } from "../components/ConfirmDialog";

function formatFileSize(bytes: number) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getDocumentType(document: DocumentItem) {
  const extension = document.name.split(".").pop()?.trim().toUpperCase();
  if (extension && extension.length <= 5) return extension;
  return document.type?.split("/").pop()?.toUpperCase() || "DOC";
}

function formatDate(dateString?: string) {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function LibraryPage() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [deletingAll, setDeletingAll] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<DocumentItem | "ALL" | null>(null);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedType, setSelectedType] = useState("ALL");

  async function loadDocuments() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/documents/list");
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to load documents");
      }
      setDocuments(data.documents || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load documents");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDocuments();
  }, []);

  async function deleteDocument(doc: DocumentItem) {
    setDeletingId(doc._id);
    setError("");
    try {
      const response = await fetch(`/api/documents?id=${encodeURIComponent(doc._id)}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to delete document");
      }
      setDocuments((current) => current.filter((item) => item._id !== doc._id));
      setExpandedIds((current) => current.filter((id) => id !== doc._id));
      setConfirmTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete document");
    } finally {
      setDeletingId("");
    }
  }

  function toggleExpand(id: string) {
    setExpandedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  }

  async function deleteAllDocuments() {
    if (documents.length === 0) return;

    setDeletingAll(true);
    setError("");
    try {
      const results = await Promise.all(
        documents.map((doc) =>
          fetch(`/api/documents?id=${encodeURIComponent(doc._id)}`, {
            method: "DELETE",
          })
        )
      );
      const failed = results.find((res) => !res.ok);
      if (failed) {
        throw new Error("Failed to delete one or more documents");
      }
      setDocuments([]);
      setExpandedIds([]);
      setConfirmTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete all documents");
      await loadDocuments();
    } finally {
      setDeletingAll(false);
    }
  }

  const availableTypes = useMemo(() => {
    const types = new Set(documents.map((doc) => getDocumentType(doc)));
    return ["ALL", ...Array.from(types).sort()];
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      const matchesType = selectedType === "ALL" || getDocumentType(doc) === selectedType;
      const matchesQuery = !query || doc.name.toLowerCase().includes(query);
      return matchesType && matchesQuery;
    });
  }, [documents, searchQuery, selectedType]);

  const totalChunks = useMemo(
    () => documents.reduce((sum, doc) => sum + (doc.chunks?.length || 0), 0),
    [documents]
  );

  return (
    <main
      style={{
        minHeight: "100vh",
        background: colors.sidebarBg,
        fontFamily: fontStack,
      }}
    >
      {/* TOP BAR */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          background: colors.surface,
          borderBottom: `1px solid ${colors.border}`,
          padding: "14px 24px",
        }}
      >
        <div
          style={{
            maxWidth: "960px",
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "7px",
                background: colors.primary,
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "13px",
                fontWeight: 700,
              }}
            >
              B
            </div>
            <div>
              <h1
                style={{
                  margin: 0,
                  fontSize: "17px",
                  fontWeight: 700,
                  color: colors.text,
                  letterSpacing: "-0.015em",
                }}
              >
                Knowledge Library
              </h1>
              <p style={{ margin: 0, fontSize: "12px", color: colors.textMuted }}>
                {documents.length} document{documents.length === 1 ? "" : "s"} · {totalChunks} indexed chunk
                {totalChunks === 1 ? "" : "s"}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            {documents.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmTarget("ALL")}
                disabled={deletingAll || Boolean(deletingId)}
                style={{
                  ...ghostButtonStyle,
                  color: colors.danger,
                  borderColor: colors.dangerBorder,
                  background: colors.dangerBg,
                  cursor: deletingAll || deletingId ? "not-allowed" : "pointer",
                }}
              >
                {deletingAll ? "Deleting all…" : "Delete All"}
              </button>
            )}
            <Link href="/" style={{ ...ghostButtonStyle, textDecoration: "none" }}>
              ← Back to Chat
            </Link>
          </div>
        </div>
      </header>

      <div style={{ maxWidth: "960px", margin: "0 auto", padding: "24px 20px 60px" }}>
        {/* SEARCH & FILTER BAR */}
        {documents.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
              marginBottom: "20px",
            }}
          >
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search documents by name…"
              aria-label="Search documents"
              style={{
                flex: "1 1 260px",
                padding: "9px 14px",
                borderRadius: "9px",
                border: `1px solid ${colors.borderStrong}`,
                background: colors.surface,
                color: colors.text,
                fontSize: "13.5px",
                fontFamily: fontStack,
                outline: "none",
              }}
            />

            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {availableTypes.map((type) => {
                const active = selectedType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setSelectedType(type)}
                    style={{
                      border: `1px solid ${active ? colors.primary : colors.borderStrong}`,
                      background: active ? colors.primary : colors.surface,
                      color: active ? "#ffffff" : colors.textMuted,
                      padding: "6px 11px",
                      borderRadius: "8px",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {type === "ALL" ? "All" : type}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div
            style={{
              background: colors.errorBg,
              border: `1px solid ${colors.errorBorder}`,
              color: colors.errorText,
              padding: "12px 14px",
              borderRadius: "10px",
              marginBottom: "18px",
              fontSize: "13.5px",
            }}
          >
            {error}
          </div>
        )}

        {loading ? (
          <div
            style={{
              textAlign: "center",
              padding: "48px 20px",
              color: colors.textMuted,
              fontSize: "14px",
            }}
          >
            Loading your library…
          </div>
        ) : documents.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "56px 20px",
              background: colors.surface,
              borderRadius: "14px",
              border: `1px solid ${colors.border}`,
              boxShadow: shadowCard,
              color: colors.textMuted,
            }}
          >
            <p style={{ margin: 0, fontSize: "16px", fontWeight: 600, color: colors.text }}>
              Your library is empty
            </p>
            <p style={{ margin: "6px 0 20px", fontSize: "13.5px" }}>
              Upload documents from the chat page to build your knowledge base.
            </p>
            <Link href="/" style={{ ...ghostButtonStyle, textDecoration: "none" }}>
              Go to Chat
            </Link>
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "40px 20px",
              background: colors.surface,
              borderRadius: "12px",
              border: `1px solid ${colors.border}`,
              color: colors.textMuted,
              fontSize: "14px",
            }}
          >
            No documents match your search.
          </div>
        ) : (
          <div style={{ display: "grid", gap: "12px" }}>
            {filteredDocuments.map((doc) => {
              const chunks = doc.chunks || [];
              const expanded = expandedIds.includes(doc._id);
              const dateLabel = formatDate(doc.createdAt);

              return (
                <section
                  key={doc._id}
                  style={{
                    background: colors.surface,
                    border: `1px solid ${colors.border}`,
                    borderRadius: "12px",
                    padding: "16px 18px",
                    boxShadow: shadowCard,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          width: "38px",
                          height: "38px",
                          borderRadius: "9px",
                          background: colors.primarySoft,
                          color: colors.primary,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "11px",
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        {getDocumentType(doc)}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <h2
                          style={{
                            margin: 0,
                            fontSize: "15px",
                            fontWeight: 600,
                            color: colors.text,
                            overflowWrap: "anywhere",
                          }}
                        >
                          {doc.name}
                        </h2>
                        <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: colors.textMuted }}>
                          {formatFileSize(doc.size)} · {chunks.length} chunk
                          {chunks.length === 1 ? "" : "s"}
                          {dateLabel ? ` · Added ${dateLabel}` : ""}
                        </p>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                      {chunks.length > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleExpand(doc._id)}
                          aria-expanded={expanded}
                          style={ghostButtonStyle}
                        >
                          {expanded ? "Hide chunks" : `View chunks (${chunks.length})`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmTarget(doc)}
                        disabled={Boolean(deletingId)}
                        style={{
                          ...ghostButtonStyle,
                          color: colors.danger,
                          borderColor: colors.dangerBorder,
                          background: colors.dangerBg,
                          cursor: deletingId ? "not-allowed" : "pointer",
                        }}
                      >
                        {deletingId === doc._id ? "Deleting…" : "Delete"}
                      </button>
                    </div>
                  </div>

                  {expanded && chunks.length > 0 && (
                    <div
                      style={{
                        marginTop: "14px",
                        paddingTop: "14px",
                        borderTop: `1px solid ${colors.border}`,
                        display: "grid",
                        gap: "10px",
                      }}
                    >
                      {chunks.map((chunk, index) => {
                        const title =
                          typeof chunk === "string"
                            ? `Chunk ${index + 1}`
                            : chunk.title || `Chunk ${chunk.index ?? index + 1}`;
                        const text = typeof chunk === "string" ? chunk : chunk.text || "";

                        return (
                          <article
                            key={`${doc._id}-chunk-${index}`}
                            style={{
                              padding: "12px 14px",
                              borderRadius: "9px",
                              background: colors.surfaceSubtle,
                              border: `1px solid ${colors.border}`,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "8px",
                                marginBottom: text ? "6px" : 0,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: 600,
                                  color: colors.textMuted,
                                  background: colors.surface,
                                  border: `1px solid ${colors.border}`,
                                  borderRadius: "5px",
                                  padding: "1px 6px",
                                }}
                              >
                                Part {index + 1}
                              </span>
                              <span
                                style={{
                                  fontSize: "13px",
                                  fontWeight: 600,
                                  color: colors.text,
                                }}
                              >
                                {title}
                              </span>
                            </div>
                            {text && (
                              <p
                                style={{
                                  margin: 0,
                                  fontSize: "13px",
                                  lineHeight: 1.6,
                                  color: colors.textMuted,
                                  whiteSpace: "pre-wrap",
                                }}
                              >
                                {text}
                              </p>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmTarget !== null}
        title={confirmTarget === "ALL" ? "Delete all documents?" : "Delete document?"}
        description={
          confirmTarget === "ALL"
            ? `This will permanently delete all ${documents.length} document${documents.length === 1 ? "" : "s"}, their extracted knowledge, and related chat history.`
            : confirmTarget
              ? `This will permanently delete "${confirmTarget.name}", its extracted knowledge, and related chat history.`
              : ""
        }
        confirmLabel={confirmTarget === "ALL" ? "Delete All" : "Delete"}
        loading={deletingAll || Boolean(deletingId)}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => {
          if (confirmTarget === "ALL") {
            deleteAllDocuments();
          } else if (confirmTarget) {
            deleteDocument(confirmTarget);
          }
        }}
      />
    </main>
  );
}
