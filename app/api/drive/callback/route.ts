import { NextRequest, NextResponse } from "next/server";
import {
  clearStateCookie,
  createDriveCookie,
  getGoogleDriveConfig,
  readDriveTokens,
} from "../../../lib/google-drive";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const savedState = request.cookies.get("brainvault_google_drive_state")?.value;

  if (!code || !state || !savedState || state !== savedState) {
    const response = NextResponse.redirect(new URL("/?drive=1&driveError=oauth", origin));
    response.headers.append("Set-Cookie", clearStateCookie());
    return response;
  }

  try {
    const config = getGoogleDriveConfig(origin);
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code",
      }),
      cache: "no-store",
    });
    const result = await tokenResponse.json();

    if (!tokenResponse.ok || !result.access_token) {
      throw new Error("Google could not authorize this Drive connection.");
    }

    const existingTokens = readDriveTokens(request);
    const response = NextResponse.redirect(new URL("/", origin));
    response.headers.append(
      "Set-Cookie",
      createDriveCookie({
        accessToken: result.access_token,
        refreshToken: result.refresh_token || existingTokens?.refreshToken,
        expiresAt: Date.now() + Number(result.expires_in || 3600) * 1000,
      })
    );
    response.headers.append("Set-Cookie", clearStateCookie());
    return response;
  } catch (error) {
    console.error("GOOGLE DRIVE OAUTH ERROR:", error);
    const response = NextResponse.redirect(new URL("/?drive=1&driveError=oauth", origin));
    response.headers.append("Set-Cookie", clearStateCookie());
    return response;
  }
}