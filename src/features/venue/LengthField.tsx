import { type KeyboardEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Units } from "@/domain/project.ts";
import {
  cmToFeetAndInches,
  cmToInches,
  cmToMeters,
  inchesToCm,
  type LengthKind,
  metersToCm,
  parseDecimal,
} from "@/domain/units.ts";
import { currentLanguage } from "@/i18n/index.ts";
import { useCommitOnLeave } from "@/features/shell/pendingInput.ts";
import { toast } from "@/features/shell/toast.ts";

/** Shows a number the way the interface language writes it, without grouping. */
function show(value: number, digits: number, language: string): string {
  return new Intl.NumberFormat(language, {
    maximumFractionDigits: digits,
    useGrouping: false,
  }).format(value);
}

/**
 * A form field for a length, in the units of the project.
 *
 * The value is always in centimeters, in and out. The field shows it as
 * centimeters or meters in a metric project, and as inches, or feet and
 * inches, in a US project. Small things such as tables use the small unit,
 * and large things such as areas use the large one.
 *
 * The value is committed when the field loses focus or Enter is pressed.
 * Text that is not a number is not kept, and a message says what to type.
 */
export function LengthField({
  label,
  value,
  units,
  kind,
  onCommit,
  disabled,
}: {
  label: string;
  value: number;
  units: Units;
  kind: LengthKind;
  onCommit: (centimeters: number) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("venue");
  const language = currentLanguage();
  const id = useId();

  if (units === "us" && kind === "area") {
    // A position left of or above the origin is negative. The sign is shown
    // once, on the feet, and applies to the whole length: "-3 ft 6 in" is
    // three and a half feet to the left.
    const negative = Math.round(cmToInches(value)) < 0;
    const { feet, inches } = cmToFeetAndInches(Math.abs(value));
    const signed = (totalInches: number) =>
      inchesToCm(negative ? -totalInches : totalInches);
    return (
      <div className="grid gap-1.5">
        <span className="text-sm font-medium">{label}</span>
        <div className="flex items-center gap-2">
          <NumberInput
            ariaLabel={t("panel.feetOf", { label })}
            shown={`${negative ? "-" : ""}${feet}`}
            suffix={t("panel.feet")}
            example="12"
            disabled={disabled}
            onCommit={(typed) => {
              // A typed sign decides the direction of the whole length.
              const toLeft = typed < 0 || Object.is(typed, -0);
              const total = Math.abs(typed) * 12 + inches;
              onCommit(inchesToCm(toLeft ? -total : total));
            }}
          />
          <NumberInput
            ariaLabel={t("panel.inchesOf", { label })}
            shown={String(inches)}
            suffix={t("panel.inches")}
            example="6"
            disabled={disabled}
            onCommit={(typed) => onCommit(signed(feet * 12 + Math.abs(typed)))}
          />
        </div>
      </div>
    );
  }

  const unit =
    units === "metric"
      ? kind === "area"
        ? {
            suffix: "m",
            shown: show(cmToMeters(value), 2, language),
            toCm: metersToCm,
            example: "12.5",
          }
        : {
            suffix: "cm",
            shown: show(value, 1, language),
            toCm: (typed: number) => typed,
            example: "180",
          }
      : {
          suffix: t("panel.inches"),
          shown: show(cmToInches(value), 1, language),
          toCm: inchesToCm,
          example: "60",
        };

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <NumberInput
        id={id}
        shown={unit.shown}
        suffix={unit.suffix}
        example={unit.example}
        disabled={disabled}
        onCommit={(typed) => onCommit(unit.toCm(typed))}
      />
    </div>
  );
}

/**
 * A text field for one number with a unit after it. It accepts a comma or a
 * point as the decimal mark. Escape brings back the stored value.
 */
export function NumberInput({
  id,
  ariaLabel,
  shown,
  suffix,
  example,
  disabled,
  onCommit,
}: {
  id?: string;
  ariaLabel?: string;
  shown: string;
  suffix: string;
  example: string;
  disabled?: boolean;
  onCommit: (value: number) => void;
}) {
  const { t } = useTranslation("venue");
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    if (draft === null) {
      return;
    }
    const typed = draft;
    setDraft(null);
    if (typed.trim() === shown) {
      return;
    }
    const value = parseDecimal(typed);
    if (value === null) {
      toast.error(t("messages.invalidNumber", { example }));
      return;
    }
    onCommit(value);
  }

  useCommitOnLeave(commit);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      setDraft(null);
      const input = event.currentTarget;
      requestAnimationFrame(() => input.blur());
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <Input
        id={id}
        aria-label={ariaLabel}
        inputMode="decimal"
        value={draft ?? shown}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
        disabled={disabled}
        className="h-8 w-24"
      />
      <span className="text-sm text-muted-foreground">{suffix}</span>
    </div>
  );
}
