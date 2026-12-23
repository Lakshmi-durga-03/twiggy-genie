
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const city = searchParams.get("city")?.trim();
    const restaurantId = searchParams.get("restaurantId")?.trim();
    const search = searchParams.get("q")?.trim();
    const vegType = searchParams.get("vegType")?.trim();
    const maxPrice = searchParams.get("maxPrice");

    const conditions: string[] = [
      "r.is_open = TRUE"
    ];

    const values: (string | number)[] = [];

    if (city) {
      values.push(city);
      conditions.push(`r.city ILIKE $${values.length}`);
    }

    if (restaurantId) {
      values.push(restaurantId);
      conditions.push(`d.restaurant_id = $${values.length}`);
    }

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`d.name ILIKE $${values.length}`);
    }

    if (vegType) {
      values.push(vegType);
      conditions.push(`d.veg_type = $${values.length}`);
    }

    if (maxPrice !== null) {
      const price = Number(maxPrice);

      if (!Number.isInteger(price) || price < 0) {
        return NextResponse.json(
          { success: false, message: "Invalid maxPrice" },
          { status: 400 }
        );
      }

      values.push(price);
      conditions.push(`d.price <= $${values.length}`);
    }

    const query = `
      SELECT
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly,
        d.spice_level,
        d.allergens,
        d.price,
        d.prep_minutes,
        d.rating,
        r.name AS restaurant_name,
        r.city
      FROM dishes d
      JOIN restaurants r ON d.restaurant_id = r.id
      WHERE ${conditions.join(" AND ")}
      ORDER BY d.rating DESC NULLS LAST
      LIMIT 100
    `;

    const result = await pool.query(query, values);

    return NextResponse.json({
      success: true,
      count: result.rows.length,
      dishes: result.rows,
    });
  } catch (error) {
    console.error("Dish search failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to search dishes",
      },
      { status: 500 }
    );
  }
}
