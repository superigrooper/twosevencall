"use client";

import type React from "react";
import { useEffect, useRef } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";
import { usePokerStore } from "@/store/usePokerStore";
import type { TournamentRow } from "@/types/poker";

export const StructureTable: React.FC = () => {
  const { t } = useLanguage();
  const { grid, currentIndex } = usePokerStore();
  const activeRowRef = useRef<HTMLTableRowElement | null>(null);

  // The grid is a change signal: the active row can move when the structure is edited.
  // biome-ignore lint/correctness/useExhaustiveDependencies: grid changes must retrigger scrolling after structure edits.
  useEffect(() => {
    if (activeRowRef.current) {
      activeRowRef.current.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
    }
  }, [currentIndex, grid]);

  return (
    <div
      data-testid="structure-table"
      className="max-h-[380px] overflow-y-auto rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] transition-colors"
    >
      <table className="w-full border-collapse text-center text-sm">
        <thead className="sticky top-0 z-10 border-b border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-subtle)]">
          <tr>
            <th className="p-3 font-semibold">{t("Ур.")}</th>
            <th className="p-3 font-semibold">{t("Время")}</th>
            <th className="p-3 font-semibold">{t("МБ")}</th>
            <th className="p-3 font-semibold">{t("ББ")}</th>
            <th className="p-3 font-semibold">{t("Анте")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--ru-color-border)]">
          {grid.map((row: TournamentRow, index: number) => {
            const isActive = index === currentIndex;
            return (
              <tr
                key={
                  row.isBreak
                    ? `break-${grid.slice(0, index + 1).filter((item) => item.isBreak).length}`
                    : `level-${row.levelNum}`
                }
                ref={isActive ? activeRowRef : null}
                className={`transition-colors ${
                  row.isBreak
                    ? "bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-warning)] font-medium"
                    : "text-[var(--ru-color-text)]"
                } ${
                  isActive
                    ? "bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-accent)] font-bold"
                    : ""
                }`}
              >
                {row.isBreak ? (
                  <td
                    colSpan={5}
                    className="p-3 text-center text-xs tracking-wide"
                  >
                    {t("ПЕРЕРЫВ")} ({row.duration} {t("мин")})
                  </td>
                ) : (
                  <>
                    <td className="p-3">{row.levelNum}</td>
                    <td className="p-3 text-[var(--ru-color-text-subtle)]">
                      {row.duration} {t("мин")}
                    </td>
                    <td className="p-3">{row.sb}</td>
                    <td className="p-3">{row.bb}</td>
                    <td className="p-3 text-[var(--ru-color-warning)]">
                      {row.ante || "—"}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
