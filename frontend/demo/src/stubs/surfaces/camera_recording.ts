import { configEntry } from "../connectivity/helpers";
import type { ConnectivityFixtures } from "../connectivity/types";
import { manifest } from "../manifest";

// Settings > Camera recording: three made-up cameras recorded to two places,
// a network share at a documentation address (192.0.2.0/24) and a USB drive.
// The WebSocket mocks are in ./camera_recording_ws, loaded with the config
// panel.

export const NAS_ENTRY = "mock-recording-nas";
export const USB_ENTRY = "mock-recording-usb";

export const CAMERAS: Record<string, string> = {
  "camera.garden_gate": "Garden gate",
  "camera.workshop": "Workshop",
  "camera.side_path": "Side path",
};

export const cameraRecordingFixtures: ConnectivityFixtures = {
  components: [],
  commands: ["camera_recording/"],
  manifests: [
    manifest("camera_recording", "Camera recording", {
      integration_type: "service",
      iot_class: "local_push",
    }),
  ],
  configEntries: [
    {
      type: "service",
      entry: configEntry(NAS_ENTRY, "camera_recording", "Network share", {
        supports_options: true,
      }),
    },
    {
      type: "service",
      entry: configEntry(USB_ENTRY, "camera_recording", "USB drive", {
        supports_options: true,
      }),
    },
  ],
  entities: () =>
    Object.entries(CAMERAS).map(([entityId, name]) => ({
      entity_id: entityId,
      state: "idle",
      attributes: { friendly_name: name, supported_features: 0 },
    })),
};
