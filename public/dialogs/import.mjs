import { safe as h } from "../lib/ui-model.mjs";
import { command } from "../core/api.mjs";
import { showDialog, toast } from "../core/dialog.mjs";
import { dialog } from "../core/dom.mjs";
import { hooks } from "../core/hooks.mjs";
import { current } from "../core/state.mjs";
import { row, table } from "../lib/html.mjs";
import { parseCSV } from "../lib/ui-model.mjs";

export function importDialog() {
  const kind = current === "Plans & Tiers" ? "plots" : "leads";
  const label = kind === "plots" ? "plans" : "traders";
  const guidance =
    kind === "plots"
      ? "Required columns: code, name, price. Optional: externalId."
      : "Required: name and either phone or email. Optional: source, sourceId, planCode, nextAction, due (YYYY-MM-DD), interest.";
  showDialog(
    "Import " + label,
    '<p class="muted">' +
      h(guidance) +
      '</p><label>CSV file<input type="file" name="csv" accept=".csv,text/csv"></label><label>Or paste CSV<textarea name="pasted" rows="5" placeholder="name,phone,email"></textarea></label>',
    async (f, form) => {
      const file = form.elements.csv.files[0];
      if (!file && !f.pasted.trim())
        throw new Error("Choose a CSV file or paste CSV text.");
      if (file && file.size > 1000000)
        throw new Error("Choose a CSV smaller than 1 MB.");
      const rows = parseCSV(file ? await file.text() : f.pasted);
      if (rows.length > 1000)
        throw new Error("Import up to 1,000 records at once.");
      const preview = await command("import", { kind, rows, preview: true });
      const columns =
        kind === "plots"
          ? ["name", "code", "price"]
          : ["name", "phone", "email"];
      showDialog(
        "Review import",
        '<p class="subtitle">' +
          h(preview.added) +
          " records to add · " +
          h(preview.skipped) +
          " duplicates to skip</p>" +
          table(
            columns,
            rows
              .slice(0, 10)
              .map((item) => row(columns.map((key) => h(item[key])))),
            "No rows.",
          ) +
          (rows.length > 10 ? '<p class="muted">Showing the first 10 rows.</p>' : ""),
        async () => {
          const result = await command("import", {
            kind,
            rows,
            preview: false,
          });
          dialog.close();
          await hooks.refresh();
          toast(
            result.added +
              " records imported. " +
              result.skipped +
              " duplicates skipped.",
          );
        },
        "Confirm import",
      );
    },
    "Preview import",
  );
}

