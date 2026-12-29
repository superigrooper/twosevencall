import type { NextRequest } from "next/server";
import { z } from "zod";
import { createTournamentDraftSession } from "@/domain/tournament/tournamentDraftFactory";
import { getLocalServerHostAccess } from "@/server/http/localServerApiAccess";
import { isLocalServerSessionId } from "@/server/http/localServerContracts";
import {
  localServerError,
  localServerJson,
  readLocalServerJsonBody,
  requestHasLocalServerSameOrigin,
} from "@/server/http/localServerHttp";
import { RandomUuidTournamentIdGenerator } from "@/server/infrastructure/crypto/randomUuidTournamentIdGenerator";
import { normalizeTournamentSettings } from "@/store/migrateTournamentStore";
import type {
  CreateTournamentDraftInput,
  TournamentSettings,
} from "@/types/tournament";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CREATE_DRAFT_BODY_MAX_BYTES = 256 * 1024;
const createDraftRequestSchema = z
  .object({
    name: z.string().max(160).optional(),
    gameType: z.enum(["standard", "horse"]).optional(),
    settings: z.unknown().optional(),
    templateId: z.string().min(1).max(128).optional(),
    players: z.array(z.string().max(80)).max(500).optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.templateId
        ? value.settings === undefined
        : value.settings !== undefined && value.name !== undefined,
    {
      message:
        "Укажите либо templateId, либо настройки турнира и его название.",
    },
  );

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

export async function POST(request: NextRequest) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerError(
      "invalid_origin",
      "Запрос должен поступить с того же адреса локального сервера.",
      403,
    );
  }

  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  const body = await readLocalServerJsonBody(
    request,
    CREATE_DRAFT_BODY_MAX_BYTES,
  );
  if (!body.ok) return body.response;

  const parsed = createDraftRequestSchema.safeParse(body.value);
  if (!parsed.success) {
    return localServerError(
      "invalid_draft",
      "Параметры нового турнира имеют неверный формат.",
      400,
    );
  }

  let settings: TournamentSettings | null = null;
  let templateId: string | null = null;
  let templateName: string | null = null;

  if (parsed.data.templateId !== undefined) {
    if (!isLocalServerSessionId(parsed.data.templateId)) {
      return localServerError(
        "invalid_template_id",
        "Идентификатор шаблона имеет неверный формат.",
        400,
      );
    }

    try {
      const template = await access.runtime.templateRepository.getTemplate(
        parsed.data.templateId,
      );
      if (!template) {
        return localServerError("template_not_found", "Шаблон не найден.", 404);
      }

      settings = normalizeTournamentSettings(template.settings);
      templateId = template.id;
      templateName = template.name;
    } catch {
      return localServerError(
        "local_storage_unavailable",
        "Не удалось прочитать шаблон турнира.",
        503,
      );
    }
  } else {
    settings = normalizeTournamentSettings(parsed.data.settings);
  }

  if (!settings) {
    return localServerError(
      "invalid_tournament_settings",
      "Настройки структуры, взносов или выплат не прошли проверку.",
      400,
    );
  }

  const input: CreateTournamentDraftInput = {
    name: parsed.data.name ?? templateName ?? "Новый турнир",
    settings,
    ...(templateId ? { templateId } : {}),
    ...(parsed.data.gameType ? { gameType: parsed.data.gameType } : {}),
    ...(parsed.data.players ? { players: parsed.data.players } : {}),
  };

  try {
    const idGenerator = new RandomUuidTournamentIdGenerator();
    const session = createTournamentDraftSession(input, {
      now: Date.now(),
      createId: (prefix) => idGenerator.create(prefix),
      actor: {
        source: "app",
        actorName: "Tournament host",
        deviceId: "local-host",
        deviceLabel: "Local manager",
      },
    });
    const created = templateId
      ? await access.runtime.templateRepository.createSessionFromTemplate(
          session,
        )
      : await access.runtime.repository.create(session);
    if (!created) {
      return localServerError("template_not_found", "Шаблон не найден.", 404);
    }

    await access.runtime.revisionPublisher.publish({
      sessionId: created.session.id,
      revision: created.revision,
    });

    return localServerJson(
      {
        session: created.session,
        revision: created.revision,
      },
      201,
    );
  } catch {
    return localServerJson(
      {
        error: "local_storage_unavailable",
        message: "Не удалось создать черновик турнира.",
      },
      503,
    );
  }
}
