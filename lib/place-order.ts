
import { randomUUID, createHash } from "crypto";
import type { PoolClient } from "pg";
import { pool } from "@/lib/db";

type PlaceOrderOptions = {
  userId: string;
  confirmationId: string;
  budgetConfirmed?: boolean;
  highValueConfirmed?: boolean;
};

type PlaceOrderResult = {
  success: true;
  orderId: string;
  totalAmount: number;
  itemCount: number;
};

export class PlaceOrderError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "PlaceOrderError";
  }
}

function createCartHash(
  items: {
    dish_id: string;
    quantity: number;
    price: number;
  }[]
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

export async function placeOrder(
  options: PlaceOrderOptions
): Promise<PlaceOrderResult> {
  const {
    userId,
    confirmationId,
    budgetConfirmed = false,
    highValueConfirmed = false,
  } = options;

  const client: PoolClient = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    // Lock and load the user profile.
    const profileResult = await client.query(
      `SELECT diet, allergens, city, budget
       FROM users
       WHERE id = $1
       FOR UPDATE`,
      [userId]
    );

    if (profileResult.rows.length === 0) {
      throw new PlaceOrderError(
        "User profile not found",
        401,
        "PROFILE_NOT_FOUND"
      );
    }

    const profile = profileResult.rows[0];

    // Lock and validate the confirmation.
    const confirmationResult = await client.query(
      `SELECT id, cart_id, cart_hash, expires_at, used_at
       FROM confirmations
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [confirmationId, userId]
    );

    if (confirmationResult.rows.length === 0) {
      throw new PlaceOrderError(
        "Confirmation not found",
        404,
        "CONFIRMATION_NOT_FOUND"
      );
    }

    const confirmation = confirmationResult.rows[0];

    if (confirmation.used_at !== null) {
      throw new PlaceOrderError(
        "Confirmation has already been used",
        409,
        "CONFIRMATION_USED"
      );
    }

    const expiryResult = await client.query(
    `SELECT expires_at > NOW() AS valid
    FROM confirmations
    WHERE id = $1`,
    [confirmation.id]
    );

    if (!expiryResult.rows[0]?.valid) {
    throw new PlaceOrderError(
        "Confirmation has expired",
        410,
        "CONFIRMATION_EXPIRED"
    );
    }

    // Lock and validate the active cart.
    const cartResult = await client.query(
      `SELECT id
       FROM carts
       WHERE id = $1
         AND user_id = $2
         AND status = 'active'
       FOR UPDATE`,
      [confirmation.cart_id, userId]
    );

    if (cartResult.rows.length === 0) {
      throw new PlaceOrderError(
        "Cart is not active",
        409,
        "CART_NOT_ACTIVE"
      );
    }

    // Load current cart items.
    const itemsResult = await client.query(
      `SELECT
         ci.dish_id,
         ci.quantity,
         d.name AS dish_name,
         d.veg_type,
         d.jain_friendly,
         d.allergens,
         d.price,
         r.name AS restaurant_name,
         r.city AS restaurant_city,
         r.is_open
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE ci.cart_id = $1
       ORDER BY ci.dish_id`,
      [confirmation.cart_id]
    );

    const items = itemsResult.rows;

    if (items.length === 0) {
      throw new PlaceOrderError(
        "Your cart is empty",
        400,
        "CART_EMPTY"
      );
    }

    // Verify that the cart has not changed.
    const currentCartHash = createCartHash(items);

    if (currentCartHash !== confirmation.cart_hash) {
      throw new PlaceOrderError(
        "Cart has changed. Please preview and confirm again.",
        409,
        "CART_CHANGED"
      );
    }

    // Validate restaurant, diet, and allergen restrictions.
    const diet = String(profile.diet).toLowerCase();
    const restrictedAllergens: string[] =
      profile.allergens ?? [];

    for (const item of items) {
      if (!item.is_open) {
        throw new PlaceOrderError(
          `${item.restaurant_name} is currently closed`,
          409,
          "RESTAURANT_CLOSED"
        );
      }

      if (
        String(item.restaurant_city).trim().toLowerCase() !==
        String(profile.city).trim().toLowerCase()
      ) {
        throw new PlaceOrderError(
          `${item.restaurant_name} is outside your city`,
          403,
          "CITY_MISMATCH"
        );
      }

      if (
        (diet === "veg" && item.veg_type !== "veg") ||
        (diet === "eggetarian" &&
          !["veg", "egg"].includes(item.veg_type)) ||
        (diet === "jain" && !item.jain_friendly)
      ) {
        throw new PlaceOrderError(
          `${item.dish_name} does not match your diet`,
          403,
          "DIET_MISMATCH"
        );
      }

      const dishAllergens: string[] = item.allergens ?? [];

      if (
        restrictedAllergens.length > 0 &&
        dishAllergens.length === 0
      ) {
        throw new PlaceOrderError(
          "Allergen information is unavailable for a dish in your cart. It cannot be ordered safely.",
          403,
          "ALLERGEN_INFORMATION_MISSING"
        );
      }

      const conflicts = restrictedAllergens.filter(
        (allergen) => dishAllergens.includes(allergen)
      );

      if (conflicts.length > 0) {
        throw new PlaceOrderError(
          `${item.dish_name} contains a restricted allergen`,
          403,
          "ALLERGEN_CONFLICT"
        );
      }
    }

    // Calculate the final total.
    const totalAmount = items.reduce(
      (sum, item) =>
        sum + Number(item.price) * Number(item.quantity),
      0
    );

    // Require saved-budget confirmation.
    if (
      totalAmount > Number(profile.budget) &&
      budgetConfirmed !== true
    ) {
      throw new PlaceOrderError(
        "This order exceeds your saved budget. Please confirm separately.",
        409,
        "BUDGET_CONFIRMATION_REQUIRED",
        {
          budgetConfirmationRequired: true,
          totalAmount,
          budget: Number(profile.budget),
        }
      );
    }

    // Require separate high-value confirmation.
    if (totalAmount > 2000 && highValueConfirmed !== true) {
      throw new PlaceOrderError(
        "This order exceeds INR 2,000. Please confirm separately.",
        409,
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        {
          highValueConfirmationRequired: true,
          totalAmount,
        }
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
    for (const item of items) {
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

    // Consume the confirmation exactly once.
    const usedResult = await client.query(
      `UPDATE confirmations
       SET used_at = NOW()
       WHERE id = $1 AND used_at IS NULL
       RETURNING id`,
      [confirmation.id]
    );

    if (usedResult.rows.length !== 1) {
      throw new PlaceOrderError(
        "Confirmation could not be marked as used",
        409,
        "CONFIRMATION_UPDATE_FAILED"
      );
    }

    // Mark the cart as ordered.
    await client.query(
      `UPDATE carts
       SET status = 'ordered', updated_at = NOW()
       WHERE id = $1`,
      [confirmation.cart_id]
    );

    await client.query("COMMIT");
    transactionStarted = false;

    return {
      success: true,
      orderId,
      totalAmount,
      itemCount: items.length,
    };
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK");
      transactionStarted = false;
    }

    throw error;
  } finally {
    client.release();
  }
}
