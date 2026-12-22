export default function formatPlayerCount(count: number): string {
  const normalizedCount = Math.abs(Math.trunc(count));
  const lastTwoDigits = normalizedCount % 100;
  const lastDigit = normalizedCount % 10;

  const noun =
    lastTwoDigits >= 11 && lastTwoDigits <= 14
      ? "игроков"
      : lastDigit === 1
        ? "игрок"
        : lastDigit >= 2 && lastDigit <= 4
          ? "игрока"
          : "игроков";

  return `${count} ${noun}`;
}
