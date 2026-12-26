
import { NextRequest, NextResponse } from "next/server";
import { verifySession } from "@/lib/session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const user = await verifySession(request);

    if (!user) {
      return NextResponse.json(
        { error: "Not authenticated." },
        { status: 401 }
      );
    }

    return NextResponse.json({
      success: true,
      user,
    });
  } catch (error) {
    console.error("Session lookup error:", error);

    return NextResponse.json(
      { error: "Could not verify your session." },
      { status: 500 }
    );
  }
}
