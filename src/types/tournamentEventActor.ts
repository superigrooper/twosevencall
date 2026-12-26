export type TournamentEventActorSource = "app" | "remote" | "system";

export interface TournamentEventActorIdentity {
  actorName: string;
  deviceId?: string;
  deviceLabel?: string;
}

export interface TournamentEventActor extends TournamentEventActorIdentity {
  source: TournamentEventActorSource;
}
