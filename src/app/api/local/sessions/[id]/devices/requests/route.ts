import type { NextRequest } from "next/server";
import { getLocalServerHostAccess } from "@/server/http/localServerApiAccess";
import { isLocalServerSessionId } from "@/server/http/localServerContracts";
import {
  localServerError,
  localServerJson,
} from "@/server/http/localServerHttp";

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
    const session = await access.runtime.repository.get(id);
    if (!session) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }

    const requests =
      await access.runtime.deviceAccessRepository.listPendingPairingRequests(
        id,
        Date.now(),
      );
    return localServerJson({ requests });
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось загрузить ожидающие запросы устройств.",
      503,
    );
  }
}
