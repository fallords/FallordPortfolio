import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { EMBER, FLOOR, hash, fbm, Mats, clamp01 } from "../kit";
import places from "./hero-places.json";

/*
 * What keeps the hero alive once the keep has formed: the moor round it (its mist and drifts),
 * the wind (spindrift skimming the ground) and smoke from the keep.
 */

/** The way the wind blows over the moor, in the ground's plane (x, z): from the back left toward the front right. */
export const WIND = new THREE.Vector2(0.92, 0.39);

/**
 * Gusts, shared by every shader that moves with the wind. drift(t) is how far the wind has carried things by time t;
 * gustAt(t) is its rate, between about 0.07 (a lull) and 1.9 (a gust), so speeds change without anything jumping.
 */
export const GUST = `
float gustAt(float t) { return 1.0 + 0.434 * cos(t * 0.31) + 0.498 * cos(t * 0.83 + 1.0); }
float drift(float t) { return t + 1.4 * sin(t * 0.31) + 0.6 * sin(t * 0.83 + 1.0); }`;

/**
 * A grid of triangles drawn as hairlines, made in the shader (fragment only: it needs fwidth): three families of
 * parallel lines at 60 degrees. igloo's intro wave and its blocks' forming edges are drawn over such a grid.
 */
export const TRI = `
float triLines(vec2 p) {
    float l = 0.0;
    for (int k = 0; k < 3; k++) {
        float a = float(k) * 1.0471976;
        float v = dot(p, vec2(cos(a), sin(a)));
        float d = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-4);
        l = max(l, 1.0 - clamp(d - 0.5, 0.0, 1.0));
    }
    return l;
}`;

/**
 * The fog of the hero, as igloo's: toward a sky that is a gradient across the screen (darker lower left, lighter upper
 * right), thicker low down. vClip is the clip position (x, y, w) passed from the vertex shader; the scene's own fog
 * density still sets how far one sees, so World's fog changes keep working.
 */
export const SKY_FOG = `
vec3 skyAt(vec3 clip) {
    vec2 s = clip.xy / clip.z * 0.5 + 0.5;
    float g = clamp((s.x + s.y) * 0.5, 0.0, 1.0);
    // Laid on after the colour has been encoded for the screen (a phone draws straight to it), so encoded the same way.
    return linearToOutputTexel(vec4(mix(uSkyLow, uSkyHigh, g * g), 1.0)).rgb;
}
float hazeAt(float depth, float y) {
    float f = 0.0;
    #ifdef USE_FOG
    #ifdef FOG_EXP2
    f = 1.0 - exp(-fogDensity * fogDensity * depth * depth);
    #else
    f = smoothstep(fogNear, fogFar, depth);
    #endif
    #endif
    float low = clamp((${FLOOR.toFixed(2)} - y) * 0.35, 0.0, 0.6);
    return 1.0 - (1.0 - f) * (1.0 - low);
}`;
export const SKY_LOW = new THREE.Color(0x5b6374);
export const SKY_HIGH = new THREE.Color(0x7b8495);

/*
 * The moor's height round the keep, worked out with the moor (public/hero/moor-low.png, set by moor()), for
 * what skims over it in a shader (the spindrift): a square GROUND_SPAN wide centred on the keep, 0..1 standing for
 * GROUND_LOW to GROUND_LOW + GROUND_RANGE. Until it has loaded it reads as level ground.
 */
const GROUND_SPAN = 56;
const GROUND_LOW = FLOOR - 4;
const GROUND_RANGE = 12;
const level = new THREE.DataTexture(new Uint8Array([85, 85, 85, 255]), 1, 1);
level.needsUpdate = true;
export const GROUND: THREE.IUniform<THREE.Texture> = { value: level };

/** A place beside a house or a lantern, turned with it. */
export const beside = (a: number[], x: number, y: number, z: number) => {
    const c = Math.cos(a[3]!);
    const s = Math.sin(a[3]!);
    return [a[0]! + x * c + z * s, a[1]! + y, a[2]! - x * s + z * c];
};
/** The lamps on the moor, each the flame's place: the cottages' windows and the lanterns along the path. */
export const FIRES = [...places.houses.map((a) => beside(a, 0, 0.23, 0.36)), ...places.posts.map((a) => beside(a, 0.09, 0.31, 0))];
const GATE = [0, FLOOR + 0.3, 1.5];

/**
 * The light the lamps throw on what stands round them, and the shade under what stands on the snow, baked once into one
 * picture laid over the moor: red is how much lamplight falls there (its root, for the dim ends), green how shut in it
 * is, blue and alpha which way (x, z) the light comes from. So 16 lamps cost a frame one look at a texture.
 */
