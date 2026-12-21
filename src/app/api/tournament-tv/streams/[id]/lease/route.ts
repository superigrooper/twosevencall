import type { NextRequest } from "next/server";
import {
  getTournamentTvOwnerTokenHash,
  getTournamentTvRepository,
  invalidOriginResponse,
  invalidStreamIdResponse,
  isValidTournamentTvCapabilityToken,
  isValidTournamentTvStreamId,
  logTournamentTvRouteError,
  publisherLeaseBusyResponse,
  readTournamentTvJsonBody,
  requestHasSameOrigin,
  setTournamentTvCookie,
  tournamentTvError,
  tournamentTvJson,
  unauthorizedResponse,
  unavailableStreamResponse,
} from "@/lib/tournamentTvHttp";
import { hashTournamentTvCapabilityToken } from "@/lib/tournamentTvSecurity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  if (!requestHasSameOrigin(request)) return invalidOriginResponse();

  const { id } = await context.params;
  if (!isValidTournamentTvStreamId(id)) return invalidStreamIdResponse();

  const ownerTokenHash = getTournamentTvOwnerTokenHash(request, id);
  if (!ownerTokenHash) return unauthorizedResponse();

  try {
    const body = await readTournamentTvJsonBody(request, 4_096);
    if (!body.ok) return body.response;

    const leaseToken =
      typeof body.value === "object" &&
      body.value !== null &&
      "publisherLeaseToken" in body.value
        ? body.value.publisherLeaseToken
        : null;

    if (!isValidTournamentTvCapabilityToken(leaseToken)) {
      return tournamentTvError(
        "invalid_publisher_lease",
        "Publisher lease token имеет неверный формат.",
        400,
      );
    }

    const repository = getTournamentTvRepository();
    const result = await repository.claimPublisherLease(
      id,
      ownerTokenHash,
      hashTournamentTvCapabilityToken(leaseToken),
    );

    if (result === "busy") return publisherLeaseBusyResponse();
    if (result === "unauthorized") return unauthorizedResponse();
    if (result === "expired" || result === "revoked") {
      return unavailableStreamResponse();
    }

    const response = tournamentTvJson({ status: "acquired" });
    const ownerToken = request.cookies.get(`tv_owner_${id}`)?.value;
    if (ownerToken) {
      setTournamentTvCookie(request, response, "owner", id, ownerToken);
    }
    return response;
  } catch (error) {
    logTournamentTvRouteError("publisher_lease_claim", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось получить управление трансляцией.",
      503,
      { "Retry-After": "5" },
    );
  }
}
