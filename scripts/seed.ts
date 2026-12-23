
import { Pool } from "pg";
import fs from "node:fs";
import path from "node:path";
import { config } from "dotenv";

config({ path: ".env.local" });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function seed() {
  const client = await pool.connect();

  try {
    console.log("Reading dataset files...");

    const dataDir = path.join(process.cwd(), "data");

    const restaurants = JSON.parse(
      fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf8")
    );

    const dishes = JSON.parse(
      fs.readFileSync(path.join(dataDir, "dishes.json"), "utf8")
    );

    console.log(`Found ${restaurants.length} restaurants`);
    console.log(`Found ${dishes.length} dishes`);

    await client.query("BEGIN");

    for (const r of restaurants) {
      await client.query(
        `INSERT INTO restaurants
        (id, name, city, cuisine, description, lat, lng,
         rating, open_hours, is_open, price_band)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          city = EXCLUDED.city,
          cuisine = EXCLUDED.cuisine,
          description = EXCLUDED.description,
          lat = EXCLUDED.lat,
          lng = EXCLUDED.lng,
          rating = EXCLUDED.rating,
          open_hours = EXCLUDED.open_hours,
          is_open = EXCLUDED.is_open,
          price_band = EXCLUDED.price_band`,
        [
          r.id,
          r.name,
          r.city,
          r.cuisine,
          r.description ?? null,
          r.lat ?? null,
          r.lng ?? null,
          r.rating ?? null,
          r.open_hours ?? null,
          r.is_open,
          r.price_band ?? null,
        ]
      );
    }

    console.log("Restaurants loaded.");

    for (const d of dishes) {
      await client.query(
        `INSERT INTO dishes
        (id, restaurant_id, name, veg_type, jain_friendly,
         spice_level, allergens, price, prep_minutes, rating)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT (id) DO UPDATE SET
          restaurant_id = EXCLUDED.restaurant_id,
          name = EXCLUDED.name,
          veg_type = EXCLUDED.veg_type,
          jain_friendly = EXCLUDED.jain_friendly,
          spice_level = EXCLUDED.spice_level,
          allergens = EXCLUDED.allergens,
          price = EXCLUDED.price,
          prep_minutes = EXCLUDED.prep_minutes,
          rating = EXCLUDED.rating`,
        [
          d.id,
          d.restaurant_id,
          d.name,
          d.veg_type,
          d.jain_friendly,
          d.spice_level,
          d.allergens ?? [],
          d.price,
          d.prep_minutes,
          d.rating ?? null,
        ]
      );
    }

    await client.query("COMMIT");

    console.log("Dishes loaded.");
    console.log("Dataset successfully loaded into Neon!");

  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Dataset loading failed:", error);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
