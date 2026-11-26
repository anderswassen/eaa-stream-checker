import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";

export const ADMIN_HEADER = "x-admin-token";

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Constant-time check of a presented admin token against the configured one.
 * Both sides are hashed first so that neither the comparison time nor a length
 * mismatch says anything about the real token. With no token configured,
 * nobody is an admin.
 */
export function isAdminToken(presented: unknown, expected: string | undefined = process.env.ADMIN_TOKEN): boolean {
  if (!expected || typeof presented !== "string" || presented.length === 0) return false;
  return timingSafeEqual(digest(presented), digest(expected));
}

/**
 * Fastify preHandler for the owner-only routes. Anything but a valid token
 * gets the same 404 as a route that does not exist, so the public cannot tell
 * that history is there at all.
 */
export async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | void> {
  if (!isAdminToken(request.headers[ADMIN_HEADER])) {
    return reply.status(404).send({ error: "Not found" });
  }
}
