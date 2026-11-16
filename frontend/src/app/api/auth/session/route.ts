import { apiContext, sessionFor } from "../../../../server/context.ts";
import { handle, json } from "../../../../server/http.ts";

export const dynamic = "force-dynamic";

/** Part 4: who is logged in. 401 when there is no valid session. sessionKey is the session id, not a secret. */
export function GET(request: Request) {
  return handle(async () => {
    const context = await apiContext();
    const session = await sessionFor(context, request);
    return json({ address: session.address, chainId: session.chainId, sessionKey: session.id });
  });
}