const BAKE = { n: 384, span: 26, x: 1, z: -2 };
let baked: THREE.DataTexture | null = null;
function bake() {
    if (baked) return baked;
    const { n, span } = BAKE;
    const data = new Uint8Array(n * n * 4);
    const lamps = [...FIRES, GATE];
    const pines = places.pines.map((a) => [a[0]!, a[2]!, a[3]! * 0.24] as const);
    const wall = 2.1 * 0.55; // as in snowDrifts
    for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
            const x = BAKE.x + ((i + 0.5) / n - 0.5) * span;
            const z = BAKE.z + ((j + 0.5) / n - 0.5) * span;
            const H = 0.31; // a flame's height over the snow
            let lit = 0;
            let dx = 0;
            let dz = 0;
            for (const [lx, , lz] of lamps) {
                const d2 = (lx! - x) ** 2 + (lz! - z) ** 2;
                if (d2 > 9) continue;
                const e = (H / Math.sqrt(d2 + H * H)) ** 2.2 * (1 - d2 / 9) ** 2;
                const d = Math.sqrt(d2 + 0.02);
                lit += e;
                dx += (e * (lx! - x)) / d;
                dz += (e * (lz! - z)) / d;
            }
            let open = 1;
            const under = (d: number, soft: number, much: number) => (open *= 1 - much * Math.exp(-Math.max(0, d) / soft));
            for (const [px, pz, r] of pines) {
                const d = Math.hypot(px - x, pz - z);
                if (d < r + 1) under(d - r * 0.5, r * 0.5, 0.6);
            }
            for (const p of places.posts) under(Math.hypot(p[0]! - x, p[2]! - z) - 0.03, 0.06, 0.5);
            for (const h of places.houses) {
                const c = Math.cos(h[3]!);
                const s = Math.sin(h[3]!);
                const u = Math.abs((x - h[0]!) * c - (z - h[2]!) * s) - 0.42;
                const v = Math.abs((x - h[0]!) * s + (z - h[2]!) * c) - 0.32;
                under(Math.hypot(Math.max(0, u), Math.max(0, v)), 0.13, 0.6);
            }
            const box = Math.hypot(Math.max(0, Math.abs(x) - wall - 0.1), Math.max(0, Math.abs(z) - wall - 0.1));
            const tower = Math.hypot(Math.abs(x) - wall, Math.abs(z) - wall) - 0.36;
            under(Math.min(box, tower), 0.22, 0.65);
            // Nothing at the picture's rim: beyond it the rim's own colour goes on.
            const rim = clamp01((span / 2 - Math.max(Math.abs(x - BAKE.x), Math.abs(z - BAKE.z))) / 1.5);
            const k = (j * n + i) * 4;
            data[k] = 255 * Math.sqrt(Math.min(1, lit)) * rim;
            data[k + 1] = 255 * (1 - open) * rim;
            data[k + 2] = 127.5 + (127.5 * dx) / Math.max(lit, 1e-4);
            data[k + 3] = 127.5 + (127.5 * dz) / Math.max(lit, 1e-4);
        }
    baked = new THREE.DataTexture(data, n, n);
    baked.minFilter = baked.magFilter = THREE.LinearFilter;
    baked.needsUpdate = true;
    return baked;
}
/** How far the lamps on the moor are lit, 0..1 with their flicker. */
export const LAMPLIGHT: THREE.IUniform<number> = { value: 0 };

/** Gives a lit material the baked lamplight and shade; `at` is its varying holding the place in the world. */
export function bakedLight(shader: THREE.WebGLProgramParametersWithUniforms, at: string, shade = true) {
    shader.uniforms.tBaked = { value: bake() };
    shader.uniforms.uLamplight = LAMPLIGHT;
    const c = new THREE.Color(EMBER);
    shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D tBaked;\nuniform float uLamplight;")
        .replace(
            "#include <lights_fragment_end>",
            `#include <lights_fragment_end>
vec4 bakedAt = texture2D(tBaked, (${at}.xz - vec2(${BAKE.x.toFixed(1)}, ${BAKE.z.toFixed(1)})) / ${BAKE.span.toFixed(1)} + 0.5);
${shade ? "reflectedLight.indirectDiffuse *= 1.0 - bakedAt.g;\nreflectedLight.directDiffuse *= 1.0 - bakedAt.g * 0.7;" : ""}
const float lampY = ${(FLOOR + 0.2).toFixed(2)};
vec3 lampWay = normalize((viewMatrix * vec4(bakedAt.b * 2.0 - 1.0, clamp((lampY - ${at}.y) * 2.5, -1.5, 0.8), bakedAt.a * 2.0 - 1.0, 0.0)).xyz);
// The lamps hang low: what stands over them gets less and less of their light.
float lampReach = 1.0 - smoothstep(${(FLOOR + 0.3).toFixed(2)}, ${(FLOOR + 1.3).toFixed(2)}, ${at}.y);
reflectedLight.directDiffuse += vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)}) * diffuseColor.rgb * (bakedAt.r * bakedAt.r * lampReach * uLamplight * 1.3 * (0.15 + 0.85 * max(0.0, dot(normal, lampWay))));`,
        );
}

/**
 * Snow blown up against the keep: a sheet laid over the level ground round it, lifted into banks along the foot of
 * the curtain walls and round the towers, deeper on the windward side; everywhere else it lies under the ground and
 * is not seen. It settles in once the stone has formed. tick(t): seconds since the keep was first shown.
 */
export function snowDrifts() {
    const S = 0.55;
    const geo = new THREE.PlaneGeometry(4.4, 4.4, 110, 110);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const wall = 2.1 * S; // the curtain walls' line, and the towers' centres at its corners
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const sq = Math.max(Math.abs(x), Math.abs(z));
        const tower = Math.min(...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => Math.hypot(x - sx * wall, z - sz * wall))));
        // Banked against the outer face, falling away over half a metre; round each tower likewise.
        const out = Math.max(0, sq - wall - 0.12);
        const bank = sq > wall ? Math.exp(-out * 5) * 0.47 : 0;
        const round = tower > 0.45 ? Math.exp(-(tower - 0.45) * 5) * 0.44 : 0;
        // Deeper where the wind comes from (the back left), shallow in its lee.
        const windward = 0.55 + 0.45 * clamp01(0.5 - (x * WIND.x + z * WIND.y) / (2 * wall));
        const lumpy = 0.75 + 0.5 * fbm(x * 2.2 + 5, z * 2.2, 3, 23);
        p.setY(i, -0.35 + Math.max(bank, round) * windward * lumpy);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ color: 0xd5dbe3, reflectivity: 0 });
    mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;");
        bakedLight(shader, "vAt");
    };
    mat.customProgramCacheKey = () => "hero-piled";
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.position.y = FLOOR;
    return {
        mesh,
        tick: (t: number) => {
            const k = clamp01((t - 4.4) / 1.2);
            mesh.visible = k > 0;
            mesh.scale.y = 0.01 + k * 0.99;
        },
    };
}

/**
 * The ground comes in as igloo's does, in square steps like a picture still loading: everything that measures how far
 * the wave has reached does it from the middle of the square a point falls in, so a whole square turns at once.
 */
export const CELL = `
vec2 cellOf(vec2 p) { return (floor(p / 0.6) + 0.5) * 0.6; }
float cellHash(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
float reachOf(vec2 c, sampler2D wind) { return length(c) + texture2D(wind, c * 0.07).r * 3.5 + cellHash(c) * 0.8; }`;

