import * as THREE from "three";

/*
 * The igloo-style dressing of the banner hall, each re-made from how igloo.inc draws its scenes (see the station file):
 * emblem strokes that write themselves on behind a bright head, and the "+" markers that turn into place on hover.
 */

const px = () => Math.min(2, typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);

/* ------------------------------------------------------------------ the emblem writing itself on */

/**
 * Emblem strokes with a weight per vertex (how far along the drawing order it comes). As uReveal goes 0 to 1 the
 * strokes appear in that order behind a bright, flickering head, as igloo's words appear letter by letter.
 * `points` draws the same vertices as glints, brightest at the head.
 */
export function emblemMaterials() {
    const uniforms = { uReveal: { value: 0 }, uOpacity: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(0xf7e4b8) }, uPx: { value: px() } };
    const vert = /* glsl */ `
attribute float aW;
uniform float uReveal, uPx;
varying float vE;
varying float vW;
void main() {
    vW = aW;
    vE = uReveal * 1.12 - aW;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (2.0 + 5.0 * (1.0 - smoothstep(0.0, 0.08, vE))) * uPx;
}`;
    const head = /* glsl */ `
uniform float uOpacity, uTime;
uniform vec3 uColor;
varying float vE;
varying float vW;
float shown() { return smoothstep(0.0, 0.02, vE); }
float headOf() { return shown() * (1.0 - smoothstep(0.0, 0.09, vE)); }
float flicker() { return 0.55 + 0.45 * step(0.5, fract(sin(vW * 91.7 + floor(uTime * 24.0)) * 43758.5)); }
`;
    const lines = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: vert,
        fragmentShader: /* glsl */ `${head}
void main() {
    float h = headOf();
    float a = shown() * mix(1.0, flicker(), h) * uOpacity * (1.0 + h);
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor + h * vec3(0.6, 0.4, 0.15), min(1.0, a));
}`,
    });
    const points = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: vert,
        fragmentShader: /* glsl */ `${head}
void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    float r = 1.0 - smoothstep(0.3, 1.0, length(uv));
    float h = headOf();
    float a = r * shown() * (0.18 + 1.1 * h * flicker()) * uOpacity;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor + h * vec3(0.5, 0.35, 0.1), min(1.0, a));
}`,
    });
    return { lines, points, uniforms };
}

/* ------------------------------------------------------------------ hover markers */

