import { css } from "lit";
import { haStyle } from "../../resources/styles";

export const AssistantSetupStyles = [
  haStyle,
  css`
    :host {
      align-items: center;
      text-align: center;
      min-height: 400px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      height: 100%;
      padding: 24px;
      box-sizing: border-box;
    }
    .content {
      flex: 1;
    }
    .content img {
      width: 120px;
    }
    .content img.nabu-casa-logo {
      width: auto;
      height: 32px;
    }
    @media all and (max-width: 450px), all and (max-height: 500px) {
      :host {
        min-height: min(400px, 60dvh);
        height: auto;
      }
      .content img {
        margin-top: var(--ha-space-6);
        margin-bottom: var(--ha-space-6);
      }
    }
    .footer {
      display: flex;
      width: 100%;
      flex-direction: row;
      justify-content: flex-end;
    }
    .footer.full-width {
      flex-direction: column;
    }
    .footer.full-width ha-button {
      width: 100%;
    }
    .footer.centered {
      justify-content: center;
    }
    .footer.side-by-side {
      justify-content: space-between;
    }
  `,
];