export type Shared = { wind: THREE.IUniform; reveal: THREE.IUniform; windMap: THREE.Texture };

/**
 * igloo's opening, for the ground and the rocks on it: the ground spreads out from the keep in square steps with a
 * ragged front, a few squares running ahead of it on their own; nothing but the mist and the survey lines beyond it.
 * Gives the fragment shader vGround (the world position) and gCell / behind (the square and how far the wave is past it).
 */
export function revealed(shader: THREE.WebGLProgramParametersWithUniforms, shared: Shared, extra = "") {
    shader.uniforms.uWind = shared.wind;
    shader.uniforms.tWind = { value: shared.windMap };
    shader.uniforms.uReveal = shared.reveal;
    shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vGround;\nvarying vec3 vClip;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\nvGround = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvGround = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvClip = gl_Position.xyw;");
    shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec3 vGround;\nvarying vec3 vClip;\nuniform float uWind;\nuniform sampler2D tWind;\nuniform float uReveal;${extra}${CELL}`)
        .replace(
            "#include <clipping_planes_fragment>",
            `#include <clipping_planes_fragment>
vec2 gCell = cellOf(vGround.xz);
float behind = uReveal - reachOf(gCell, tWind);
if (behind < 0.0 && !(uReveal > 0.0 && cellHash(gCell + 7.0) < 0.18 && behind > -1.6)) discard;`,
        );
}

/** revealed(), and misted toward the same sky as the ground, so nothing on the far slopes stands out of the mist. */
export function standing(shader: THREE.WebGLProgramParametersWithUniforms, shared: Shared) {
    revealed(shader, shared, "\nuniform vec3 uSkyLow;\nuniform vec3 uSkyHigh;");
    bakedLight(shader, "vGround", false);
    shader.uniforms.uSkyLow = { value: SKY_LOW };
    shader.uniforms.uSkyHigh = { value: SKY_HIGH };
    shader.fragmentShader = shader.fragmentShader
        .replace("#include <fog_pars_fragment>", `#include <fog_pars_fragment>${SKY_FOG}`)
        .replace("#include <fog_fragment>", "gl_FragColor.rgb = mix(gl_FragColor.rgb, skyAt(vClip), hazeAt(vFogDepth, vGround.y));");
}

/**
 * How far a height still is from being formed, as the keep comes in from the top of its spire down (1: not there yet,
 * 0: whole). Wants uIntro, 0..1.
 */
export const FORM = `
float falloffSmooth(float x, float s, float e, float m, float p) {
    float mm = m * sign(e - s);
    float q = mix(s - mm, e, p);
    return smoothstep(q + mm, q, x);
}
float formAt(float y) { return 1.0 - falloffSmooth(y, 2.3, ${FLOOR.toFixed(2)} - 0.35, 0.8, uIntro); }`;

/**
 * igloo's boot: a net of white hairline triangles spreading out across the whole picture from the keep, small numerals
 * at some of its knots. Points scattered round the keep, each tied to its nearest neighbours; every line fades in from
 * its nearer end as the spreading edge (uGrow, a radius from the keep) passes, so the net is seen to grow outward.
 * tick(t): t in seconds since the keep was first shown.
 */
