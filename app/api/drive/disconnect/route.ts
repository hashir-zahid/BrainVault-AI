import { NextResponse } from "next/server";
import { clearDriveCookie } from "../../../lib/google-drive";

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.headers.append("Set-Cookie", clearDriveCookie());
  return response;
}