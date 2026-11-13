import { apiContext, sessionFor } from "../../../../server/context.ts";
import { handle, json, parseEntryId } from "../../../../server/http.ts";
import { getLogbookContent } from "../../../../server/read-service.ts";

export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: { params: Promise<{ entryId: string }> }) {
  return handle(async () => {
    const context = await apiContext();
    const session = await sessionFor(context, request);
    const entryId = parseEntryId((await params).entryId);
    return json(await getLogbookContent(context, session, entryId, new URL(request.url).searchParams));
  });
}
