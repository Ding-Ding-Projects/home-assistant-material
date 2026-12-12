import { fireEvent } from "../../common/dom/fire_event";
import type { SupervisorRecoveryInfo } from "../../data/hassio/supervisor-recovery";

export interface SupervisorUnreachableDialogParams {
  /** What could be reached when the action failed. */
  info: SupervisorRecoveryInfo;
  /** The action that failed, as its button says it, e.g. "Restart Home Assistant". */
  actionLabel: string;
  /** The error as Home Assistant said it. */
  error?: string;
  /** When the action failed. */
  failedAt?: number;
  /** Runs the failed action again once the Supervisor answers. */
  again?: () => Promise<void> | void;
}

export const loadSupervisorUnreachableDialog = () =>
  import("./dialog-supervisor-unreachable");

export const showSupervisorUnreachableDialog = (
  element: HTMLElement,
  dialogParams: SupervisorUnreachableDialogParams
): void => {
  fireEvent(element, "show-dialog", {
    dialogTag: "dialog-supervisor-unreachable",
    dialogImport: loadSupervisorUnreachableDialog,
    dialogParams,
  });
};
