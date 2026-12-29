import type { VersionedTournamentSession } from "@/server/ports/tournamentSessionRepository";
import type { TournamentSession, TournamentTemplate } from "@/types/tournament";

export interface DeleteTournamentTemplateResult {
  deleted: boolean;
  /** Sessions whose template reference was cleared, each with its new revision. */
  updatedSessions: VersionedTournamentSession[];
}

/**
 * Persistence port for reusable tournament setup templates.
 * Deleting a template must atomically clear any session references and bump
 * those sessions' revisions.
 */
export interface TournamentTemplateRepository {
  getTemplate(templateId: string): Promise<TournamentTemplate | null>;
  listTemplates(): Promise<TournamentTemplate[]>;
  createTemplate(template: TournamentTemplate): Promise<TournamentTemplate>;
  createTemplateFromDraft(
    template: TournamentTemplate,
    sourceSessionId: string,
    expectedRevision: number,
  ): Promise<TournamentTemplate | null>;
  updateTemplate(
    template: TournamentTemplate,
  ): Promise<TournamentTemplate | null>;
  createSessionFromTemplate(
    session: TournamentSession,
  ): Promise<VersionedTournamentSession | null>;
  deleteTemplate(
    templateId: string,
    updatedAt: number,
  ): Promise<DeleteTournamentTemplateResult>;
}
