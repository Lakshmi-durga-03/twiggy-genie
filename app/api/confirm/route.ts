import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth";
import { verifySession } from "@/lib/session";
import {
  placeOrder,
  PlaceOrderError,
} from "@/lib/place-order";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const sessionUser = await verifySession(request);
  const bearerUser = sessionUser ? null : verifyToken(request);

  const userId = sessionUser?.id ?? bearerUser?.sub;

  if (!userId) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 }
    );
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid JSON body" },
      { status: 400 }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { success: false, message: "Invalid request body" },
      { status: 400 }
    );
  }

  const {
    confirmationId,
    highValueConfirmed,
    budgetConfirmed,
  } = body as {
    confirmationId?: unknown;
    highValueConfirmed?: unknown;
    budgetConfirmed?: unknown;
  };

  if (
    typeof confirmationId !== "string" ||
    !confirmationId.trim()
  ) {
    return NextResponse.json(
      { success: false, message: "Confirmation ID is required" },
      { status: 400 }
    );
  }

  try {
    const result = await placeOrder({
      userId,
      confirmationId: confirmationId.trim(),
      budgetConfirmed: budgetConfirmed === true,
      highValueConfirmed: highValueConfirmed === true,
    });

    return NextResponse.json({
      success: true,
      message: "Order placed successfully",
      order: {
        id: result.orderId,
        status: "placed",
        totalAmount: result.totalAmount,
        items: result.itemCount,
      },
    });
  } catch (error) {
    if (error instanceof PlaceOrderError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
          ...error.details,
        },
        { status: error.status }
      );
    }

    console.error("Order confirmation failed:", error);

    return NextResponse.json(
      { success: false, message: "Unable to place order" },
      { status: 500 }
    );
  }
}