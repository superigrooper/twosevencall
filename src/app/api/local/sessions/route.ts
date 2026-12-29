import type { NextRequest } from "next/server";
import { getLocalServerHostAccess } from "@/server/http/localServerApiAccess";
import { localServerJson } from "@/server/http/localServerHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  try {
    const sessions = await access.runtime.repository.list();
    return localServerJson({
      sessions: sessions.map((item) => ({
        session: item.session,
        revision: item.revision,
      })),
    });
  } catch {
    return localServerJson(
      {
        error: "local_storage_unavailable",
        message: "Не удалось прочитать список турниров.",
      },
      503,
    );
  }
}
