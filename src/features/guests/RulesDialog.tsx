import { PlusIcon, Trash2Icon } from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { fullName } from "@/domain/guests.ts";
import type { RuleKind } from "@/domain/project.ts";
import {
  changeRuleKind,
  removeRule,
  type RuleStatus,
  ruleStatuses,
  setRule,
} from "@/domain/rules.ts";
import { toast } from "@/features/shell/toast.ts";
import { currentLanguage } from "@/i18n/index.ts";
import { SELECT_CLASS } from "@/lib/selectClass.ts";
import {
  changeProject,
  editProject,
  useProject,
} from "@/store/projectStore.ts";

const KINDS: readonly RuleKind[] = ["together", "apart"];
/** The id of the list that takes the first guest of a new rule. */
const FIRST_GUEST_FIELD = "new-rule-first";

/**
 * The seating rules of the project: two guests who sit at the same table,
 * or who do not.
 *
 * The form reads like a sentence: a guest, "sits with" or "does not sit
 * with", another guest. Each rule in the list says how it stands in the
 * current seating. Each change is kept at once, as one undo step.
 */
export function RulesDialog({
  open,
  onOpenChange,
  readOnly,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** In a tab that cannot edit, the rules are shown and nothing changes. */
  readOnly: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Mounted only while open, so the form is empty each time. */}
      {open && (
        <RulesContent readOnly={readOnly} onDone={() => onOpenChange(false)} />
      )}
    </Dialog>
  );
}

function RulesContent({
  readOnly,
  onDone,
}: {
  readOnly: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation("guests");
  const project = useProject();
  const language = currentLanguage();
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [kind, setKind] = useState<RuleKind>("together");
  const [problem, setProblem] = useState<
    "choose" | "same-guest" | "no-change" | null
  >(null);

  const statuses = useMemo(
    () => (project ? ruleStatuses(project) : []),
    [project],
  );
  // The guests by last name, the way a person looks someone up.
  const guests = useMemo(() => {
    const collator = new Intl.Collator(language, { sensitivity: "base" });
    return [...(project?.guests ?? [])].sort(
      (a, b) =>
        collator.compare(
          a.lastName || a.firstName,
          b.lastName || b.firstName,
        ) || collator.compare(a.firstName, b.firstName),
    );
  }, [project?.guests, language]);

  function add(event: FormEvent) {
    event.preventDefault();
    if (!project || first === "" || second === "") {
      setProblem("choose");
      return;
    }
    const result = setRule(project, first, second, kind);
    if (!result.ok) {
      setProblem(result.reason === "not-found" ? "choose" : result.reason);
      return;
    }
    if (!changeProject(result.change)) {
      return;
    }
    toast.success(t("messages.ruleAdded"));
    setSecond("");
    setProblem(null);
  }

  const guestList = (
    id: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
  ) => (
    <div className="grid min-w-0 flex-1 gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setProblem(null);
        }}
        aria-invalid={problem !== null}
        aria-describedby={problem ? "new-rule-problem" : undefined}
        className={`${SELECT_CLASS} w-full`}
      >
        <option value="">{t("rules.chooseGuest")}</option>
        {guests.map((guest) => (
          <option key={guest.id} value={guest.id}>
            {fullName(guest)}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <DialogContent className="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{t("rules.title")}</DialogTitle>
        <DialogDescription>
          {readOnly ? t("rules.readOnly") : t("rules.description")}
        </DialogDescription>
      </DialogHeader>

      {statuses.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("rules.empty")}</p>
      ) : (
        <ul
          className="grid max-h-[40vh] gap-2 overflow-y-auto pr-1"
          data-testid="rule-list"
        >
          {statuses.map((status) => (
            <RuleRow key={status.rule.id} status={status} readOnly={readOnly} />
          ))}
        </ul>
      )}

      {!readOnly && (
        <form onSubmit={add} className="grid gap-2" noValidate>
          <h3 className="text-sm font-medium">{t("rules.new")}</h3>
          <div className="flex flex-wrap items-end gap-2">
            {guestList(FIRST_GUEST_FIELD, t("rules.first"), first, setFirst)}
            <div className="grid gap-1.5">
              <Label htmlFor="new-rule-kind">{t("rules.kind")}</Label>
              <select
                id="new-rule-kind"
                value={kind}
                onChange={(event) => {
                  setKind(event.target.value as RuleKind);
                  setProblem(null);
                }}
                className={`${SELECT_CLASS} w-44`}
              >
                {KINDS.map((each) => (
                  <option key={each} value={each}>
                    {t(`rules.kinds.${each}`)}
                  </option>
                ))}
              </select>
            </div>
            {guestList("new-rule-second", t("rules.second"), second, setSecond)}
            <Button type="submit" variant="outline">
              <PlusIcon />
              {t("rules.add")}
            </Button>
          </div>
          {problem && (
            <p
              id="new-rule-problem"
              role="alert"
              className="text-sm text-destructive"
            >
              {t(`rules.errors.${problem}`)}
            </p>
          )}
        </form>
      )}

      <DialogFooter>
        <Button onClick={onDone}>{t("rules.done")}</Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** One rule as a sentence, with how it stands and a button that removes it. */
function RuleRow({
  status,
  readOnly,
}: {
  status: RuleStatus;
  readOnly: boolean;
}) {
  const { t } = useTranslation("guests");
  const { rule, guests, state } = status;
  const names = {
    first: fullName(guests[0]),
    second: fullName(guests[1]),
  };

  return (
    <li
      className="flex items-center gap-2 text-sm"
      data-testid="rule-row"
      data-state={state}
    >
      <span className="min-w-0 flex-1 truncate text-right" title={names.first}>
        {names.first}
      </span>
      <select
        aria-label={t("rules.kindOf", names)}
        value={rule.kind}
        disabled={readOnly}
        onChange={(event) => {
          const kind = event.target.value as RuleKind;
          editProject((current) => {
            const result = changeRuleKind(current, rule.id, kind);
            return result.ok ? result.change : null;
          });
        }}
        className={`${SELECT_CLASS} w-44 shrink-0`}
      >
        {KINDS.map((each) => (
          <option key={each} value={each}>
            {t(`rules.kinds.${each}`)}
          </option>
        ))}
      </select>
      <span className="min-w-0 flex-1 truncate" title={names.second}>
        {names.second}
      </span>
      <Badge
        variant={state === "broken" ? "destructive" : "secondary"}
        className="w-28 shrink-0 justify-center"
      >
        {t(`rules.states.${state}`)}
      </Badge>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("rules.remove", names)}
        disabled={readOnly}
        onClick={() => {
          if (editProject((current) => removeRule(current, rule.id))) {
            toast.success(t("messages.ruleRemoved"));
            // The row goes away with its button. The focus moves to the
            // form for a new rule, so the keyboard keeps its place.
            document.getElementById(FIRST_GUEST_FIELD)?.focus();
          }
        }}
      >
        <Trash2Icon />
      </Button>
    </li>
  );
}
