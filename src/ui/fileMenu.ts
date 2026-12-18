import { App, Menu, Point, TFile } from "obsidian";

export function showFileMenu(
  app: App,
  file: TFile,
  position: Point,
  createAnother?: () => void
): void {
  const fileMenu = new Menu(app);
  if (createAnother) {
    fileMenu.addItem((item) =>
      item
        .setTitle("New note for this day")
        .setIcon("plus")
        .onClick(createAnother)
    );
    fileMenu.addSeparator();
  }
  fileMenu.addItem((item) =>
    item
      .setTitle("Delete")
      .setIcon("trash")
      .onClick(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (<any>app).fileManager.promptForFileDeletion(file);
      })
  );

  app.workspace.trigger(
    "file-menu",
    fileMenu,
    file,
    "calendar-context-menu",
    null
  );
  fileMenu.showAtPosition(position);
}
