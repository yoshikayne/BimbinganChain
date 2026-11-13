import { apiContext, sessionFor } from "../../../../server/context.ts";
import { handle, json } from "../../../../server/http.ts";
import { listSupervisorStudents } from "../../../../server/read-service.ts";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handle(async () => {
    const context = await apiContext();
    const session = await sessionFor(context, request);
    return json(await listSupervisorStudents(context, session, new URL(request.url).searchParams.get("cursor")));
  });
}
