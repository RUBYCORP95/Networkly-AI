import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
export const inspirationSessionAge = 8 * 60 * 60;
export const inspirationCookie = "tesami_inspirations";

export function validInspirationPassword(value) {
  return typeof value === "string" && value.length >= 12 && value.length <= 128 && value.trim().length > 0;
}

export async function hashInspirationPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 32);
  return salt + "." + key.toString("hex");
}

export async function verifyInspirationPassword(password, hash) {
  if (!validInspirationPassword(password) || !/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(hash)) return false;
  const [salt, key] = hash.split(".");
  return timingSafeEqual(await derive(password, salt, 32), Buffer.from(key, "hex"));
}

function sign(id, expiry, hash) {
  return createHmac("sha256", hash).update(id + "." + expiry).digest();
}

export function createInspirationSession(id, hash, now = Date.now()) {
  const expiry = Math.floor(now / 1000) + inspirationSessionAge;
  return expiry + "." + sign(id, expiry, hash).toString("hex");
}

export function validInspirationSession(value, id, hash, now = Date.now()) {
  if (typeof value !== "string" || !/^\d{10}\.[a-f0-9]{64}$/.test(value) || !hash) return false;
  const [expiry, signature] = value.split(".");
  return Number(expiry) > Math.floor(now / 1000) &&
    timingSafeEqual(sign(id, expiry, hash), Buffer.from(signature, "hex"));
}
