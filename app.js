// Three.js scene setup
let scene, camera, renderer, orb, audioContext, analyser, microphone, dataArray;
let isActive = false;
let currentState = 'idle';
let manualOverride = true;
let targetScale = 1.0;
let currentScale = 1.0;
let speakingCadence = { time: 0, intensity: 0, nextChange: 0 };
let listeningDemo = { time: 0, intensity: 0, nextChange: 0, pattern: [] };

// Speech synthesis
let speechSynthesis = window.speechSynthesis;
let isSpeaking = false;
let speakingAudioContext = null;
let speakingAnalyser = null;
let speakingDataArray = null;
let currentUtterance = null;

// State configurations - Siri-inspired theme
const states = {
    idle: {
        colors: {
            color1: 0xAAAAAD,  // Soft gray
            color2: 0x909093,  // Medium gray
            color3: 0x78787C   // Light gray
        },
        audioLevel: 0.15,
        audioFrequency: 0.2,
        rotationSpeed: { x: 0, y: 0 },
        timeSpeed: 0.015,
        pulsate: false,
        glowIntensity: 0.7,
        description: 'Calm and ready'
    },
    listening: {
        colors: {
            color1: 0x5B67E8,  // Soft purple
            color2: 0x96A5F1,  // Medium purple
            color3: 0xDFE4F6   // Light purple
        },
        audioLevel: 0.6,
        audioFrequency: 0.7,
        rotationSpeed: { x: 0, y: 0 },
        timeSpeed: 0.025,
        pulsate: true,
        pulsateMode: 'audio-reactive',  // React to actual audio input
        pulsateMin: 0.02,
        pulsateMax: 0.25,
        glowIntensity: 0.9,
        description: 'Actively listening'
    },
    thinking: {
        colors: {
            color1: 0x7686EC,  // Soft purple
            color2: 0x5B67E8,  // Medium purple
            color3: 0x434FCF   // Light purple
        },
        audioLevel: 0.45,
        audioFrequency: 0.5,
        rotationSpeed: { x: 0, y: 0 },
        timeSpeed: 0.02,
        pulsate: false,
        glowIntensity: 0.85,
        description: 'Processing...'
    },
    speaking: {
        colors: {
            color1: 0xFA7250,  // Orange
            color2: 0xFF1893,  // Pink
            color3: 0xA78AFF   // Purple
        },
        audioLevel: 0.8,
        audioFrequency: 0.9,
        rotationSpeed: { x: 0, y: 0 },
        timeSpeed: 0.03,
        pulsate: true,
        pulsateMode: 'cadence',  // React to actual TTS audio
        pulsateMin: 0.05,
        pulsateMax: 0.22,
        glowIntensity: 1.0,
        description: 'Speaking...'
    }
};

// Shader code for the reactive orb
const vertexShader = `
    varying vec3 vNormal;
    varying vec3 vPosition;
    varying vec2 vUv;
    
    uniform float time;
    uniform float audioLevel;
    uniform float audioFrequency;
    
    // Noise function for organic movement
    vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
    vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
    
    float snoise(vec3 v) {
        const vec2 C = vec2(1.0/6.0, 1.0/3.0);
        const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
        
        vec3 i  = floor(v + dot(v, C.yyy));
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
        
        float n_ = 0.142857142857;
        vec3 ns = n_ * D.wyz - D.xzx;
        
        vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
        
        vec4 x_ = floor(j * ns.z);
        vec4 y_ = floor(j - 7.0 * x_);
        
        vec4 x = x_ *ns.x + ns.yyyy;
        vec4 y = y_ *ns.x + ns.yyyy;
        vec4 h = 1.0 - abs(x) - abs(y);
        
        vec4 b0 = vec4(x.xy, y.xy);
        vec4 b1 = vec4(x.zw, y.zw);
        
        vec4 s0 = floor(b0)*2.0 + 1.0;
        vec4 s1 = floor(b1)*2.0 + 1.0;
        vec4 sh = -step(h, vec4(0.0));
        
        vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
        vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
        
        vec3 p0 = vec3(a0.xy, h.x);
        vec3 p1 = vec3(a0.zw, h.y);
        vec3 p2 = vec3(a1.xy, h.z);
        vec3 p3 = vec3(a1.zw, h.w);
        
        vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
        p0 *= norm.x;
        p1 *= norm.y;
        p2 *= norm.z;
        p3 *= norm.w;
        
        vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
        m = m * m;
        return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
    }
    
    void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        
        // Create smooth, wave-like displacement (Siri style)
        vec3 pos = position;
        
        // Flowing wave patterns with audio reactivity
        float wave1 = sin(pos.y * 3.0 + time * 2.0) * cos(pos.x * 2.5 - time * 1.5);
        float wave2 = sin(pos.x * 4.0 - time * 2.5) * cos(pos.z * 3.0 + time * 1.8);
        float wave3 = sin(pos.z * 3.5 + time * 2.2) * cos(pos.y * 2.8 - time * 1.6);
        
        // Subtle noise for organic feel
        float noise = snoise(pos * 1.5 + time * 0.5) * 0.3;
        
        // Combine waves - very subtle for smooth appearance
        float waveDisplacement = (wave1 + wave2 + wave3) * 0.012 + noise * 0.008;
        waveDisplacement *= (0.5 + audioLevel * 1.5);
        
        // Audio-reactive ripples
        float ripple = sin(length(pos.xy) * 8.0 - time * 4.0) * audioFrequency * 0.015;
        
        pos = pos + normal * (waveDisplacement + ripple);
        
        vPosition = pos;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
`;

