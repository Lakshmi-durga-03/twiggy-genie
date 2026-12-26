
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { pool } from "@/lib/db";
import {
  createSession,
  hashPassword,
  sessionCookieName,
  SESSION_DURATION_SECONDS,
} from "@/lib/session";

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

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password =
      typeof body.password === "string" ? body.password : "";
    const address =
      typeof body.address === "string" ? body.address.trim() : "";
    const diet =
      typeof body.diet === "string" ? body.diet.toLowerCase() : "";
    const allergens = body.allergens;
    const city =
      typeof body.city === "string" ? body.city.trim() : "";
    const budget = Number(body.budget);

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254
    ) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (password.length < 8 || password.length > 128) {
      return NextResponse.json(
        { error: "Password must be between 8 and 128 characters." },
        { status: 400 }
      );
    }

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

    const passwordHash = await hashPassword(password);
    const userId = randomUUID();

    const result = await pool.query(
      `INSERT INTO users
         (id, email, password_hash, address, diet, allergens, city, budget)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT DO NOTHING
       RETURNING id, email, address, diet, allergens, city, budget`,
      [
        userId,
        email,
        passwordHash,
        address,
        diet,
        allergens,
        city,
        budget,
      ]
    );

    if (result.rows.length === 0) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const user = result.rows[0];
    const sessionToken = await createSession(user.id);

    const response = NextResponse.json({
      success: true,
      user,
    });

    response.cookies.set({
      name: sessionCookieName,
      value: sessionToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DURATION_SECONDS,
    });

    return response;
  } catch (error) {
    console.error("Signup error:", error);

    return NextResponse.json(
      { error: "Could not create your account. Please try again." },
      { status: 500 }
    );
  }
}