export function survey() {
    const n = 120;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
        // Thicker near the keep, out to the edges of the frame, up into the sky behind.
        const a = hash(i, 101) * Math.PI * 2;
        const r = 1.2 + hash(i, 102) ** 0.75 * 17;
        pts.push(new THREE.Vector3(Math.cos(a) * r * 1.2, FLOOR + 0.2 + hash(i, 103) ** 1.4 * (2 + r * 0.55), Math.sin(a) * r * 0.75 - 2));
    }
    const pos: number[] = [];
    const reach: number[] = [];
    const tie = (a: THREE.Vector3, b: THREE.Vector3) => {
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
        reach.push(Math.hypot(a.x, a.z), Math.hypot(b.x, b.z));
    };
    pts.forEach((p, i) => {
        // Its two nearest, and the line between them: a triangle at every knot.
        const near = pts
            .map((q, j) => ({ j, d: q.distanceTo(p) }))
            .filter((x) => x.j !== i)
            .sort((x, y) => x.d - y.d)
            .slice(0, 2);
        near.forEach(({ j }) => tie(p, pts[j]!));
        if (i % 2 === 0) tie(pts[near[0]!.j]!, pts[near[1]!.j]!);
    });
    const uniforms = { uGrow: { value: 0 }, uOpacity: { value: 0 }, tAtlas: { value: numeralAtlas() } };
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    lineGeo.setAttribute("aReach", new THREE.Float32BufferAttribute(reach, 1));
    const lines = new THREE.LineSegments(
        lineGeo,
        new THREE.ShaderMaterial({
            uniforms,
            transparent: true,
            depthWrite: false,
            vertexShader: `
uniform float uGrow;
attribute float aReach;
varying float vA;
void main() {
    vA = smoothstep(uGrow, uGrow - 2.5, aReach);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
            fragmentShader: `
uniform float uOpacity;
varying float vA;
void main() {
    if (vA < 0.01) discard;
    gl_FragColor = vec4(1.0, 1.0, 1.0, vA * uOpacity);
}`,
        }),
    );
    // The numerals: a knot in three carries one.
    const knots = pts.filter((_, i) => i % 3 === 0);
    const numGeo = new THREE.BufferGeometry().setFromPoints(knots);
    numGeo.setAttribute("aSeed", new THREE.Float32BufferAttribute(knots.map((_, i) => hash(i, 104)), 1));
    const nums = new THREE.Points(
        numGeo,
        new THREE.ShaderMaterial({
            uniforms,
            transparent: true,
            depthWrite: false,
            vertexShader: `
uniform float uGrow;
attribute float aSeed;
varying float vA;
varying float vCell;
void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vA = smoothstep(uGrow, uGrow - 2.0, length(position.xz));
    vCell = floor(aSeed * 10.0);
    // shortcut: sized for a drawing buffer about 900px tall, as the moor's numerals are.
    gl_PointSize = vA > 0.0 ? 0.22 * projectionMatrix[1][1] * 456.0 / -mv.z : 0.0;
}`,
            fragmentShader: `
uniform sampler2D tAtlas;
uniform float uOpacity;
varying float vA;
varying float vCell;
void main() {
    float a = texture2D(tAtlas, vec2((vCell + gl_PointCoord.x) / 10.0, 1.0 - gl_PointCoord.y)).a * vA * uOpacity * 0.8;
    if (a < 0.01) discard;
    gl_FragColor = vec4(1.0, 1.0, 1.0, a);
}`,
        }),
    );
    lines.frustumCulled = nums.frustumCulled = false;
    const group = new THREE.Group();
    group.add(lines, nums);
    return {
        group,
        tick: (t: number) => {
            // Out across the frame from 0.9s to 3.4s; held while the keep forms; thinned to a faint few by 6.5s, which
            // stay drifting in the sky as igloo's do.
            const tt = t - 0.9;
            uniforms.uGrow.value = 2 + 24 * (1 - (1 - clamp01(tt / 2.5)) ** 2);
            uniforms.uOpacity.value = 0.55 * clamp01(tt / 0.4) * Math.max(0.1 * (1 - clamp01((tt - 6) / 4)), 1 - clamp01((tt - 3.8) / 1.8));
            group.visible = tt > 0;
            group.rotation.y = Math.max(0, tt) * 0.012;
        },
    };
}

/**
 * The light inside the keep: thin glowing sheets set in the middle of every wall's thickness and open drums in the
 * towers, so it only shows through the joints between the blocks (the faint white seams of igloo's igloo) and through
 * the openings when blocks lift or part. Brightest round the pointer's heat (uHot), all of it bright while the keep
 * forms and as it parts. One draw call.
 */
// The blocks' size and how many courses each part is high: small, long ashlar, as a real keep's courses are, and
// the merlons (mh, mw) big blocks of their own.
export const KEEP = { bh: 0.1, bw: 0.28, depth: 0.3, keep: 44, tower: 30, wall: 16, mh: 0.2, mw: 0.36 };
export function keepCore(S: number) {
    const parts: THREE.BufferGeometry[] = [];
    const wall = (a: [number, number], b: [number, number], y0: number, y1: number) => {
        const g = new THREE.PlaneGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) * S, (y1 - y0) * S);
        g.rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0]));
        g.translate(((a[0] + b[0]) / 2) * S, FLOOR + ((y0 + y1) / 2) * S, ((a[1] + b[1]) / 2) * S);
        parts.push(g);
    };
    const K = 0.9;
    const keep: [number, number][] = [
        [-K, -K],
        [K, -K],
        [K, K],
        [-K, K],
    ];
    keep.forEach((a, i) => wall(a, keep[(i + 1) % 4]!, 0, KEEP.keep * KEEP.bh));
    const T = 2.1;
    const corners: [number, number][] = [
        [-T, -T],
        [T, -T],
        [T, T],
        [-T, T],
    ];
    corners.forEach(([x, z]) => {
        const g = new THREE.CylinderGeometry(0.6 * S, 0.6 * S, KEEP.tower * KEEP.bh * S, 20, 1, true);
        g.translate(x * S, FLOOR + (KEEP.tower / 2) * KEEP.bh * S, z * S);
        parts.push(g);
    });
    corners.forEach((a, i) => {
        const b = corners[(i + 1) % 4]!;
        const dx = Math.sign(b[0] - a[0]) * 0.6;
        const dz = Math.sign(b[1] - a[1]) * 0.6;
        const a2: [number, number] = [a[0] + dx, a[1] + dz];
        const b2: [number, number] = [b[0] - dx, b[1] - dz];
        const top = KEEP.wall * KEEP.bh;
        if (i !== 2) return wall(a2, b2, 0, top);
        // The front wall, round its gate: the sheet stops either side of it and closes over it.
        wall(a2, [0.42, a2[1]], 0, top);
        wall([-0.42, a2[1]], b2, 0, top);
        wall([0.42, a2[1]], [-0.42, a2[1]], 1.0, top);
    });
    const geo = mergeGeometries(parts.map((g) => g.toNonIndexed().deleteAttribute("uv").deleteAttribute("normal")))!;
    const uniforms = { uHot: { value: new THREE.Vector3() }, uHeat: { value: 0 }, uBase: { value: 0 }, uFront: { value: 9 } };
    const mesh = new THREE.Mesh(
        geo,
        new THREE.ShaderMaterial({
            uniforms,
            side: THREE.DoubleSide,
            vertexShader: `
varying vec3 vP;
void main() {
    vP = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
            fragmentShader: `
uniform vec3 uHot;
uniform float uHeat;
uniform float uBase;
uniform float uFront;
varying vec3 vP;
void main() {
    if (vP.y < uFront) discard;
    // Round the pointer only a little light, close in: the joints glow, the picture does not wash out.
    float near = uHeat * 0.55 * (1.0 - smoothstep(0.1, 0.65, distance(vP, uHot)));
    float k = clamp(uBase + near, 0.0, 1.0);
    // Near black when quiet, so the joints read as deep shadow; white and over-bright when hot.
    gl_FragColor = vec4(mix(vec3(0.035, 0.04, 0.05), vec3(1.45, 1.52, 1.62), k), 1.0);
}`,
        }),
    );
    return { mesh, uniforms };
}

/** I to X drawn once on a canvas, side by side: the faces of the numerals that float up as the wave passes. */
function numeralAtlas() {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.font = "34px Georgia, 'Times New Roman', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"].forEach((s, i) => ctx.fillText(s, i * 96 + 48, 50));
    return new THREE.CanvasTexture(canvas);
}

/**
 * Numerals hanging in the air over the moor while the intro wave runs (igloo floats counting digits): each shows as
 * the wave nears it, counts up as the wave passes, at half strength, and goes. The work is in the shader; when the
 * wave is done they are all zero-sized.
 */
