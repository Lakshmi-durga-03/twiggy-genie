
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  try {
    const result = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM restaurants) AS restaurants,
        (SELECT COUNT(*) FROM dishes) AS dishes
    `);

    return NextResponse.json({
      success: true,
      message: "Neon database connected successfully!",
      restaurants: Number(result.rows[0].restaurants),
      dishes: Number(result.rows[0].dishes),
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    return NextResponse.json(
      { success: false, message: "Database connection failed" },
      { status: 500 }
    );
  }
}
