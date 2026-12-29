import type { TournamentTemplate } from "@/types/tournament";
import type { VersionedTournamentSession } from "@/server/ports/tournamentSessionRepository";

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
  updateTemplate(template: TournamentTemplate): Promise<TournamentTemplate | null>;
  deleteTemplate(
    templateId: string,
    updatedAt: number,
  ): Promise<DeleteTournamentTemplateResult>;
}
