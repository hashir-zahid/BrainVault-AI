import { NextRequest, NextResponse } from "next/server";
import { getDriveAccessToken } from "../../../lib/google-drive";

export const runtime = "nodejs";

const GOOGLE_EXPORTS: Record<string, { mimeType: string; extension: string }> = {
  "application/vnd.google-apps.document": { mimeType: "text/plain", extension: "txt" },
  "application/vnd.google-apps.spreadsheet": { mimeType: "text/csv", extension: "txt" },
  "application/vnd.google-apps.presentation": { mimeType: "application/pdf", extension: "pdf" },
  "application/vnd.google-apps.drawing": { mimeType: "application/pdf", extension: "pdf" },
};
const SUPPORTED_EXTENSIONS = new Set(["pdf", "docx", "txt", "md", "markdown"]);
const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024;

function safeFilename(name: string) {
  return name.replace(/[\\/:*?"<>|\r\n]/g, "_").trim() || "drive-document";
}

export async function GET(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ message: "A Drive file ID is required." }, { status: 400 });
    }

    const { accessToken, setCookie } = await getDriveAccessToken(request);
    const authorization = { Authorization: `Bearer ${accessToken}` };
    const metadataResponse = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType,size`,
      { headers: authorization, cache: "no-store" }
    );
    const metadata = await metadataResponse.json();
    if (!metadataResponse.ok) {
      return NextResponse.json(
        { message: metadata.error?.message || "Could not access this Drive file." },
        { status: metadataResponse.status }
      );
    }

    const exportInfo = GOOGLE_EXPORTS[metadata.mimeType];
    let filename = safeFilename(metadata.name || "drive-document");
    let downloadUrl: string;

    if (exportInfo) {
      filename = `${filename.replace(/\.[^.]+$/, "")}.${exportInfo.extension}`;
      downloadUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/export?mimeType=${encodeURIComponent(exportInfo.mimeType)}`;
    } else {
      const extension = filename.split(".").pop()?.toLowerCase() || "";
      if (!SUPPORTED_EXTENSIONS.has(extension)) {
        return NextResponse.json(
          { message: "This file type is not supported. Use PDF, DOCX, TXT, Markdown, or a Google Docs, Sheets, or Slides file." },
          { status: 415 }
        );
      }
      if (Number(metadata.size || 0) > MAX_DOWNLOAD_BYTES) {
        return NextResponse.json({ message: "This file is larger than the 50 MB import limit." }, { status: 413 });
      }
      downloadUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`;
    }

    const fileResponse = await fetch(downloadUrl, {
      headers: authorization,
      cache: "no-store",
    });
    if (!fileResponse.ok || !fileResponse.body) {
      const errorBody = await fileResponse.json().catch(() => null);
      return NextResponse.json(
        { message: errorBody?.error?.message || "Could not download this Drive file." },
        { status: fileResponse.status || 502 }
      );
    }

    const size = Number(fileResponse.headers.get("content-length") || 0);
    if (size > MAX_DOWNLOAD_BYTES) {
      return NextResponse.json({ message: "This file is larger than the 50 MB import limit." }, { status: 413 });
    }

    const headers = new Headers({
      "Content-Type": exportInfo?.mimeType || metadata.mimeType || "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    });
    if (setCookie) headers.append("Set-Cookie", setCookie);
    return new Response(fileResponse.body, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not download this Drive file.";
    return NextResponse.json({ message }, { status: 401 });
  }
}