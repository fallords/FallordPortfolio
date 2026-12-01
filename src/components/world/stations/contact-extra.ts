/*
 * The marks the motes at the end take when the reader looks at a way to reach me: an envelope for the email, and the
 * LinkedIn and Instagram marks for those profiles (used only to point at my own pages). Each is drawn plainly on a
 * small canvas and the motes are scattered over its inked pixels, with a little depth so the mark has some body.
 *
 * Also the shaders of the end (contact.ts), after the way igloo.inc ends: the glowing rims of the rings, the smoke
 * round them, the engraved floor and the motes drawn as small lit spheres.
 */

export type Logo = "email" | "linkedin" | "instagram";

const S = 200;

const DRAW: Record<Logo, (c: CanvasRenderingContext2D) => void> = {
    email: (c) => {
        c.lineWidth = 11;
        c.beginPath();
        c.roundRect(22, 46, 156, 108, 12);
        c.stroke();
        // The flap, folded down to the middle, and the two creases below it.
        c.beginPath();
        c.moveTo(28, 54);
        c.lineTo(100, 108);
        c.lineTo(172, 54);
        c.stroke();
        c.beginPath();
        c.moveTo(28, 148);
        c.lineTo(80, 100);
        c.moveTo(172, 148);
        c.lineTo(120, 100);
        c.stroke();
    },
    linkedin: (c) => {
        c.beginPath();
        c.roundRect(20, 20, 160, 160, 26);
        c.fill();
        // "in" cut out of the square, drawn by hand so it does not hang on a font being there.
        c.globalCompositeOperation = "destination-out";
        c.beginPath();
        c.arc(62, 60, 13, 0, Math.PI * 2);
        c.fill();
        c.fillRect(50, 84, 24, 72);
        c.fillRect(89, 84, 24, 72);
        c.fillRect(139, 113, 24, 43);
        c.lineWidth = 24;
        c.lineCap = "butt";
        c.beginPath();
        c.arc(126, 113, 25, Math.PI, 0);
        c.stroke();
    },
    instagram: (c) => {
        c.lineWidth = 15;
        c.beginPath();
        c.roundRect(26, 26, 148, 148, 42);
        c.stroke();
        c.beginPath();
        c.arc(100, 100, 33, 0, Math.PI * 2);
        c.stroke();
        c.beginPath();
        c.arc(140, 60, 9, 0, Math.PI * 2);
        c.fill();
    },
};

/**
 * n points over the mark, written into out (x, y, z per point): the mark `size` wide, standing upright on height y0 and
 * facing +z, with some depth so it has body seen from above too. Leaves out as it was if the canvas gives nothing back
 * (a browser that blocks reading canvases).
 */
export function logoPoints(logo: Logo, n: number, out: Float32Array, size: number, y0: number) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = S;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = ctx.strokeStyle = "#fff";
    ctx.lineCap = ctx.lineJoin = "round";
    DRAW[logo](ctx);
    const data = ctx.getImageData(0, 0, S, S).data;
    const on: number[] = [];
    for (let i = 0; i < S * S; i++) if (data[i * 4 + 3]! > 128) on.push(i);
    if (!on.length) return;
    for (let i = 0; i < n; i++) {
        const p = on[Math.floor(Math.random() * on.length)]!;
        const x = (p % S) + Math.random();
        const y = Math.floor(p / S) + Math.random();
        out[i * 3] = (x / S - 0.5) * size;
        out[i * 3 + 1] = y0 + (1 - y / S) * size;
        out[i * 3 + 2] = (Math.random() - 0.5) * 0.45;
    }
}

/* ------------------------------------------------------------------ shaders */

// Tone mapping and colour space as three's own materials end, so these sit in the same light as the rest.
const END = "#include <tonemapping_fragment>\n#include <colorspace_fragment>";

