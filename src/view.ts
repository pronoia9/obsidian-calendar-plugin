import type { Moment } from "moment";
import {
  getDailyNoteSettings,
  getDateFromFile,
  getWeeklyNote,
  getWeeklyNoteSettings,
} from "obsidian-daily-notes-interface";
import { Menu, TFile, ItemView, WorkspaceLeaf } from "obsidian";
import { get } from "svelte/store";

import { TRIGGER_ON_OPEN, VIEW_TYPE_CALENDAR } from "src/constants";
import { fileDay } from "src/io/createdDates";
import { promptForCreatedNote } from "src/io/createdNote";
import { tryToCreateDailyNote } from "src/io/dailyNotes";
import { tryToCreateWeeklyNote } from "src/io/weeklyNotes";
import type { ISettings } from "src/settings";

import Calendar from "./ui/Calendar.svelte";
import { showFileMenu } from "./ui/fileMenu";
import { NotePicker } from "./ui/notePicker";
import { dailyDate } from "./ui/utils";
import { activeFile, dailyNotes, weeklyNotes, settings } from "./ui/stores";
import {
  customTagsSource,
  streakSource,
  tasksSource,
  wordCountSource,
} from "./ui/sources";

export default class CalendarView extends ItemView {
  private calendar: Calendar;
  private settings: ISettings;
  private refreshTimer: number;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);

    this.openOrCreateDailyNote = this.openOrCreateDailyNote.bind(this);
    this.openOrCreateWeeklyNote = this.openOrCreateWeeklyNote.bind(this);

    this.onNoteSettingsUpdate = this.onNoteSettingsUpdate.bind(this);
    this.onFileCreated = this.onFileCreated.bind(this);
    this.onFileDeleted = this.onFileDeleted.bind(this);
    this.onFileModified = this.onFileModified.bind(this);
    this.onFileOpen = this.onFileOpen.bind(this);

    this.onHoverDay = this.onHoverDay.bind(this);
    this.onHoverWeek = this.onHoverWeek.bind(this);

    this.onContextMenuDay = this.onContextMenuDay.bind(this);
    this.onContextMenuWeek = this.onContextMenuWeek.bind(this);

    this.registerEvent(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (<any>this.app.workspace).on(
        "periodic-notes:settings-updated",
        this.onNoteSettingsUpdate
      )
    );
    this.registerEvent(this.app.vault.on("create", this.onFileCreated));
    this.registerEvent(this.app.vault.on("delete", this.onFileDeleted));
    this.registerEvent(this.app.vault.on("modify", this.onFileModified));
    this.registerEvent(
      this.app.vault.on("rename", (file) => {
        if (!(file instanceof TFile)) return;
        if (this.settings.dateSource === "property") {
          // A move preserves the TFile even if the cache is briefly unavailable.
          if (
            file.extension !== "md" ||
            this.app.metadataCache.getFileCache(file)
          ) {
            this.indexPropertyFile(file);
          }
        } else {
          dailyNotes.reindex();
        }
        if (this.settings.showWeeklyNote) weeklyNotes.reindex();
        this.scheduleRefresh();
      })
    );
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        if (this.settings.dateSource === "property") this.indexPropertyFile(file);
      })
    );
    this.register(() => window.clearTimeout(this.refreshTimer));
    this.registerEvent(this.app.workspace.on("file-open", this.onFileOpen));

    this.register(
      settings.subscribe((val) => {
        this.settings = val;

        // Refresh the calendar if settings change
        if (this.calendar) {
          this.updateActiveFile();
        }
      })
    );
  }

  getViewType(): string {
    return VIEW_TYPE_CALENDAR;
  }

  getDisplayText(): string {
    return "Calendar (Created)";
  }

  getIcon(): string {
    return "calendar-with-checkmark";
  }

  onClose(): Promise<void> {
    if (this.calendar) {
      this.calendar.$destroy();
      this.calendar = null;
    }
    return Promise.resolve();
  }

  async onOpen(): Promise<void> {
    // Integration point: external plugins can listen for `calendar:open`
    // to feed in additional sources.
    const sources = [
      customTagsSource,
      streakSource,
      wordCountSource,
      tasksSource,
    ];
    this.app.workspace.trigger(TRIGGER_ON_OPEN, sources);

    this.calendar = new Calendar({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      target: (this as any).contentEl,
      props: {
        onClickDay: this.openOrCreateDailyNote,
        onClickWeek: this.openOrCreateWeeklyNote,
        onHoverDay: this.onHoverDay,
        onHoverWeek: this.onHoverWeek,
        onContextMenuDay: this.onContextMenuDay,
        onContextMenuWeek: this.onContextMenuWeek,
        sources,
      },
    });
    activeFile.setFile(this.app.workspace.getActiveFile());
  }

  onHoverDay(
    date: Moment,
    targetEl: EventTarget,
    isMetaPressed: boolean
  ): void {
    if (!isMetaPressed) {
      return;
    }
    const notes = dailyNotes.forDate(date);
    const byProperty = this.settings.dateSource === "property";
    if (byProperty && notes.length !== 1) return;
    const note = notes[0];
    this.app.workspace.trigger(
      "link-hover",
      this,
      targetEl,
      byProperty ? note.path : date.format(getDailyNoteSettings().format),
      note?.path
    );
  }

  onHoverWeek(
    date: Moment,
    targetEl: EventTarget,
    isMetaPressed: boolean
  ): void {
    if (!isMetaPressed) {
      return;
    }
    const note = getWeeklyNote(date, get(weeklyNotes));
    const { format } = getWeeklyNoteSettings();
    this.app.workspace.trigger(
      "link-hover",
      this,
      targetEl,
      date.format(format),
      note?.path
    );
  }

  private onContextMenuDay(date: Moment, event: MouseEvent): void {
    const notes = dailyNotes.forDate(date);
    const position = { x: event.pageX, y: event.pageY };
    if (this.settings.dateSource === "filename") {
      if (notes.length) showFileMenu(this.app, notes[0], position);
      return;
    }
    event.preventDefault();
    const create = () => this.createNamedNote(date, false);
    if (notes.length === 1) {
      showFileMenu(this.app, notes[0], position, create);
      return;
    }
    const menu = new Menu(this.app);
    menu.addItem((item) =>
      item.setTitle("New note for this day").setIcon("plus").onClick(create)
    );
    if (notes.length > 1) {
      menu.addItem((item) =>
        item.setTitle("Choose a note for file actions…").onClick(() => {
          new NotePicker(this.app, date, notes, (file) =>
            showFileMenu(this.app, file, position)
          ).open();
        })
      );
    }
    menu.showAtPosition(position);
  }

  private onContextMenuWeek(date: Moment, event: MouseEvent): void {
    const note = getWeeklyNote(date, get(weeklyNotes));
    if (!note) {
      // If no file exists for a given day, show nothing.
      return;
    }
    showFileMenu(this.app, note, {
      x: event.pageX,
      y: event.pageY,
    });
  }

  private onNoteSettingsUpdate(): void {
    dailyNotes.reindex();
    if (this.settings.showWeeklyNote) weeklyNotes.reindex();
    this.updateActiveFile();
  }

  private indexPropertyFile(file: TFile): void {
    const day = fileDay(this.app, file, this.settings.dateProperty);
    dailyNotes.byProperty.update(file, day);
    this.scheduleRefresh();
  }

  private scheduleRefresh(): void {
    // A sync or initial vault index can deliver thousands of change events.
    if (this.refreshTimer != null) return;
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      this.updateActiveFile();
    }, 100);
  }

  private async onFileDeleted(file: TFile): Promise<void> {
    if (!(file instanceof TFile)) return;
    if (this.settings.dateSource === "property") {
      dailyNotes.byProperty.update(file, null);
      this.scheduleRefresh();
    } else if (getDateFromFile(file, "day")) {
      dailyNotes.reindex();
      this.updateActiveFile();
    }
    if (this.settings.showWeeklyNote && getDateFromFile(file, "week")) {
      weeklyNotes.reindex();
      this.updateActiveFile();
    }
  }

  private async onFileModified(file: TFile): Promise<void> {
    const date =
      (this.settings.dateSource === "filename" &&
        getDateFromFile(file, "day")) ||
      (this.settings.showWeeklyNote && getDateFromFile(file, "week"));
    if (date && this.calendar) {
      this.calendar.tick();
    }
  }

  private onFileCreated(file: TFile): void {
    if (
      this.app.workspace.layoutReady &&
      this.calendar &&
      file instanceof TFile
    ) {
      if (this.settings.dateSource === "property") {
        this.indexPropertyFile(file);
      } else if (getDateFromFile(file, "day")) {
        dailyNotes.reindex();
        this.calendar.tick();
      }
      if (this.settings.showWeeklyNote && getDateFromFile(file, "week")) {
        weeklyNotes.reindex();
        this.calendar.tick();
      }
    }
  }

  public onFileOpen(_file: TFile): void {
    if (this.app.workspace.layoutReady) {
      this.updateActiveFile();
    }
  }

  private updateActiveFile(): void {
    activeFile.setFile(this.app.workspace.getActiveFile());

    if (this.calendar) {
      this.calendar.tick();
    }
  }

  public revealActiveNote(file = this.app.workspace.getActiveFile()): void {
    if (!file || !this.calendar) return;
    const date = dailyDate(file, this.settings) || getDateFromFile(file, "week");
    if (date) this.calendar.$set({ displayedMonth: date });
  }

  async openOrCreateWeeklyNote(
    date: Moment,
    inNewSplit: boolean
  ): Promise<void> {
    const { workspace } = this.app;

    const startOfWeek = date.clone().startOf("week");

    if (!this.settings.showWeeklyNote) weeklyNotes.reindex();
    const existingFile = getWeeklyNote(date, get(weeklyNotes));

    if (!existingFile) {
      // File doesn't exist
      await tryToCreateWeeklyNote(
        startOfWeek,
        inNewSplit,
        this.settings,
        (file) => {
          activeFile.setFile(file);
        }
      );
      return;
    }

    const leaf = inNewSplit
      ? workspace.splitActiveLeaf()
      : workspace.getUnpinnedLeaf();
    await leaf.openFile(existingFile);

    activeFile.setFile(existingFile);
    workspace.setActiveLeaf(leaf, true, true)
  }

  async openOrCreateDailyNote(
    date: Moment,
    inNewSplit: boolean
  ): Promise<void> {
    const notes = dailyNotes.forDate(date);
    if (notes.length > 1) {
      new NotePicker(this.app, date, notes, (file, split) =>
        this.openNote(file, inNewSplit || split)
      ).open();
      return;
    }
    const existingFile = notes[0];
    if (!existingFile) {
      if (this.settings.dateSource === "property") {
        this.createNamedNote(date, inNewSplit);
        return;
      }
      // File doesn't exist
      await tryToCreateDailyNote(
        date,
        inNewSplit,
        this.settings,
        (dailyNote: TFile) => {
          activeFile.setFile(dailyNote);
        }
      );
      return;
    }

    await this.openNote(existingFile, inNewSplit);
  }

  private createNamedNote(date: Moment, inNewSplit: boolean): void {
    promptForCreatedNote(this.app, date, this.settings.dateProperty, (file) =>
      this.openNote(file, inNewSplit)
    );
  }

  private async openNote(
    existingFile: TFile,
    inNewSplit: boolean
  ): Promise<void> {
    const { workspace } = this.app;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mode = (this.app.vault as any).getConfig("defaultViewMode");
    const leaf = inNewSplit
      ? workspace.splitActiveLeaf()
      : workspace.getUnpinnedLeaf();
    await leaf.openFile(existingFile, { active : true, mode });

    activeFile.setFile(existingFile);
  }
}
