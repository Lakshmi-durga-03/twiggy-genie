
import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "crypto";
import { pool } from "@/lib/db";

const SESSION_COOKIE = "twiggy_session";
export const SESSION_DURATION_SECONDS = 30 * 24 * 60 * 60;

export interface SessionUser {
  id: string;
  email: string;
  address: string;
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
}

function deriveKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, 64, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key as Buffer);
      }
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = await deriveKey(password, salt);

  return `scrypt:${salt}:${key.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  try {
    const [algorithm, salt, originalHash] = storedHash.split(":");

    if (
      algorithm !== "scrypt" ||
      !salt ||
      !originalHash ||
      !/^[a-f0-9]{128}$/i.test(originalHash)
    ) {
      return false;
    }

    const original = Buffer.from(originalHash, "hex");
    const derived = await deriveKey(password, salt);

    return (
      original.length === derived.length &&
      timingSafeEqual(original, derived)
    );
  } catch {
    return false;
  }
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function getSessionToken(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie");

  if (!cookieHeader) return null;

  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));

  return cookie
    ? cookie.slice(SESSION_COOKIE.length + 1) || null
    : null;
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const sessionId = randomUUID();

  await pool.query(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '30 days')`,
    [sessionId, userId, tokenHash]
  );

  return token;
}

export async function verifySession(
  request: Request
): Promise<SessionUser | null> {
  try {
    const token = getSessionToken(request);

    if (!token) return null;

    const tokenHash = hashSessionToken(token);

    const result = await pool.query<SessionUser>(
      `SELECT
         u.id,
         u.email,
         u.address,
         u.diet,
         u.allergens,
         u.city,
         u.budget
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1
         AND s.expires_at > NOW()
       LIMIT 1`,
      [tokenHash]
    );

    return result.rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function deleteSession(request: Request): Promise<void> {
  const token = getSessionToken(request);

  if (!token) return;

  await pool.query(
    "DELETE FROM sessions WHERE token_hash = $1",
    [hashSessionToken(token)]
  );
}

export function createMcpToken(user: SessionUser): string {
  const secret = process.env.AUTH_SECRET;

  if (!secret) {
    throw new Error("Authentication secret is not configured.");
  }

  const now = Math.floor(Date.now() / 1000);

  const payload = {
    sub: user.id,
    diet: user.diet,
    allergens: user.allergens,
    city: user.city,
    budget: Number(user.budget),
    iat: now,
    exp: now + 7200,
  };

  const encodedPayload = Buffer.from(
    JSON.stringify(payload)
  ).toString("base64url");

  const signature = createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  return `${encodedPayload}.${signature}`;
}

export const sessionCookieName = SESSION_COOKIE;
