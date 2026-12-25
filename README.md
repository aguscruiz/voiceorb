# AI Voice Mode - Reactive Orb POC

A proof of concept for AI voice conversation feedback: a 3D orb that reacts to voice, built with Three.js and custom GLSL shaders.

## Run it

Needs Node 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

`npm run build` writes the production site to `dist/`, and `npm run preview` serves it locally.

## States

| State | What the orb does |
| --- | --- |
| **Muted** | Desaturated and slow |
| **Listening** | Blue. Sound rings travel towards the orb |
| **Thinking** | Purple. The core swirls and lights circle the orb |
| **Speaking** | Pink. Rings travel outwards, and the caption lights up word by word |

**Start voice mode** asks for the microphone and drives the Listening state with your real voice. Without it, Listening uses a simulated voice.

## How it works

- **Layers**: two glass shells around a liquid core. Simplex noise displaces each surface, and normals are rebuilt so highlights follow the shape.
- **Sound rings**: the last two seconds of audio level are stored in a small texture. Each ring reads a different moment, so the voice visibly travels.
- **Microphone**: Web Audio API, 512-sample FFT, averaged into one level.
- **Speech**: Web Speech API. It gives no audio stream, so the level is estimated from its word timing events.
- **Reduced motion**: `prefers-reduced-motion` calms the orb and removes UI movement.

## Customization

Every state is one entry in `states` at the top of `src/main.js`: colours, shell sizes, distortion, speed, glow and rings. UI colours are CSS variables at the top of `src/style.css`.

## Browser requirements

A modern browser with WebGL. Voice mode needs microphone access, and Speaking needs Web Speech support.

## License

MIT License - Feel free to use this in your projects! The Host Grotesk font is under the SIL Open Font License (`public/assets/fonts/OFL.txt`).
