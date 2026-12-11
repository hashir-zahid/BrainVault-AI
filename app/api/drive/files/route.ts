import { NextRequest, NextResponse } from "next/server";
import {
  getDriveAccessToken,
  isGoogleDriveConfigured,
} from "../../../lib/google-drive";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!isGoogleDriveConfigured()) {
    return NextResponse.json({ configured: false, connected: false, files: [] });
  }

  try {
    const { accessToken, setCookie } = await getDriveAccessToken(request);
    const query = new URLSearchParams({
      q: "trashed = false and mimeType != 'application/vnd.google-apps.folder'",
      pageSize: "100",
      orderBy: "modifiedTime desc",
      fields: "files(id,name,mimeType,size,modifiedTime)",
    });
    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files?${query}`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" }
    );
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error?.message || "Could not list Google Drive files.");
    }

    const nextResponse = NextResponse.json({
      configured: true,
      connected: true,
      files: result.files || [],
    });
    if (setCookie) nextResponse.headers.append("Set-Cookie", setCookie);
    return nextResponse;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load Drive files.";
    const status = message.startsWith("Connect Google Drive") ? 200 : 502;
    return NextResponse.json(
      { configured: true, connected: false, files: [], message },
      { status }
    );
  }
}