export interface TournamentRevisionPublisher {
  /** Publishes only after the repository has committed the new revision. */
  publish(input: { sessionId: string; revision: number }): Promise<void>;
}