const fragmentShader = `
    varying vec3 vNormal;
    varying vec3 vPosition;
    varying vec2 vUv;
    
    uniform float time;
    uniform float audioLevel;
    uniform float audioFrequency;
    uniform vec3 color1;
    uniform vec3 color2;
    uniform vec3 color3;
    uniform float glowIntensity;
    
    // Noise function for galaxy patterns
    vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
    vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
    
    float snoise(vec3 v) {
        const vec2 C = vec2(1.0/6.0, 1.0/3.0);
        const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
        
        vec3 i  = floor(v + dot(v, C.yyy));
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
        
        float n_ = 0.142857142857;
        vec3 ns = n_ * D.wyz - D.xzx;
        
        vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
        
        vec4 x_ = floor(j * ns.z);
        vec4 y_ = floor(j - 7.0 * x_);
        
        vec4 x = x_ *ns.x + ns.yyyy;
        vec4 y = y_ *ns.x + ns.yyyy;
        vec4 h = 1.0 - abs(x) - abs(y);
        
        vec4 b0 = vec4(x.xy, y.xy);
        vec4 b1 = vec4(x.zw, y.zw);
        
        vec4 s0 = floor(b0)*2.0 + 1.0;
        vec4 s1 = floor(b1)*2.0 + 1.0;
        vec4 sh = -step(h, vec4(0.0));
        
        vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
        vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
        
        vec3 p0 = vec3(a0.xy, h.x);
        vec3 p1 = vec3(a0.zw, h.y);
        vec3 p2 = vec3(a1.xy, h.z);
        vec3 p3 = vec3(a1.zw, h.w);
        
        vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
        p0 *= norm.x;
        p1 *= norm.y;
        p2 *= norm.z;
        p3 *= norm.w;
        
        vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
        m = m * m;
        return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
    }
    
    // Hash function for stars
    float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    
    void main() {
        // Fresnel effect for glowing edges
        vec3 viewDirection = normalize(cameraPosition - vPosition);
        float fresnel = pow(1.0 - abs(dot(viewDirection, vNormal)), 2.5);
        
        // Create flowing wave patterns (Siri style)
        vec3 wavePos = vPosition * 1.5;
        
        // Multiple wave layers with different frequencies
        float wave1 = sin(wavePos.y * 4.0 + time * 2.0) * cos(wavePos.x * 3.0 - time * 1.5);
        float wave2 = sin(wavePos.x * 5.0 - time * 2.5) * cos(wavePos.z * 4.5 + time * 2.0);
        float wave3 = sin(wavePos.z * 3.5 + time * 3.0) * cos(wavePos.y * 4.0 - time * 2.2);
        float wave4 = sin(length(wavePos.xy) * 6.0 - time * 3.5) * 0.5;
        
        // Audio-reactive wave intensity
        float wavePattern = (wave1 + wave2 + wave3 + wave4) * 0.25;
        wavePattern = wavePattern * 0.5 + 0.5;
        wavePattern = pow(wavePattern, 1.5) * (0.4 + audioLevel * 1.2);
        
        // Create flowing gradient streaks (more subtle, non-linear)
        float streak1 = sin(wavePos.y * 3.0 + wavePos.x * 4.0 + time * 3.0) * 0.5 + 0.5;
        float streak2 = sin(wavePos.x * 5.0 - wavePos.z * 3.5 - time * 2.5) * 0.5 + 0.5;
        float streaks = (streak1 + streak2) * 0.5;
        streaks = pow(streaks, 2.0) * audioFrequency * 0.5;
        
        // Radial gradient from center
        float centerDist = length(vPosition);
        float radialGlow = 1.0 - smoothstep(0.0, 1.2, centerDist);
        radialGlow = pow(radialGlow, 1.8);
        
        // Color mixing with smooth transitions
        vec3 baseColor = mix(color1, color2, wavePattern);
        baseColor = mix(baseColor, color3, streaks);
        
        // Add wave-based color shifts
        float colorPhase = sin(time * 1.5 + wavePattern * 3.14159) * 0.5 + 0.5;
        vec3 shiftedColor = mix(color2, color3, colorPhase);
        baseColor = mix(baseColor, shiftedColor, wavePattern * 0.4);
        
        // Build final color with vibrant glow
        vec3 finalColor = baseColor * (0.8 + wavePattern * 0.6) * glowIntensity;
        
        // Add radial glow from center
        finalColor += mix(color2, color3, 0.5) * radialGlow * 0.8 * glowIntensity * (1.0 + audioLevel * 0.5);
        
        // Strong edge glow (Siri signature)
        float edgeGlow = pow(fresnel, 2.0);
        finalColor += color3 * edgeGlow * 1.2 * glowIntensity;
        
        // Soft outer bloom
        float bloom = pow(fresnel, 1.0) * 0.6;
        finalColor += mix(color1, color2, 0.5) * bloom * glowIntensity;
        
        // Audio-reactive brightness pulses
        float pulse = sin(time * 4.0) * 0.5 + 0.5;
        finalColor += color2 * pulse * audioLevel * 0.3 * glowIntensity;
        
        // Add extra brightness for active states
        finalColor *= (1.0 + audioFrequency * 0.4);
        
        // Smooth alpha with depth
        float alpha = 0.85 + wavePattern * 0.1;
        alpha = mix(alpha, 0.95, fresnel * 0.7);
        
        gl_FragColor = vec4(finalColor, alpha);
    }
`;

