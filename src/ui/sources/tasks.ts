import type { Moment } from "moment";
import type { TFile } from "obsidian";
import type { ICalendarSource, IDayMetadata, IDot } from "obsidian-calendar-ui";
import { getWeeklyNote } from "obsidian-daily-notes-interface";
import { get } from "svelte/store";

import { dailyNotes, settings, weeklyNotes } from "../stores";

// Calendar's pinned Obsidian types predate the list item cache.
declare module "obsidian" {
  interface CachedMetadata {
    listItems?: { task?: string }[];
  }
}

export async function getNumberOfRemainingTasks(note: TFile): Promise<number> {
  if (!note) {
    return 0;
  }

  const { vault } = window.app;
  const fileContents = await vault.cachedRead(note);
  return (fileContents.match(/(-|\*) \[ \]/g) || []).length;
}

export async function getDotsForDailyNote(
  dailyNote: TFile | null
): Promise<IDot[]> {
  if (!dailyNote) {
    return [];
  }
  const numTasks = await getNumberOfRemainingTasks(dailyNote);

  const dots = [];
  if (numTasks) {
    dots.push({
      className: "task",
      color: "default",
      isFilled: false,
    });
  }
  return dots;
}

export const tasksSource: ICalendarSource = {
  getDailyMetadata: async (date: Moment): Promise<IDayMetadata> => {
    const files = dailyNotes.forDate(date);
    if (get(settings).dateSource === "property") {
      // Use cached task markers instead of reading every note on busy days.
      const hasTasks = files.some((file) =>
        window.app.metadataCache
          .getFileCache(file)
          ?.listItems?.some((item) => item.task === " ")
      );
      return {
        dots: hasTasks
          ? [{ className: "task", color: "default", isFilled: false }]
          : [],
      };
    }
    return { dots: await getDotsForDailyNote(files[0]) };
  },

  getWeeklyMetadata: async (date: Moment): Promise<IDayMetadata> => {
    const file = getWeeklyNote(date, get(weeklyNotes));
    const dots = await getDotsForDailyNote(file);

    return {
      dots,
    };
  },
};
