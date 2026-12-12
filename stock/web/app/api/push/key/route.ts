import { NextResponse } from "next/server";
import { vapidKeys } from "@/lib/push";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ key: vapidKeys().publicKey });
}