// Initialize Three.js scene
function init() {
    // Scene
    scene = new THREE.Scene();
    
    // Camera
    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.z = 3;
    
    // Renderer
    const canvas = document.getElementById('canvas');
    renderer = new THREE.WebGLRenderer({ 
        canvas, 
        antialias: true, 
        alpha: true 
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    
    // Create the Siri-inspired orb with custom shaders
    const geometry = new THREE.SphereGeometry(1, 128, 128);
    const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
            time: { value: 0 },
            audioLevel: { value: 0 },
            audioFrequency: { value: 0 },
            color1: { value: new THREE.Color(0x667eea) }, // Soft purple
            color2: { value: new THREE.Color(0x764ba2) }, // Medium purple
            color3: { value: new THREE.Color(0x9b59b6) }, // Light purple
            glowIntensity: { value: 0.7 }
        },
        transparent: true,
        side: THREE.DoubleSide
    });
    
    orb = new THREE.Mesh(geometry, material);
    scene.add(orb);
    
    // Ambient lighting - soft glow
    const ambientLight = new THREE.AmbientLight(0x9b59b6, 0.3);
    scene.add(ambientLight);
    
    // Point light for elegant illumination
    const pointLight = new THREE.PointLight(0x667eea, 0.5, 100);
    pointLight.position.set(5, 5, 5);
    scene.add(pointLight);
    
    // Handle window resize
    window.addEventListener('resize', onWindowResize);
    
    // Start animation loop
    animate();
}

