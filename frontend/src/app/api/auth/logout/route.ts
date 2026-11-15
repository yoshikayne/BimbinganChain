import { apiContext, sessionFor } from "../../../../server/context.ts";
import { ApiError, handle, readJsonBody } from "../../../../server/http.ts";
import { clearSessionCookie, revokeSession } from "../../../../server/session.ts";

export const dynamic = "force-dynamic";

/** Part 4: revoke the session row (takes effect immediately) and clear the cookie. */
export function POST(request: Request) {
  return handle(async () => {
    const context = await apiContext();
    await readJsonBody(request, context.appOrigin); // Origin/CSRF
    try {
      const session = await sessionFor(context, request);
      await revokeSession(context.db, session.id);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    const response = new Response(JSON.stringify({ data: { ok: true } }), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, private, max-age=0", Vary: "Cookie", "X-Content-Type-Options": "nosniff" },
    });
    response.headers.append("Set-Cookie", clearSessionCookie(process.env.NODE_ENV === "production"));
    return response;
  });
}