export function numerals(shared: Shared, n = 260) {
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const a = hash(i, 81) * Math.PI * 2;
        const r = 1.6 + hash(i, 82) ** 0.8 * 26;
        pos.set([Math.cos(a) * r, FLOOR + 0.2 + hash(i, 83) * 2.6, Math.sin(a) * r], i * 3);
        seed[i] = hash(i, 84);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
        uniforms: { uReveal: shared.reveal, tWind: { value: shared.windMap }, tAtlas: { value: numeralAtlas() } },
        transparent: true,
        depthWrite: false,
        vertexShader: `
uniform float uReveal;
uniform sampler2D tWind;
attribute float aSeed;
varying float vA;
varying float vCell;
void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float past = uReveal - length(position.xz) - texture2D(tWind, position.xz * 0.07).r * 3.5;
    vA = 0.5 * smoothstep(-2.5, 0.0, past) * (1.0 - smoothstep(3.0, 7.0, past));
    vCell = mod(floor(aSeed * 10.0) + floor(clamp(past * 1.5, 0.0, 9.0)), 10.0);
    // shortcut: assumes a drawing buffer about 900px tall (730px at DPR 1.25); pass the real height if sizes look off.
    gl_PointSize = vA > 0.0 ? 0.32 * projectionMatrix[1][1] * 456.0 / -mv.z : 0.0;
}`,
        fragmentShader: `
uniform sampler2D tAtlas;
varying float vA;
varying float vCell;
void main() {
    float a = texture2D(tAtlas, vec2((vCell + gl_PointCoord.x) / 10.0, 1.0 - gl_PointCoord.y)).a * vA;
    if (a < 0.01) discard;
    gl_FragColor = vec4(0.8, 0.88, 1.0, a);
}`,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    return points;
}

/**
 * Falling snow as a camera sees it. The flakes fill a box that goes with the camera (each keeps its place in the world
 * and comes round again on the far side), so it snows as thickly near as far. The big ones fall faster than the fine;
 * the gusts carry them all, in eddies that neighbours share. Each is a soft ragged clump: out of focus close to the
 * lens, drawn out along its way across the picture as a shutter leaves it, and never under a pixel and a half (it
 * pales instead), so the far ones do not flicker. All in the vertex shader; one draw call.
 */
export function flakes(n: number) {
    const plane = new THREE.PlaneGeometry(2, 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plane.index;
    geo.setAttribute("position", plane.attributes.position!);
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) seed.set([hash(i, 91), hash(i, 92), hash(i, 93), hash(i, 94)], i * 4);
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    geo.instanceCount = n;
    const uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uSize: { value: new THREE.Vector2(1, 1) } };
    const mat = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: `
uniform float uTime;
uniform float uOpacity;
uniform vec2 uSize; // of the picture, in pixels
attribute vec4 aSeed;
varying vec2 vQ;
varying float vA;
varying float vSoft;
varying float vPh;
${GUST}
void main() {
    const vec3 BOX = vec3(24.0, 13.0, 24.0);
    float big = aSeed.w * aSeed.w; // many fine flakes, few big ones
    float fall = 0.55 + 0.5 * big + 0.25 * fract(aSeed.w * 37.0);
    vec3 p = aSeed.xyz * BOX;
    p.y -= fall * uTime;
    p.xz += vec2(${WIND.x}, ${WIND.y}) * drift(uTime) * (0.75 - 0.2 * big);
    // The box stands before the camera: its middle 9 ahead.
    vec3 ahead = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vec3 low = cameraPosition + ahead * 9.0 - BOX * 0.5;
    p = mod(p - low, BOX);
    vec3 edge = min(p, BOX - p);
    p += low;
    // Eddies, wide and slow, and each flake's own flutter.
    float ph = aSeed.x * 6.283 + aSeed.w * 40.0;
    p += 0.22 * vec3(sin(p.y * 0.9 + p.z * 0.5 + uTime * 0.7), 0.5 * sin(p.x * 0.8 + uTime * 0.6), cos(p.y * 0.8 + p.x * 0.6 + uTime * 0.5));
    p.xz += 0.05 * vec2(sin(uTime * (1.3 + aSeed.y) + ph), cos(uTime * (1.1 + aSeed.z) + ph));
    vec4 mv = viewMatrix * vec4(p, 1.0);
    float depth = max(-mv.z, 0.05);
    float px = projectionMatrix[1][1] * uSize.y * 0.5 / depth; // pixels to a unit, at this depth
    float r = mix(0.007, 0.019, big) * px;
    float blur = abs(1.0 / depth - 0.11) * uSize.y * 0.011; // sharp about the keep
    float wide = max(r + blur, 0.75);
    vec3 v = mat3(viewMatrix) * vec3(${WIND.x} * gustAt(uTime) * 0.7, -fall, ${WIND.y} * gustAt(uTime) * 0.7);
    vec2 way = (v.xy + mv.xy / depth * v.z) * px * 0.02; // how far it goes while the shutter is open
    float far = length(way);
    vec2 d = far > 1e-3 ? way / far : vec2(0.0, 1.0);
    float along = wide + min(far * 0.5, wide * 2.5);
    mv.xy += (d * position.y * along + vec2(d.y, -d.x) * position.x * wide) / px;
    gl_Position = projectionMatrix * mv;
    vQ = position.xy;
    vPh = ph;
    vSoft = clamp(0.45 + blur / wide, 0.0, 1.0);
    // The same light, spread over what it covers.
    float spread = min(1.0, r * r * 1.6 / (wide * along));
    float fz = 0.045 * depth;
    vA = uOpacity * max(spread, 0.05) * smoothstep(0.0, 1.5, min(min(edge.x, edge.z), edge.y)) * smoothstep(0.5, 1.6, depth) * exp(-fz * fz);
}`,
        fragmentShader: `
varying vec2 vQ;
varying float vA;
varying float vSoft;
varying float vPh;
void main() {
    float a = atan(vQ.y, vQ.x);
    float r = length(vQ) * (1.0 + (0.14 * sin(a * 3.0 + vPh) + 0.09 * sin(a * 5.0 - vPh * 1.7)) * (1.0 - vSoft * 0.6));
    float body = 1.0 - smoothstep(1.0 - vSoft, 1.0, r);
    gl_FragColor = vec4(0.80, 0.84, 0.91, body * vA * 0.95);
}`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.onBeforeRender = (renderer) => void renderer.getDrawingBufferSize(uniforms.uSize.value);
    return {
        mesh,
        tick: (time: number, t: number) => {
            uniforms.uTime.value = time;
            uniforms.uOpacity.value = clamp01((t - 3) / 3);
        },
    };
}

