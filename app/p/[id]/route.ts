import { NextResponse } from "next/server";

import { getPromoRedirectUrl } from "@/lib/promos";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const productUrl = await getPromoRedirectUrl(id);

  if (!productUrl) {
    return new NextResponse("Promo nao encontrada", { status: 404 });
  }

  let destination: URL;

  try {
    destination = new URL(productUrl);
  } catch {
    return new NextResponse("URL da promo invalida", { status: 422 });
  }

  if (destination.protocol !== "http:" && destination.protocol !== "https:") {
    return new NextResponse("URL da promo invalida", { status: 422 });
  }

  return NextResponse.redirect(destination, 302);
}