// Handle window resize
function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// Set state
function setState(stateName) {
    if (!states[stateName]) return;
    
    // Stop speaking when leaving speaking state
    if (currentState === 'speaking' && stateName !== 'speaking') {
        stopSpeaking();
    }
    
    currentState = stateName;
    const state = states[stateName];
    
    // Start speaking when entering speaking state (if not in active mic mode)
    if (stateName === 'speaking' && !isActive) {
        startSpeaking();
    }
    
    // Update UI
    document.querySelectorAll('.state-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.state === stateName);
    });
    
    // Update status text
    const status = document.getElementById('status');
    if (!isActive) {
        if (stateName === 'speaking') {
            status.textContent = '🔊 Speaking with voice synthesis...';
        } else {
            status.textContent = state.description;
        }
    }
    
    // Smoothly transition colors and glow intensity
    orb.material.uniforms.color1.value.setHex(state.colors.color1);
    orb.material.uniforms.color2.value.setHex(state.colors.color2);
    orb.material.uniforms.color3.value.setHex(state.colors.color3);
    orb.material.uniforms.glowIntensity.value = state.glowIntensity;
}

// Generate realistic voice input simulation for listening demo
function updateListeningDemo() {
    const now = Date.now() * 0.001;
    
    if (now >= listeningDemo.nextChange) {
        const patternType = Math.random();
        
        if (patternType < 0.25) {
            // Quick word or syllable
            listeningDemo.intensity = 0.5 + Math.random() * 0.3;
            listeningDemo.nextChange = now + 0.1 + Math.random() * 0.1;
        } else if (patternType < 0.5) {
            // Medium intensity speech
            listeningDemo.intensity = 0.6 + Math.random() * 0.3;
            listeningDemo.nextChange = now + 0.2 + Math.random() * 0.2;
        } else if (patternType < 0.75) {
            // Louder speech
            listeningDemo.intensity = 0.7 + Math.random() * 0.3;
            listeningDemo.nextChange = now + 0.15 + Math.random() * 0.25;
        } else if (patternType < 0.9) {
            // Sustained sound (like holding a vowel)
            listeningDemo.intensity = 0.4 + Math.random() * 0.4;
            listeningDemo.nextChange = now + 0.3 + Math.random() * 0.3;
        } else {
            // Brief pause
            listeningDemo.intensity = 0.05 + Math.random() * 0.1;
            listeningDemo.nextChange = now + 0.1 + Math.random() * 0.15;
        }
    }
    
    // Add natural voice fluctuation (vibrato-like effect)
    const fluctuation = Math.sin(now * 8.0) * 0.1;
    return Math.max(0, listeningDemo.intensity + fluctuation);
}

// Speech content for TTS demo
const speechPhrases = [
    "Hello! I'm demonstrating real-time voice synthesis.",
    "Notice how the orb pulsates with my speech patterns.",
    "The visual feedback matches the audio output perfectly.",
    "I can speak different phrases with varying cadence and rhythm.",
    "This creates a natural and engaging voice interface.",
    "The orb grows and shrinks based on the audio amplitude.",
    "Technology like this can make AI conversations more intuitive.",
    "What do you think of this voice visualization?",
];

let currentPhraseIndex = 0;

// Start speaking with TTS
function startSpeaking() {
    if (isSpeaking) return;
    
    // Get next phrase
    const phrase = speechPhrases[currentPhraseIndex];
    currentPhraseIndex = (currentPhraseIndex + 1) % speechPhrases.length;
    
    currentUtterance = new SpeechSynthesisUtterance(phrase);
    currentUtterance.rate = 0.9;
    currentUtterance.pitch = 1.0;
    currentUtterance.volume = 1.0;
    
    currentUtterance.onstart = () => {
        isSpeaking = true;
        console.log('Speaking:', phrase);
    };
    
    currentUtterance.onend = () => {
        isSpeaking = false;
        // Wait a bit before next phrase
        setTimeout(() => {
            if (currentState === 'speaking' && !isActive) {
                startSpeaking();
            }
        }, 2000);
    };
    
    currentUtterance.onerror = (event) => {
        console.error('Speech synthesis error:', event);
        isSpeaking = false;
    };
    
    speechSynthesis.speak(currentUtterance);
}

// Stop speaking
function stopSpeaking() {
    speechSynthesis.cancel();
    isSpeaking = false;
    currentUtterance = null;
}

