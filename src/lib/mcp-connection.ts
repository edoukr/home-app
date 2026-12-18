// "שלי" → Claude: is my own Claude connected, and disconnect it.
// Reads and deletes only the signed-in person's own MCP tokens (PRODUCT.md rules 3 and 4).

import type { Db } from "@/lib/db";
import { TOKENS } from "@/lib/mcp-oauth";

type TokenDoc = { id: string; email: string; expiresAt: string };

const mine = (db: Db, email: string) =>
  db.repo<TokenDoc>(TOKENS).list({ where: [{ field: "email", op: "==", value: email.trim().toLowerCase() }] });

/** True when my Claude still holds a token that works: an access token, or a refresh token to get one. */
export async function claudeConnected(db: Db, email: string, now: Date = new Date()): Promise<boolean> {
  return (await mine(db, email)).some((t) => Date.parse(t.expiresAt) > now.getTime());
}

/** Disconnect my Claude: delete every token of mine, so its next call is refused. Returns how many went. */
export async function disconnectClaude(db: Db, email: string): Promise<number> {
  const tokens = await mine(db, email);
  const repo = db.repo<TokenDoc>(TOKENS);
  await Promise.all(tokens.map((t) => repo.delete(t.id)));
  return tokens.length;
}
