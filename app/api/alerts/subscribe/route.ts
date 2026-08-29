import { NextResponse, type NextRequest } from "next/server";

import { defaultAlertPreferences } from "@/lib/alert-preferences";
import { hasDatabaseConfig } from "@/lib/db";
import { getFirebasePublicConfig, getFirebaseVapidKey } from "@/lib/firebase-public-config";
import { subscribeToAlerts } from "@/lib/alerts";

export async function POST(request: NextRequest) {
  if (!hasDatabaseConfig()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  if (!getFirebasePublicConfig() || !getFirebaseVapidKey()) {
    return NextResponse.json({ error: "Firebase Web Push is not configured." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const fcmToken = typeof body?.fcmToken === "string" ? body.fcmToken.trim() : "";

  if (!fcmToken) {
    return NextResponse.json({ error: "Missing FCM token." }, { status: 400 });
  }

  const result = await subscribeToAlerts({
    fcmToken,
    installationId: typeof body?.installationId === "string" ? body.installationId : null,
    permission: typeof body?.permission === "string" ? body.permission : null,
    preferences: body?.preferences || defaultAlertPreferences,
    userAgent: request.headers.get("user-agent"),
  });

  return NextResponse.json({ ok: true, ...result });
}
