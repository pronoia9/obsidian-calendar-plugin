import type { Moment, WeekSpec } from "moment";
import { App, Plugin, WorkspaceLeaf } from "obsidian";

import { VIEW_TYPE_CALENDAR } from "./constants";
import { isPropertyName } from "./io/dateProperties";
import { settings } from "./ui/stores";
import {
  appHasPeriodicNotesPluginLoaded,
  CalendarSettingsTab,
  defaultSettings,
  ISettings,
} from "./settings";
import CalendarView from "./view";

declare global {
  interface Window {
    app: App;
    moment: () => Moment;
    _bundledLocaleWeekSpec: WeekSpec;
  }
}

export default class CalendarPlugin extends Plugin {
  public options: ISettings;

  onunload(): void {
    this.app.workspace
      .getLeavesOfType(VIEW_TYPE_CALENDAR)
      .forEach((leaf) => leaf.detach());
  }

  async onload(): Promise<void> {
    this.register(
      settings.subscribe((value) => {
        this.options = value;
      })
    );

    await this.loadOptions();
    this.registerView(
      VIEW_TYPE_CALENDAR,
      (leaf: WorkspaceLeaf) => new CalendarView(leaf)
    );

    this.addCommand({
      id: "show-calendar-view",
      name: "Open view",
      callback: () => this.showCalendar(),
    });

    this.addCommand({
      id: "open-weekly-note",
      name: "Open Weekly Note",
      checkCallback: (checking) => {
        if (checking) {
          return !appHasPeriodicNotesPluginLoaded();
        }
        this.showCalendar().then((view) =>
          view?.openOrCreateWeeklyNote(window.moment(), false)
        );
      },
    });

    this.addCommand({
      id: "reveal-active-note",
      name: "Reveal active note",
      callback: async () => {
        const file = this.app.workspace.getActiveFile();
        const view = await this.showCalendar();
        view?.revealActiveNote(file);
      },
    });

    this.addSettingTab(new CalendarSettingsTab(this.app, this));

    if (this.app.workspace.layoutReady) {
      this.initLeaf();
    } else {
      this.registerEvent(
        this.app.workspace.on("layout-ready", this.initLeaf.bind(this))
      );
    }
  }

  async initLeaf(): Promise<WorkspaceLeaf> {
    const { workspace } = this.app;
    const [existing] = workspace.getLeavesOfType(VIEW_TYPE_CALENDAR);
    if (existing) return existing;
    const leaf = workspace.getRightLeaf(false);
    if (leaf) await leaf.setViewState({ type: VIEW_TYPE_CALENDAR });
    return leaf;
  }

  // A restored sidebar tab can be deferred until it is revealed.
  private async showCalendar(): Promise<CalendarView | null> {
    const leaf = await this.initLeaf();
    if (!leaf) return null;
    await this.app.workspace.revealLeaf(leaf);
    return leaf.view instanceof CalendarView ? leaf.view : null;
  }

  async loadOptions(): Promise<void> {
    const options = await this.loadData();
    settings.update((old) => {
      return {
        ...old,
        ...(options || {}),
        // Earlier builds stored the name of the fixed property as the mode.
        dateSource: ["property", "created"].includes(options?.dateSource)
          ? "property"
          : "filename",
        dateProperty: isPropertyName(options?.dateProperty)
          ? options.dateProperty.trim()
          : defaultSettings.dateProperty,
      };
    });

    await this.saveData(this.options);
  }

  async writeOptions(
    changeOpts: (settings: ISettings) => Partial<ISettings>
  ): Promise<void> {
    settings.update((old) => ({ ...old, ...changeOpts(old) }));
    await this.saveData(this.options);
  }
}
