export interface TournamentIdGenerator {
  create(prefix: string): string;
}
