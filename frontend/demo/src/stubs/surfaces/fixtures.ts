import type { MockHomeAssistant } from "../../../../src/fake_data/provide_hass";
import type { ConnectivityFixtures } from "../connectivity/types";
import { cameraRecordingFixtures } from "./camera_recording";
import { growLightFixtures } from "./grow_light";
import { printer3DFixtures } from "./printer_3d";
import { coreUpdateEntity, repairsFixtures } from "./repairs";

/**
 * Sample data for pages and cards that are not connectivity pages: grow
 * lights, 3D printers, camera recording and repairs. They share the fixture
 * shape of the connectivity integrations, so the registries, manifests and
 * translations pick them up the same way.
 */
export const surfaceFixtures: ConnectivityFixtures[] = [
  growLightFixtures,
  printer3DFixtures,
  cameraRecordingFixtures,
  repairsFixtures,
];

/**
 * Entities added after the ones of the demo config, so they win: the Core
 * update must be waiting for the urgent repair to offer "Update now".
 */
export const addSurfaceEntities = (hass: MockHomeAssistant) =>
  hass.addEntities(coreUpdateEntity());