/**
 * The keep's stone, given igloo's block shading on top of the lit material:
 *   - it forms top-down, the blocks' edge along the front lit blue-white over a grid of triangles (uIntro 0..1);
 *   - bright seams round every block, and a faint glow travelling along them across the keep;
 *   - frost in the joints and snow on the faces turned to the sky;
 *   - a lifted block (its lift carried in the instance colour, see castle) glows blue-white; the joint faces of the blocks near the pointer (their heat, also carried in the
 *     instance colour) light white, so the gaps opening round a lifted block shine as igloo's do;
 *   - a soft sideways gradient (igloo's fake light through the blocks) and light bounced up from the snow low down.
 * The hewn faces come from a baked normal and roughness map (public/hero), shifted for each block so no two match.
 */
export function keepStone(mat: THREE.MeshStandardMaterial) {
    const uniforms = { uTime: { value: 0 }, uIntro: { value: 0 } };
    const F = FLOOR.toFixed(2);
    const load = (url: string) => {
        const tex = new THREE.TextureLoader().load(url);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.setScalar(0.55); // about half the tile on a block's face: fine grain, and room to shift it
        tex.anisotropy = 8; // the faces are seen at a slant: keep the grain sharp along them
        return tex;
    };
    mat.bumpMap = null;
    // igloo's blocks are a mid blue-grey, never near white, so the light in their joints stands out against them.
    mat.color.set(0x6c7480);
    mat.normalMap = load("/hero/stone-normal.jpg");
    mat.normalScale.setScalar(2.2);
    mat.roughnessMap = load("/hero/stone-rough.jpg");
    mat.roughness = 1;
    mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        bakedLight(shader, "vKeep", false);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vKeep;\nvarying vec3 vKN;\nvarying vec3 vBox;\nvarying vec3 vLN;\nvarying float vTone;\nattribute vec4 aFrontLight;\nattribute vec4 aBackLight;\nvarying float vOpen;")
            .replace(
                "#include <uv_vertex>",
                // By the block's index, not its place, so the grain stays put on a block that lifts or flies.
                `#include <uv_vertex>
vec2 jit = fract(vec2(float(gl_InstanceID) * 0.6180339, float(gl_InstanceID) * 0.3819661 + 0.17));
#ifdef USE_NORMALMAP
vNormalMapUv += jit;
#endif
#ifdef USE_ROUGHNESSMAP
vRoughnessMapUv += jit;
#endif`,
            )
            .replace(
                "#include <begin_vertex>",
                `#include <begin_vertex>
vBox = position;
vLN = objectNormal;
// The sky left open to this corner by the rest of the keep (shutIn).
vec4 open4 = position.z > 0.0 ? aFrontLight : aBackLight;
vec2 open2 = position.y > 0.0 ? open4.zw : open4.xy;
vOpen = position.x > 0.0 ? open2.y : open2.x;
// Each block its own tone, a little paler or darker: enough to read as stone, not a checkerboard.
vTone = 0.88 + 0.2 * fract(float(gl_InstanceID) * 0.7548777 + 0.31);
vKeep = (instanceMatrix * vec4(transformed, 1.0)).xyz;
vKN = normalize(mat3(instanceMatrix) * objectNormal);`,
            );
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
uniform float uTime;
uniform float uIntro;
varying vec3 vKeep;
varying vec3 vKN;
varying vec3 vBox;
varying vec3 vLN;
varying float vTone;
varying float vOpen;
float wearHash(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
float wear(vec2 x) {
    vec2 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wearHash(i), wearHash(i + vec2(1, 0)), f.x), mix(wearHash(i + vec2(0, 1)), wearHash(i + 1.0), f.x), f.y);
}
${TRI}${FORM}`,
            )
            .replace(
                "#include <clipping_planes_fragment>",
                `#include <clipping_planes_fragment>
// Forming top-down: below the front the stone is not there yet; along it, the blocks' faces light over the triangles.
float tri = triLines(vec2(vKeep.x + vKeep.z, vKeep.y) * 4.0);
float form = formAt(vKeep.y);
if (form > 0.9999) discard;
form += clamp(form * tri * 13.0, 0.0, 1.0);`,
            )
            .replace(
                "#include <color_fragment>",
                `// The instance colour's grey is the block's shade; how far its blue runs over its red is how far it is lifted.
