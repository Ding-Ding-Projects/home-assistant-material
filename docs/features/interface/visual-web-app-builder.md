# Visual web app builder

**State: not started.** This article records the required capability and its current gap. It is
not a description of a shipped editor.

## What the finished builder must provide

The installed product and the project website each need a visual studio for creating web apps.
Both surfaces must use the same component model and project format so a project can move between
them without losing its pages, data, appearance, or layout.

- A drag-and-drop component palette, page canvas, layers tree, and inspector with every setting for
  the selected element.
- Multiple pages and routes, themes and design tokens, forms and data, responsive previews,
  keyboard operation, undo and redo, and context menus for editing the selected element.
- Import of existing web projects and export of a clean project that includes a Dockerfile and
  Compose configuration.
- A project manager with real-time previews, version history, side-by-side comparison, restore as
  a new version, and clear ownership of projects created by this product.
- One-click deployment to a local container runtime, a remote container host, an appliance image,
  a cloud container service, and a cloud appliance image. Each deployment needs versioned records,
  health checks, rollback, and a clear handoff when the current surface cannot deploy a target.
- A browser implementation that uses browser storage, shares the component model, and exchanges
  project files with the installed product in both directions.

## Current state

The inspected source contains no builder surface, project exchange flow, deployment integration,
or matching builder design board. The project feature inventory now lists this work as not started.
No builder implementation or runtime evidence is available.

## Design and verification still required

The builder requires a reviewed design board before GUI implementation. No matching board has been
created, so design work and implementation remain pending. A completed builder also needs built
desktop and browser proof for project editing, import and export, target deployment, history,
comparison, restore, narrow layouts, keyboard access, and recovery paths.
