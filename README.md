# 3D Labyrinth

A tilt-the-board labyrinth game built from scratch with **WebGPU** for rendering and **Ammo.js** for physics. Tilt the board to roll the ball past holes and walls to the goal.

**🎮 Play it live:** [labyrinth.ion-chetraru.me](https://labyrinth.ion-chetraru.me)

## How it works

- **Rendering** — raw WebGPU (no engine): custom render pipeline, WGSL shaders, per-frame uniform updates, textured surfaces with mipmapping and lighting.
- **Physics** — Ammo.js (Bullet physics compiled to WASM/JS): rigid-body simulation of the ball, board tilt, walls and hole detection.
- **Maps** — levels are plain JSON (`maps/*.json`) describing walls, holes, start and goal, loaded at runtime. Three difficulties included: default, advanced, impossible.
- **No build step** — plain ES modules served statically.

## Controls

| Input | Action |
|-------|--------|
| `WASD` / Arrow keys | Tilt the board |
| Mouse (left drag) | Orbit camera |
| Mouse wheel | Zoom |
| `R` | Reset camera |

## Running locally

Any static file server works:

```bash
npx serve .
# or
python3 -m http.server
```

Then open `http://localhost:3000` (or `:8000`).

## Browser support

Requires a browser with **WebGPU** support — Chrome or Edge 113+ (Safari and Firefox support is still rolling out). The game shows an error message if WebGPU isn't available.

## Project structure

```
├── index.html          # Entry point + UI overlay
├── js/
│   ├── main.js         # Init and game loop
│   ├── renderer.js     # WebGPU device/pipeline setup
│   ├── scene.js        # Scene graph and draw calls
│   ├── physics.js      # Ammo.js world and rigid bodies
│   ├── gameLogic.js    # Win/lose conditions
│   ├── mapLoader.js    # JSON level loading
│   ├── cameraController.js
│   ├── input.js
│   ├── soundManager.js
│   └── ui.js
├── libs/               # MV.js (matrix math), Ammo.js, quaternion helpers
├── maps/               # Level definitions (JSON)
└── assets/             # Textures
```

---

Built as the final project for the Computer Graphics course (rendering pipeline, shading, texturing) at DTU — extended with physics, sound and level system.
