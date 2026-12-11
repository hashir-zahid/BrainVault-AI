import { NextRequest, NextResponse } from "next/server";
import {
  createOAuthState,
  createStateCookie,
  getGoogleDriveConfig,
} from "../../../lib/google-drive";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const config = getGoogleDriveConfig(request.nextUrl.origin);
    const state = createOAuthState();
    const authorizationUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authorizationUrl.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: "code",
      scope: "https://www.googleapis.com/auth/drive.readonly",
      access_type: "offline",
      prompt: "consent",
      state,
    }).toString();

    const response = NextResponse.redirect(authorizationUrl);
    response.headers.append("Set-Cookie", createStateCookie(state));
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google Drive setup failed.";
    return NextResponse.json({ success: false, message }, { status: 503 });
  }
}