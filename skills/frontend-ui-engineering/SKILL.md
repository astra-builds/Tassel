---
name: frontend-ui-engineering
description: Build accessible, responsive, maintainable UI: semantic HTML, keyboard and screen-reader support, state handling, loading/error/empty states. Use when implementing or modifying pages and components.
---

# Frontend UI engineering

- **Semantics first**: real `button`, `a`, `label`, `nav`, `main`, headings in order. Do not use `div` with click handlers.
- **Accessibility**: every input has a label; images have `alt`; focus is visible and logical; everything works by keyboard; color is never the only signal; respect `prefers-reduced-motion`.
- **Responsive**: mobile first; fluid layouts (flex/grid, `rem`, `clamp`) rather than fixed pixel widths; test at 375px, 768px, 1280px.
- **States**: always build loading, error, empty, and success states, not only the happy path. Disable submit while sending; show errors next to the field.
- **Structure**: small components with one job; keep state as local as possible; derive values instead of duplicating state; no giant files.
- **Performance**: size and lazy-load images, avoid unnecessary re-renders and large dependencies.
- **Verify**: run the app, click through the main flow, check the console for errors, and try keyboard-only.