// Its green over its red is the heat of the pointer near it.
// A grey over 2 marks a block open to the sky (its shade a third of it): only those carry snow on their tops.
float lift = 0.0;
float heat = 0.0;
float exposed = 0.0;
#ifdef USE_COLOR
lift = clamp((vColor.b - vColor.r) * 4.0, 0.0, 1.0);
heat = clamp((vColor.g - vColor.r) * 4.0, 0.0, 1.0);
exposed = step(2.0, vColor.r);
diffuseColor.rgb *= vColor.r / mix(1.0, 3.0, exposed);
#endif
// How near the block's edge this point is (1 on an edge): the seams, where frost gathers.
vec3 ab = abs(vBox) * 2.0;
float mid = ab.x + ab.y + ab.z - max(ab.x, max(ab.y, ab.z)) - min(ab.x, min(ab.y, ab.z));
float seam = smoothstep(0.72, 0.98, mid);
diffuseColor.rgb *= vTone * vec3(0.95, 0.98, 1.04);
// Hollows between tower and wall: nearly all the sky's light goes, and some of the moon's.
float open = clamp(vOpen, 0.0, 1.0);
diffuseColor.rgb *= mix(0.25, 1.0, open);
// Shut-in light: darker into the joints, under each block's own lower half and down the keep's lower courses.
diffuseColor.rgb *= (1.0 - seam * 0.5) * mix(0.62, 1.0, smoothstep(-0.5, 0.15, vBox.y)) * mix(0.7, 1.0, smoothstep(${F}, ${F} + 1.2, vKeep.y));
// Weather: dark runs where melt has come down the walls, and arrises chipped to paler stone, here and there.
float along = (vKeep.x - vKeep.z) * 9.0 + (vKeep.x + vKeep.z) * 6.0;
float runs = smoothstep(0.5, 0.85, wear(vec2(along, vKeep.y * 0.9)) * 0.7 + wear(vec2(along * 2.7, vKeep.y * 1.7 + 9.0)) * 0.3);
diffuseColor.rgb *= 1.0 - runs * 0.45 * (1.0 - abs(vKN.y));
float chipped = smoothstep(0.55, 0.75, wear(vec2(along * 2.2, vKeep.y * 30.0))) * smoothstep(0.6, 0.8, mid) * (1.0 - smoothstep(0.86, 0.95, mid));
diffuseColor.rgb *= 1.0 + chipped * 0.9;
// Frost: a thin rime in the joints, snow on the faces turned to the sky.
float speck = 0.6 + 0.4 * sin(vKeep.x * 41.0 + vKeep.y * 23.0 + vKeep.z * 37.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.86, 0.9), smoothstep(0.9, 1.0, mid) * 0.1 * speck + smoothstep(0.6, 0.9, vKN.y) * 0.6 * exposed);`,
            )
            .replace("#include <aomap_fragment>", "#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= open;\nreflectedLight.indirectSpecular *= open;")
            .replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
vec3 blue = vec3(0.5, 0.7, 1.0);
totalEmissiveRadiance += form * blue * 1.2;
totalEmissiveRadiance += blue * smoothstep(0.9, 1.0, mid) * (0.02 + 0.08 * (sin(vKeep.x * 2.0 - uTime + 3.2) * 0.5 + 0.5));
totalEmissiveRadiance += blue * lift * (0.4 + seam) * 1.4;
// The faces a block shares with its neighbours (its ends, top and bottom: not its front or back) and its edges light
// white near the pointer, so the joints opening round a lifted block shine from within.
float joint = 1.0 - smoothstep(0.35, 0.75, abs(vLN.z));
totalEmissiveRadiance += vec3(0.92, 0.96, 1.0) * heat * (joint * 1.3 + seam * 0.45);
vec3 fromCore = vec3(vKeep.x, vKeep.y - ${F} - 0.8, vKeep.z);
totalEmissiveRadiance += blue * clamp(dot(normalize(vKN), -normalize(fromCore)), 0.0, 1.0) * lift;
totalEmissiveRadiance += vec3(0.85, 0.9, 1.0) * (vKeep.x * 0.12 + 0.35) * 0.05 * min(vKeep.y - ${F} + 0.5, 1.0);
totalEmissiveRadiance += vec3(0.8, 0.9, 1.0) * (1.0 - smoothstep(${F} - 0.1, ${F} + 0.9, vKeep.y)) * 0.07;`,
            );
    };
    mat.customProgramCacheKey = () => "hero-keep";
    return uniforms;
}

/**
 * Spindrift: long soft wisps of snow skimming the ground in streams, fast, faster and brighter in the gusts. One
 * instanced quad each, moved and stretched along the wind entirely in the vertex shader, so a frame costs one uniform.
 */
export function spindrift(mats: Mats, n = 320) {
    const plane = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plane.index;
    geo.setAttribute("position", plane.attributes.position!);
    geo.setAttribute("uv", plane.attributes.uv!);
    const seed = new Float32Array(n * 4);
    const size = new Float32Array(n * 3);
    // Streams: wisps in a band share a line across the wind and a speed, so they read as one current of blown snow.
    const BANDS = 10;
    for (let i = 0; i < n; i++) {
        const b = i % BANDS;
        seed.set([hash(i, 61), (hash(b, 62) - 0.4) * 20 + (hash(i, 63) - 0.5) * 0.9, hash(i, 64) ** 2 * 0.4, 1.6 + hash(b, 65) * 1.6], i * 4);
        size.set([2.5 + hash(i, 66) * 3.5, 0.12 + hash(i, 67) * 0.25, hash(i, 68)], i * 3);
    }
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    geo.setAttribute("aSize", new THREE.InstancedBufferAttribute(size, 3));
    geo.instanceCount = n;
    const uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, tNoise: { value: mats.stone.bumpMap }, tGround: GROUND };
    const mat = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: `
uniform float uTime;
uniform float uOpacity;
uniform sampler2D tGround;
attribute vec4 aSeed; // place along the wind 0..1, across it, height above the ground, speed
attribute vec3 aSize; // length, width, phase
varying vec2 vUv;
varying float vA;
varying float vPh;
${GUST}
void main() {
    const float SPAN = 32.0;
    vec2 D = vec2(${WIND.x}, ${WIND.y});
    vec2 P = vec2(-D.y, D.x);
    float s = mod(aSeed.x * SPAN + drift(uTime) * aSeed.w, SPAN) - SPAN * 0.5;
    vec2 xz = D * s + P * (aSeed.y + sin(s * 0.35 + aSize.z * 6.0) * 0.35);
    // The ground under it, from the moor's baked heights.
    float ground = ${GROUND_LOW.toFixed(2)} + texture2D(tGround, xz / ${GROUND_SPAN.toFixed(1)} + 0.5).r * ${GROUND_RANGE.toFixed(1)};
    float g = gustAt(uTime - s * 0.12);
    vec3 dir = vec3(D.x, 0.0, D.y);
    vec3 p = vec3(xz.x, ground + 0.04 + aSeed.z + 0.05 * sin(uTime * 1.3 + aSize.z * 9.0), xz.y);
    p += dir * position.x * aSize.x * (0.6 + 0.5 * g);
    // In a strong gust a third of the wisps are torn up off the ground and spread, as snow lifts off a ridge, the
    // tail end higher than the head.
    float torn = smoothstep(1.15, 1.75, g) * step(0.66, aSize.z);
    p.y += torn * (0.25 + (position.x + 0.5) * 0.7) * (0.6 + aSize.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec2 sd = (modelViewMatrix * vec4(dir, 0.0)).xy;
    sd = length(sd) > 1e-4 ? normalize(sd) : vec2(1.0, 0.0);
    mv.xy += vec2(-sd.y, sd.x) * position.y * aSize.y * (1.0 + torn * 1.5);
    gl_Position = projectionMatrix * mv;
    vUv = uv;
    vPh = aSize.z;
    float ends = smoothstep(0.0, 4.0, SPAN * 0.5 - abs(s));
    float fz = 0.04 * mv.z;
    float fog = exp(-fz * fz);
    float pulse = 0.5 + 0.5 * sin(uTime * (0.6 + aSeed.w * 0.3) + aSize.z * 6.28);
    // Only over the level: on a slope the flat wisps would float off it.
    ends *= 1.0 - smoothstep(${(FLOOR + 0.2).toFixed(2)}, ${(FLOOR + 1).toFixed(2)}, ground);
    vA = uOpacity * ends * fog * clamp(0.3 + g * 0.4 + pulse * 0.3, 0.0, 1.0);
}`,
        fragmentShader: `
uniform sampler2D tNoise;
uniform float uTime;
varying vec2 vUv;
varying float vA;
varying float vPh;
void main() {
    // As igloo's smoke and blown snow: three scrolling octaves of noise multiplied, then sharpened, so the quad
    // shows as torn soft streams rather than a sprite with an edge.
    float across = vUv.y * 2.0 - 1.0;
    float body = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.7, vUv.x) * smoothstep(1.0, 0.3, abs(across));
    vec2 uv = vec2(vUv.x * 0.5 + vPh, vUv.y * 0.12 + vPh * 3.0); // longer along the wind than across it
    float t = uTime * 0.15;
    float v = texture2D(tNoise, uv * 3.0 + vec2(-t, t * 0.7)).r;
    v *= texture2D(tNoise, uv * 4.0 + vec2(-t * 1.3, -t * 0.4)).r;
    v *= texture2D(tNoise, uv * 6.0 + vec2(-t * 1.9, t * 0.2)).r;
    float a = min(1.0, pow(v * 5.0, 2.0)); // our noise is darker than igloo's, hence 5 and a softer power
    gl_FragColor = vec4(0.72, 0.77, 0.87, a * body * vA * 0.6); // a veil over the snow, hardly paler than it
}`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return {
        mesh,
        /** t: seconds since the keep was first shown; it comes up as the ground does. */
        tick: (time: number, t: number) => {
            uniforms.uTime.value = time;
            uniforms.uOpacity.value = clamp01((t - 5.5) / 3);
        },
    };
}

