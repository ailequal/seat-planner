import { useTranslation } from "react-i18next";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Units } from "@/domain/project.ts";

/**
 * Form field that chooses between metric and US units, with a line that
 * explains the choice can be changed later without moving anything.
 */
export function UnitsField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: Units;
  onChange: (units: Units) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{t("units.label")}</Label>
      <Select value={value} onValueChange={(next) => onChange(next as Units)}>
        <SelectTrigger id={id} aria-describedby={`${id}-hint`} className="w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="metric">{t("units.metric")}</SelectItem>
          <SelectItem value="us">{t("units.us")}</SelectItem>
        </SelectContent>
      </Select>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {t("units.hint")}
      </p>
    </div>
  );
}
