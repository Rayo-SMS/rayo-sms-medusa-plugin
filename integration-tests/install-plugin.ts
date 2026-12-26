import { existsSync, symlinkSync } from "node:fs";
import { join } from "node:path";

/** Medusa looks for plugins and providers in node_modules, so "install" the built one there. */
export function installPlugin(): void {
  const link = join(__dirname, "../node_modules/@rayo-sms/medusa-plugin");
  try {
    if (!existsSync(link)) symlinkSync(join(__dirname, ".."), link, "dir");
  } catch (error) {
    // The test files run at the same time, and another one was faster.
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}