/**
 * Moonlight breaking through the cloud: slanting shafts between the keep and the mountains, drifting slowly, on one
 * sheet of light. They fall the way the light over the snow does, from the upper left.
 */
export function moonShafts(mats: Mats) {
    const uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, tNoise: { value: mats.stone.bumpMap } };
    const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(34, 13).translate(0, FLOOR + 5.5, -9),
        new THREE.ShaderMaterial({
            uniforms,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexShader: `
varying vec2 vUv;
varying vec2 vP;
void main() {
    vUv = uv;
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
            fragmentShader: `
uniform sampler2D tNoise;
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying vec2 vP;
void main() {
    // Along a shaft x grows as y falls; everything across it is noise read on that one line.
    float across = vP.x + vP.y * 0.62;
    float broad = texture2D(tNoise, vec2(across * 0.021 + uTime * 0.0016, 0.37)).r;
    float fine = texture2D(tNoise, vec2(across * 0.075 - uTime * 0.0024, 0.71)).r;
    float shaft = smoothstep(0.22, 0.7, broad * 0.7 + fine * 0.4);
    float ends = smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.75, vUv.y) * smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
    gl_FragColor = vec4(0.5, 0.62, 0.9, shaft * ends * uOpacity);
}`,
        }),
    );
    mesh.renderOrder = 2;
    return {
        mesh,
        tick: (time: number, opacity: number) => {
            uniforms.uTime.value = time;
            uniforms.uOpacity.value = opacity;
            mesh.visible = opacity > 0;
        },
    };
}

/**
 * Smoke from hearths, [x, y, z, size] each: soft puffs rising and leaning off downwind, in one draw call. tick(now, up,
 * spin): `up` 0..1 is how far the fires have got going; `spin` is the group's turn about its axis, undone here so the
 * smoke follows the world's wind.
 */
export function smokeFrom(mats: Mats, hearths: number[][], puffs = 18) {
    const n = hearths.length * puffs;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 4));
    const smoke = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ map: mats.soft, size: 0.9 * hearths[0]![3]!, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false }),
    );
    smoke.frustumCulled = false;
    return {
        points: smoke,
        tick: (now: number, up: number, spin = 0) => {
            const life = 1 - (1 - up) ** 3;
            smoke.visible = life > 0.001;
            if (!smoke.visible) return;
            const wx = WIND.x * Math.cos(spin) + WIND.y * Math.sin(spin);
            const wz = -WIND.x * Math.sin(spin) + WIND.y * Math.cos(spin);
            hearths.forEach(([x, y, z, size], h) => {
                for (let j = 0; j < puffs; j++) {
                    const i = h * puffs + j;
                    const age = (now * 0.12 + j / puffs + h * 0.37) % 1;
                    const lean = age ** 1.5 * 2.2;
                    pos[i * 3] = x! + size! * (wx * lean + Math.sin(now * 0.7 + i * 2.1) * 0.08 * age);
                    pos[i * 3 + 1] = y! + size! * age * 2.4;
                    pos[i * 3 + 2] = z! + size! * (wz * lean + Math.cos(now * 0.6 + i * 1.7) * 0.08 * age);
                    col.set([0.62, 0.65, 0.7, Math.sin(Math.PI * age) * 0.32 * life], i * 4);
                }
            });
            geo.attributes.position!.needsUpdate = true;
            geo.attributes.color!.needsUpdate = true;
        },
    };
}
