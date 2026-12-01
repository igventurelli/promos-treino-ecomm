import { NextResponse } from "next/server";

const correfyUrl = "https://kiwify.app/Qtv4J5B?afid=rxyBX2Ux";

export function GET() {
  return NextResponse.redirect(correfyUrl, 302);
}