// Analyze audio from an audio element (for TTS)
function getSpeakingAudioLevel() {
    // Since Web Speech API doesn't provide direct audio stream access,
    // we'll use the speech events and timing to estimate audio level
    if (isSpeaking && currentUtterance) {
        // Create a more realistic pattern based on actual speech
        const now = Date.now() * 0.001;
        
        // Simulate speech envelope with varied patterns
        const baseIntensity = 0.6 + Math.sin(now * 3.0) * 0.2;
        const microPattern = Math.sin(now * 12.0) * 0.15; // Simulates phonemes
        const breathPattern = Math.sin(now * 0.5) * 0.1; // Simulates breathing
        
        return Math.max(0.2, Math.min(1.0, baseIntensity + microPattern + breathPattern));
    }
    return 0.1;
}

// Generate speech-like cadence for speaking state (fallback when not using TTS)
function updateSpeakingCadence() {
    const now = Date.now() * 0.001;
    
    if (now >= speakingCadence.nextChange) {
        // Create varied speech patterns
        // Sometimes short bursts, sometimes longer phrases
        const patternType = Math.random();
        
        if (patternType < 0.3) {
            // Quick burst (like a short word)
            speakingCadence.intensity = 0.7 + Math.random() * 0.3;
            speakingCadence.nextChange = now + 0.15 + Math.random() * 0.15;
        } else if (patternType < 0.6) {
            // Medium phrase
            speakingCadence.intensity = 0.5 + Math.random() * 0.4;
            speakingCadence.nextChange = now + 0.3 + Math.random() * 0.3;
        } else if (patternType < 0.85) {
            // Longer phrase
            speakingCadence.intensity = 0.6 + Math.random() * 0.4;
            speakingCadence.nextChange = now + 0.5 + Math.random() * 0.4;
        } else {
            // Pause (breath or thinking)
            speakingCadence.intensity = 0.1 + Math.random() * 0.2;
            speakingCadence.nextChange = now + 0.2 + Math.random() * 0.3;
        }
    }
    
    // Add natural speech fluctuation
    const fluctuation = Math.sin(Date.now() * 0.001 * 10.0) * 0.08;
    return Math.max(0, speakingCadence.intensity + fluctuation);
}

// Animation loop
function animate() {
    requestAnimationFrame(animate);
    
    const state = states[currentState];
    
    // Update time uniform with state-specific speed
    orb.material.uniforms.time.value += state.timeSpeed;
    
    let audioLevel = 0;
    let audioFrequency = 0;
    
    // Update audio uniforms based on mode
    if (isActive && analyser && dataArray && !manualOverride) {
        // Real audio input mode
        analyser.getByteFrequencyData(dataArray);
        
        // Calculate average audio level
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
        }
        audioLevel = sum / dataArray.length / 255;
        
        // Get frequency data (focus on mid-range frequencies)
        audioFrequency = dataArray.slice(10, 40).reduce((a, b) => a + b, 0) / 30 / 255;
        
        // Smooth transitions
        orb.material.uniforms.audioLevel.value += (audioLevel - orb.material.uniforms.audioLevel.value) * 0.1;
        orb.material.uniforms.audioFrequency.value += (audioFrequency - orb.material.uniforms.audioFrequency.value) * 0.1;
    } else {
        // Manual state mode - use predefined values
        audioLevel = state.audioLevel;
        audioFrequency = state.audioFrequency;
        
        orb.material.uniforms.audioLevel.value += (audioLevel - orb.material.uniforms.audioLevel.value) * 0.05;
        orb.material.uniforms.audioFrequency.value += (audioFrequency - orb.material.uniforms.audioFrequency.value) * 0.05;
    }
    
    // Pulsating scale effect for conversation states
    if (state.pulsate) {
        if (state.pulsateMode === 'audio-reactive') {
            // LISTENING: React to actual audio input volume or simulate voice
            let volumeScale;
            if (isActive && analyser && dataArray) {
                // Use real microphone data when available (ignore manual override for listening)
                // Boost the audio level for more visible reaction
                volumeScale = Math.min(1.0, audioLevel * 2.5);
                
                // Add extra boost for very quiet sounds to make them visible
                if (volumeScale < 0.1) {
                    volumeScale = volumeScale * 2;
                }
            } else {
                // Demo mode: Simulate realistic voice input
                volumeScale = updateListeningDemo();
            }
            
            // Map volume to scale range
            targetScale = 1.0 + state.pulsateMin + (volumeScale * (state.pulsateMax - state.pulsateMin));
            
        } else if (state.pulsateMode === 'cadence') {
            // SPEAKING: Use real TTS audio level or simulate
            let cadenceIntensity;
            if (isSpeaking) {
                // Get actual audio level from TTS
                cadenceIntensity = getSpeakingAudioLevel();
            } else {
                // Fallback to simulation
                cadenceIntensity = updateSpeakingCadence();
            }
            
            // Map cadence intensity to scale
            targetScale = 1.0 + state.pulsateMin + (cadenceIntensity * (state.pulsateMax - state.pulsateMin));
        }
        
        // Smooth interpolation for natural movement (faster for real audio)
        const smoothing = (isActive && analyser && state.pulsateMode === 'audio-reactive') ? 0.25 : 0.15;
        currentScale += (targetScale - currentScale) * smoothing;
        orb.scale.set(currentScale, currentScale, currentScale);
        
    } else {
        // Smoothly return to normal scale for non-pulsating states
        targetScale = 1.0;
        currentScale += (targetScale - currentScale) * 0.1;
        orb.scale.set(currentScale, currentScale, currentScale);
    }
    
    // Rotate orb with state-specific speed
    orb.rotation.y += state.rotationSpeed.y;
    orb.rotation.x += state.rotationSpeed.x;
    
    renderer.render(scene, camera);
}

