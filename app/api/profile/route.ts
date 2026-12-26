
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { verifySession } from "@/lib/session";

export const runtime = "nodejs";

const allowedDiets = ["veg", "nonveg", "jain"];
const allowedAllergens = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
];

export async function PATCH(request: NextRequest) {
  try {
    const user = await verifySession(request);

    if (!user) {
      return NextResponse.json(
        { error: "Please log in to update your profile." },
        { status: 401 }
      );
    }

    const body = await request.json();

    const address =
      typeof body.address === "string" ? body.address.trim() : "";
    const diet =
      typeof body.diet === "string" ? body.diet.toLowerCase() : "";
    const allergens = body.allergens;
    const city =
      typeof body.city === "string" ? body.city.trim() : "";
    const budget = Number(body.budget);

    if (!address || address.length > 500) {
      return NextResponse.json(
        { error: "Please enter a valid delivery address." },
        { status: 400 }
      );
    }

    if (!allowedDiets.includes(diet)) {
      return NextResponse.json(
        { error: "Please select a valid diet preference." },
        { status: 400 }
      );
    }

    if (
      !Array.isArray(allergens) ||
      allergens.length > allowedAllergens.length ||
      allergens.some(
        (item: unknown) =>
          typeof item !== "string" ||
          !allowedAllergens.includes(item)
      ) ||
      new Set(allergens).size !== allergens.length
    ) {
      return NextResponse.json(
        { error: "Please select valid allergens." },
        { status: 400 }
      );
    }

    if (!city || city.length > 100) {
      return NextResponse.json(
        { error: "Please enter a valid city." },
        { status: 400 }
      );
    }

    if (!Number.isSafeInteger(budget) || budget < 1 || budget > 1000000) {
      return NextResponse.json(
        { error: "Please enter a valid default budget." },
        { status: 400 }
      );
    }

    const result = await pool.query(
      `UPDATE users
       SET address = $1,
           diet = $2,
           allergens = $3,
           city = $4,
           budget = $5
       WHERE id = $6
       RETURNING id, email, address, diet, allergens, city, budget`,
      [address, diet, allergens, city, budget, user.id]
    );

    if (result.rows.length === 0) {
      return NextResponse.json(
        { error: "User profile not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      user: result.rows[0],
      message: "Profile updated successfully.",
    });
  } catch (error) {
    console.error("Profile update error:", error);

    return NextResponse.json(
      { error: "Could not update your profile. Please try again." },
      { status: 500 }
    );
  }
}
