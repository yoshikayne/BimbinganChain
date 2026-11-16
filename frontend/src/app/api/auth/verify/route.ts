import { apiContext } from "../../../../server/context.ts";
import { handle, readJsonBody } from "../../../../server/http.ts";
import { issueSession, sessionCookie } from "../../../../server/session.ts";
import { expectationFor, verifySiwe } from "../../../../server/siwe.ts";

export const dynamic = "force-dynamic";

/** Part 4: verify the signed EIP-4361 message and set the HttpOnly session cookie. */
export function POST(request: Request) {
  return handle(async () => {
    const context = await apiContext();
    const body = await readJsonBody(request, context.appOrigin); // Origin/CSRF, JSON, size cap
    const now = context.now();
    const address = await verifySiwe(
      context.db, { message: body.message, signature: body.signature },
      expectationFor(request, context.appOrigin, context.deployment.chainId), now);
    const { token, session, expiresAt } = await issueSession(context.db, context.sessionSecret, address, context.deployment.chainId, now);
    const secure = process.env.NODE_ENV === "production";
    const response = new Response(JSON.stringify({ data: { address: session.address, chainId: session.chainId, sessionKey: session.id, expiresAt: expiresAt.toISOString() } }), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, private, max-age=0", Vary: "Cookie", "X-Content-Type-Options": "nosniff" },
    });
    response.headers.append("Set-Cookie", sessionCookie(token, secure));
    return response;
  });
}
