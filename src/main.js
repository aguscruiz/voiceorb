import * as THREE from 'three';

// ---------------------------------------------------------------------------
// State configuration
//
// color / accent   the two hues the orb is mixed from
// saturation       0 = grey, 1 = full colour
// shells           radius of the outer shell, inner shell and core
// distortion       how liquid the surface is
// speed            how fast the material flows
// pulse            [min, max] scale added at silence and at full level
// rings            brightness of the sound rings around the orb
// inward           1 = rings travel towards the orb, 0 = away from it
// orbit            strength of the lights circling the orb
// ---------------------------------------------------------------------------
const states = {
    idle: {
        color: 0x434FCF, accent: 0x7C8CF0, saturation: 0.5,
        shells: [1.0, 0.74, 0.5],
        distortion: 0.01, speed: 0.35, glow: 0.22, iridescence: 0.45,
        pulse: [0, 0.015], rings: 0, inward: 0, orbit: 0,
        description: 'Calm and ready'
    },
    listening: {
        color: 0x434FCF, accent: 0x38C6FF, saturation: 1,
        shells: [1.0, 0.76, 0.52],
        distortion: 0.024, speed: 0.7, glow: 0.5, iridescence: 0.7,
        pulse: [0.02, 0.2], rings: 0.9, inward: 1, orbit: 0,
        description: 'Actively listening'
    },
    thinking: {
        color: 0x8747F7, accent: 0x5B8CFF, saturation: 1,
        shells: [0.9, 0.68, 0.48],
        distortion: 0.03, speed: 1.0, glow: 0.42, iridescence: 0.75,
        pulse: [0, 0.07], rings: 0, inward: 0, orbit: 1,
        description: 'Processing…'
    },
    speaking: {
        color: 0xFF1893, accent: 0xFF9A4D, saturation: 1,
        shells: [1.0, 0.77, 0.55],
        distortion: 0.034, speed: 1.15, glow: 0.6, iridescence: 0.7,
        pulse: [0.02, 0.2], rings: 1, inward: 0, orbit: 0,
        description: 'Speaking…'
    }
};

let currentState = 'idle';

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------
const noiseGLSL = `
    vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
    vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

    float snoise(vec3 v) {
        const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
        const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
        vec3 i = floor(v + dot(v, C.yyy));
        vec3 x0 = v - i + dot(i, C.xxx);
        vec3 g = step(x0.yzx, x0.xyz);
        vec3 l = 1.0 - g;
        vec3 i1 = min(g.xyz, l.zxy);
        vec3 i2 = max(g.xyz, l.zxy);
        vec3 x1 = x0 - i1 + C.xxx;
        vec3 x2 = x0 - i2 + C.yyy;
        vec3 x3 = x0 - D.yyy;
        i = mod289(i);
        vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));
        vec3 ns = 0.142857142857 * D.wyz - D.xzx;
        vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
        vec4 x_ = floor(j * ns.z);
        vec4 y_ = floor(j - 7.0 * x_);
        vec4 x = x_ * ns.x + ns.yyyy;
        vec4 y = y_ * ns.x + ns.yyyy;
        vec4 h = 1.0 - abs(x) - abs(y);
        vec4 b0 = vec4(x.xy, y.xy);
        vec4 b1 = vec4(x.zw, y.zw);
        vec4 s0 = floor(b0) * 2.0 + 1.0;
        vec4 s1 = floor(b1) * 2.0 + 1.0;
        vec4 sh = -step(h, vec4(0.0));
        vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
        vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
        vec3 p0 = vec3(a0.xy, h.x);
        vec3 p1 = vec3(a0.zw, h.y);
        vec3 p2 = vec3(a1.xy, h.z);
        vec3 p3 = vec3(a1.zw, h.w);
        vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
        p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
        vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
        m = m * m;
        return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
    }
`;

