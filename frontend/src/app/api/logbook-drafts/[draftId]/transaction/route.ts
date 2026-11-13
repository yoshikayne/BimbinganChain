import { apiContext, sessionFor } from "../../../../../server/context.ts";
import { associateTransaction } from "../../../../../server/draft-service.ts";
import { handle, json, readJsonBody } from "../../../../../server/http.ts";

export const dynamic = "force-dynamic";

export function POST(request: Request, { params }: { params: Promise<{ draftId: string }> }) {
  return handle(async () => {
    const context = await apiContext();
    const body = await readJsonBody(request, context.appOrigin);
    const session = await sessionFor(context, request);
    const result = await associateTransaction(context, session, (await params).draftId, body);
    return json(result.data, result.status);
  });
}
