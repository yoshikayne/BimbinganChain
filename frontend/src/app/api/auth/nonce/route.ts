import { apiContext } from "../../../../server/context.ts";
import { handle, json } from "../../../../server/http.ts";
import { createNonce } from "../../../../server/siwe.ts";

export const dynamic = "force-dynamic";

/** Part 4: issue a one-time SIWE nonce (expires in 5 minutes). */
export function GET() {
  return handle(async () => {
    const context = await apiContext();
    const { nonce, expiresAt } = await createNonce(context.db, context.now());
    return json({ nonce, expiresAt: expiresAt.toISOString() });
  });
}