const UV_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vPos;
void main() {
    vUv = uv;
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** The inner rim of a ring of stone: a line of electric blue-white light, flickering along its length. */
export const RIM = {
    vertexShader: UV_VERT,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform float uGlow;
varying vec2 vUv;
void main() {
    float a = vUv.x * 6.2831853;
    float n = 0.5 + 0.5 * sin(a * 23.0 + uTime * 3.1) * sin(a * 9.0 - uTime * 1.7 + sin(a * 41.0 + uTime * 5.0));
    gl_FragColor = vec4(vec3(0.5, 0.7, 1.0) * (0.9 + n * 1.8), uGlow * (0.3 + 0.7 * n));
    ${END}
}`,
};

/**
 * Smoke on a flat ring (inner uR0, outer uR1): three scrolls of the same noise multiplied, so it only shows where
 * all three are thick, which gives the torn wisps; a brighter band of glow along the middle.
 */
export const SMOKE = {
    vertexShader: UV_VERT,
    fragmentShader: /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime;
uniform float uOpacity;
uniform float uR0;
uniform float uR1;
varying vec3 vPos;
void main() {
    float r = (length(vPos.xy) - uR0) / (uR1 - uR0);
    float ang = atan(vPos.y, vPos.x) / 6.2831853 + 0.5;
    vec2 uv = vec2(ang * 4.0, r * 0.5);
    float t = uTime * 0.15;
    float v = texture2D(uNoise, uv * vec2(3.0, 1.0) + vec2(-t, t * 0.7)).r
        * texture2D(uNoise, uv * vec2(4.0, 1.4) + vec2(t * 0.6, -t * 0.4)).r
        * texture2D(uNoise, uv * 6.0 + vec2(t * 0.3, t * 0.5)).r;
    float edge = smoothstep(0.0, 0.3, r) * (1.0 - smoothstep(0.7, 1.0, r));
    float a = clamp(pow(v * 6.0, 2.0), 0.0, 1.0) * edge;
    float band = 1.0 - smoothstep(0.0, 0.12, abs(r - 0.5));
    gl_FragColor = vec4(vec3(0.65, 0.8, 1.0) + band * v * 1.5, a * uOpacity * 0.7);
    ${END}
}`,
};

/**
 * The engraved floor: bands of noise travelling outward from the middle, fine triangle lines etched inside the
 * bands, the whole brighter toward the rim and cut off at it.
 */
export const FLOOR_SHADER = {
    vertexShader: UV_VERT,
    fragmentShader: /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
float tri(vec2 p) {
    vec3 k = vec3(p.x, 0.5 * p.x + 0.8660254 * p.y, -0.5 * p.x + 0.8660254 * p.y);
    vec3 d = abs(fract(k + 0.5) - 0.5);
    float m = min(d.x, min(d.y, d.z));
    float w = fwidth(m);
    return 1.0 - smoothstep(0.012, 0.012 + w * 1.5, m);
}
void main() {
    float y = length(vUv - 0.5) * 2.0;
    if (y > 1.0) discard;
    float nz = texture2D(uNoise, vUv * 0.25 + 0.13).r * texture2D(uNoise, vUv * 0.8 + 0.31).r;
    float n = sin(nz * 13.0 + uTime - y * 10.0) * 0.5 + 0.5;
    float mask = smoothstep(0.18, 0.22, n) * (1.0 - n * 0.75);
    float lines = tri((vUv * 2.0 + n * 0.04) * 30.0);
    float a = lines * mask * 0.8 + pow(mask, 5.0) * 0.5 + smoothstep(0.5, 1.0, y) * 0.35;
    a *= 1.0 - smoothstep(0.88, 1.0, y);
    gl_FragColor = vec4(vec3(0.7, 0.8, 1.0) * 1.1, clamp(a, 0.0, 1.0) * uOpacity);
    ${END}
}`,
};

/**
 * Motes drawn as small lit spheres (a normal made from the point's own square): grey-blue in the shade, pale where
 * the light falls, flashing white and half see-through when fast (a cheap motion blur), white at first (uWhite).
 */
export const MOTE = {
    vertexShader: /* glsl */ `
attribute float aSpeed;
uniform float uSize;
uniform float uHeight;
varying float vSpeed;
void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * projectionMatrix[1][1] * uHeight * 0.5 / max(0.1, -mv.z);
    vSpeed = aSpeed;
}`,
    fragmentShader: /* glsl */ `
uniform float uOpacity;
uniform float uWhite;
varying float vSpeed;
void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(uv, uv);
    if (r2 > 1.0) discard;
    vec3 n = vec3(uv.x, -uv.y, sqrt(1.0 - r2));
    float ramp = max(0.0, dot(normalize(vec3(-0.35, 0.75, 0.55)), n));
    vec3 c = mix(vec3(0.3, 0.35, 0.43), vec3(0.93, 0.96, 1.0), ramp);
    float fast = smoothstep(0.012, 0.045, vSpeed);
    c = mix(c, vec3(1.25, 1.3, 1.4), fast * fast);
    c = mix(c, vec3(1.2), uWhite);
    gl_FragColor = vec4(c, uOpacity * (1.0 - 0.5 * fast));
    ${END}
}`,
};
