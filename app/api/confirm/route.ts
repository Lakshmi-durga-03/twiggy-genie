
import { NextRequest, NextResponse } from "next/server";
import { randomUUID, createHash } from "crypto";
import { pool } from "@/lib/db";
import { verifyToken } from "@/lib/auth";
import { verifySession } from "@/lib/session";

export const runtime = "nodejs";

function createCartHash(
  items: { dish_id: string; quantity: number; price: number }[]
) {
  const normalizedItems = [...items]
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
    .map((item) => ({
      dish_id: item.dish_id,
      quantity: Number(item.quantity),
      price: Number(item.price),
    }));

  return createHash("sha256")
    .update(JSON.stringify(normalizedItems))
    .digest("hex");
}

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

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock and validate the confirmation.
    const confirmationResult = await client.query(
      `SELECT id, user_id, cart_id, cart_hash, expires_at, used_at
       FROM confirmations
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [confirmationId.trim(), userId]
    );

    if (confirmationResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        { success: false, message: "Confirmation not found" },
        { status: 404 }
      );
    }

    const confirmation = confirmationResult.rows[0];

    if (confirmation.used_at !== null) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        { success: false, message: "Confirmation has already been used" },
        { status: 409 }
      );
    }

    const expiryResult = await client.query(
      `SELECT expires_at > NOW() AS valid
       FROM confirmations
       WHERE id = $1`,
      [confirmation.id]
    );

    if (!expiryResult.rows[0].valid) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        { success: false, message: "Confirmation has expired" },
        { status: 410 }
      );
    }

    // Lock and validate the cart.
    const cartResult = await client.query(
      `SELECT id, status
       FROM carts
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [confirmation.cart_id, userId]
    );

    if (
      cartResult.rows.length === 0 ||
      cartResult.rows[0].status !== "active"
    ) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        { success: false, message: "Cart is not active" },
        { status: 409 }
      );
    }

    // Load current cart items.
    const itemsResult = await client.query(
      `SELECT
         ci.dish_id,
         ci.quantity,
         d.price,
         d.name AS dish_name,
         d.veg_type,
         d.jain_friendly,
         d.allergens,
         r.city,
         r.is_open
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE ci.cart_id = $1
       ORDER BY ci.dish_id`,
      [confirmation.cart_id]
    );

    if (itemsResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        { success: false, message: "Cart is empty" },
        { status: 400 }
      );
    }

    // Reject changed carts.
    const currentHash = createCartHash(itemsResult.rows);

    if (currentHash !== confirmation.cart_hash) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        { success: false, message: "Cart has changed. Please confirm again." },
        { status: 409 }
      );
    }

    // Recheck dietary and restaurant restrictions.
    const profileResult = await client.query(
      `SELECT diet, allergens, city, budget
      FROM users
      WHERE id = $1`,
      [userId]
    );

    if (profileResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        { success: false, message: "User profile not found" },
        { status: 401 }
      );
    }

    const profile = profileResult.rows[0];

    for (const item of itemsResult.rows) {
      if (!item.is_open) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          { success: false, message: "A restaurant in your cart is closed" },
          { status: 409 }
        );
      }

      if (
        item.city.trim().toLowerCase() !==
        profile.city.trim().toLowerCase()
      ) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          { success: false, message: "Restaurant is outside your selected city" },
          { status: 403 }
        );
      }

      const diet = profile.diet.toLowerCase();

      if (
        (diet === "veg" && item.veg_type !== "veg") ||
        (diet === "eggetarian" &&
          !["veg", "egg"].includes(item.veg_type)) ||
        (diet === "jain" && !item.jain_friendly)
      ) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          { success: false, message: "Cart contains a dish that does not match your diet" },
          { status: 403 }
        );
      }
      const restrictedAllergens: string[] = profile.allergens ?? [];
      const dishAllergens: string[] = item.allergens ?? [];

      if (
        restrictedAllergens.length > 0 &&
        dishAllergens.length === 0
      ) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          {
            success: false,
            message:
              "Allergen information is unavailable for a dish in your cart. It cannot be ordered safely.",
          },
          { status: 403 }
        );
      }
      const conflicts = (profile.allergens || []).filter(
        (allergen: string) =>
          (item.allergens || []).includes(allergen)
      );

      if (conflicts.length > 0) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          { success: false, message: "Cart contains restricted allergens" },
          { status: 403 }
        );
      }
    }

    // Calculate the final order total.
    const totalAmount = itemsResult.rows.reduce(
      (sum, item) =>
        sum + Number(item.price) * Number(item.quantity),
      0
    );
    if (
      totalAmount > Number(profile.budget) &&
      budgetConfirmed !== true
    ) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        {
          success: false,
          message: "This order exceeds your saved budget. Please confirm separately.",
          budgetConfirmationRequired: true,
          totalAmount,
          budget: Number(profile.budget),
        },
        { status: 409 }
      );
    }
    if (
      totalAmount > 2000 &&
      highValueConfirmed !== true
    ) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        {
          success: false,
          message:
            "This order exceeds ₹2,000. Please confirm separately before placing it.",
          highValueConfirmationRequired: true,
          totalAmount,
        },
        { status: 409 }
      );
}

    // Create the order.
    const orderId = randomUUID();

    await client.query(
      `INSERT INTO orders
        (id, user_id, cart_id, status, total_amount, updated_at)
        VALUES ($1, $2, $3, 'placed', $4, NOW())`,
      [orderId, userId, confirmation.cart_id, totalAmount]
    );

    // Save order items.
    for (const item of itemsResult.rows) {
      await client.query(
        `INSERT INTO order_items
           (id, order_id, dish_id, dish_name, quantity, unit_price)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          randomUUID(),
          orderId,
          item.dish_id,
          item.dish_name,
          item.quantity,
          item.price,
        ]
      );
    }

   // Mark confirmation as used.
    const usedResult = await client.query(
        `UPDATE confirmations
        SET used_at = NOW()
        WHERE id = $1 AND used_at IS NULL
        RETURNING id`,
        [confirmation.id]
    );

    if (usedResult.rows.length !== 1) {
        throw new Error("Confirmation could not be marked as used");
    }

    // Mark cart as ordered.
    await client.query(
        `UPDATE carts
        SET status = 'ordered', updated_at = NOW()
        WHERE id = $1`,
        [confirmation.cart_id]
    );

    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      message: "Order placed successfully",
      order: {
        id: orderId,
        status: "placed",
        totalAmount,
        items: itemsResult.rows.length,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Order confirmation failed:", error);

    return NextResponse.json(
      { success: false, message: "Unable to place order" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
