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

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPDATE_TEMPLATE_BODY_MAX_BYTES = 2 * 1024;
const updateTemplateRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
  })
  .strict();

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: NextRequest, context: RouteContext) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerError(
      "invalid_origin",
      "Запрос должен поступить с того же адреса локального сервера.",
      403,
    );
  }

  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  const { id } = await context.params;
  if (!isLocalServerSessionId(id)) {
    return localServerError(
      "invalid_template_id",
      "Идентификатор шаблона имеет неверный формат.",
      400,
    );
  }

  const body = await readLocalServerJsonBody(
    request,
    UPDATE_TEMPLATE_BODY_MAX_BYTES,
  );
  if (!body.ok) return body.response;

  const parsed = updateTemplateRequestSchema.safeParse(body.value);
  if (!parsed.success) {
    return localServerError(
      "invalid_template",
      "Название шаблона имеет неверный формат.",
      400,
    );
  }

  try {
    const current = await access.runtime.templateRepository.getTemplate(id);
    if (!current) {
      return localServerError("template_not_found", "Шаблон не найден.", 404);
    }

    const updated = await access.runtime.templateRepository.updateTemplate({
      ...current,
      name: parsed.data.name,
      updatedAt: Date.now(),
    });
    if (!updated) {
      return localServerError("template_not_found", "Шаблон не найден.", 404);
    }

    return localServerJson({ template: updated });
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось обновить шаблон турнира.",
      503,
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerError(
      "invalid_origin",
      "Запрос должен поступить с того же адреса локального сервера.",
      403,
    );
  }

  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  const { id } = await context.params;
  if (!isLocalServerSessionId(id)) {
    return localServerError(
      "invalid_template_id",
      "Идентификатор шаблона имеет неверный формат.",
      400,
    );
  }

  try {
    const result = await access.runtime.templateRepository.deleteTemplate(
      id,
      Date.now(),
    );
    if (!result.deleted) {
      return localServerError("template_not_found", "Шаблон не найден.", 404);
    }

    await Promise.allSettled(
      result.updatedSessions.map((item) =>
        access.runtime.revisionPublisher.publish({
          sessionId: item.session.id,
          revision: item.revision,
        }),
      ),
    );

    return localServerJson({
      deleted: true,
      updatedSessions: result.updatedSessions.map((item) => ({
        sessionId: item.session.id,
        revision: item.revision,
      })),
    });
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось удалить шаблон турнира.",
      503,
    );
  }
}