// Displaces the sphere, then rebuilds the normal from the displaced surface so
// highlights and rims follow the liquid shape.
const layerVertexShader = `
    uniform float uTime;
    uniform float uDistortion;
    uniform float uSeed;
    varying vec3 vNormal;
    varying vec3 vView;
    varying vec3 vObject;
    ${noiseGLSL}

    vec3 surface(vec3 dir) {
        float n = snoise(dir * 0.85 + vec3(0.0, uTime * 0.35, uSeed));
        n += 0.16 * snoise(dir * 1.7 - vec3(uTime * 0.28, 0.0, uSeed));
        return dir * (1.0 + n * uDistortion);
    }

    void main() {
        vec3 n = normalize(position);
        vec3 t = normalize(cross(n, abs(n.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
        vec3 b = cross(n, t);
        vec3 p = surface(n);
        vec3 bent = normalize(cross(
            surface(normalize(n + t * 0.03)) - p,
            surface(normalize(n + b * 0.03)) - p
        ));
        bent *= sign(dot(bent, n));

        vObject = p;
        vNormal = normalize(normalMatrix * bent);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        vView = view.xyz;
        gl_Position = projectionMatrix * view;
    }
`;

// Colours are written premultiplied. Keeping alpha below the colour makes a
// pixel emit light, which is what the dark theme wants. On light it stays opaque.
const layerCommonGLSL = `
    uniform vec3 uColor;
    uniform vec3 uAccent;
    uniform vec3 uLightDir;
    uniform float uTime;
    uniform float uSeed;
    uniform float uSaturation;
    uniform float uIridescence;
    uniform float uEnergy;
    uniform float uLightTheme;
    varying vec3 vNormal;
    varying vec3 vView;
    varying vec3 vObject;

    vec3 saturateColor(vec3 c) {
        return mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, uSaturation);
    }

    // Thin-film interference, like the skin of a soap bubble
    vec3 film(vec3 N, float facing) {
        float d = facing * 1.2 + N.x * 0.35 + N.y * 0.22 + uSeed * 0.17 + uTime * 0.05;
        return 0.5 + 0.5 * cos(6.28318 * (d + vec3(0.0, 0.33, 0.67)));
    }
`;

const shellFragmentShader = `
    uniform float uOpacity;
    ${layerCommonGLSL}

    void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(-vView);
        float facing = clamp(dot(N, V), 0.0, 1.0);
        float rim = pow(1.0 - facing, 2.8);

        vec3 body = mix(uColor, uAccent, smoothstep(-0.7, 0.9, N.y * 0.7 - N.x * 0.6));
        vec3 color = mix(body, film(N, facing), uIridescence * (0.18 + 0.55 * rim));
        color = saturateColor(color);
        color += rim * 0.3 * (1.0 - uLightTheme);

        float key = max(dot(N, normalize(uLightDir + V)), 0.0);
        float bounce = max(dot(N, normalize(vec3(0.55, -0.8, 0.15))), 0.0);
        float shine = pow(key, 140.0) * 0.75 + pow(key, 18.0) * 0.1 + pow(bounce, 7.0) * rim * 0.5;

        float alpha = clamp(uOpacity + rim * (0.6 + uEnergy * 0.2), 0.0, 1.0);
        gl_FragColor = vec4(color * alpha + shine, clamp(alpha * mix(0.7, 1.0, uLightTheme) + shine, 0.0, 1.0));
    }
`;

const coreFragmentShader = `
    uniform float uSpin;
    uniform float uTwist;
    ${noiseGLSL}
    ${layerCommonGLSL}

    void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(-vView);
        float facing = clamp(dot(N, V), 0.0, 1.0);
        float rim = pow(1.0 - facing, 2.4);

        // Stir the liquid: the centre turns further than the edge
        float turn = uSpin + uTwist * (1.0 - length(vObject.xy)) * 2.6;
        float c = cos(turn), s = sin(turn);
        vec3 p = vObject;
        p.xy = mat2(c, -s, s, c) * p.xy;
        p *= 0.8;

        // Noise bent by noise, so it folds like ink instead of drifting like fog
        vec3 q = p + 0.6 * vec3(
            snoise(p + vec3(0.0, 0.0, uTime * 0.4)),
            snoise(p * 1.1 + vec3(5.2, uTime * 0.35, 1.3)),
            snoise(p * 0.9 + vec3(uTime * 0.3, 9.1, 2.7))
        );
        float a = 0.5 + 0.5 * snoise(q * 0.9 + vec3(0.0, uTime * 0.3, 0.0));
        float b = 0.5 + 0.5 * snoise(q * 1.5 - vec3(uTime * 0.22, 0.0, 3.0));

        vec3 color = mix(uColor * mix(0.42, 0.8, uLightTheme), uColor, smoothstep(0.1, 0.6, a));
        color = mix(color, uAccent, smoothstep(0.45, 0.95, b) * 0.9);
        float vein = pow(1.0 - abs(2.0 * a - 1.0), 5.0);
        color += vein * (uAccent * 0.6 + 0.25) * (0.22 + uEnergy * 0.55);
        color = mix(color, film(N, facing), uIridescence * (0.06 + 0.6 * rim));
        color = saturateColor(color);
        color += rim * 0.25 * (1.0 - uLightTheme);

        float key = max(dot(N, normalize(uLightDir + V)), 0.0);
        float shine = pow(key, 90.0) * 0.55 + pow(key, 10.0) * 0.14;

        gl_FragColor = vec4(color * 0.95 + shine, 0.95);
    }
`;