// Setup audio capture
async function setupAudio() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            audio: {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false
            }
        });
        
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioContext.createAnalyser();
        microphone = audioContext.createMediaStreamSource(stream);
        
        analyser.fftSize = 512;  // Higher resolution for better detection
        analyser.smoothingTimeConstant = 0.3;  // Less smoothing for more responsive reaction
        const bufferLength = analyser.frequencyBinCount;
        dataArray = new Uint8Array(bufferLength);
        
        microphone.connect(analyser);
        
        console.log('Microphone connected successfully');
        return true;
    } catch (error) {
        console.error('Error accessing microphone:', error);
        alert('Unable to access microphone. Please grant microphone permissions.');
        return false;
    }
}

// UI Controls
document.getElementById('startBtn').addEventListener('click', async function() {
    const btn = this;
    const status = document.getElementById('status');
    
    if (!isActive) {
        // Stop TTS if switching to mic mode
        stopSpeaking();
        
        const success = await setupAudio();
        if (success) {
            isActive = true;
            manualOverride = false;
            btn.textContent = 'Stop Voice Mode';
            btn.classList.add('active');
            status.textContent = '🎤 Listening to microphone - Speak to see reaction!';
            status.classList.add('active');
            setState('listening'); // Switch to listening state
        }
    } else {
        isActive = false;
        manualOverride = true;
        if (audioContext) {
            audioContext.close();
        }
        btn.textContent = 'Start Voice Mode';
        btn.classList.remove('active');
        
        // Restart TTS if in speaking mode
        if (currentState === 'speaking') {
            status.textContent = '🔊 Speaking with voice synthesis...';
            startSpeaking();
        } else {
            status.textContent = states[currentState].description;
        }
        status.classList.remove('active');
    }
});

// State button controls
document.querySelectorAll('.state-btn').forEach(btn => {
    btn.addEventListener('click', function() {
        const state = this.dataset.state;
        manualOverride = true;
        setState(state);
    });
});

// Theme Management
function initTheme() {
    // Check localStorage or default to dark theme
    const savedTheme = localStorage.getItem('voiceOrb-theme') || 'dark';
    setTheme(savedTheme);
}

function setTheme(theme) {
    if (theme === 'light') {
        document.body.setAttribute('data-theme', 'light');
    } else {
        document.body.removeAttribute('data-theme');
    }
    localStorage.setItem('voiceOrb-theme', theme);
}

function toggleTheme() {
    const currentTheme = document.body.getAttribute('data-theme');
    const newTheme = currentTheme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
}

// Theme toggle button
document.getElementById('themeBtn').addEventListener('click', toggleTheme);

// Initialize when page loads
window.addEventListener('DOMContentLoaded', () => {
    initTheme(); // Initialize theme first
    init();
    setState('idle'); // Set initial state
});

