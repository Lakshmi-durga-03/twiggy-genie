import { createHmac, timingSafeEqual } from "crypto";
import { NextRequest } from "next/server";

export interface UserProfile {
  sub: string;
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
  iat: number;
  exp: number;
}

export function verifyToken(
  request: NextRequest
): UserProfile | null {
  try {
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return null;
    }

    const token = authorization.slice(7);
    const parts = token.split(".");

    if (parts.length !== 2) {
      return null;
    }

    const [encodedPayload, receivedSignature] = parts;
    const secret = process.env.AUTH_SECRET;

    if (!secret) {
      return null;
    }

    const expectedSignature = createHmac("sha256", secret)
      .update(encodedPayload)
      .digest("base64url");

    const received = Buffer.from(receivedSignature);
    const expected = Buffer.from(expectedSignature);

    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      return null;
    }

    const profile = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as UserProfile;

    const now = Math.floor(Date.now() / 1000);

    if (
      typeof profile.sub !== "string" ||
      typeof profile.diet !== "string" ||
      !Array.isArray(profile.allergens) ||
      typeof profile.city !== "string" ||
      typeof profile.budget !== "number" ||
      !Number.isFinite(profile.budget) ||
      typeof profile.iat !== "number" ||
      typeof profile.exp !== "number" ||
      profile.exp <= now ||
      profile.iat > now + 60 ||
      profile.exp <= profile.iat ||
      profile.exp - profile.iat > 7200
    ) {
      return null;
    }

    return profile;
  } catch {
    return null;
  }
}