import type { NumberFieldProps } from "@/types/poker";
import ValidatedNumberInput from "./ValidatedNumberInput";

const INPUT_CLASS = `
  w-24 rounded-lg border bg-[var(--ru-color-surface-muted)] px-3 py-2 text-center
  text-[var(--ru-color-text)] outline-none transition-colors
  border-[var(--ru-color-border)] focus:border-[var(--ru-color-accent)]
`;

export default function NumberField({
  id,
  label,
  value,
  min = 0,
  max,
  step,
  blindScale,
  customValues,
  onChange,
}: NumberFieldProps) {
  return (
    <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_10rem] items-center gap-3">
      <label
        htmlFor={id}
        className="min-w-0 text-sm font-medium text-[var(--ru-color-text-muted)]"
      >
        {label}
      </label>
      <ValidatedNumberInput
        id={id}
        value={value}
        min={min}
        max={max}
        step={step}
        blindScale={blindScale}
        customValues={customValues}
        onChange={onChange}
        controlLabel={label.replace(/:$/, "")}
        className={INPUT_CLASS}
      />
    </div>
  );
}
