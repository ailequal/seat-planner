import { FileUpIcon } from "lucide-react";
import { type ChangeEvent, type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  COLUMN_ROLES,
  type ColumnRole,
  decodeFileText,
  importGuests,
  type ImportOptions,
  type ImportPreview,
  type ImportRow,
  MAX_IMPORT_ROWS,
  previewGuestImport,
} from "@/domain/guestImport.ts";
import { toast } from "@/features/shell/toast.ts";
import { SELECT_CLASS } from "@/lib/selectClass.ts";
import { editProject, useProject } from "@/store/projectStore.ts";

/** How many rows of each list the preview shows before it says "and N more". */
const PREVIEW_LIMIT = 50;

/**
 * Imports guests from a CSV file or from pasted names.
 *
 * The dialog has two steps. The first one takes the file or the text. The
 * second one is a preview of what will happen: the use of each column, the
 * guests to add, the duplicates and the rejected rows. The use of a column
 * can be changed there. Nothing is added before the user confirms, and the
 * whole import is one undo step.
 */
export function ImportGuestsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Mounted only while open, so every import starts from the first step. */}
      {open && <ImportGuestsContent onDone={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function ImportGuestsContent({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation("guests");
  const { t: tCommon } = useTranslation();
  const project = useProject();
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** The text that is being imported, kept to read it again with other choices. */
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  // Kept here, so "Choose another source" returns to the tab the user was on.
  const [tab, setTab] = useState("file");
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  /** The group the imported guests go in, or "" for none. */
  const [groupId, setGroupId] = useState("");
  const groups = project?.groups ?? [];
  /**
   * The uses of the columns as they were when a list of uses got the focus.
   * On some systems an arrow key changes a closed list at once, so a list
   * passes through several uses on its way to the wanted one. Each of them
   * is applied to this starting point, not on top of the one before, or a
   * walk through the list would take the use away from every other column.
   */
  const usesAtFocus = useRef<(ColumnRole | null)[] | null>(null);

  /** Reads the text and shows the preview, or the reason it cannot be used. */
  function read(text: string) {
    const result = previewGuestImport(text, project?.guests ?? []);
    if (result.ok) {
      setError(null);
      setIncludeDuplicates(false);
      setGroupId("");
      setSource(text);
      setPreview(result.preview);
    } else {
      setPreview(null);
      setError(
        result.failure.kind === "too-many-rows"
          ? t("importDialog.errors.too-many-rows", {
              count: result.failure.count,
              limit: MAX_IMPORT_ROWS,
            })
          : t("importDialog.errors.empty"),
      );
    }
  }

  /**
   * Reads the same text again with what the user chose for its columns. A
   * choice that leaves no guest at all is not kept.
   */
  function readAgain(options: ImportOptions) {
    const result = previewGuestImport(source, project?.guests ?? [], options);
    if (result.ok) {
      setPreview(result.preview);
    } else {
      toast.error(t("importDialog.changeRefused"));
    }
  }

  /** Gives a column a use. A use belongs to one column at a time. */
  function setRole(index: number, role: ColumnRole | null) {
    if (!preview) {
      return;
    }
    const isName = (candidate: ColumnRole | null) =>
      candidate === "firstName" || candidate === "lastName";
    const before =
      usesAtFocus.current ?? preview.columns.map((column) => column.role);
    const roles = before.map((used) => {
      const taken =
        used === role ||
        // A full name column and a first or last name column exclude each other.
        (role === "fullName" && isName(used)) ||
        (isName(role) && used === "fullName");
      return taken ? null : used;
    });
    roles[index] = role;
    readAgain({ hasHeader: preview.hasHeader, roles });
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Allow choosing the same file again after a correction.
    event.target.value = "";
    if (!file) {
      return;
    }
    try {
      read(decodeFileText(new Uint8Array(await file.arrayBuffer())));
    } catch {
      setError(t("importDialog.errors.unreadableFile"));
    }
  }

  function previewPasted(event: FormEvent) {
    event.preventDefault();
    if (pasted.trim() === "") {
      setError(t("importDialog.errors.pasteRequired"));
      return;
    }
    read(pasted);
  }

  if (preview) {
    const toAdd = includeDuplicates
      ? [...preview.rows, ...preview.duplicates]
      : preview.rows;
    const namesGroups = preview.columns.some(
      (column) => column.role === "group",
    );

    return (
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("importDialog.preview")}</DialogTitle>
          <DialogDescription>
            {toAdd.length > 0
              ? t("importDialog.summary.toImport", { count: toAdd.length })
              : t("importDialog.nothingToImport")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[55vh] gap-4 overflow-y-auto pr-1">
          <ul className="grid gap-1 text-sm text-muted-foreground">
            <li>
              {preview.columns.length === 1 && preview.fullNames
                ? t("importDialog.summary.singleColumn")
                : preview.hasHeader
                  ? t("importDialog.summary.header")
                  : t("importDialog.summary.noHeader")}
            </li>
            {preview.ignoredColumns.length > 0 && (
              <li>
                {t("importDialog.summary.ignoredColumns", {
                  columns: preview.ignoredColumns
                    .map(
                      (column) =>
                        column.header ??
                        t("importDialog.summary.ignoredColumnNumber", {
                          position: column.position,
                        }),
                    )
                    .join(", "),
                })}
              </li>
            )}
          </ul>

          {preview.columns.length > 1 && (
            <section className="grid gap-2" data-testid="import-columns">
              <h3 className="font-medium">{t("importDialog.mapping.title")}</h3>
              <p className="text-sm text-muted-foreground">
                {t("importDialog.mapping.hint")}
              </p>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="import-has-header"
                  checked={preview.hasHeader}
                  onCheckedChange={(checked) =>
                    // The uses are found again for the new first row.
                    readAgain({ hasHeader: checked === true })
                  }
                />
                <Label htmlFor="import-has-header">
                  {t("importDialog.mapping.hasHeader")}
                </Label>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("importDialog.mapping.column")}</TableHead>
                    <TableHead>{t("importDialog.mapping.example")}</TableHead>
                    <TableHead>{t("importDialog.mapping.use")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.columns.map((column, index) => {
                    const name =
                      column.header ??
                      t("importDialog.mapping.number", {
                        position: column.position,
                      });
                    return (
                      <TableRow key={column.position}>
                        <TableCell className="font-medium">{name}</TableCell>
                        <TableCell className="max-w-48 truncate text-muted-foreground">
                          {column.example}
                        </TableCell>
                        <TableCell>
                          <select
                            aria-label={t("importDialog.mapping.useOf", {
                              column: name,
                            })}
                            value={column.role ?? ""}
                            onFocus={() => {
                              usesAtFocus.current = preview.columns.map(
                                (each) => each.role,
                              );
                            }}
                            onBlur={() => {
                              usesAtFocus.current = null;
                            }}
                            onChange={(event) =>
                              setRole(
                                index,
                                (event.target.value ||
                                  null) as ColumnRole | null,
                              )
                            }
                            className={`${SELECT_CLASS} w-44`}
                          >
                            <option value="">
                              {t("importDialog.mapping.roles.none")}
                            </option>
                            {COLUMN_ROLES.map((role) => (
                              <option key={role} value={role}>
                                {t(`importDialog.mapping.roles.${role}`)}
                              </option>
                            ))}
                          </select>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </section>
          )}

          {preview.namesMissing && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>
                {t("importDialog.namesMissing")}
              </AlertDescription>
            </Alert>
          )}

          {preview.rows.length > 0 && (
            <NameRows rows={preview.rows} testId="import-rows" />
          )}

          {groups.length > 0 && (
            <div className="grid gap-1.5">
              <Label htmlFor="import-group">
                {namesGroups
                  ? t("importDialog.groupDefault")
                  : t("importDialog.group")}
              </Label>
              <select
                id="import-group"
                value={groupId}
                onChange={(event) => setGroupId(event.target.value)}
                className={`${SELECT_CLASS} w-56`}
              >
                <option value="">{t("groups.none")}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {preview.duplicates.length > 0 && (
            <section className="grid gap-2" data-testid="import-duplicates">
              <h3 className="font-medium">
                {t("importDialog.duplicates.title", {
                  count: preview.duplicates.length,
                })}
              </h3>
              <p className="text-sm text-muted-foreground">
                {includeDuplicates
                  ? t("importDialog.duplicates.bodyIncluded")
                  : t("importDialog.duplicates.body")}
              </p>
              <NameRows rows={preview.duplicates} />
              <div className="flex items-center gap-2">
                <Checkbox
                  id="import-include-duplicates"
                  checked={includeDuplicates}
                  onCheckedChange={(checked) =>
                    setIncludeDuplicates(checked === true)
                  }
                />
                <Label htmlFor="import-include-duplicates">
                  {t("importDialog.duplicates.include")}
                </Label>
              </div>
            </section>
          )}

          {preview.rejected.length > 0 && (
            <section className="grid gap-2" data-testid="import-rejected">
              <h3 className="font-medium">
                {t("importDialog.rejected.title", {
                  count: preview.rejected.length,
                })}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t("importDialog.rejected.body")}
              </p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">
                      {t("importDialog.columns.row")}
                    </TableHead>
                    <TableHead>{t("importDialog.columns.content")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.rejected.slice(0, PREVIEW_LIMIT).map((rejected) => (
                    <TableRow key={rejected.row}>
                      <TableCell>{rejected.row}</TableCell>
                      <TableCell>{rejected.text}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <More count={preview.rejected.length - PREVIEW_LIMIT} />
            </section>
          )}
        </div>

        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={() => setPreview(null)}>
            {t("importDialog.back")}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onDone}>
              {tCommon("actions.cancel")}
            </Button>
            <Button
              disabled={toAdd.length === 0}
              onClick={() => {
                // One edit for the whole file, so one Undo removes it all,
                // the groups it created included.
                let created = 0;
                editProject((current) => {
                  const result = importGuests(
                    current,
                    toAdd,
                    groupId || undefined,
                  );
                  created = result.newGroups.length;
                  return result.change;
                });
                toast.success(
                  [
                    t("messages.imported", { count: toAdd.length }),
                    created > 0
                      ? t("messages.groupsCreated", { count: created })
                      : "",
                  ]
                    .join(" ")
                    .trim(),
                );
                onDone();
              }}
            >
              {t("importDialog.confirm", { count: toAdd.length })}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    );
  }

  return (
    <DialogContent className="sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>{t("importDialog.title")}</DialogTitle>
        <DialogDescription>{t("importDialog.description")}</DialogDescription>
      </DialogHeader>

      <Tabs
        value={tab}
        onValueChange={(next) => {
          setTab(next);
          setError(null);
        }}
      >
        <TabsList>
          <TabsTrigger value="file">{t("importDialog.fileTab")}</TabsTrigger>
          <TabsTrigger value="paste">{t("importDialog.pasteTab")}</TabsTrigger>
        </TabsList>

        <TabsContent value="file" className="grid gap-3 pt-2">
          <Label htmlFor="import-file">{t("importDialog.fileLabel")}</Label>
          <Input
            id="import-file"
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/plain"
            onChange={(event) => void chooseFile(event)}
            aria-describedby="import-file-hint"
          />
          <p id="import-file-hint" className="text-sm text-muted-foreground">
            {t("importDialog.fileHint")}
          </p>
          <a
            href="./samples/guests.csv"
            download="guests-sample.csv"
            className="flex w-fit items-center gap-1.5 text-sm underline underline-offset-4"
          >
            <FileUpIcon aria-hidden className="size-4" />
            {t("importDialog.sample")}
          </a>
        </TabsContent>

        <TabsContent value="paste">
          <form onSubmit={previewPasted} className="grid gap-3 pt-2">
            <Label htmlFor="import-paste">{t("importDialog.pasteLabel")}</Label>
            <Textarea
              id="import-paste"
              value={pasted}
              onChange={(event) => {
                setPasted(event.target.value);
                setError(null);
              }}
              placeholder={t("importDialog.pastePlaceholder")}
              rows={8}
              aria-describedby="import-paste-hint"
              // A long list scrolls inside the field, so the buttons stay in reach.
              className="max-h-64"
            />
            <p id="import-paste-hint" className="text-sm text-muted-foreground">
              {t("importDialog.pasteHint")}
            </p>
            <div>
              <Button type="submit">{t("importDialog.preview")}</Button>
            </div>
          </form>
        </TabsContent>
      </Tabs>

      {error && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("importDialog.title")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          {tCommon("actions.cancel")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/**
 * A short table of names with their row numbers. It has a column for the
 * details when one of the rows has any.
 */
function NameRows({ rows, testId }: { rows: ImportRow[]; testId?: string }) {
  const { t } = useTranslation("guests");
  const detailsOf = (row: ImportRow) =>
    [
      row.group,
      row.meal,
      row.child ? t("marks.child") : "",
      row.reducedMobility ? t("marks.reducedMobility") : "",
      row.notes,
      row.reply === "" ? "" : t(`replies.${row.reply}`),
    ]
      .filter((part) => part !== "")
      .join("  ·  ");
  const withDetails = rows.some((row) => detailsOf(row) !== "");
  return (
    <div data-testid={testId}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-16">
              {t("importDialog.columns.row")}
            </TableHead>
            <TableHead>{t("importDialog.columns.firstName")}</TableHead>
            <TableHead>{t("importDialog.columns.lastName")}</TableHead>
            {withDetails && (
              <TableHead>{t("importDialog.columns.details")}</TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.slice(0, PREVIEW_LIMIT).map((row) => (
            <TableRow key={row.row}>
              <TableCell>{row.row}</TableCell>
              <TableCell>{row.firstName}</TableCell>
              <TableCell>{row.lastName}</TableCell>
              {withDetails && (
                <TableCell className="text-muted-foreground">
                  {detailsOf(row)}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <More count={rows.length - PREVIEW_LIMIT} />
    </div>
  );
}

/** Says how many rows are not shown, when a list was cut short. */
function More({ count }: { count: number }) {
  const { t } = useTranslation("guests");
  return count > 0 ? (
    <p className="pt-2 text-sm text-muted-foreground">
      {t("importDialog.more", { count })}
    </p>
  ) : null;
}
