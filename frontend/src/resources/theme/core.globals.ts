import { css } from "lit";
import { extractDerivedVars } from "../../common/style/derived-css-vars";

export const coreStyles = css`
  html {
    --ha-border-width-sm: 1px;
    --ha-border-width-md: 2px;
    --ha-border-width-lg: 3px;

    --ha-border-radius-sm: 4px;
    --ha-border-radius-md: 8px;
    --ha-border-radius-lg: 12px;
    --ha-border-radius-xl: 16px;
    --ha-border-radius-2xl: 20px;
    --ha-border-radius-3xl: 24px;
    --ha-border-radius-4xl: 28px;
    --ha-border-radius-5xl: 32px;
    --ha-border-radius-6xl: 36px;
    --ha-border-radius-pill: 9999px;
    --ha-border-radius-circle: 50%;
    --ha-border-radius-square: 0;
    --ha-picture-border-radius: var(--ha-border-radius-lg);
    --ha-picture-border-radius-sm: var(--ha-border-radius-sm);

    /* Spacing */
    --ha-space-1: 4px;
    --ha-space-2: 8px;
    --ha-space-3: 12px;
    --ha-space-4: 16px;
    --ha-space-5: 20px;
    --ha-space-6: 24px;
    --ha-space-7: 28px;
    --ha-space-8: 32px;
    --ha-space-9: 36px;
    --ha-space-10: 40px;
    --ha-space-11: 44px;
    --ha-space-12: 48px;
    --ha-space-13: 52px;
    --ha-space-14: 56px;
    --ha-space-15: 60px;
    --ha-space-16: 64px;
    --ha-space-17: 68px;
    --ha-space-18: 72px;
    --ha-space-19: 76px;
    --ha-space-20: 80px;

    /* Content layout */
    --ha-content-width-narrow: 720px;
    --ha-content-width-wide: 1280px;
    --ha-content-gutter: var(--ha-space-4);

    --ha-animation-duration-none: 1ms;
    --ha-animation-duration-instant: 75ms;
    --ha-animation-duration-fast: 150ms;
    --ha-animation-duration-normal: 250ms;
    --ha-animation-duration-slow: 350ms;
    --ha-animation-duration-enter: 450ms;

    /* Expressive motion curves: a springy overshoot for things that arrive
       and a smooth deceleration for state changes. */
    --ha-motion-spring: cubic-bezier(0.2, 1.25, 0.32, 1);
    --ha-motion-ease: cubic-bezier(0.2, 0, 0, 1);

    /* Material 3 motion tokens. Durations and easings follow the Material 3
       specification; the Expressive springs are its published CSS
       approximations (a curve and a duration per spring). The ha- curves above
       are kept as they are. */
    --md-sys-motion-duration-short1: 50ms;
    --md-sys-motion-duration-short2: 100ms;
    --md-sys-motion-duration-short3: 150ms;
    --md-sys-motion-duration-short4: 200ms;
    --md-sys-motion-duration-medium1: 250ms;
    --md-sys-motion-duration-medium2: 300ms;
    --md-sys-motion-duration-medium3: 350ms;
    --md-sys-motion-duration-medium4: 400ms;
    --md-sys-motion-duration-long1: 450ms;
    --md-sys-motion-duration-long2: 500ms;
    --md-sys-motion-duration-long3: 550ms;
    --md-sys-motion-duration-long4: 600ms;
    --md-sys-motion-duration-extra-long1: 700ms;
    --md-sys-motion-duration-extra-long2: 800ms;
    --md-sys-motion-duration-extra-long3: 900ms;
    --md-sys-motion-duration-extra-long4: 1000ms;
    --md-sys-motion-easing-standard: cubic-bezier(0.2, 0, 0, 1);
    --md-sys-motion-easing-standard-accelerate: cubic-bezier(0.3, 0, 1, 1);
    --md-sys-motion-easing-standard-decelerate: cubic-bezier(0, 0, 0, 1);
    --md-sys-motion-easing-emphasized: cubic-bezier(0.2, 0, 0, 1);
    --md-sys-motion-easing-emphasized-accelerate: cubic-bezier(0.3, 0, 0.8, 0.15);
    --md-sys-motion-easing-emphasized-decelerate: cubic-bezier(0.05, 0.7, 0.1, 1);
    --md-sys-motion-easing-legacy: cubic-bezier(0.4, 0, 0.2, 1);
    --md-sys-motion-easing-linear: cubic-bezier(0, 0, 1, 1);
    --md-sys-motion-spring-fast-spatial: cubic-bezier(0.42, 1.67, 0.21, 0.9);
    --md-sys-motion-spring-fast-spatial-duration: 350ms;
    --md-sys-motion-spring-default-spatial: cubic-bezier(0.38, 1.21, 0.22, 1);
    --md-sys-motion-spring-default-spatial-duration: 500ms;
    --md-sys-motion-spring-slow-spatial: cubic-bezier(0.39, 1.29, 0.35, 0.98);
    --md-sys-motion-spring-slow-spatial-duration: 650ms;
    --md-sys-motion-spring-fast-effects: cubic-bezier(0.31, 0.94, 0.34, 1);
    --md-sys-motion-spring-fast-effects-duration: 150ms;
    --md-sys-motion-spring-default-effects: cubic-bezier(0.34, 0.8, 0.34, 1);
    --md-sys-motion-spring-default-effects-duration: 200ms;
    --md-sys-motion-spring-slow-effects: cubic-bezier(0.34, 0.88, 0.34, 1);
    --md-sys-motion-spring-slow-effects-duration: 300ms;
  }

  @media (prefers-reduced-motion: reduce) {
    html {
      --ha-animation-duration-enter: 1ms;
      --ha-animation-duration-none: 1ms;
      --ha-animation-duration-instant: 1ms;
      --ha-animation-duration-fast: 1ms;
      --ha-animation-duration-normal: 1ms;
      --ha-animation-duration-slow: 1ms;
      --md-sys-motion-duration-short1: 1ms;
      --md-sys-motion-duration-short2: 1ms;
      --md-sys-motion-duration-short3: 1ms;
      --md-sys-motion-duration-short4: 1ms;
      --md-sys-motion-duration-medium1: 1ms;
      --md-sys-motion-duration-medium2: 1ms;
      --md-sys-motion-duration-medium3: 1ms;
      --md-sys-motion-duration-medium4: 1ms;
      --md-sys-motion-duration-long1: 1ms;
      --md-sys-motion-duration-long2: 1ms;
      --md-sys-motion-duration-long3: 1ms;
      --md-sys-motion-duration-long4: 1ms;
      --md-sys-motion-duration-extra-long1: 1ms;
      --md-sys-motion-duration-extra-long2: 1ms;
      --md-sys-motion-duration-extra-long3: 1ms;
      --md-sys-motion-duration-extra-long4: 1ms;
      --md-sys-motion-spring-fast-spatial-duration: 1ms;
      --md-sys-motion-spring-default-spatial-duration: 1ms;
      --md-sys-motion-spring-slow-spatial-duration: 1ms;
      --md-sys-motion-spring-fast-effects-duration: 1ms;
      --md-sys-motion-spring-default-effects-duration: 1ms;
      --md-sys-motion-spring-slow-effects-duration: 1ms;
    }
  }
`;

export const coreDerivedVariables = extractDerivedVars(coreStyles);
