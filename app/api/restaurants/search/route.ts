
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const city = searchParams.get("city")?.trim();
    const cuisine = searchParams.get("cuisine")?.trim();
    const search = searchParams.get("q")?.trim();

    const conditions: string[] = ["is_open = TRUE"];
    const values: string[] = [];

    if (city) {
      values.push(city);
      conditions.push(`city ILIKE $${values.length}`);
    }

    if (cuisine) {
      values.push(`%${cuisine}%`);
      conditions.push(`cuisine ILIKE $${values.length}`);
    }

    if (search) {
      values.push(`%${search}%`);
      const index = values.length;

      conditions.push(
        `(name ILIKE $${index} OR description ILIKE $${index})`
      );
    }

    const query = `
      SELECT
        id,
        name,
        city,
        cuisine,
        description,
        rating,
        price_band,
        is_open
      FROM restaurants
      WHERE ${conditions.join(" AND ")}
      ORDER BY rating DESC NULLS LAST
      LIMIT 50
    `;

    const result = await pool.query(query, values);

    return NextResponse.json({
      success: true,
      count: result.rows.length,
      restaurants: result.rows,
    });
  } catch (error) {
    console.error("Restaurant search failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to search restaurants",
      },
      { status: 500 }
    );
  }
}
