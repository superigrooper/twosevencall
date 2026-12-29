import type { NextRequest } from "next/server";
import { getLocalServerHostAccess } from "@/server/http/localServerApiAccess";
import { localServerError, localServerJson } from "@/server/http/localServerHttp";
import { isLocalServerSessionId } from "@/server/http/localServerContracts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  const { id } = await context.params;
  if (!isLocalServerSessionId(id)) {
    return localServerError(
      "invalid_session_id",
      "Идентификатор турнира имеет неверный формат.",
      400,
    );
  }

  try {
    const current = await access.runtime.repository.get(id);
    if (!current) {
      return localServerError(
        "session_not_found",
        "Турнир не найден.",
        404,
      );
    }

    return localServerJson({
      session: current.session,
      revision: current.revision,
    });
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось прочитать турнир.",
      503,
    );
  }
}
