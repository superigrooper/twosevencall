import type { TournamentRevisionPublisher } from "@/server/ports/tournamentRevisionPublisher";

export interface TournamentRevisionNotification {
  sessionId: string;
  revision: number;
}

export type TournamentRevisionListener = (
  notification: TournamentRevisionNotification,
) => void;

export class InMemoryTournamentRevisionPublisher
  implements TournamentRevisionPublisher
{
  private readonly listeners = new Set<TournamentRevisionListener>();

  async publish(notification: TournamentRevisionNotification): Promise<void> {
    for (const listener of this.listeners) {
      try {
        listener(notification);
      } catch {
        // A subscriber must not roll back an already committed tournament command.
      }
    }
  }

  subscribe(listener: TournamentRevisionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
