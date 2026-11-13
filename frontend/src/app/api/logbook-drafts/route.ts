import { apiContext, sessionFor } from "../../../server/context.ts";
import { createDraft } from "../../../server/draft-service.ts";
import { handle, json, readJsonBody } from "../../../server/http.ts";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handle(async () => {
    const context = await apiContext();
    const body = await readJsonBody(request, context.appOrigin);
    const session = await sessionFor(context, request);
    return json(await createDraft(context, session, body), 201);
  });
}
