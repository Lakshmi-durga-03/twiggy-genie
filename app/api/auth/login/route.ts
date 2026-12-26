
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import {
  createSession,
  verifyPassword,
  sessionCookieName,
  SESSION_DURATION_SECONDS,
} from "@/lib/session";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";
    const password =
      typeof body.password === "string" ? body.password : "";

    if (
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !password ||
      password.length > 128
    ) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const result = await pool.query(
      `SELECT id, email, password_hash, address,
              diet, allergens, city, budget
       FROM users
       WHERE LOWER(email) = $1
       LIMIT 1`,
      [email]
    );

    const user = result.rows[0];

    // Perform a password hash operation even when the email is not found.
    const validPassword = user?.password_hash
      ? await verifyPassword(password, user.password_hash)
      : await verifyPassword(
          password,
          "scrypt:00000000000000000000000000000000:" + "0".repeat(128)
        );

    if (!user || !validPassword) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const sessionToken = await createSession(user.id);

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        address: user.address,
        diet: user.diet,
        allergens: user.allergens,
        city: user.city,
        budget: user.budget,
      },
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
    console.error("Login error:", error);

    return NextResponse.json(
      { error: "Could not log in. Please try again." },
      { status: 500 }
    );
  }
}
