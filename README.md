# CHROMA — 3D Lenticular Glitch Portrait Experience

An experimental digital-art web experience featuring a floating 3D fluted-glass lenticular portrait card with prismatic RGB dispersion, triple-exposure ghosting, full 360° cursor tilt physics, and click-triggered glitch transitions.

## Features

- **Custom WebGL Lenticular Shader** — 68 vertical cylindrical lens ribs with dark inter-rib grooves, optical refraction, tilt-reactive specular spines, and normalized multi-stop chromatic prism dispersion.
- **3-Face Portrait System** — Smooth view-angle interlacing across three distinct editorial portraits:
  - Left: `public/images/portrait-front.jpg` (triple-exposure echo framing)
  - Center: `public/images/portrait-middle.jpg` (sculptural middle portrait)
  - Right: `public/images/portrait-back.jpg` (prismatic rainbow halo lobes)
- **Full 3D Cursor & Touch Interaction** — Dramatic perspective tilt (`±55° Y`, `±41° X`, dynamic Z gimbal roll) following cursor circling with smooth damping and seamless return to idle orbital motion.
- **Click / Keyboard Cycling** — Clicking the card (or pressing `Enter` / `Space`) triggers a glitch burst transition and cycles through all three faces.
- **Accessible & Responsive** — Automatically frames across desktop, tablet, and mobile viewports and respects `prefers-reduced-motion`.

## Replacing Portraits

Replace any image inside `public/images/` without changing shader or animation code:

```
public/
  images/
    portrait-front.jpg
    portrait-middle.jpg
    portrait-back.jpg
```

## Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run preview
```
