import { apiContext, sessionFor } from "../../../server/context.ts";
import { handle, json } from "../../../server/http.ts";
import { getMe } from "../../../server/read-service.ts";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handle(async () => {
    const context = await apiContext();
    return json(await getMe(context, await sessionFor(context, request)));
  });
}