const fieldVertexShader = `
    varying vec2 vPoint;
    void main() {
        vPoint = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

// Everything around the orb: its glow, the sound rings and the orbiting lights
const fieldFragmentShader = `
    uniform vec3 uColor;
    uniform vec3 uAccent;
    uniform sampler2D uHistory;
    uniform float uHistoryShift;
    uniform float uTime;
    uniform float uSaturation;
    uniform float uGlow;
    uniform float uRings;
    uniform float uInward;
    uniform float uOrbit;
    uniform float uSpin;
    uniform float uPixel;
    uniform float uLightTheme;
    varying vec2 vPoint;

    const float TAU = 6.28318;

    float levelAt(float age) {
        return texture2D(uHistory, vec2((max(age * 30.0 - uHistoryShift, 0.0) + 0.5) / 64.0, 0.5)).r;
    }

    float line(float d, float width) {
        return 1.0 - smoothstep(width * 0.5, width * 0.5 + uPixel * 1.5, abs(d));
    }

    // A light with a fading tail, going round a ring
    float comet(float angle, float head, float dir) {
        float behind = fract((head - angle) * dir / TAU);
        return pow(1.0 - behind, 5.0) * smoothstep(0.0, 0.012, behind);
    }

    void main() {
        float r = length(vPoint);
        float angle = atan(vPoint.y, vPoint.x);

        float glow = exp(-pow(r, 1.35) * 1.45) * uGlow;
        vec3 glowColor = mix(uColor, uAccent, 0.5 + 0.5 * sin(angle + uTime * 0.25));

        float rings = 0.0;
        for (int i = 1; i <= 5; i++) {
            float n = float(i);
            float travel = mix(n, 6.0 - n, uInward) * 0.11;
            float level = levelAt(travel);
            float wobble = sin(angle * 5.0 + uTime * 1.7 + n * 1.3) * sin(angle * 3.0 - uTime * 1.1) * level * 0.035;
            float radius = 1.16 + n * 0.105 + level * 0.05 + wobble;
            float width = uPixel * (1.0 + level * 2.0);
            rings += line(r - radius, width) * level * level * (1.0 - n / 6.5);
        }
        rings *= uRings;

        float orbit = 0.0;
        orbit += line(r - 1.10, uPixel * 2.2) * comet(angle, uSpin * 2.2, 1.0);
        orbit += line(r - 1.24, uPixel * 1.6) * comet(angle, -uSpin * 1.6 + 2.0, -1.0) * 0.7;
        orbit += line(r - 1.38, uPixel * 1.2) * comet(angle, uSpin * 1.1 + 4.0, 1.0) * 0.45;
        orbit *= uOrbit;

        vec3 lineColor = mix(uAccent, uColor, uLightTheme * 0.8) + 0.2 * (1.0 - uLightTheme);
        float lines = clamp(rings + orbit, 0.0, 1.0);
        glow *= mix(1.0, 0.55, uLightTheme);

        vec3 color = glowColor * glow + lineColor * lines;
        color = mix(vec3(dot(color, vec3(0.299, 0.587, 0.114))), color, uSaturation);
        float alpha = clamp(glow * mix(0.35, 1.0, uLightTheme) + lines, 0.0, 1.0);

        // Dither, otherwise the glow bands on dark backgrounds
        float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        gl_FragColor = vec4(max(color + grain * alpha * 0.02, 0.0), alpha);
    }
