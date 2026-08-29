import { NextResponse } from "next/server";

import { hasDatabaseConfig } from "@/lib/db";
import { unsubscribeFromAlerts } from "@/lib/alerts";

export async function DELETE(request: Request) {
  if (!hasDatabaseConfig()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const fcmToken = typeof body?.fcmToken === "string" ? body.fcmToken.trim() : "";

  if (!fcmToken) {
    return NextResponse.json({ error: "Missing FCM token." }, { status: 400 });
  }

  const removed = await unsubscribeFromAlerts(fcmToken);

  return NextResponse.json({ ok: true, removed });
}
