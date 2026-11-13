import { apiContext, sessionFor } from "../../../../server/context.ts";
import { handle, json } from "../../../../server/http.ts";
import { getStudent } from "../../../../server/read-service.ts";

export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: { params: Promise<{ address: string }> }) {
  return handle(async () => {
    const context = await apiContext();
    const session = await sessionFor(context, request);
    return json(await getStudent(context, session, (await params).address));
  });
}
