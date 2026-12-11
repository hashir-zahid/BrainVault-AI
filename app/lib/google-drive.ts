import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";

const TOKEN_COOKIE = "brainvault_google_drive";

type DriveTokens = {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
};

export function isGoogleDriveConfigured() {
  return Boolean(
    process.env.GOOGLE_DRIVE_CLIENT_ID &&
      process.env.GOOGLE_DRIVE_CLIENT_SECRET &&
      process.env.GOOGLE_DRIVE_TOKEN_SECRET &&
      process.env.GOOGLE_DRIVE_TOKEN_SECRET.length >= 32
  );
}

export function getGoogleDriveConfig(origin: string) {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  const tokenSecret = process.env.GOOGLE_DRIVE_TOKEN_SECRET;

  if (!clientId || !clientSecret || !tokenSecret || tokenSecret.length < 32) {
    throw new Error(
      "Google Drive is not configured. Set GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, and a GOOGLE_DRIVE_TOKEN_SECRET of at least 32 characters."
    );
  }

  return {
    clientId,
    clientSecret,
    tokenSecret,
    redirectUri:
      process.env.GOOGLE_DRIVE_REDIRECT_URI ||
      `${origin}/api/drive/callback`,
  };
}

function cookieOptions(maxAge: number) {
  return [
    `${TOKEN_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    ...(process.env.NODE_ENV === "production" ? ["Secure"] : []),
  ];
}

export function createDriveCookie(tokens: DriveTokens) {
  const { tokenSecret } = getGoogleDriveConfig("http://localhost");
  const key = createHash("sha256").update(tokenSecret).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(tokens), "utf8"),
    cipher.final(),
  ]);
  const value = [iv, cipher.getAuthTag(), encrypted]
    .map((part) => part.toString("base64url"))
    .join(".");

  return [
    `${TOKEN_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=2592000",
    ...(process.env.NODE_ENV === "production" ? ["Secure"] : []),
  ].join("; ");
}

export function clearDriveCookie() {
  return [...cookieOptions(0)].join("; ");
}

export function readDriveTokens(request: NextRequest): DriveTokens | null {
  const value = request.cookies.get(TOKEN_COOKIE)?.value;
  if (!value) return null;

  try {
    const [ivValue, tagValue, encryptedValue] = value.split(".");
    if (!ivValue || !tagValue || !encryptedValue) return null;

    const { tokenSecret } = getGoogleDriveConfig(request.nextUrl.origin);
    const decipher = createDecipheriv(
      "aes-256-gcm",
      createHash("sha256").update(tokenSecret).digest(),
      Buffer.from(ivValue, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encryptedValue, "base64url")),
      decipher.final(),
    ]).toString("utf8");

    return JSON.parse(decrypted) as DriveTokens;
  } catch {
    return null;
  }
}

export function createOAuthState() {
  return randomBytes(24).toString("base64url");
}

export function createStateCookie(state: string) {
  return [
    `brainvault_google_drive_state=${state}`,
    "Path=/api/drive/callback",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=300",
    ...(process.env.NODE_ENV === "production" ? ["Secure"] : []),
  ].join("; ");
}

export function clearStateCookie() {
  return [
    "brainvault_google_drive_state=",
    "Path=/api/drive/callback",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    ...(process.env.NODE_ENV === "production" ? ["Secure"] : []),
  ].join("; ");
}

export async function getDriveAccessToken(request: NextRequest) {
  const tokens = readDriveTokens(request);
  if (!tokens) {
    throw new Error("Connect Google Drive before importing documents.");
  }

  if (tokens.expiresAt > Date.now() + 60_000) {
    return { accessToken: tokens.accessToken };
  }
  if (!tokens.refreshToken) {
    throw new Error("Google Drive authorization expired. Reconnect your account.");
  }

  const { clientId, clientSecret } = getGoogleDriveConfig(request.nextUrl.origin);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: tokens.refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  const result = await response.json();

  if (!response.ok || !result.access_token) {
    throw new Error("Google Drive authorization expired. Reconnect your account.");
  }

  const refreshedTokens: DriveTokens = {
    ...tokens,
    accessToken: result.access_token,
    expiresAt: Date.now() + Number(result.expires_in || 3600) * 1000,
  };

  return {
    accessToken: refreshedTokens.accessToken,
    setCookie: createDriveCookie(refreshedTokens),
  };
}