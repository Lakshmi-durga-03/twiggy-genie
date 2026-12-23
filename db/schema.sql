
CREATE TABLE IF NOT EXISTS restaurants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    cuisine TEXT NOT NULL,
    description TEXT,
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    rating NUMERIC(2,1),
    open_hours TEXT,
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    price_band SMALLINT CHECK (price_band BETWEEN 1 AND 4)
);

CREATE TABLE IF NOT EXISTS dishes (
    id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL
        REFERENCES restaurants(id),
    name TEXT NOT NULL,
    veg_type TEXT NOT NULL
        CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
    jain_friendly BOOLEAN NOT NULL DEFAULT FALSE,
    spice_level SMALLINT
        CHECK (spice_level BETWEEN 0 AND 5),
    allergens TEXT[] NOT NULL DEFAULT '{}',
    price INTEGER NOT NULL CHECK (price >= 0),
    prep_minutes INTEGER NOT NULL CHECK (prep_minutes >= 0),
    rating NUMERIC(2,1)
);

CREATE INDEX IF NOT EXISTS idx_restaurants_city
    ON restaurants(city);

CREATE INDEX IF NOT EXISTS idx_dishes_restaurant
    ON dishes(restaurant_id);

CREATE INDEX IF NOT EXISTS idx_dishes_veg_type
    ON dishes(veg_type);

CREATE INDEX IF NOT EXISTS idx_dishes_price
    ON dishes(price);
