import type { NextRequest } from "next/server";
import { z } from "zod";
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
import type { TournamentTemplate } from "@/types/tournament";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CREATE_TEMPLATE_BODY_MAX_BYTES = 16 * 1024;
const createTemplateRequestSchema = z
  .object({
    sessionId: z.string().max(128),
    name: z.string().max(160).optional(),
  })
  .strict();

export async function GET(request: NextRequest) {
  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  try {
    const templates = await access.runtime.templateRepository.listTemplates();
    return localServerJson({ templates });
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось прочитать шаблоны турниров.",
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
    CREATE_TEMPLATE_BODY_MAX_BYTES,
  );
  if (!body.ok) return body.response;

  const parsed = createTemplateRequestSchema.safeParse(body.value);
  if (
    !parsed.success ||
    !isLocalServerSessionId(parsed.data.sessionId)
  ) {
    return localServerError(
      "invalid_template",
      "Параметры нового шаблона имеют неверный формат.",
      400,
    );
  }

  try {
    const current = await access.runtime.repository.get(parsed.data.sessionId);
    if (!current) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }
    if (current.session.status !== "draft") {
      return localServerError(
        "draft_required",
        "Шаблон можно сохранить только из черновика турнира.",
        422,
      );
    }

    const name = (parsed.data.name?.trim() || current.session.name).slice(
      0,
      80,
    );
    if (!name) {
      return localServerError(
        "invalid_template_name",
        "Укажите название шаблона.",
        400,
      );
    }

    const settings = normalizeTournamentSettings(
      current.session.settings,
    );
    if (!settings) {
      return localServerError(
        "invalid_tournament_settings",
        "Настройки турнира не прошли проверку и не могут стать шаблоном.",
        422,
      );
    }

    const now = Date.now();
    const idGenerator = new RandomUuidTournamentIdGenerator();
    const template: TournamentTemplate = {
      format: "raise-up-tournament-template",
      schemaVersion: 1,
      id: idGenerator.create("template"),
      name,
      settings,
      createdAt: now,
      updatedAt: now,
    };
    const created =
      await access.runtime.templateRepository.createTemplateFromDraft(
        template,
        current.session.id,
        current.revision,
      );
    if (!created) {
      return localServerError(
        "revision_conflict",
        "Черновик изменился или турнир уже запущен. Обновите состояние и повторите сохранение.",
        409,
      );
    }

    return localServerJson({ template: created }, 201);
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось сохранить шаблон турнира.",
      503,
    );
  }
}
