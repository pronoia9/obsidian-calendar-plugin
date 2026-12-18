import type { Moment } from "moment";
import type { App, TFile } from "obsidian";
import {
  getFrontMatterInfo,
  Modal,
  normalizePath,
  Notice,
  parseYaml,
  stringifyYaml,
  TFolder,
} from "obsidian";
import { getDailyNoteSettings } from "obsidian-daily-notes-interface";
import { propertyKey } from "./createdDates";
import { vaultProperties } from "./dateProperties";

// Calendar 1.5.10 pins API types from before these helpers were exposed.
declare module "obsidian" {
  function getFrontMatterInfo(text: string): {
    exists: boolean;
    frontmatter: string;
    contentStart: number;
  };
  function stringifyYaml(properties: Record<string, unknown>): string;
}

function noteContents(
  template: string,
  title: string,
  day: Moment,
  property: string,
  dateOnly: boolean,
  format = "YYYY-MM-DD"
): string {
  // Use the selected day with the local clock and that day's UTC offset.
  const when = window.moment().set({
    year: day.year(),
    month: day.month(),
    date: day.date(),
  });
  const dateValue = when
    .clone()
    .locale("en")
    .format(dateOnly ? "YYYY-MM-DD" : "YYYY-MM-DDTHH:mm:ssZ");
  const text = template.replace(
    /{{\s*(title|date|time|yesterday|tomorrow)\s*(?:([+-]\d+)([yqmwdhs]))?\s*(?::(.+?))?}}/gi,
    (_, token, offset, unit, custom) => {
      const kind = token.toLowerCase();
      if (kind === "title") return title;
      const value = when.clone();
      if (kind === "yesterday") value.subtract(1, "day");
      if (kind === "tomorrow") value.add(1, "day");
      if (offset) value.add(Number(offset), unit);
      return value.format(
        custom?.trim() || (kind === "time" ? "HH:mm" : format)
      );
    }
  );

  // Merge before creating the file, so a bad template never leaves a partial note.
  const info = getFrontMatterInfo(text);
  if (!info.exists && /^---[ \t]*\r?\n/.test(text)) {
    throw new Error("Check the daily template for unclosed properties.");
  }
  const properties = info.exists ? parseYaml(info.frontmatter) ?? {} : {};
  if (typeof properties !== "object" || Array.isArray(properties)) {
    throw new Error("The daily template needs a valid block of properties.");
  }
  const key = propertyKey(properties, property) ?? property;
  const yaml = stringifyYaml({ ...properties, [key]: dateValue }).trimEnd();
  const body = info.exists ? text.slice(info.contentStart) : text;
  return `---\n${yaml}\n---\n${body}`;
}

export async function createNamedNote(
  app: App,
  day: Moment,
  name: string,
  property: string
): Promise<TFile> {
  const parts = name
    .trim()
    .replace(/\.md$/i, "")
    .split("/")
    .map((part) => part.trim());
  if (parts.some((part) => !part || /^\.|[\\:*?"<>|]|\.$/.test(part))) {
    throw new Error("Enter a note name and an optional vault folder.");
  }
  const title = parts.pop();
  const folder = parts.join("/");
  if (folder && !(app.vault.getAbstractFileByPath(folder) instanceof TFolder)) {
    throw new Error(`Choose an existing folder. Could not find "${folder}".`);
  }
  const path = normalizePath([...parts, title + ".md"].join("/"));
  if (
    app.vault.getAbstractFileByPath(path) ||
    (await app.vault.adapter.exists(path))
  ) {
    throw new Error(`"${path}" already exists. Choose another name.`);
  }

  const { template, format } = getDailyNoteSettings() || {};
  let content = "";
  if (template) {
    const file = app.metadataCache.getFirstLinkpathDest(template, "");
    if (!file) {
      throw new Error(`Could not find the daily template "${template}".`);
    }
    content = await app.vault.cachedRead(file);
  }
  const key = property.toLowerCase();
  const type = vaultProperties(app).get(key)?.widget;
  // Obsidian can infer Date from a new ISO date. Keep the original timestamp
  // behavior for a vault using "created" before its type has been assigned.
  const dateOnly = type === "date" || (!type && key !== "created");
  const text = noteContents(content, title, day, property, dateOnly, format);
  return app.vault.create(path, text);
}

export function promptForCreatedNote(
  app: App,
  date: Moment,
  property: string,
  onCreated: (file: TFile) => Promise<void>
): void {
  const modal = new Modal(app);
  const folder = getDailyNoteSettings()?.folder?.replace(/^\/+|\/+$/g, "");
  modal.titleEl.setText(`New note for ${date.format("LL")}`);
  const form = modal.contentEl.createEl("form");
  form.createEl("p", {
    text: `Enter a note name or a path in an existing folder. Calendar will set “${property}” to the selected day.`,
  });
  const input = form.createEl("input", {
    type: "text",
    attr: { "aria-label": "Note name or path", placeholder: "Journal/My note" },
    value: folder ? folder + "/" : "",
  });
  input.style.width = "100%";
  const buttons = form.createDiv("modal-button-container");
  const cancel = buttons.createEl("button", { text: "Cancel", type: "button" });
  cancel.addEventListener("click", () => modal.close());
  const submit = buttons.createEl("button", {
    text: "Create",
    type: "submit",
    cls: "mod-cta",
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = cancel.disabled = input.disabled = true;
    let file: TFile;
    try {
      file = await createNamedNote(app, date, input.value, property);
    } catch (error) {
      new Notice(error.message || "Unable to create this note.");
      submit.disabled = cancel.disabled = input.disabled = false;
      input.focus();
      return;
    }
    modal.close();
    try {
      await onCreated(file);
    } catch {
      new Notice(`Created "${file.path}", but could not open it.`);
    }
  });
  modal.open();
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}
