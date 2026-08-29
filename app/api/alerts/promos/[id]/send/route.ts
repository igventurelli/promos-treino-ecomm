import { NextResponse, type NextRequest } from "next/server";

import { hasDatabaseConfig } from "@/lib/db";
import { sendPromoAlert } from "@/lib/alerts";

type SendAlertRouteProps = {
  params: Promise<{
    id: string;
  }>;
};

function isAuthorized(request: NextRequest) {
  const secret = process.env.ALERTS_DISPATCH_SECRET;

  if (!secret && process.env.NODE_ENV !== "production") return true;
  if (!secret) return false;

  const header = request.headers.get("authorization") || "";
  return header === `Bearer ${secret}`;
}

export async function POST(request: NextRequest, { params }: SendAlertRouteProps) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (!hasDatabaseConfig()) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const { id } = await params;
  const result = await sendPromoAlert(id);

  if (!result.promoFound) {
    return NextResponse.json({ error: "Promo is not eligible for alert delivery.", result }, { status: 404 });
  }

  return NextResponse.json({ ok: true, result });
}
