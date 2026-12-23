
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { pool } from "@/lib/db";
import { verifyToken } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const user = verifyToken(request);

  if (!user) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 }
    );
  }

  try {
    const cartResult = await pool.query(
      `SELECT id, status, created_at, updated_at
       FROM carts
       WHERE user_id = $1 AND status = 'active'
       ORDER BY created_at DESC
       LIMIT 1`,
      [user.sub]
    );

    let cart = cartResult.rows[0];

    if (!cart) {
      const cartId = randomUUID();

      const newCart = await pool.query(
        `INSERT INTO carts (id, user_id)
         VALUES ($1, $2)
         RETURNING id, status, created_at, updated_at`,
        [cartId, user.sub]
      );

      cart = newCart.rows[0];
    }

    const itemsResult = await pool.query(
      `SELECT
         ci.id AS cart_item_id,
         ci.dish_id,
         ci.quantity,
         d.name AS dish_name,
         d.price,
         d.veg_type,
         d.allergens,
         r.name AS restaurant_name,
         (d.price * ci.quantity) AS subtotal
       FROM cart_items ci
       JOIN dishes d ON ci.dish_id = d.id
       JOIN restaurants r ON d.restaurant_id = r.id
       WHERE ci.cart_id = $1
       ORDER BY ci.id`,
      [cart.id]
    );

    const total = itemsResult.rows.reduce(
      (sum, item) => sum + Number(item.subtotal),
      0
    );

    return NextResponse.json({
      success: true,
      cart: {
        ...cart,
        items: itemsResult.rows,
        total,
      },
    });
  } catch (error) {
    console.error("Get cart failed:", error);

    return NextResponse.json(
      { success: false, message: "Unable to retrieve cart" },
      { status: 500 }
    );
  }
}
