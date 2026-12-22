"use client";
import { type CSSProperties, type ReactNode, type Ref, useId, useState } from "react";
import { t } from "@/i18n";

// Arabic, Persian, Devanagari and Bengali keyboards can enter native decimal digits.
const nativeDigits = "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹०१२३४५६७८९০১২৩৪৫৬৭৮৯";
export const plainDigits = (text: string) => text.replace(/[٠-٩۰-۹०-९০-৯]/g, (digit) => String(nativeDigits.indexOf(digit) % 10));

interface NumberFieldProps {
  label: string;
  hideLabel?: boolean;
  value: number | null;
  min: number;
  max: number;
  onCommit: (value: number | null) => void;
  /** Whether the field may be empty, and what it says then. */
  empty?: string;
  unit?: string;
}

/** A whole number. Good values count while they are typed; others are explained and pulled into range on leaving. */
export function NumberField({ label, hideLabel, value, min, max, onCommit, empty, unit }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const hint = useId();
  const typed = draft ? Number(draft) : null;
  const outside = typed !== null && (typed < min || typed > max);
  const take = (next: number) => {
    setDraft(null);
    onCommit(Math.min(max, Math.max(min, next)));
  };
  return (
    <div className="number">
      <label>
        <span className={hideLabel ? "plain" : "number-label"}>{label}</span>
        <span className="number-box" dir="ltr">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder={empty}
            value={draft ?? value ?? ""}
            aria-invalid={outside || undefined}
            aria-describedby={outside ? hint : undefined}
            onChange={(event) => {
              const text = plainDigits(event.target.value).replace(/[^0-9]/g, "").slice(0, 6);
              setDraft(text);
              if (!text) {
                if (empty !== undefined) onCommit(null);
                return;
              }
              const next = Number(text);
              if (next >= min && next <= max) onCommit(next);
            }}
            onBlur={() => {
              if (draft && Number(draft) !== value) take(Number(draft));
              else setDraft(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
              if (!step || value === null) return;
              event.preventDefault();
              take(value + step * (event.shiftKey ? 10 : 1));
            }}
          />
          {unit ? <i aria-hidden="true">{unit}</i> : null}
        </span>
      </label>
      {outside ? (
        <p id={hint} className="hint" role="status">
          {t("From {min} to {max}", { min, max })}
        </p>
      ) : null}
    </div>
  );
}

interface RangeFieldProps {
  label: string;
  /** Name of the slider itself, next to the number field of the same name. */
  sliderLabel: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  unit?: string;
  /** What the two ends mean. */
  ends?: readonly [low: ReactNode, high: ReactNode];
}

/** A slider with a number field beside it. */
export function RangeField({ label, sliderLabel, value, min, max, step = 1, onChange, unit, ends }: RangeFieldProps) {
  return (
    <div className="range">
      <NumberField label={label} value={value} min={min} max={max} unit={unit} onCommit={(next) => (next === null ? undefined : onChange(next))} />
      <input
        type="range"
        aria-label={sliderLabel}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ "--at": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {ends ? (
        <p className="range-ends" dir="ltr">
          <span dir="auto">{ends[0]}</span>
          <span dir="auto">{ends[1]}</span>
        </p>
      ) : null}
    </div>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  hideLabel?: boolean;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  /** The first two get a row of their own above the others. */
  lead?: boolean;
}

/** One of a few, side by side. */
export function Choice<T extends string>({ label, hideLabel = false, value, options, onChange, lead = false }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className={hideLabel ? "plain" : "field-label"}>{label}</legend>
      <div data-lead={lead || undefined} style={lead ? ({ "--span": Math.round(12 / (options.length - 2)) } as CSSProperties) : undefined}>
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name} value={option.value} checked={option.value === value} onChange={() => onChange(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** On or off, at once. */
export function Switch({ label, help, checked, onChange }: { label: string; help?: ReactNode; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="switch">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="checkbox" role="switch" checked={checked} aria-describedby={help ? `${id}-help` : undefined} onChange={(event) => onChange(event.target.checked)} />
      {help ? (
        <p id={`${id}-help`} className="hint">
          {help}
        </p>
      ) : null}
    </div>
  );
}

/** A text that only counts once it makes sense, such as a colour. */
export function DraftField({ label, value, read, onCommit, ...rest }: { label: string; value: string; read: (text: string) => string | null; onCommit: (value: string) => void; maxLength?: number; inputMode?: "numeric" | "text"; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...rest}
      type="text"
      aria-label={label}
      dir="ltr"
      spellCheck={false}
      autoComplete="off"
      value={draft ?? value}
      aria-invalid={(draft !== null && read(draft) === null) || undefined}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = read(event.target.value);
        if (next !== null) onCommit(next);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

export function Group({ title, children, ref }: { title: string; children: ReactNode; ref?: Ref<HTMLElement> }) {
  const id = useId();
  return (
    <section ref={ref} className="group" aria-labelledby={id}>
      <h3 id={id} className="group-title">
        {title}
      </h3>
      {children}
    </section>
  );
}
