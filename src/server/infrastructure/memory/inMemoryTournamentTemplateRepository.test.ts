import { describe, expect, it } from "vitest";
import { InMemoryTournamentSessionRepository } from "@/server/infrastructure/memory/inMemoryTournamentSessionRepository";
import type { TournamentSession, TournamentTemplate } from "@/types/tournament";

const NOW = 1_767_000_000_000;

function createTemplate(id = "template-1"): TournamentTemplate {
  return {
    format: "raise-up-tournament-template",
    schemaVersion: 1,
    id,
    name: "Friday structure",
    settings: {} as TournamentTemplate["settings"],
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function createSession(
  id: string,
  templateId: string | null,
): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id,
    templateId,
    name: "Template repository test",
    status: "draft",
    settings: {} as TournamentSession["settings"],
    participants: [],
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 600,
      isPaused: true,
      updatedAt: NOW,
    },
    events: [],
    createdAt: NOW,
    updatedAt: NOW,
    startedAt: null,
    completedAt: null,
  };
}

describe("InMemoryTournamentSessionRepository templates", () => {
  it("uses the current draft revision when saving and creating from a template", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    const source = createSession("template-source", null);
    const template = createTemplate("atomic-template");

    await repository.create(source);
    expect(
      await repository.createTemplateFromDraft(
        template,
        source.id,
        1,
      ),
    ).toBeNull();

    const saved = await repository.createTemplateFromDraft(
      template,
      source.id,
      0,
    );
    expect(saved).toEqual(template);

    const linkedSession = createSession(
      "template-derived-session",
      template.id,
    );
    expect(
      await repository.createSessionFromTemplate(linkedSession),
    ).toEqual({ session: linkedSession, revision: 0 });

    const missingTemplateSession = createSession(
      "missing-template-session",
      "missing-template",
    );
    expect(
      await repository.createSessionFromTemplate(missingTemplateSession),
    ).toBeNull();
    expect(
      await repository.get(missingTemplateSession.id),
    ).toBeNull();
  });

  it("creates, lists, updates and deletes templates while revising linked sessions", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    const template = createTemplate();
    const linked = createSession("linked-session", template.id);
    const unrelated = createSession("unrelated-session", null);

    await repository.createTemplate(template);
    await repository.create(linked);
    await repository.create(unrelated);

    expect(await repository.getTemplate(template.id)).toEqual(template);
    expect(await repository.listTemplates()).toEqual([template]);

    const renamed = {
      ...template,
      name: "Saturday structure",
      updatedAt: NOW + 1,
    };
    expect(await repository.updateTemplate(renamed)).toEqual(renamed);
    expect(await repository.listTemplates()).toEqual([renamed]);

    const deletion = await repository.deleteTemplate(template.id, NOW + 2);
    expect(deletion).toEqual({
      deleted: true,
      updatedSessions: [
        {
          session: {
            ...linked,
            templateId: null,
            updatedAt: NOW + 2,
          },
          revision: 1,
        },
      ],
    });
    expect(await repository.getTemplate(template.id)).toBeNull();
    expect(await repository.get(linked.id)).toEqual({
      session: {
        ...linked,
        templateId: null,
        updatedAt: NOW + 2,
      },
      revision: 1,
    });
    expect(await repository.get(unrelated.id)).toEqual({
      session: unrelated,
      revision: 0,
    });
    expect(await repository.deleteTemplate(template.id, NOW + 3)).toEqual({
      deleted: false,
      updatedSessions: [],
    });
  });
});
