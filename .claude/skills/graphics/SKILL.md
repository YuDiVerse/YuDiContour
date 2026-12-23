---
name: graphics
description: 2D canvas and Three.js rendering in YuDiMath, covering cameras, the render loop, geometry lifetime, performance and z-up. Use when drawing, when something is missing, blurry or slow on screen, or when working on 3D.
---

# Graphics

## Rendering

- Draw on demand. Request a frame when the scene, the camera or the size changes. An idle board must use no CPU.
- Keep React out of the frame loop. Do not call `setState` for each frame. Numbers are text on the canvas, and formulas move by changing `transform` on existing elements.
- Moving the camera changes the camera only. Do not rebuild geometry for it.
- Budget: 16 ms per frame while dragging with 20 frames on the board, on a mid-range laptop.

## Canvas 2D

- Set the backing size to CSS size times `devicePixelRatio`, and update it when either changes.
- Batch strokes of one style in one path. Clip to the frame with `save`, `clip` and `restore`.
- Draw one-pixel lines on half pixels.

## Three.js

- The camera of `src/core/math/camera.ts` is the only source of projection. Labels, picking and the mouse use it, and the renderer sets the camera of Three.js from the same view (`viewOf` in `src/core/board/space.ts`). Do not use the controls or the `Raycaster` of Three.js.
- Code from a board is in units of up to 1e12. Subtract a middle in double precision before numbers go to the graphics card.
- Dispose of geometries, materials and textures when they leave the scene. Browsers allow only about 16 WebGL contexts, so all 3D frames share one renderer that is not in the page. `space.3d.spec.ts` compares `info.memory` before and after.
- Set the clear colour before every `clear`. Three.js starts with opaque black and corrects it only in the first `render`, also after a lost context.
- Changing `material` or geometry for each picture is slow. Moving the camera may change uniforms and the order of transparent triangles, nothing else.
- Handle `webglcontextlost`, and show a message when WebGL is missing.
- Transparent triangles need a drawing order: `Glass` in `objects.ts` sorts them. Turn off `depthWrite` for them and draw them last.
- `backdrop-filter` above the canvas costs 2 to 3 ms for every picture. Do not use it.

## Reading a picture

- Light and dark themes both need enough contrast. Colour is never the only sign.
- Label axes, and choose grid steps of 1, 2 or 5 times a power of ten. Labels of the board and of a frame must not overlap.

## Checking

Look at a screenshot yourself. In tests, read the scene data and a few known pixels. Test 3D in development and in the production build.
