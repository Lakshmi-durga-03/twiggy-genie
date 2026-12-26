
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { verifyToken } from "@/lib/auth";
import { verifySession } from "@/lib/session";

export const runtime = "nodejs";

// Each order stage lasts 30 seconds.
const STAGE_DURATION_MS = 30 * 1000;

const nextStatus: Record<string, string> = {
  placed: "accepted",
  accepted: "preparing",
  preparing: "out_for_delivery",
  out_for_delivery: "delivered",
};

// GET: Track orders and automatically advance their status.
export async function GET(request: NextRequest) {
  const sessionUser = await verifySession(request);
  const bearerUser = sessionUser ? null : verifyToken(request);
  const userId = sessionUser?.id ?? bearerUser?.sub;

  if (!userId) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 }
    );
  }
  const orderId = new URL(request.url).searchParams.get("orderId");

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock only this user's orders to prevent concurrent status updates.
    const lockedOrders = await client.query(
      `SELECT id, status, updated_at
       FROM orders
       WHERE user_id = $1
         AND ($2::text IS NULL OR id = $2)
       FOR UPDATE`,
      [userId, orderId?.trim() || null]
    );

    if (orderId && lockedOrders.rows.length === 0) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        { success: false, message: "Order not found" },
        { status: 404 }
      );
    }

    // Advance an order by one stage when 30 seconds have passed.
    for (const order of lockedOrders.rows) {
      const next = nextStatus[order.status];

      if (!next) {
        continue;
      }

      const elapsed =
        Date.now() - new Date(order.updated_at).getTime();

      if (elapsed >= STAGE_DURATION_MS) {
        await client.query(
          `UPDATE orders
           SET status = $1, updated_at = NOW()
           WHERE id = $2 AND user_id = $3`,
          [next, order.id, userId]
        );
      }
    }

    // Return the latest order information.
    const result = await client.query(
      `SELECT
         o.id,
         o.status,
         o.total_amount,
         o.created_at,
         o.updated_at,
         COUNT(oi.id)::int AS item_count
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = $1
         AND ($2::text IS NULL OR o.id = $2)
       GROUP BY o.id
       ORDER BY o.created_at DESC`,
      [userId, orderId?.trim() || null]
    );

    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      orders: result.rows,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Track orders failed:", error);

    return NextResponse.json(
      { success: false, message: "Unable to track orders" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}

// PATCH: Cancel an eligible order belonging to the authenticated user.
export async function PATCH(request: NextRequest) {
  const sessionUser = await verifySession(request);
  const bearerUser = sessionUser ? null : verifyToken(request);
  const userId = sessionUser?.id ?? bearerUser?.sub;

  if (!userId) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 }
    );
  }

  let body: { orderId?: unknown };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid JSON body" },
      { status: 400 }
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    typeof body.orderId !== "string" ||
    !body.orderId.trim()
  ) {
    return NextResponse.json(
      { success: false, message: "Valid orderId is required" },
      { status: 400 }
    );
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `SELECT id, status
       FROM orders
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [body.orderId.trim(), userId]
    );

    if (result.rows.length === 0) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        { success: false, message: "Order not found" },
        { status: 404 }
      );
    }

    const order = result.rows[0];

    if (!["placed", "accepted"].includes(order.status)) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        {
          success: false,
          message: "This order can no longer be cancelled",
          currentStatus: order.status,
        },
        { status: 409 }
      );
    }

    await client.query(
      `UPDATE orders
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [order.id, userId]
    );

    await client.query(
      `UPDATE carts
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = (
         SELECT cart_id FROM orders WHERE id = $1
       )`,
      [order.id]
    );

    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      message: "Order cancelled successfully",
      order: {
        id: order.id,
        status: "cancelled",
      },
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Cancel order failed:", error);

    return NextResponse.json(
      { success: false, message: "Unable to cancel order" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
