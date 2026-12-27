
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

  try {
    const cartResult = await pool.query(
      `SELECT id, status, created_at, updated_at
       FROM carts
       WHERE user_id = $1 AND status = 'active'
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId]
    );

    let cart = cartResult.rows[0];

    if (!cart) {
      const cartId = randomUUID();

      const newCart = await pool.query(
        `INSERT INTO carts (id, user_id)
         VALUES ($1, $2)
         RETURNING id, status, created_at, updated_at`,
        [cartId, userId]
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


export async function POST(request: NextRequest) {
  const sessionUser = await verifySession(request);
  const bearerUser = sessionUser ? null : verifyToken(request);
  const tokenUser = sessionUser
    ? { sub: sessionUser.id }
    : bearerUser;

  if (!tokenUser) {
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

    const { dishId, quantity } = body as {
        dishId?: unknown;
        quantity?: unknown;
    };

    if (
        typeof dishId !== "string" ||
        !dishId.trim() ||
        typeof quantity !== "number" ||
        !Number.isSafeInteger(quantity) ||
        quantity <= 0
    ) {
    return NextResponse.json(
      { success: false, message: "Invalid dishId or quantity" },
      { status: 400 }
    );
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Load the saved user profile from the database.
    const userResult = await client.query(
      `SELECT id, diet, allergens, budget, city
       FROM users
       WHERE id = $1
       FOR UPDATE`,
      [tokenUser.sub]
    );

    if (userResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { success: false, message: "User not found" },
        { status: 401 }
      );
    }

    const user = userResult.rows[0];

    // Find the dish and its restaurant.
    const dishResult = await client.query(
      `SELECT
        d.id,
        d.name,
        d.veg_type,
        d.jain_friendly,
        d.allergens,
        d.price,
        r.name AS restaurant_name,
        r.city,
        r.is_open
       FROM dishes d
       JOIN restaurants r ON d.restaurant_id = r.id
       WHERE d.id = $1`,
      [dishId.trim()]
    );

    if (dishResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { success: false, message: "Dish not found" },
        { status: 404 }
      );
    }

    const dish = dishResult.rows[0];

    if (
        dish.city.trim().toLowerCase() !==
        user.city.trim().toLowerCase()
        ) {
        await client.query("ROLLBACK");

        return NextResponse.json(
            {
            success: false,
            message: "Restaurant is outside your selected city",
            },
            { status: 403 }
        );
    }

    if (!dish.is_open) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { success: false, message: "Restaurant is closed" },
        { status: 409 }
      );
    }

    // Enforce dietary preferences.
    const diet = user.diet.toLowerCase();

    if (
      (diet === "veg" && dish.veg_type !== "veg") ||
      (diet === "eggetarian" &&
        !["veg", "egg"].includes(dish.veg_type)) ||
      (diet === "jain" && !dish.jain_friendly)
    ) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { success: false, message: "Dish does not match your diet" },
        { status: 403 }
      );
    }

    // Enforce allergen restrictions.
    const userAllergens: string[] = user.allergens || [];
    const dishAllergens: string[] = dish.allergens || [];

    const conflicts = userAllergens.filter(
      (allergen) => dishAllergens.includes(allergen)
    );

    if (conflicts.length > 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        {
          success: false,
          message: "Dish contains restricted allergens",
        },
        { status: 403 }
      );
    }

    // Find or create the active cart.
    let cartResult = await client.query(
      `SELECT id
       FROM carts
       WHERE user_id = $1 AND status = 'active'
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [user.id]
    );

    let cartId: string;

    if (cartResult.rows.length === 0) {
      cartId = randomUUID();

      await client.query(
        `INSERT INTO carts (id, user_id)
         VALUES ($1, $2)`,
        [cartId, user.id]
      );
    } else {
      cartId = cartResult.rows[0].id;
    }

    // Calculate the proposed cart total before adding the dish.
    const totalResult = await client.query(
      `SELECT COALESCE(SUM(d.price * ci.quantity), 0) AS total
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       WHERE ci.cart_id = $1`,
      [cartId]
    );

    const currentTotal = Number(totalResult.rows[0].total);
    const proposedTotal =
      currentTotal + Number(dish.price) * quantity;

    const exceedsBudget =
    user.budget !== null &&
    proposedTotal > Number(user.budget);

    // Add the dish or increase its existing quantity.
    await client.query(
      `INSERT INTO cart_items (id, cart_id, dish_id, quantity)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (cart_id, dish_id)
       DO UPDATE SET quantity =
         cart_items.quantity + EXCLUDED.quantity`,
      [randomUUID(), cartId, dish.id, quantity]
    );

    await client.query(
      `UPDATE carts
       SET updated_at = NOW()
       WHERE id = $1`,
      [cartId]
    );

    if (exceedsBudget) {
    const cartItemsResult = await client.query(
        `SELECT
        ci.dish_id,
        ci.quantity,
        d.price
        FROM cart_items ci
        JOIN dishes d ON d.id = ci.dish_id
        WHERE ci.cart_id = $1`,
        [cartId]
    );

    const cartHash = createCartHash(cartItemsResult.rows);
    const confirmationId = randomUUID();

    await client.query(
        `INSERT INTO confirmations
        (id, user_id, cart_id, cart_hash, expires_at)
        VALUES ($1, $2, $3, $4, NOW() + INTERVAL '10 minutes')`,
        [confirmationId, user.id, cartId, cartHash]
    );

    await client.query("COMMIT");

    return NextResponse.json({
        success: true,
        confirmationRequired: true,
        message: "Cart exceeds your budget. Explicit confirmation is required.",
        confirmationId,
        budget: Number(user.budget),
        total: proposedTotal,
    });
    }

    const updatedTotal = await client.query(
      `SELECT COALESCE(SUM(d.price * ci.quantity), 0) AS total
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       WHERE ci.cart_id = $1`,
      [cartId]
    );

    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      message: "Dish added to cart",
      cartId,
      dish: dish.name,
      restaurant: dish.restaurant_name,
      quantity,
      total: Number(updatedTotal.rows[0].total),
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Add to cart failed:", error);

    return NextResponse.json(
      { success: false, message: "Unable to add dish to cart" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
export async function DELETE(request: NextRequest) {
  const sessionUser = await verifySession(request);
  const bearerUser = sessionUser ? null : verifyToken(request);
  const userId = sessionUser?.id ?? bearerUser?.sub;

  if (!userId) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 }
    );
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const cartResult = await client.query(
      `SELECT id
       FROM carts
       WHERE user_id = $1 AND status = 'active'
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [userId]
    );

    if (cartResult.rows.length === 0) {
      await client.query("COMMIT");

      return NextResponse.json({
        success: true,
        message: "Cart is already empty",
      });
    }

    const cartId = cartResult.rows[0].id;

    await client.query(
      `DELETE FROM cart_items
       WHERE cart_id = $1`,
      [cartId]
    );

    await client.query(
      `UPDATE carts
       SET updated_at = NOW()
       WHERE id = $1`,
      [cartId]
    );

    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      message: "Cart cleared successfully",
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Clear cart failed:", error);

    return NextResponse.json(
      { success: false, message: "Unable to clear cart" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}

