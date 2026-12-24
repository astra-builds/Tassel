---
name: frontend-design
description: Make deliberate, non-generic visual design choices when building or reshaping UI: direction, typography, color, spacing, and layout. Use for new pages/components or when a UI looks like a template.
---

# Frontend design

Decide before coding:
1. **Purpose and audience**: what should the visitor do first? Lead with that.
2. **One clear direction** (e.g. editorial, playful, technical, calm). Pick it and apply it everywhere; do not mix.
3. **Typography**: at most two families; a clear scale (e.g. 14/16/20/28/40); body text 16px+; line length 60-75 characters.
4. **Color**: one primary, one accent, neutrals; check contrast (4.5:1 for body text). Define them once as CSS variables.
5. **Space and layout**: a consistent spacing scale (4/8/16/24/40); align to a grid; give the main action the most room and contrast.
6. **Avoid template tells**: default purple gradients, identical card grids, centered everything, stock emoji icons, lorem ipsum. Use real copy.

Show the result at mobile (375px) and desktop widths and fix what breaks.