/** igloo's plus-points: thin "+" sprites that grow and turn into place one after another as the hover rises. */
export function plusMaterial() {
    return new THREE.ShaderMaterial({
        uniforms: { uHover: { value: 0 }, uPx: { value: px() } },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
attribute float aI;
uniform float uHover, uPx;
varying float vP;
void main() {
    vP = clamp(uHover * 1.8 - aI * 0.06, 0.0, 1.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = 15.0 * vP * uPx;
}`,
        fragmentShader: /* glsl */ `
varying float vP;
void main() {
    if (vP < 0.01) discard;
    float a = mix(1.3, 0.0, vP);
    vec2 uv = gl_PointCoord - 0.5;
    uv = mat2(cos(a), -sin(a), sin(a), cos(a)) * uv;
    float plus = max(step(abs(uv.x), 0.06), step(abs(uv.y), 0.06)) * step(max(abs(uv.x), abs(uv.y)), 0.45);
    if (plus < 0.5) discard;
    gl_FragColor = vec4(1.0, 0.97, 0.9, vP);
}`,
    });
}

/** A role's number in roman numerals, white, on a transparent card: the label of a hovered banner. */
export function numeralTexture(i: number) {
    const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][i] ?? String(i + 1);
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.font = "600 72px Georgia, 'Times New Roman', serif";
    ctx.textBaseline = "middle";
    ctx.fillText(roman, 28, 64);
    const w = ctx.measureText(roman).width;
    ctx.font = "500 22px ui-monospace, monospace";
    ctx.fillText(`+ ${String(i + 1).padStart(2, "0")}`, 28 + w + 14, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

/* ------------------------------------------------------------------ the cloth */

/**
 * A banner's cloth made up as heavy wool would be: a twill weave, a darker sleeve turned over at the top, stitched side
 * hems, a couched gold border that follows the swallow-tail cut, and a gold fringe along the foot, cut out by alpha so
 * it hangs as threads with the cloth. `strokes` is the emblem, embroidered in gold, as segments of (u, f) pairs: u
 * across the cloth 0..1, f down its column 0..1, which is how the grid lays the texture on, so the drawing follows it.
 */
export function clothTexture(color: number, strokes: number[]) {
    const W = 512;
    const H = 1024;
    const FRINGE = 0.04; // of each column's length
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    const gold = "#9a7a42";
    const thread = (w: number, style: string, path: () => void, dash: number[] = []) => {
        ctx.lineWidth = w;
        ctx.strokeStyle = style;
        ctx.setLineDash(dash);
        ctx.beginPath();
        path();
        ctx.stroke();
    };

    // The weave and a slow unevenness in the dye, then the fringe: threads of gold, each its own length, with nothing
    // between them.
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const r0 = (color >> 16) & 255; // the hex as written (sRGB), as the canvas wants it
    const g0 = (color >> 8) & 255;
    const b0 = color & 255;
    const foot = H * (1 - FRINGE);
    const ends = Array.from({ length: Math.ceil(W / 6) }, () => H - Math.random() * H * 0.012);
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const o = (y * W + x) * 4;
            let k = 0.92 + 0.06 * (((x + y) >> 1) & 1) + 0.05 * (Math.random() - 0.5) + 0.04 * Math.sin(y * 0.031 + Math.sin(x * 0.011) * 2.5);
            if (y < H * 0.028) k *= 0.72; // the sleeve
            if (y < foot) {
                d[o] = r0 * k;
                d[o + 1] = g0 * k;
                d[o + 2] = b0 * k;
                d[o + 3] = 255;
                continue;
            }
            const twist = 0.75 + 0.25 * (((y + x * 2) % 7) < 3 ? 1 : 0);
            const on = x % 6 < 4 && y < ends[Math.floor(x / 6)]!;
            d[o] = 150 * twist;
            d[o + 1] = 118 * twist;
            d[o + 2] = 66 * twist;
            d[o + 3] = on ? 255 : 0;
        }
    ctx.putImageData(img, 0, 0);

    ctx.lineCap = "round";
    // The fringe's heading, a band of gold the threads are knotted to.
    ctx.fillStyle = gold;
    ctx.fillRect(0, foot - 7, W, 8);
    // Stitching: under the sleeve, and the hems down both sides.
    const stitch = "rgba(225, 205, 165, 0.45)";
    thread(2, stitch, () => (ctx.moveTo(0, H * 0.032), ctx.lineTo(W, H * 0.032)), [7, 5]);
    for (const x of [9, W - 9]) thread(2, stitch, () => (ctx.moveTo(x, H * 0.04), ctx.lineTo(x, foot - 10)), [7, 5]);
    // The border: a dark line laid under a gold one, as couched cord, twice round.
    for (const inset of [24, 34]) {
        const top = H * 0.045 + inset - 24;
        const box = () => ctx.rect(inset, top, W - inset * 2, foot - 14 - (inset - 24) - top);
        thread(5, "rgba(20, 14, 8, 0.55)", box);
        thread(3, gold, box);
    }
    // The emblem, couched in gold: a dark bed, the cord, and the stitches across it catching the light.
    const emblem = () => {
        for (let k = 0; k + 3 < strokes.length; k += 4) {
            ctx.moveTo(strokes[k]! * W, strokes[k + 1]! * H);
            ctx.lineTo(strokes[k + 2]! * W, strokes[k + 3]! * H);
        }
    };
    thread(12, "rgba(20, 14, 8, 0.5)", emblem);
    thread(8, gold, emblem);
    thread(2, "rgba(232, 204, 140, 0.4)", emblem, [2, 4]);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}
