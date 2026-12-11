"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ChatSession, ChatTurn, DocumentItem, DriveFile } from "./types";
import {
  cardStyle,
  colors,
  fontStack,
  ghostButtonStyle,
  sectionSubtitleStyle,
  sectionTitleStyle,
  shadowCard,
  shadowModal,
} from "./styles/theme";
import { ChatHistory } from "./components/ChatHistory";
import { ConfirmDialog } from "./components/ConfirmDialog";

export default function Home() {
  const [files, setFiles] = useState<File[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [selectedDriveIds, setSelectedDriveIds] = useState<string[]>([]);
  const [driveConfigured, setDriveConfigured] = useState(false);
  const [driveConnected, setDriveConnected] = useState(false);
  const [loadingDrive, setLoadingDrive] = useState(true);
  const [importingDrive, setImportingDrive] = useState(false);
  const [driveError, setDriveError] = useState("");
  const [driveMenuOpen, setDriveMenuOpen] = useState(false);
  const [showDriveDialog, setShowDriveDialog] = useState(false);
  const [showResearchDialog, setShowResearchDialog] = useState(false);
  const [webpageUrl, setWebpageUrl] = useState("");
  const [importingWebpage, setImportingWebpage] = useState(false);
  const [researchError, setResearchError] = useState("");
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [chatId, setChatId] = useState("");
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [prompt, setPrompt] = useState("");

  const [uploading, setUploading] = useState(false);
  const [uploadStep, setUploadStep] = useState(0);
  const [asking, setAsking] = useState(false);
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [deletingDocumentId, setDeletingDocumentId] = useState("");
  const [confirmDeleteChatId, setConfirmDeleteChatId] = useState<string | null>(null);
  const [deletingChat, setDeletingChat] = useState(false);
  const [showDocuments, setShowDocuments] = useState(false);
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [expandedDocumentIds, setExpandedDocumentIds] = useState<string[]>([]);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length > 0 || asking) {
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages.length, asking]);

  useEffect(() => {
    if (!uploading) {
      setUploadStep(0);
      return;
    }
    const timer = setInterval(() => {
      setUploadStep((prev) => (prev < 3 ? prev + 1 : prev));
    }, 2500);
    return () => clearInterval(timer);
  }, [uploading]);

  useEffect(() => {
    loadDocuments();
    loadMemoryQuestions();
    loadDriveFiles();
    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get("drive") === "1") {
      setShowDriveDialog(true);
    }
    if (searchParams.get("driveError") === "oauth") {
      setShowDriveDialog(true);
      setDriveError("Google Drive could not be connected. Please try again.");
    }
    if (searchParams.has("drive") || searchParams.has("driveError")) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  async function loadDriveFiles() {
    try {
      setLoadingDrive(true);
      setDriveError("");
      const response = await fetch("/api/drive/files", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not load Drive files.");
      setDriveConfigured(Boolean(data.configured));
      setDriveConnected(Boolean(data.connected));
      setDriveFiles((data.files || []).filter(isDriveFileSupported));
      if (data.message && data.configured) setDriveError(data.message);
    } catch (error) {
      setDriveError(error instanceof Error ? error.message : "Could not load Drive files.");
    } finally {
      setLoadingDrive(false);
    }
  }

  async function disconnectGoogleDrive() {
    await fetch("/api/drive/disconnect", { method: "DELETE" });
    setDriveConnected(false);
    setDriveFiles([]);
    setSelectedDriveIds([]);
    setDriveError("");
  }

  function openResearchDialog() {
    setDriveMenuOpen(false);
    setResearchError("");
    setShowResearchDialog(true);
    window.open("https://scholar.google.com/", "_blank", "noopener,noreferrer");
  }

  async function importWebpageAndSave() {
    const url = webpageUrl.trim();
    if (!url) {
      setResearchError("Paste the public webpage URL you want to add.");
      return;
    }

    try {
      setImportingWebpage(true);
      setResearchError("");
      const researchResponse = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!researchResponse.ok) {
        const errorData = await researchResponse.json().catch(() => null);
        throw new Error(errorData?.message || "Could not read this webpage.");
      }

      let reportFile: File;
      let sourceUrl = url;
      if (researchResponse.headers.get("content-type")?.includes("application/pdf")) {
        const pdf = await researchResponse.blob();
        const disposition = researchResponse.headers.get("content-disposition") || "";
        const fileName = disposition.match(/filename="([^"]+)"/)?.[1] || "research-paper.pdf";
        reportFile = new File([pdf], fileName, { type: "application/pdf" });
        sourceUrl = researchResponse.headers.get("x-source-url") || url;
      } else {
        const researchData = await researchResponse.json();
        if (!researchData.success) {
          throw new Error(researchData.message || "Could not read this webpage.");
        }
        reportFile = new File([researchData.markdown], researchData.fileName, {
          type: "text/markdown",
        });
        sourceUrl = researchData.sourceUrl || url;
      }

      const formData = new FormData();
      formData.append("file", reportFile);
      formData.append("sourceUrl", sourceUrl);
      const saveResponse = await fetch("/api/documents", {
        method: "POST",
        body: formData,
      });
      const saveData = await saveResponse.json();
      if (!saveResponse.ok || !saveData.success) {
        throw new Error(saveData.message || "Could not add the webpage to Documents.");
      }

      setMessage("Webpage added to Documents.");
      setShowResearchDialog(false);
      setWebpageUrl("");
      await loadDocuments();
    } catch (error) {
      setResearchError(error instanceof Error ? error.message : "Could not add this webpage.");
    } finally {
      setImportingWebpage(false);
    }
  }

  function getDriveFilename(file: DriveFile) {
    const extensions: Record<string, string> = {
      "application/vnd.google-apps.document": "txt",
      "application/vnd.google-apps.spreadsheet": "txt",
      "application/vnd.google-apps.presentation": "pdf",
      "application/vnd.google-apps.drawing": "pdf",
    };
    const extension = extensions[file.mimeType];
    if (extension) return `${file.name.replace(/\.[^.]+$/, "")}.${extension}`;
    return file.name;
  }

  function isDriveFileSupported(file: DriveFile) {
    const supportedGoogleTypes = new Set([
      "application/vnd.google-apps.document",
      "application/vnd.google-apps.spreadsheet",
      "application/vnd.google-apps.presentation",
      "application/vnd.google-apps.drawing",
    ]);
    const extension = file.name.split(".").pop()?.toLowerCase();
    return supportedGoogleTypes.has(file.mimeType) ||
      ["pdf", "docx", "txt", "md", "markdown"].includes(extension || "");
  }

  async function importDriveFiles() {
    const selectedFiles = driveFiles.filter((file) => selectedDriveIds.includes(file.id));
    if (selectedFiles.length === 0) return;

    try {
      setImportingDrive(true);
      setMessage("");
      setError("");
      for (const driveFile of selectedFiles) {
        const downloadResponse = await fetch(
          `/api/drive/download?id=${encodeURIComponent(driveFile.id)}`
        );
        if (!downloadResponse.ok) {
          const data = await downloadResponse.json();
          throw new Error(data.message || `Could not download ${driveFile.name}.`);
        }

        const blob = await downloadResponse.blob();
        const file = new File([blob], getDriveFilename(driveFile), {
          type: blob.type || "application/octet-stream",
        });
        const formData = new FormData();
        formData.append("file", file);
        const uploadResponse = await fetch("/api/documents", {
          method: "POST",
          body: formData,
        });
        const result = await uploadResponse.json();
        if (!uploadResponse.ok || !result.success) {
          throw new Error(result.message || `Could not import ${driveFile.name}.`);
        }
      }

      setSelectedDriveIds([]);
      setMessage(`${selectedFiles.length} document(s) imported from Google Drive.`);
      setShowDriveDialog(false);
      await loadDocuments();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not import Drive documents.");
    } finally {
      setImportingDrive(false);
    }
  }

  async function loadMemoryQuestions() {
    try {
      const response = await fetch("/api/memory", { cache: "no-store" });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not load chats.");
      }

      setChats(data.chats || []);
    } catch (error) {
      console.error("LOAD MEMORY ERROR:", error);
    }
  }

  async function deleteChat(id: string) {
    try {
      const response = await fetch(`/api/memory?chatId=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not delete chat.");
      }

      setChats((previous) => previous.filter((chat) => chat.id !== id));
      if (id === chatId) {
        startNewChat();
      }
    } catch (error: any) {
      setError(error.message || "Could not delete chat.");
    }
  }

  function openChat(chat: ChatSession) {
    setChatId(chat.id);
    setMessages(chat.turns);
    setPrompt("");
    setError("");
  }

  function startNewChat() {
    setChatId(crypto.randomUUID());
    setMessages([]);
    setPrompt("");
    setMessage("");
    setError("");
  }

  async function loadDocuments() {
    try {
      setLoadingDocuments(true);
      setError("");

      const response = await fetch("/api/documents/list", {
        method: "GET",
        cache: "no-store",
      });

      const responseText = await response.text();

      if (!responseText.trim()) {
        throw new Error(
          `The server returned an empty response (${response.status}).`
        );
      }

      let data;

      try {
        data = JSON.parse(responseText);
      } catch {
        console.error("Invalid JSON from /api/documents/list:", responseText);

        throw new Error(
          `The server returned invalid JSON (${response.status}).`
        );
      }

      if (!response.ok) {
        throw new Error(data.message || "Could not load documents.");
      }

      setDocuments(data.documents || []);
    } catch (error: any) {
      console.error("LOAD DOCUMENTS ERROR:", error);

      setError(
        error?.message || "Something went wrong while loading documents."
      );
    } finally {
      setLoadingDocuments(false);
    }
  }

  async function deleteDocument(document: DocumentItem) {
    if (!window.confirm(`Delete "${document.name}", its extracted knowledge, and related chat history?`)) {
      return;
    }

    try {
      setDeletingDocumentId(document._id);
      setError("");
      setMessage("");
      const response = await fetch(
        `/api/documents?id=${encodeURIComponent(document._id)}`,
        { method: "DELETE" }
      );
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || "Could not delete this document.");
      }

      setDocuments((current) =>
        current.filter((item) => item._id !== document._id)
      );
      const deletedMemoryIds = new Set<string>(data.deletedMemoryIds || []);
      setChats((current) =>
        current.flatMap((chat) => {
          const turns = chat.turns.filter((turn) => !deletedMemoryIds.has(turn.id));
          return turns.length > 0 ? [{ ...chat, turns }] : [];
        })
      );
      setMessages((current) =>
        current.filter((turn) => !deletedMemoryIds.has(turn.id))
      );
      setMessage(`Deleted "${document.name}".`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not delete this document.");
    } finally {
      setDeletingDocumentId("");
    }
  }

  function handleFileChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    if (uploading) return;
    const selectedFiles = Array.from(event.target.files || []);

    if (selectedFiles.length === 0) {
      return;
    }

    setMessage("");
    setError("");

    const allowedExtensions = [
      ".pdf",
      ".docx",
      ".txt",
      ".md",
      ".markdown",
      ".jpg",
      ".jpeg",
      ".png",
      ".webp",
      ".gif",
    ];

    const validFiles = selectedFiles.filter((file) => {
      const name = file.name.toLowerCase();

      return allowedExtensions.some((extension) =>
        name.endsWith(extension)
      );
    });

    if (validFiles.length !== selectedFiles.length) {
      setError(
        "Supported formats: PDF, DOCX, TXT, Markdown, JPG, PNG, WebP, and GIF."
      );
    }

    setFiles((previousFiles) => {
      const existingNames = new Set(
        previousFiles.map((file) => file.name)
      );

      const newFiles = validFiles.filter(
        (file) => !existingNames.has(file.name)
      );

      return [...previousFiles, ...newFiles];
    });

    event.target.value = "";
  }

  function removeFile(index: number) {
    setFiles((previousFiles) =>
      previousFiles.filter((_, fileIndex) => fileIndex !== index)
    );
  }

  async function uploadDocuments() {
    if (files.length === 0) {
      setError("Please select at least one document.");
      return;
    }

    try {
      setUploading(true);
      setMessage("");
      setError("");

      for (const file of files) {
        const formData = new FormData();

        formData.append("file", file);

        const response = await fetch("/api/documents", {
          method: "POST",
          body: formData,
        });

        const responseText = await response.text();

        console.log(
          `Upload response for ${file.name}:`,
          response.status,
          responseText
        );

        if (!responseText.trim()) {
          throw new Error(
            `The server returned an empty response while uploading "${file.name}". Status: ${response.status}`
          );
        }

        let data;

        try {
          data = JSON.parse(responseText);
        } catch {
          console.error(
            `Invalid JSON returned while uploading ${file.name}:`,
            responseText
          );

          throw new Error(
            `The server returned invalid JSON while uploading "${file.name}". Status: ${response.status}`
          );
        }

        if (!response.ok || !data.success) {
          setError(
            `${file.name}: ${data.message || `Upload failed (HTTP ${response.status}).`}`
          );
          return;
        }

        setFiles((currentFiles) =>
          currentFiles.filter((currentFile) => currentFile !== file)
        );
      }

      setFiles([]);

      setMessage(
        "Document(s) uploaded and knowledge extracted successfully."
      );

      await loadDocuments();
    } catch (error: any) {
      console.error("UPLOAD ERROR:", error);

      setError(
        error?.message ||
          "Something went wrong while uploading the document."
      );
    } finally {
      setUploading(false);
    }
  }

  async function askBrainVault() {
    if (!prompt.trim()) {
      setError("Please enter a question.");
      return;
    }

    const activeChatId = chatId || crypto.randomUUID();
    if (!chatId) {
      setChatId(activeChatId);
    }

    try {
      setAsking(true);
      setMessage("");
      setError("");

      const response = await fetch("/api/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: prompt.trim(),
          chatId: activeChatId,
        }),
      });

      const responseText = await response.text();

      console.log(
        "Ask response:",
        response.status,
        responseText
      );

      if (!responseText.trim()) {
        throw new Error(
          `The server returned an empty response. Status: ${response.status}`
        );
      }

      let data;

      try {
        data = JSON.parse(responseText);
      } catch {
        console.error(
          "Invalid JSON returned from /api/ask:",
          responseText
        );

        throw new Error(
          `The server returned invalid JSON. Status: ${response.status}`
        );
      }

      if (!response.ok) {
        throw new Error(
          data.message || "Could not get an answer."
        );
      }

      const turn = {
        id: crypto.randomUUID(),
        question: prompt.trim(),
        answer: data.answer || "No answer was returned.",
        sources: data.sources || [],
        lastAskedAt: new Date().toISOString(),
        timesAsked: 1,
      };

      setMessages((previous) => [...previous, turn]);
      setPrompt("");

      if (data.fromMemory) {
          setMessage("Answer loaded from memory.");
      }

      await loadMemoryQuestions();
    } catch (error: any) {
      console.error("ASK ERROR:", error);

      setError(
        error?.message ||
          "Something went wrong while asking BrainVault."
      );
    } finally {
      setAsking(false);
    }
  }

  function truncateLabel(label: string, maxLength = 24) {
    if (label.length <= maxLength) {
      return label;
    }

    return `${label.slice(0, Math.max(0, maxLength - 1))}...`;
  }

  function formatFileSize(bytes: number) {
    if (!bytes) {
      return "0 KB";
    }

    if (bytes < 1024) {
      return `${bytes} B`;
    }

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function getDocumentType(document: DocumentItem) {
    const extension = document.name.split(".").pop()?.toLowerCase();

    if (extension === "jpeg") return "JPG";
    if (extension && ["jpg", "png", "webp", "gif"].includes(extension)) {
      return extension.toUpperCase();
    }

    if (extension === "markdown") {
      return "MD";
    }

    if (extension === "docx") {
      return "DOC";
    }

    if (extension === "txt" || extension === "md" || extension === "pdf") {
      return extension.toUpperCase();
    }

    return "DOC";
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        background: colors.bg,
        fontFamily: fontStack,
        display: "flex",
        alignItems: "stretch",
      }}
    >
      {/* MOBILE BACKDROP */}
      <div
        className={`wm-backdrop${mobileSidebarOpen ? " open" : ""}`}
        onClick={() => setMobileSidebarOpen(false)}
      />

      {/* LEFT SIDEBAR: Library + Chats */}
      <aside
        className={`wm-sidebar${mobileSidebarOpen ? " open" : ""}`}
        style={{
          background: colors.sidebarBg,
          borderRight: `1px solid ${colors.border}`,
          padding: "16px 14px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "2px 4px 6px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <div
              style={{
                width: "26px",
                height: "26px",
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
            <span
              style={{
                fontSize: "15px",
                fontWeight: 700,
                color: colors.text,
                letterSpacing: "-0.015em",
              }}
            >
              BrainVault
            </span>
          </div>
          <button
            type="button"
            className="wm-mobile-only"
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="Close sidebar"
            style={{
              border: 0,
              background: "transparent",
              color: colors.textMuted,
              fontSize: "20px",
              lineHeight: 1,
              cursor: "pointer",
              padding: "2px 6px",
            }}
          >
            ×
          </button>
        </div>

        <Link
          href="/library"
          onClick={() => setMobileSidebarOpen(false)}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "9px 10px",
            borderRadius: "8px",
            textDecoration: "none",
            color: colors.text,
            fontSize: "13.5px",
            fontWeight: 500,
            background: colors.surface,
            border: `1px solid ${colors.border}`,
          }}
        >
          <span>📚 Library</span>
          <span
            style={{
              fontSize: "11.5px",
              color: colors.textMuted,
              background: colors.surfaceSubtle,
              padding: "2px 7px",
              borderRadius: "999px",
              fontWeight: 600,
            }}
          >
            {documents.length}
          </span>
        </Link>

        <ChatHistory
          chats={chats}
          chatId={chatId}
          onNewChat={() => {
            startNewChat();
            setMobileSidebarOpen(false);
          }}
          onOpenChat={(chat) => {
            openChat(chat);
            setMobileSidebarOpen(false);
          }}
          onDeleteChat={(id) => setConfirmDeleteChatId(id)}
        />
      </aside>

      {/* MAIN WORKSPACE */}
      <div className="wm-main-content">
        <div className="wm-column">
          {/* HEADER */}
          <div
            style={{
              marginBottom: "20px",
              paddingBottom: "16px",
              borderBottom: `1px solid ${colors.border}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button
                type="button"
                className="wm-mobile-only"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Open menu"
                style={{
                  ...ghostButtonStyle,
                  padding: "6px 10px",
                  fontSize: "16px",
                }}
              >
                ☰
              </button>
              <div>
                <h1
                  style={{
                    margin: 0,
                    fontSize: "20px",
                    fontWeight: 700,
                    color: colors.text,
                    letterSpacing: "-0.02em",
                  }}
                >
                  Knowledge Assistant
                </h1>
                <p
                  style={{
                    margin: "4px 0 0",
                    fontSize: "13.5px",
                    color: colors.textMuted,
                  }}
                >
                  Ask questions grounded in your uploaded documents.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowUploadPanel((open) => !open)}
              style={{
                border: "none",
                background: colors.primary,
                color: "#ffffff",
                padding: "8px 14px",
                borderRadius: "8px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {showUploadPanel ? "Close Upload" : "+ Upload Document"}
            </button>
          </div>

          {/* ERROR */}
          {error && (
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "10px",
                background: colors.errorBg,
                color: colors.errorText,
                border: `1px solid ${colors.errorBorder}`,
                padding: "14px 16px",
                borderRadius: "12px",
                marginBottom: "20px",
                fontSize: "14px",
                lineHeight: 1.5,
              }}
            >
              <span style={{ fontWeight: 700 }}>!</span>
              <span>{error}</span>
            </div>
          )}

          {/* MESSAGE */}
          {message && (
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "10px",
                background: colors.successBg,
                color: colors.successText,
                border: `1px solid ${colors.successBorder}`,
                padding: "14px 16px",
                borderRadius: "12px",
                marginBottom: "20px",
                fontSize: "14px",
                lineHeight: 1.5,
              }}
            >
              <span>{message}</span>
            </div>
          )}

          {/* UPLOAD SECTION */}
          {showUploadPanel && (
            <section style={cardStyle}>
            <h2 style={sectionTitleStyle}>Upload Documents</h2>

            <p style={sectionSubtitleStyle}>
              Upload documents or images. AI describes images and extracts supported knowledge from your files.
            </p>

            <label
              htmlFor="file-upload"
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                border: `1.5px dashed ${colors.borderStrong}`,
                borderRadius: "12px",
                padding: "28px 16px",
                marginBottom: files.length > 0 ? "20px" : "24px",
                cursor: uploading ? "not-allowed" : "pointer",
                opacity: uploading ? 0.6 : 1,
                background: colors.surfaceSubtle,
                textAlign: "center",
                transition: "border-color 0.15s ease, background 0.15s ease",
              }}
            >
              <span style={{ fontSize: "14px", fontWeight: 600, color: colors.text }}>
                Click to choose files
              </span>
              <span style={{ fontSize: "12px", color: colors.textFaint }}>
                PDF, DOCX, TXT, MD, MARKDOWN, JPG, PNG, WEBP, GIF
              </span>
              <input
                id="file-upload"
                type="file"
                multiple
                disabled={uploading}
                accept=".pdf,.docx,.txt,.md,.markdown,.jpg,.jpeg,.png,.webp,.gif"
                onChange={handleFileChange}
                style={{ display: "none" }}
              />
            </label>

            {files.length > 0 && (
              <div style={{ marginBottom: "22px" }}>
                <h3
                  style={{
                    fontSize: "13px",
                    fontWeight: 700,
                    color: colors.textMuted,
                    textTransform: "uppercase",
                    letterSpacing: "0.03em",
                    marginBottom: "10px",
                  }}
                >
                  Selected Files ({files.length})
                </h3>

                {files.map((file, index) => (
                  <div
                    key={`${file.name}-${index}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "15px",
                      padding: "12px 14px",
                      background: colors.surfaceSubtle,
                      border: `1px solid ${colors.border}`,
                      borderRadius: "10px",
                      marginBottom: "8px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                      <div style={{ minWidth: 0 }}>
                        <strong
                          style={{
                            display: "block",
                            fontSize: "14px",
                            color: colors.text,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            maxWidth: "360px",
                          }}
                        >
                          {file.name}
                        </strong>

                        <div
                          style={{
                            fontSize: "12px",
                            color: colors.textMuted,
                            marginTop: "2px",
                          }}
                        >
                          {formatFileSize(file.size)}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeFile(index)}
                      disabled={uploading}
                      style={{
                        border: "none",
                        background: colors.dangerBg,
                        color: colors.danger,
                        padding: "7px 12px",
                        borderRadius: "8px",
                        fontSize: "13px",
                        fontWeight: 600,
                        cursor: uploading ? "not-allowed" : "pointer",
                        flexShrink: 0,
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={uploadDocuments}
              disabled={uploading || files.length === 0}
              style={{
                border: "none",
                background:
                  uploading || files.length === 0
                    ? colors.disabled
                    : colors.primary,
                color: "white",
                padding: "12px 24px",
                borderRadius: "10px",
                fontSize: "14px",
                fontWeight: 600,
                cursor:
                  uploading || files.length === 0
                    ? "not-allowed"
                    : "pointer",
                boxShadow:
                  uploading || files.length === 0
                    ? "none"
                    : "0 6px 14px rgba(17,24,39,0.12)",
                transition: "background 0.15s ease, box-shadow 0.15s ease",
              }}
            >
              {uploading ? "Processing..." : "Upload Documents"}
            </button>

            {uploading && (
              <div
                style={{
                  marginTop: "16px",
                  padding: "14px 16px",
                  borderRadius: "10px",
                  background: colors.surfaceSubtle,
                  border: `1px solid ${colors.border}`,
                  display: "grid",
                  gap: "8px",
                }}
              >
                {[
                  "Reading & chunking documents",
                  "Extracting entities",
                  "Building relations & knowledge graph",
                  "Saving to BrainVault",
                ].map((label, idx) => {
                  const isDone = idx < uploadStep;
                  const isCurrent = idx === uploadStep;
                  return (
                    <div
                      key={label}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        fontSize: "13px",
                        fontWeight: isCurrent ? 600 : 400,
                        color: isDone
                          ? colors.successText
                          : isCurrent
                            ? colors.text
                            : colors.textFaint,
                      }}
                    >
                      <span
                        style={{
                          width: "18px",
                          height: "18px",
                          borderRadius: "50%",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "11px",
                          fontWeight: 700,
                          background: isDone
                            ? colors.successBg
                            : isCurrent
                              ? colors.primary
                              : colors.border,
                          color: isDone
                            ? colors.successText
                            : isCurrent
                              ? "#ffffff"
                              : colors.textMuted,
                          flexShrink: 0,
                        }}
                      >
                        {isDone ? "✓" : idx + 1}
                      </span>
                      <span>
                        {label}
                        {isCurrent ? "..." : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            </section>
          )}

          {/* EMPTY STATE */}
          {messages.length === 0 && !asking && !showUploadPanel && (
            <div className="wm-empty">
              <h2 style={{ margin: 0, fontSize: "26px", color: colors.text, letterSpacing: "-0.02em" }}>
                What would you like to know?
              </h2>
              <p style={{ margin: "8px 0 20px", fontSize: "14px", color: colors.textMuted }}>
                {!loadingDocuments && documents.length === 0
                  ? "Upload a document first, then ask questions about it."
                  : "Answers come from the documents in your library."}
              </p>
              <div className="wm-chips">
                {[
                  "Summarize my documents",
                  "What are the key topics?",
                  "How are the main ideas connected?",
                ].map((example) => (
                  <button key={example} type="button" onClick={() => setPrompt(example)} style={ghostButtonStyle}>
                    {example}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* CONVERSATION */}
          {(messages.length > 0 || asking) && (
            <div aria-live="polite">
              {messages.map((turn) => (
                <div key={turn.id} style={{ marginBottom: "24px" }}>
                  <div className="wm-question" style={{ background: colors.primarySoft, color: colors.text }}>
                    {turn.question}
                  </div>
                  <div style={{ ...cardStyle, marginBottom: 0 }}>
                    <div style={{ fontSize: "12.5px", fontWeight: 700, color: colors.primary, marginBottom: "8px" }}>
                      BrainVault
                    </div>
                    <div className="wm-answer" style={{ color: colors.text }}>{turn.answer}</div>
                    {turn.sources && turn.sources.length > 0 && (
                      <details style={{ marginTop: "14px", fontSize: "13px", color: colors.textMuted }}>
                        <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                          Sources ({turn.sources.length})
                        </summary>
                        <ul style={{ margin: "8px 0 0", paddingLeft: "18px", lineHeight: 1.7 }}>
                          {turn.sources.map((source, index) => (
                            <li key={index}>
                              {source.documentName},{" "}
                              {typeof source.chunkIndex === "number"
                                ? `part ${source.chunkIndex + 1}`
                                : "ask again to refresh part details"}{" "}
                              (score: {source.score})
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                </div>
              ))}
              {asking && (
                <>
                  <div className="wm-question" style={{ background: colors.primarySoft, color: colors.text }}>
                    {prompt.trim()}
                  </div>
                  <p className="wm-thinking" style={{ color: colors.textMuted }}>Searching your documents…</p>
                </>
              )}
            </div>
          )}
          <div ref={endRef} />

          {/* COMPOSER */}
          <div className="wm-composer-dock" style={{ background: colors.bg }}>
            <div
              className="wm-composer"
              style={{ background: colors.surface, border: `1px solid ${colors.borderStrong}`, boxShadow: shadowCard }}
            >
              <textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    if (!asking && prompt.trim()) askBrainVault();
                  }
                }}
                disabled={asking}
                aria-label="Your question"
                placeholder="Ask about your documents"
                rows={2}
                style={{ fontFamily: fontStack, color: colors.text }}
              />
              <button
                type="button"
                onClick={askBrainVault}
                disabled={asking || !prompt.trim()}
                style={{
                  border: "none",
                  background: asking || !prompt.trim() ? colors.disabled : colors.primary,
                  color: "#ffffff",
                  padding: "10px 20px",
                  borderRadius: "9px",
                  fontSize: "13.5px",
                  fontWeight: 600,
                  cursor: asking || !prompt.trim() ? "not-allowed" : "pointer",
                }}
              >
                {asking ? "Thinking…" : "Ask"}
              </button>
            </div>
            <div style={{ fontSize: "11.5px", color: colors.textFaint, marginTop: "6px", textAlign: "center" }}>
              Press Enter to send, Shift + Enter for a new line
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteChatId !== null}
        title="Delete chat?"
        description="This will permanently delete this chat conversation."
        confirmLabel="Delete chat"
        loading={deletingChat}
        onCancel={() => setConfirmDeleteChatId(null)}
        onConfirm={async () => {
          if (!confirmDeleteChatId) return;
          setDeletingChat(true);
          try {
            await deleteChat(confirmDeleteChatId);
            setConfirmDeleteChatId(null);
          } finally {
            setDeletingChat(false);
          }
        }}
      />
    </main>
  );

}