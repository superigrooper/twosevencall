import {
  calculateIcmResults,
  type IcmPlayer,
  MAX_ICM_PLAYERS,
} from "@/lib/icmCalculator";
import { calculateTournamentPrizePool } from "@/lib/tournamentModel";
import { calculatePayoutAmounts } from "@/lib/tournamentPayouts";
import type {
  TournamentIcmStackOverride,
  TournamentSession,
} from "@/types/tournament";

export interface TournamentIcmSettlementRow {
  participantId: string;
  name: string;
  stack: number;
  icmEquity: number;
  payout: number;
}

export interface TournamentIcmSettlementPreview {
  rows: TournamentIcmSettlementRow[];
  totalPayout: number;
  error: string | null;
}

function roundIcmEquities(equities: number[], totalPayout: number): number[] {
  const rounded = equities.map((equity) => Math.floor(equity));
  const remainder =
    totalPayout - rounded.reduce((total, amount) => total + amount, 0);
  const order = equities
    .map((equity, index) => ({
      index,
      fraction: equity - rounded[index],
    }))
    .sort(
      (left, right) =>
        right.fraction - left.fraction || left.index - right.index,
    );

  if (
    !Number.isSafeInteger(remainder) ||
    remainder < 0 ||
    remainder > order.length
  ) {
    throw new Error("Не удалось точно округлить выплаты по ICM.");
  }

  for (let index = 0; index < remainder; index += 1) {
    rounded[order[index].index] += 1;
  }

  return rounded;
}

function errorPreview(error: string): TournamentIcmSettlementPreview {
  return { rows: [], totalPayout: 0, error };
}

/**
 * Builds an ICM deal for the remaining active players. Places already assigned
 * to eliminated players are removed from the remaining prize schedule.
 */
export function getTournamentIcmSettlementPreview(
  session: TournamentSession,
  stackOverrides?: TournamentIcmStackOverride[],
): TournamentIcmSettlementPreview {
  const activeParticipants = session.participants.filter(
    (participant) => participant.status === "active",
  );

  if (activeParticipants.length < 2) {
    return errorPreview(
      "Для расчёта ICM должно оставаться не менее двух игроков.",
    );
  }

  if (activeParticipants.length > MAX_ICM_PLAYERS) {
    return errorPreview(
      `Точный расчёт ICM поддерживает не более ${MAX_ICM_PLAYERS} игроков.`,
    );
  }

  const missingStack = activeParticipants.find(
    (participant) =>
      !Number.isSafeInteger(participant.currentStack) ||
      (participant.currentStack ?? 0) <= 0,
  );

  if (missingStack) {
    return errorPreview(
      `Не указан положительный стек игрока «${missingStack.name}». Укажите его в списке игроков и повторите расчёт.`,
    );
  }

  const currentStackTotal = activeParticipants.reduce(
    (total, participant) => total + (participant.currentStack ?? 0),
    0,
  );
  if (!Number.isSafeInteger(currentStackTotal) || currentStackTotal <= 0) {
    return errorPreview(
      "Общее количество фишек не помещается в безопасный диапазон чисел.",
    );
  }

  let stackByParticipant = new Map<string, number>();
  if (stackOverrides) {
    if (
      stackOverrides.length !== activeParticipants.length ||
      new Set(stackOverrides.map((item) => item.participantId)).size !==
        stackOverrides.length
    ) {
      return errorPreview(
        "Для ICM нужно указать скорректированный стек каждого активного игрока.",
      );
    }

    const activeParticipantIds = new Set(
      activeParticipants.map((participant) => participant.id),
    );
    for (const override of stackOverrides) {
      if (
        !activeParticipantIds.has(override.participantId) ||
        !Number.isSafeInteger(override.stack) ||
        override.stack <= 0
      ) {
        return errorPreview(
          "Скорректированный стек каждого игрока должен быть положительным целым числом.",
        );
      }
      stackByParticipant.set(override.participantId, override.stack);
    }

    const adjustedStackTotal = stackOverrides.reduce(
      (total, item) => total + item.stack,
      0,
    );
    if (
      !Number.isSafeInteger(adjustedStackTotal) ||
      adjustedStackTotal !== currentStackTotal
    ) {
      return errorPreview(
        `Сумма скорректированных стеков должна оставаться равной ${currentStackTotal} фишкам.`,
      );
    }
  }

  const prizePool = calculateTournamentPrizePool(session.participants);
  if (!Number.isSafeInteger(prizePool) || prizePool <= 0) {
    return errorPreview("В турнире нет положительного призового фонда.");
  }

  const payoutAmounts = calculatePayoutAmounts(
    prizePool,
    session.settings.payouts.rows,
  );
  const alreadyAssignedPlaces = new Set(
    session.participants.flatMap((participant) =>
      participant.status === "eliminated" && participant.finishPlace !== null
        ? [participant.finishPlace]
        : [],
    ),
  );
  const remainingPayouts = session.settings.payouts.rows.flatMap(
    (row, index) =>
      alreadyAssignedPlaces.has(row.place) ? [] : [payoutAmounts[index] ?? 0],
  );

  if (remainingPayouts.length === 0) {
    return errorPreview(
      "В настройках турнира не осталось призовых мест для ICM.",
    );
  }

  if (remainingPayouts.length > activeParticipants.length) {
    return errorPreview(
      "Оставшихся призовых мест больше, чем игроков. Проверьте уже назначенные места.",
    );
  }

  const totalPayout = remainingPayouts.reduce(
    (total, payout) => total + payout,
    0,
  );
  if (!Number.isSafeInteger(totalPayout) || totalPayout <= 0) {
    return errorPreview(
      "Оставшаяся к распределению призовая сумма равна нулю.",
    );
  }

  const players: IcmPlayer[] = activeParticipants.map((participant) => ({
    id: participant.id,
    name: participant.name,
    stack:
      stackByParticipant.get(participant.id) ??
      (participant.currentStack as number),
  }));

  try {
    const results = calculateIcmResults(players, remainingPayouts);
    const roundedPayouts = roundIcmEquities(
      results.map((result) => result.icmEquity),
      totalPayout,
    );
    const rows = results.map((result, index) => ({
      participantId: result.id,
      name: result.name,
      stack: result.stack,
      icmEquity: result.icmEquity,
      payout: roundedPayouts[index],
    }));

    if (rows.reduce((total, row) => total + row.payout, 0) !== totalPayout) {
      return errorPreview(
        "Сумма рассчитанных выплат не совпала с призовым фондом.",
      );
    }

    return { rows, totalPayout, error: null };
  } catch (error) {
    return errorPreview(
      error instanceof Error
        ? error.message
        : "Не удалось выполнить расчёт ICM.",
    );
  }
}
