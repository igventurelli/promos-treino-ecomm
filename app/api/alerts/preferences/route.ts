import { NextResponse } from "next/server";

import { hasDatabaseConfig } from "@/lib/db";
import { updateAlertPreferences } from "@/lib/alerts";

export async function PATCH(request: Request) {
  if (!hasDatabaseConfig()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const fcmToken = typeof body?.fcmToken === "string" ? body.fcmToken.trim() : "";

  if (!fcmToken) {
    return NextResponse.json({ error: "Missing FCM token." }, { status: 400 });
  }

  const result = await updateAlertPreferences(fcmToken, body?.preferences || {});

  if (!result.found) {
    return NextResponse.json({ error: "Alert subscription was not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, preferences: result.preferences });
}