`;

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------
const FOV = 35;
const HISTORY_SIZE = 64;
const HISTORY_RATE = 30; // samples per second, matches levelAt() in the shader

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const historyData = new Uint8Array(HISTORY_SIZE * 4);
const pointer = { x: 0, y: 0, easedX: 0, easedY: 0 };

let scene, camera, renderer, field, historyTexture;
let layers = [];
let live = null; // the values on screen, always easing towards the current state
let level = 0;
let historyClock = 0;
let time = 0;
let spin = 0;
let lastFrame = 0;

// One set of uniform objects shared by every material
const shared = {
    uTime: { value: 0 },
    uSpin: { value: 0 },
    uTwist: { value: 0 },
    uColor: { value: null },
    uAccent: { value: null },
    uLightDir: { value: null },
    uSaturation: { value: 0 },
    uIridescence: { value: 0 },
    uEnergy: { value: 0 },
    uLightTheme: { value: 0 }
};

function snapshot(state) {
    return {
        ...state,
        color: new THREE.Color(state.color),
        accent: new THREE.Color(state.accent),
        shells: [...state.shells],
        pulse: [...state.pulse]
    };
}

function isLightTheme() {
    return document.documentElement.dataset.theme === 'light';
}

function init() {
    live = snapshot(states[currentState]);
    shared.uColor.value = live.color;
    shared.uAccent.value = live.accent;
    shared.uLightDir.value = new THREE.Vector3();
    shared.uLightTheme.value = isLightTheme() ? 1 : 0;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
    renderer = new THREE.WebGLRenderer({
        canvas: document.getElementById('canvas'),
        antialias: true,
        alpha: true
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const blending = {
        transparent: true,
        premultipliedAlpha: true,
        depthTest: false,
        depthWrite: false
    };

    historyTexture = new THREE.DataTexture(historyData, HISTORY_SIZE, 1, THREE.RGBAFormat);
    historyTexture.magFilter = THREE.LinearFilter;
    historyTexture.minFilter = THREE.LinearFilter;

    field = new THREE.Mesh(
        new THREE.PlaneGeometry(9, 9),
        new THREE.ShaderMaterial({
            ...blending,
            vertexShader: fieldVertexShader,
            fragmentShader: fieldFragmentShader,
            uniforms: {
                ...shared,
                uHistory: { value: historyTexture },
                uHistoryShift: { value: 0 },
                uGlow: { value: 0 },
                uRings: { value: 0 },
                uInward: { value: 0 },
                uOrbit: { value: 0 },
                uPixel: { value: 0.005 }
            }
        })
    );
    field.renderOrder = 0;
    scene.add(field);

    const geometry = new THREE.SphereGeometry(1, 128, 96);
    layers = [0, 1, 2].map((index) => {
        const isCore = index === 2;
        const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
            ...blending,
            vertexShader: layerVertexShader,
            fragmentShader: isCore ? coreFragmentShader : shellFragmentShader,
            uniforms: {
                ...shared,
                uSeed: { value: index * 2 },
                uDistortion: { value: 0 },
                uOpacity: { value: index === 0 ? 0.13 : 0.2 }
            }
        }));
        mesh.renderOrder = index + 1;
        scene.add(mesh);
        return mesh;
    });

    window.addEventListener('resize', layout);
    window.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'touch') return;
        pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
        pointer.y = 1 - (event.clientY / window.innerHeight) * 2;
    });
    if (document.fonts) document.fonts.ready.then(layout);

    layout();
    requestAnimationFrame(animate);
}

// Size and centre the orb in the space left above the caption
function layout() {
    if (!renderer) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const stage = document.getElementById('controls').getBoundingClientRect().top;
    const diameter = Math.min(width * 0.6, stage * 0.56);

    camera.aspect = width / height;
    camera.position.z = height / diameter / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    camera.setViewOffset(width, height, 0, height / 2 - (stage * 0.5 + 8), width, height);
    renderer.setSize(width, height, false);
    field.material.uniforms.uPixel.value = 2 / diameter;
}

function levelAgo(seconds) {
    return historyData[Math.min(HISTORY_SIZE - 1, Math.round(seconds * HISTORY_RATE)) * 4] / 255;
}

function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;

    const calm = reducedMotion.matches;
    const target = states[currentState];

    // Ease every visual value towards the current state
    const ease = 1 - Math.exp(-dt * 5);
    const lerp = (from, to) => from + (to - from) * ease;
    live.color.lerp(new THREE.Color(target.color), ease);
    live.accent.lerp(new THREE.Color(target.accent), ease);
    ['saturation', 'distortion', 'speed', 'glow', 'iridescence', 'rings', 'inward', 'orbit'].forEach((key) => {
        live[key] = lerp(live[key], target[key]);
    });
    live.shells = live.shells.map((value, i) => lerp(value, target.shells[i]));
    live.pulse = live.pulse.map((value, i) => lerp(value, target.pulse[i]));

    // Fast attack, slower release, so syllables land and then settle
    const input = readLevel();
    level += (input - level) * (1 - Math.exp(-dt * (input > level ? 18 : 7)));

    historyClock += dt * HISTORY_RATE;
    while (historyClock >= 1) {
        historyClock -= 1;
        historyData.copyWithin(4, 0, (HISTORY_SIZE - 1) * 4);
        historyData[0] = Math.round(Math.min(level, 1) * 255);
        historyTexture.needsUpdate = true;
    }

    const flow = calm ? 0.35 : 1;
    time += dt * live.speed * flow;
    spin += dt * live.orbit * flow;

    const follow = calm ? 0 : 1 - Math.exp(-dt * 4);
    pointer.easedX += (pointer.x - pointer.easedX) * follow;
    pointer.easedY += (pointer.y - pointer.easedY) * follow;

    shared.uTime.value = time;
    shared.uSpin.value = spin;
    shared.uTwist.value = live.orbit;
    shared.uSaturation.value = live.saturation;
    shared.uIridescence.value = live.iridescence;
    shared.uEnergy.value = level;
    shared.uLightTheme.value = lerp(shared.uLightTheme.value, isLightTheme() ? 1 : 0);
    shared.uLightDir.value.set(-0.5 + pointer.easedX * 0.5, 0.7 + pointer.easedY * 0.4, 0.7).normalize();

    const fieldUniforms = field.material.uniforms;
    fieldUniforms.uHistoryShift.value = historyClock;
    fieldUniforms.uGlow.value = live.glow * (0.75 + level * 0.5);
    fieldUniforms.uRings.value = live.rings;
    fieldUniforms.uInward.value = live.inward;
    fieldUniforms.uOrbit.value = live.orbit;

    // The core moves first and the shells follow, so each beat travels outwards.
    // Depth comes from the core shifting more than the shells under the pointer.
    layers.forEach((mesh, index) => {
        const lag = (2 - index) * 0.07;
        const beat = index === 2 ? level : levelAgo(lag);
        const pulse = live.pulse[0] + beat * (live.pulse[1] - live.pulse[0]);
        mesh.scale.setScalar(live.shells[index] * (1 + pulse * (calm ? 0.35 : 1)));
        mesh.position.set(pointer.easedX * index * 0.035, pointer.easedY * index * 0.035, 0);
        mesh.material.uniforms.uDistortion.value =
            live.distortion * (0.5 + beat * 0.9) * (1 + index * 0.3) * (calm ? 0.5 : 1);
    });

    renderer.render(scene, camera);
    if (mic) updateMeter();
}

// ---------------------------------------------------------------------------
// Levels: how loud the current state is, from 0 to 1
// ---------------------------------------------------------------------------
const listeningDemo = { intensity: 0, nextChange: 0 };
const speakingDemo = { intensity: 0, nextChange: 0 };

// [chance, min intensity, spread, min seconds, spread]
const listeningPattern = [
    [0.25, 0.5, 0.3, 0.1, 0.1],    // quick syllable
    [0.25, 0.6, 0.3, 0.2, 0.2],    // medium speech
    [0.25, 0.7, 0.3, 0.15, 0.25],  // louder speech
    [0.15, 0.4, 0.4, 0.3, 0.3],    // held vowel
    [0.10, 0.05, 0.1, 0.1, 0.15]   // brief pause
];
const speakingPattern = [
    [0.30, 0.7, 0.3, 0.15, 0.15],  // short word
    [0.30, 0.5, 0.4, 0.3, 0.3],    // medium phrase
    [0.25, 0.6, 0.4, 0.5, 0.4],    // longer phrase
    [0.15, 0.1, 0.2, 0.2, 0.3]     // breath
];

function simulateVoice(demo, pattern, flutter) {
    const now = performance.now() / 1000;
    if (now >= demo.nextChange) {
        let roll = Math.random();
        const step = pattern.find(([chance]) => (roll -= chance) < 0) || pattern[pattern.length - 1];
        demo.intensity = step[1] + Math.random() * step[2];
        demo.nextChange = now + step[3] + Math.random() * step[4];
    }
    return Math.max(0, demo.intensity + Math.sin(now * flutter) * 0.1);
}

function readLevel() {
    if (currentState === 'listening') {
        return mic ? readMicLevel() : simulateVoice(listeningDemo, listeningPattern, 8);
    }
    if (currentState === 'thinking') {
        return (Math.sin(performance.now() * 0.0015) + 1) / 2;
    }
    if (currentState === 'speaking') {
        return synthWorks && !mic ? readSpeechLevel() : simulateVoice(speakingDemo, speakingPattern, 10);
    }
    return (Math.sin(performance.now() * 0.0008) + 1) / 2;
}

// ---------------------------------------------------------------------------
// Speech
// ---------------------------------------------------------------------------
const speechPhrases = [
    "Hello! I'm demonstrating real-time voice synthesis.",
    "Notice how the orb pulsates with my speech patterns.",
    "The visual feedback matches the audio output perfectly.",
    "I can speak different phrases with varying cadence and rhythm.",
    "This creates a natural and engaging voice interface.",
    "The orb grows and shrinks based on the audio amplitude.",
    "Technology like this can make AI conversations more intuitive.",
    "What do you think of this voice visualization?"
];

const synth = window.speechSynthesis;
let synthWorks = false; // true once the browser has actually started speaking
let utterance = null;
let isSpeaking = false;
let lastWordAt = 0;
let phraseIndex = 0;
let nextPhraseTimer = 0;

function startSpeaking() {
    stopSpeaking();
    const phrase = speechPhrases[phraseIndex];
    phraseIndex = (phraseIndex + 1) % speechPhrases.length;
    showCaption(phrase);
    if (!synth) return;

    const current = new SpeechSynthesisUtterance(phrase);
    utterance = current;
    current.rate = 0.9;

    current.onstart = () => {
        if (utterance !== current) return;
        synthWorks = true;
        isSpeaking = true;
        lastWordAt = performance.now();
    };
    current.onboundary = (event) => {
        if (utterance !== current || (event.name && event.name !== 'word')) return;
        lastWordAt = performance.now();
        markSpoken(event.charIndex);
    };
    current.onend = () => {
        if (utterance !== current) return;
        isSpeaking = false;
        markSpoken(Infinity);
        nextPhraseTimer = setTimeout(startSpeaking, 2000);
    };
    current.onerror = (event) => {
        if (utterance !== current) return;
        console.error('Speech synthesis error:', event.error);
        isSpeaking = false;
    };

    synth.speak(current);
}

function stopSpeaking() {
    clearTimeout(nextPhraseTimer);
    utterance = null;
    isSpeaking = false;
    if (synth) synth.cancel();
}

// The Web Speech API gives no audio stream, so the level is estimated:
// every word the browser reports is a hit that decays, over a soft murmur.
function readSpeechLevel() {
    if (!isSpeaking) return 0.05;
    const now = performance.now() / 1000;
    const hit = Math.exp(-(now - lastWordAt / 1000) * 4.5);
    const murmur = 0.4 + Math.sin(now * 3) * 0.12 + Math.sin(now * 12) * 0.12;
    return Math.min(1, murmur + hit * 0.45);
}

// ---------------------------------------------------------------------------
// Microphone
// ---------------------------------------------------------------------------
let mic = null; // { stream, context, analyser, data } while voice mode is on

async function startMic() {
    const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
    const context = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.3;
    context.createMediaStreamSource(stream).connect(analyser);
    mic = { stream, context, analyser, data: new Uint8Array(analyser.frequencyBinCount) };
}

function stopMic() {
    mic.stream.getTracks().forEach((track) => track.stop());
    mic.context.close();
    mic = null;
}

function averageLevel(data, from, to) {
    let sum = 0;
    for (let i = from; i < to; i++) sum += data[i];
    return sum / (to - from) / 255;
}

function readMicLevel() {
    mic.analyser.getByteFrequencyData(mic.data);
    return Math.min(1, averageLevel(mic.data, 0, mic.data.length) * 2.5);
}

// ---------------------------------------------------------------------------
// Interface
// ---------------------------------------------------------------------------
const root = document.documentElement;
const statusEl = document.getElementById('status');
const startBtn = document.getElementById('startBtn');
const startLabel = document.getElementById('startLabel');
const themeBtn = document.getElementById('themeBtn');
const stateBtns = document.querySelectorAll('.state-btn');
const meterBars = document.querySelectorAll('.meter i');
const meterBands = [[2, 6], [6, 14], [14, 30], [30, 60]];

function animateStatus() {
    if (!statusEl.animate) return;
    const from = reducedMotion.matches
        ? { opacity: 0 }
        : { opacity: 0, filter: 'blur(4px)', transform: 'translateY(6px)' };
    statusEl.animate([from, {}], { duration: 280, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
}

function setStatus(text, isError = false) {
    statusEl.setAttribute('aria-live', 'polite');
    statusEl.className = isError ? 'error' : '';
    statusEl.textContent = text;
    animateStatus();
}

// The spoken phrase, split into words so each one can light up as it is said
function showCaption(phrase) {
    statusEl.setAttribute('aria-live', 'off'); // already spoken aloud
    statusEl.className = '';
    const line = document.createElement('span');
    let index = 0;
    phrase.split(' ').forEach((text, i) => {
        if (i) line.append(' ');
        const word = document.createElement('span');
        word.className = 'word';
        word.dataset.at = index;
        word.textContent = text;
        line.append(word);
        index += text.length + 1;
    });
    statusEl.replaceChildren(line);
    animateStatus();
}

function markSpoken(charIndex) {
    if (charIndex !== Infinity) statusEl.classList.add('timed');
    statusEl.querySelectorAll('.word').forEach((word) => {
        word.classList.toggle('said', Number(word.dataset.at) <= charIndex);
    });
}

function updateMeter() {
    mic.analyser.getByteFrequencyData(mic.data);
    meterBars.forEach((bar, i) => {
        const value = averageLevel(mic.data, ...meterBands[i]);
        bar.style.transform = `scaleY(${(0.2 + Math.min(1, value * 1.4) * 0.8).toFixed(3)})`;
    });
}

function setState(name) {
    if (!states[name]) return;
    stopSpeaking();
    currentState = name;
    root.dataset.state = name;
    stateBtns.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.state === name)));

    if (name === 'speaking' && !mic) {
        startSpeaking();
    } else if (name === 'listening' && mic) {
        setStatus('Listening. Say something.');
    } else {
        setStatus(states[name].description);
    }
}

function micErrorMessage(error) {
    if (error && error.name === 'NotAllowedError') {
        return 'Microphone access is blocked. Allow it in your browser’s site settings, then try again.';
    }
    if (error && error.name === 'NotFoundError') {
        return 'No microphone found. Connect one, then try again.';
    }
    return 'The microphone could not start. Check that no other app is using it, then try again.';
}

startBtn.addEventListener('click', async () => {
    if (mic) {
        stopMic();
        startBtn.classList.remove('active');
        startLabel.textContent = 'Start voice mode';
        setState(currentState);
        return;
    }

    stopSpeaking();
    startBtn.disabled = true;
    try {
        await startMic();
        startBtn.classList.add('active');
        startLabel.textContent = 'Stop voice mode';
        setState('listening');
    } catch (error) {
        console.error('Error accessing microphone:', error);
        setState('idle');
        setStatus(micErrorMessage(error), true);
    } finally {
        startBtn.disabled = false;
    }
});

stateBtns.forEach((btn) => btn.addEventListener('click', () => setState(btn.dataset.state)));

function setTheme(theme) {
    if (theme === 'light') {
        root.dataset.theme = 'light';
    } else {
        delete root.dataset.theme;
    }
    themeBtn.setAttribute('aria-label', theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
    document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#f5f5f9' : '#0d0d12';
}

themeBtn.addEventListener('click', () => {
    const theme = isLightTheme() ? 'dark' : 'light';
    setTheme(theme);
    try { localStorage.setItem('voiceOrb-theme', theme); } catch (e) {}
});

setTheme(isLightTheme() ? 'light' : 'dark');
setState('idle');
init();
