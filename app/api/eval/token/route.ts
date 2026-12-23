
import { NextRequest, NextResponse } from "next/server";
import { createHmac, randomUUID } from "crypto";
import { pool } from "@/lib/db";

export const runtime = "nodejs";

const allowedDiets = ["veg", "eggetarian", "jain", "nonveg"];

const allowedAllergens = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
];

export async function POST(request: NextRequest) {
  try {
    const secret = process.env.AUTH_SECRET;

    if (!secret) {
      throw new Error("AUTH_SECRET is not configured");
    }

    const body = await request.json();
    const { diet, allergens, city, budget } = body;

    if (
      typeof diet !== "string" ||
      !allowedDiets.includes(diet.toLowerCase())
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid diet" },
        { status: 400 }
      );
    }

    if (
      !Array.isArray(allergens) ||
      !allergens.every(
        (item: unknown) =>
          typeof item === "string" &&
          allowedAllergens.includes(item)
      )
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid allergens" },
        { status: 400 }
      );
    }

    if (typeof city !== "string" || !city.trim()) {
      return NextResponse.json(
        { success: false, message: "City is required" },
        { status: 400 }
      );
    }

    if (
      typeof budget !== "number" ||
      !Number.isSafeInteger(budget) ||
      budget <= 0
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid budget" },
        { status: 400 }
      );
    }

    const now = Math.floor(Date.now() / 1000);
    const userId = randomUUID();

    // Save the user in Neon before generating the token.
    await pool.query(
      `INSERT INTO users (id, diet, allergens, city, budget)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, diet.toLowerCase(), allergens, city.trim(), budget]
    );

    const payload = {
      sub: userId,
      diet: diet.toLowerCase(),
      allergens,
      city: city.trim(),
      budget,
      iat: now,
      exp: now + 7200,
    };

    const encodedPayload = Buffer.from(
      JSON.stringify(payload)
    ).toString("base64url");

    const signature = createHmac("sha256", secret)
      .update(encodedPayload)
      .digest("base64url");

    const token = `${encodedPayload}.${signature}`;

    return NextResponse.json({
      success: true,
      token,
      tokenType: "Bearer",
      expiresIn: 7200,
      profile: payload,
    });
  } catch (error) {
    console.error("Token generation failed:", error);

    return NextResponse.json(
      { success: false, message: "Unable to generate token" },
      { status: 500 }
    );
  }
}
