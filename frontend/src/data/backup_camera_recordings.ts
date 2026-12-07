import type { HomeAssistant } from "../types";

/**
 * Whether camera recordings are saved in backups. When they are not, the
 * backend writes the recording folders to a file that both Core and the
 * Supervisor read, so every backup leaves those folders out.
 */
export interface BackupCameraRecordingsInfo {
  include_camera_recordings: boolean;
  /** Folders inside the configuration folder, as patterns. */
  config: string[];
  /** Folders inside the media folder. */
  media: string[];
  /** Folders inside the share folder. */
  share: string[];
}

export const fetchBackupCameraRecordings = (
  hass: HomeAssistant
): Promise<BackupCameraRecordingsInfo> =>
  hass.callWS({ type: "backup/camera_recordings/info" });

export const setBackupCameraRecordings = (
  hass: HomeAssistant,
  include: boolean
): Promise<BackupCameraRecordingsInfo> =>
  hass.callWS({
    type: "backup/camera_recordings/set",
    include_camera_recordings: include,
  });

/** Every folder the choice covers, in the form a person reads. */
export const recordingFolderLabels = (
  info: BackupCameraRecordingsInfo
): string[] => [
  ...info.config.map((pattern) => `config/${pattern.replace(/\/\*\*$/, "")}`),
  ...info.media.map((folder) => `media/${folder}`),
  ...info.share.map((folder) => `share/${folder}`),
];
