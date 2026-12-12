import { modeText } from "../../../../common/language-mode/language-mode";
import type { LocalizeFunc } from "../../../../common/translations/localize";

/** The tabs of the backups page: the backups, and the video recordings. */
export const backupListTabs = (localize: LocalizeFunc) => [
  {
    name: modeText(localize, "ui.panel.config.backup.backups.header"),
    path: "/config/backup/backups",
  },
  {
    name: modeText(localize, "ui.panel.config.backup.recordings.header"),
    path: "/config/backup/recordings",
  },
];
