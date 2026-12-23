---
name: graphics
description: 2D canvas and Three.js rendering in YuDiMath, covering cameras, the render loop, geometry lifetime, performance and z-up. Use when drawing, when something is missing, blurry or slow on screen, or when working on 3D.
---

# Graphics

## Rendering

- Draw on demand. Request a frame when the scene, the camera or the size changes. An idle board must use no CPU. The old 3D loop never stops.
- Keep React out of the frame loop. Do not call `setState` for each frame. Labels move by changing `transform` on existing elements.
- Moving the camera changes the camera only. Do not rebuild geometry for it.
- Budget: 16 ms per frame while dragging with 20 frames on the board, on a mid-range laptop.

## Canvas 2D

- Set the backing size to CSS size times `devicePixelRatio`, and update it when either changes.
- Batch strokes of one style in one path. Clip to the frame with `save`, `clip` and `restore`.
- Draw one-pixel lines on half pixels.

## Three.js

- Set `camera.up` to z **before** `lookAt`. Orbit controls read `up` when they are created. `GridHelper` lies in the xz-plane, so rotate it.
- The camera is the only source of projection. Use `Vector3.project`, `unproject` and `Raycaster`. Do not write projection code by hand.
- Dispose of geometries, materials and textures when they leave the scene. Browsers allow only about 16 WebGL contexts, so share one renderer and draw frames with scissor rectangles.
- Create and remove the canvas in the same effect, and clear the ref in the cleanup. React runs effects twice in development, and a stale ref left 3D blank there.
- Handle `webglcontextlost`, and show a message when WebGL is missing.
- Transparent surfaces need a drawing order. Turn off `depthWrite` for them and draw them last.

## Reading a picture

- Light and dark themes both need enough contrast. Colour is never the only sign.
- Label axes, and choose grid steps of 1, 2 or 5 times a power of ten. Labels of the board and of a frame must not overlap.

## Checking

Look at a screenshot yourself. In tests, read the scene data and a few known pixels. Test 3D in development and in the production build.
