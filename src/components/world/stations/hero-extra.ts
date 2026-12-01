import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FLOOR, EMBER, hash, fbm, Mats, glowSprite, clamp01 } from "../kit";

/*
 * What keeps the hero alive once the keep has formed: the moor round it (boulders, drifts, the mountains behind),
 * the wind (spindrift skimming the ground, the banners bending with it), smoke from the keep and the
 * torches at its gate.
 */

/** The way the wind blows over the moor, in the ground's plane (x, z): from the back left toward the front right. */
export const WIND = new THREE.Vector2(0.92, 0.39);
const YAW = -Math.atan2(WIND.y, WIND.x);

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
    return mix(uSkyLow, uSkyHigh, g * g);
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
export const SKY_LOW = new THREE.Color(0xafb6c7);
export const SKY_HIGH = new THREE.Color(0xd1d6e3);

/*
 * The moor's height round the keep, baked into a small texture by moor() (bakeGround) for what skims over it in a
 * shader (the spindrift): a square GROUND_SPAN wide centred on the keep, 0..1 standing for GROUND_LOW to
 * GROUND_LOW + GROUND_RANGE. Until it is baked it reads as level ground.
 */
const GROUND_SPAN = 56;
const GROUND_LOW = FLOOR - 4;
const GROUND_RANGE = 12;
const level = new THREE.DataTexture(new Uint8Array([85, 85, 85, 255]), 1, 1);
level.needsUpdate = true;
export const GROUND: THREE.IUniform<THREE.Texture> = { value: level };

export function bakeGround(height: (x: number, z: number) => number, size = 128) {
    const data = new Uint8Array(size * size * 4);
    for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) {
            const h = height(((i + 0.5) / size - 0.5) * GROUND_SPAN, ((j + 0.5) / size - 0.5) * GROUND_SPAN);
            data.fill(Math.round(255 * clamp01((h - GROUND_LOW) / GROUND_RANGE)), (j * size + i) * 4, (j * size + i) * 4 + 4);
        }
    const tex = new THREE.DataTexture(data, size, size);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    GROUND.value = tex;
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
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xd5dbe3, roughness: 1 }));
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

/** How far the intro wave has reached an instance (the ground's ragged radius): 0 before it, 1 once it has passed. */
const GROW = `
vec3 at = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
float grow = clamp((uReveal - reachOf(cellOf(at.xz), tWind) - 1.0) / 2.0, 0.0, 1.0);`;

type Shared = { wind: THREE.IUniform; reveal: THREE.IUniform; windMap: THREE.Texture };

/** A rough boulder: an icosahedron pushed about by noise and flattened underneath. */
function boulder() {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const k = 1 + (fbm(x * 1.5 + 3, y * 1.5 + z * 1.1, 3, 21) - 0.5) * 0.8;
        p.setXYZ(i, x * k, (y < 0 ? y * 0.4 : y) * k, z * k);
    }
    geo.computeVertexNormals();
    return geo;
}

/**
 * The dressing of the moor round the keep, in world space: a few big boulders half sunk in the snow, far apart, and a
 * range of mountains behind fading into the mist. Each boulder grows in with the square of ground under it, so the
 * reveal still reads; the mountains dissolve in at its end.
 */
export function moorDressing(phone: boolean, mats: Mats, shared: Shared, height: (x: number, z: number) => number) {
    const group = new THREE.Group();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();

    // Boulders: few, of mixed sizes, well apart, sunk to half their height and mostly under snow.
    const nRocks = phone ? 14 : 22;
    const rockMat = mats.dark.clone();
    rockMat.onBeforeCompile = (shader) => {
        shader.uniforms.uReveal = shared.reveal;
        shader.uniforms.tWind = { value: shared.windMap };
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `#include <common>\nuniform float uReveal;\nuniform sampler2D tWind;\nvarying float vUp;${CELL}`)
            .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvUp = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal).y;")
            .replace("#include <begin_vertex>", `#include <begin_vertex>${GROW}\ntransformed *= grow;`);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying float vUp;")
            // Snow over all but the steep sides.
            .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb * 1.25, vec3(0.86, 0.89, 0.93), smoothstep(0.15, 0.6, vUp) * 0.9);");
    };
    rockMat.customProgramCacheKey = () => "hero-rocks";
    const rocks = new THREE.InstancedMesh(boulder(), rockMat, nRocks);
    rocks.receiveShadow = true;
    for (let i = 0; i < nRocks; i++) {
        // Spread round the keep by the golden angle, so no two fall together.
        const a = i * 2.39996 + hash(i, 41) * 0.6;
        const r = 4 + Math.sqrt((i + 0.5) / nRocks) * 16 + hash(i, 42) * 1.5;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const k = 0.25 + hash(i, 43) ** 2 * 0.95;
        e.set((hash(i, 44) - 0.5) * 0.5, hash(i, 45) * 6.3, (hash(i, 46) - 0.5) * 0.5);
        m.compose(v.set(x, height(x, z) - k * 0.45, z), q.setFromEuler(e), s.set(k * (0.9 + hash(i, 47) * 0.6), k * (0.6 + hash(i, 48) * 0.5), k * (0.9 + hash(i, 49) * 0.5)));
        rocks.setMatrixAt(i, m);
        rocks.setColorAt(i, c.setScalar(0.75 + hash(i, 50) * 0.35));
    }
    rocks.computeBoundingSphere();

    // The mountains behind the keep: sharp crests, snow on the gentle slopes, dark rock on the steep, the mist thick
    // at their feet and thinner at the tops, so they stand as pale shapes rather than vanishing in the fog.
    const MW = 150;
    const MD = 30;
    const mgeo = new THREE.PlaneGeometry(MW, MD, phone ? 90 : 160, phone ? 12 : 20);
    mgeo.rotateX(-Math.PI / 2);
    const mp = mgeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mp.count; i++) {
        const x = mp.getX(i);
        const z = mp.getZ(i);
        const d = z / MD + 0.5; // 0 at the back, 1 at the front
        const crest = 1 - Math.abs(fbm(x * 0.045, 2.3, 4, 13) * 2 - 1);
        // A second, closer-set row of sharp peaks, so the range runs all along the horizon.
        const peaks = (1 - Math.abs(fbm(x * 0.1 + 7, 4.1, 3, 19) * 2 - 1)) ** 2.5;
        const body = Math.sin(Math.PI * Math.min(1, d * 1.25)) ** 0.8;
        const detail = fbm(x * 0.25, z * 0.25, 4, 17) - 0.5;
        mp.setY(i, FLOOR - 1.5 + (3 + crest * 13 + peaks * 9) * body + detail * 2.6 * body);
    }
    mgeo.computeVertexNormals();
    const mountMat = new THREE.MeshStandardMaterial({ color: 0xdde2e8, roughness: 1, flatShading: true });
    mountMat.onBeforeCompile = (shader) => {
        shader.uniforms.uReveal = shared.reveal;
        shader.uniforms.uWind = shared.wind;
        shader.uniforms.tWind = { value: shared.windMap };
        shader.uniforms.uSkyLow = { value: SKY_LOW };
        shader.uniforms.uSkyHigh = { value: SKY_HIGH };
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vMW;\nvarying float vMUp;\nvarying vec3 vClip;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvMUp = normal.y;")
            .replace("#include <project_vertex>", "#include <project_vertex>\nvClip = gl_Position.xyw;");
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>\nvarying vec3 vMW;\nvarying float vMUp;\nvarying vec3 vClip;\nuniform float uReveal;\nuniform float uWind;\nuniform sampler2D tWind;\nuniform vec3 uSkyLow;\nuniform vec3 uSkyHigh;`,
            )
            .replace("#include <fog_pars_fragment>", `#include <fog_pars_fragment>${SKY_FOG}`)
            .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (texture2D(tWind, vMW.xz * 0.03).r * 50.0 + 30.0 > uReveal) discard;")
            .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix(0.4, 1.0, smoothstep(0.6, 0.85, vMUp + (texture2D(tWind, vMW.xz * 0.08).r - 0.5) * 0.3));")
            .replace(
                "#include <fog_fragment>",
                `// Snow blown off the slopes: two scrolling noises multiplied, strongest low down, on the lit snow.
float sheen = texture2D(tWind, vMW.xz * 0.02 + vMW.xy * 0.02 - uWind * vec2(0.025, 0.03)).r;
sheen *= texture2D(tWind, vMW.xz * 0.03 + vMW.xy * 0.03 - uWind * vec2(0.018, 0.0225)).r;
sheen *= (1.0 - smoothstep(${FLOOR.toFixed(2)}, 8.0, vMW.y)) * diffuseColor.r * 2.0;
gl_FragColor.rgb += sheen;
// Misted toward the sky, more at the feet than the tops, never all the way, so they stand as pale shapes.
gl_FragColor.rgb = mix(gl_FragColor.rgb, skyAt(vClip), min(hazeAt(vFogDepth, vMW.y), mix(0.9, 0.6, smoothstep(-1.0, 10.0, vMW.y))));`,
            );
    };
    mountMat.customProgramCacheKey = () => "hero-mountains";
    const mountains = new THREE.Mesh(mgeo, mountMat);
    mountains.position.z = -23 - MD / 2;

    group.add(rocks, mountains, numerals(shared));
    return group;
}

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
            uniforms.uOpacity.value = 0.55 * clamp01(tt / 0.4) * Math.max(0.1, 1 - clamp01((tt - 3.8) / 1.8));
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
    keep.forEach((a, i) => wall(a, keep[(i + 1) % 4]!, 0, 10 * 0.36));
    const T = 2.1;
    const corners: [number, number][] = [
        [-T, -T],
        [T, -T],
        [T, T],
        [-T, T],
    ];
    corners.forEach(([x, z]) => {
        const g = new THREE.CylinderGeometry(0.6 * S, 0.6 * S, 7 * 0.36 * S, 14, 1, true);
        g.translate(x * S, FLOOR + 3.5 * 0.36 * S, z * S);
        parts.push(g);
    });
    corners.forEach((a, i) => {
        const b = corners[(i + 1) % 4]!;
        const dx = Math.sign(b[0] - a[0]) * 0.6;
        const dz = Math.sign(b[1] - a[1]) * 0.6;
        const a2: [number, number] = [a[0] + dx, a[1] + dz];
        const b2: [number, number] = [b[0] - dx, b[1] - dz];
        const top = 4 * 0.36;
        if (i !== 2) return wall(a2, b2, 0, top);
        // The front wall, round its gate: the sheet stops either side of it and closes over it.
        wall(a2, [0.5, a2[1]], 0, top);
        wall([-0.5, a2[1]], b2, 0, top);
        wall([0.5, a2[1]], [-0.5, a2[1]], 0.8, top);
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
    // A dim cool grey when quiet (the joints barely show), white and over-bright when hot.
    gl_FragColor = vec4(mix(vec3(0.42, 0.46, 0.52), vec3(1.45, 1.52, 1.62), k), 1.0);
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
function numerals(shared: Shared, n = 260) {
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
 * Flakes in the air, as igloo's: thousands of tiny chips turning on all three axes (so they glint), drifting with the
 * wind and falling, wrapped in a box round the keep, fading near its walls, near the box's sides, the ground, the
 * camera and the keep. All in the vertex shader; one draw call.
 */
export function flakes(n = 2200) {
    const plane = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plane.index;
    geo.setAttribute("position", plane.attributes.position!);
    geo.setAttribute("uv", plane.attributes.uv!);
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) seed.set([hash(i, 91), hash(i, 92), hash(i, 93), hash(i, 94)], i * 4);
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    geo.instanceCount = n;
    const uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: `
uniform float uTime;
uniform float uOpacity;
attribute vec4 aSeed;
varying float vA;
varying float vShade;
varying vec2 vUv;
mat3 turn(vec3 a) {
    vec3 s = sin(a);
    vec3 c = cos(a);
    mat3 x = mat3(1.0, 0.0, 0.0, 0.0, c.x, s.x, 0.0, -s.x, c.x);
    mat3 y = mat3(c.y, 0.0, -s.y, 0.0, 1.0, 0.0, s.y, 0.0, c.y);
    mat3 z = mat3(c.z, s.z, 0.0, -s.z, c.z, 0.0, 0.0, 0.0, 1.0);
    return x * y * z;
}
void main() {
    const vec3 BOX = vec3(25.0, 10.0, 25.0);
    vec3 p = aSeed.xyz * BOX + vec3(${(WIND.x * 0.6).toFixed(3)}, -0.35, ${(WIND.y * 0.6).toFixed(3)}) * uTime;
    p.x += sin(uTime * 0.7 + aSeed.w * 6.28) * 0.4;
    p.z += cos(uTime * 0.5 + aSeed.w * 9.0) * 0.3;
    p = mod(p, BOX);
    vec3 edge = min(p, BOX - p);
    p -= BOX * 0.5;
    p.y += ${FLOOR.toFixed(2)} + 5.0;
    p.z += 2.0;
    mat3 R = turn(vec3(uTime * (0.8 + aSeed.w), uTime * 1.1 + aSeed.x * 6.0, uTime * 0.6 + aSeed.z * 6.0));
    vec3 n = R * vec3(0.0, 0.0, 1.0);
    vec4 mv = modelViewMatrix * vec4(p + R * vec3(position.xy * 0.05, 0.0), 1.0);
    gl_Position = projectionMatrix * mv;
    vUv = uv;
    float depth = -mv.z;
    vShade = mix(1.0, 0.75, clamp(depth / 25.0, 0.0, 1.0)) * (0.65 + 0.35 * abs(n.y));
    float fz = 0.04 * depth;
    vA = uOpacity * smoothstep(0.0, 2.0, min(min(edge.x, edge.z), edge.y)) * smoothstep(0.0, 2.0, p.y - ${FLOOR.toFixed(2)})
        * smoothstep(0.6, 3.0, depth) * smoothstep(1.6, 2.6, length(p.xz)) * exp(-fz * fz);
}`,
        fragmentShader: `
varying float vA;
varying float vShade;
varying vec2 vUv;
void main() {
    if (vA < 0.004 || length(vUv - 0.5) > 0.5) discard;
    gl_FragColor = vec4(vec3(vShade), vA * 0.9);
}`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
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
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vKeep;\nvarying vec3 vKN;\nvarying vec3 vBox;\nvarying vec3 vLN;\nvarying float vTone;")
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
// Each block its own tone: some fresher and paler, some weathered dark.
vTone = 0.72 + 0.5 * fract(float(gl_InstanceID) * 0.7548777 + 0.31);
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
${TRI}
float falloffSmooth(float x, float s, float e, float m, float p) {
    float mm = m * sign(e - s);
    float q = mix(s - mm, e, p);
    return smoothstep(q + mm, q, x);
}`,
            )
            .replace(
                "#include <clipping_planes_fragment>",
                `#include <clipping_planes_fragment>
// Forming top-down: below the front the stone is not there yet; along it, the blocks' faces light over the triangles.
float tri = triLines(vec2(vKeep.x + vKeep.z, vKeep.y) * 4.0);
float form = 1.0 - falloffSmooth(vKeep.y, 0.75, ${F} - 0.35, 0.8, uIntro);
if (form > 0.9999) discard;
form += clamp(form * tri * 13.0, 0.0, 1.0);`,
            )
            .replace(
                "#include <color_fragment>",
                `// The instance colour's grey is the block's shade; how far its blue runs over its red is how far it is lifted.
// Its green over its red is the heat of the pointer near it.
float lift = 0.0;
float heat = 0.0;
#ifdef USE_COLOR
lift = clamp((vColor.b - vColor.r) * 4.0, 0.0, 1.0);
heat = clamp((vColor.g - vColor.r) * 4.0, 0.0, 1.0);
diffuseColor.rgb *= vColor.r;
#endif
// How near the block's edge this point is (1 on an edge): the seams, where frost gathers.
vec3 ab = abs(vBox) * 2.0;
float mid = ab.x + ab.y + ab.z - max(ab.x, max(ab.y, ab.z)) - min(ab.x, min(ab.y, ab.z));
float seam = smoothstep(0.72, 0.98, mid);
diffuseColor.rgb *= vTone * vec3(0.95, 0.98, 1.04);
// Shut-in light: darker into the joints, under each block's own lower half and down the keep's lower courses.
diffuseColor.rgb *= (1.0 - seam * 0.5) * mix(0.62, 1.0, smoothstep(-0.5, 0.15, vBox.y)) * mix(0.7, 1.0, smoothstep(${F}, ${F} + 1.2, vKeep.y));
// Frost: a thin rime in the joints, snow on the faces turned to the sky.
float speck = 0.6 + 0.4 * sin(vKeep.x * 41.0 + vKeep.y * 23.0 + vKeep.z * 37.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.86, 0.9), smoothstep(0.9, 1.0, mid) * 0.35 * speck + smoothstep(0.6, 0.9, vKN.y) * 0.6);`,
            )
            .replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
vec3 blue = vec3(0.5, 0.7, 1.0);
totalEmissiveRadiance += form * blue * 1.2;
totalEmissiveRadiance += blue * smoothstep(0.9, 1.0, mid) * (0.05 + 0.2 * (sin(vKeep.x * 2.0 - uTime + 3.2) * 0.5 + 0.5));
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
    gl_FragColor = vec4(0.95, 0.97, 1.0, a * body * vA);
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
 * Life on the keep: banners on poles atop the towers and the keep, flapping downwind; a thin smoke from the keep's
 * middle carried off by the wind; two small torches at the gate. They come up once the stone has set and go as it
 * parts, since they would hang in the air among the flying blocks.
 */
export function keepLife(mats: Mats) {
    const group = new THREE.Group();
    const S = 0.55;
    const T = 2.1 * S;
    const poles = [
        { x: -T, z: -T, y: FLOOR + 1.25, h: 0.85, f: 0.8 },
        { x: T, z: -T, y: FLOOR + 1.25, h: 0.85, f: 0.8 },
        { x: T, z: T, y: FLOOR + 1.25, h: 0.85, f: 0.8 },
        { x: -T, z: T, y: FLOOR + 1.25, h: 0.85, f: 0.8 },
        { x: 0, z: 0, y: FLOOR + 1.9, h: 1.25, f: 1.2 },
    ];
    const poleGeo = new THREE.CylinderGeometry(0.012, 0.018, 1, 5, 1);
    poleGeo.translate(0, 0.5, 0);
    const poleMesh = new THREE.InstancedMesh(poleGeo, mats.wood, poles.length);
    const flagGeo = new THREE.PlaneGeometry(0.42, 0.24, 10, 3);
    flagGeo.translate(0.21, 0, 0); // hoisted at its left edge
    const time = { value: 0 };
    const flagMat = new THREE.MeshStandardMaterial({ color: 0x3d2a2b, roughness: 0.95, side: THREE.DoubleSide, bumpMap: mats.cloth, bumpScale: 1 });
    flagMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = time;
        shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\nuniform float uTime;${GUST}`).replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
// The cloth ripples outward from the pole, harder and faster in the gusts, drooping in the lulls.
float k = transformed.x / 0.42;
float ph = instanceMatrix[3].x * 3.0 + instanceMatrix[3].z * 2.0;
float g = gustAt(uTime);
float w = drift(uTime) * 7.0;
transformed.z += sin(transformed.x * 15.0 - w + ph) * 0.045 * k * (0.5 + 0.5 * g);
transformed.y += sin(transformed.x * 8.0 - w * 0.6 + ph) * 0.012 * k - k * k * 0.06 * (1.9 - g);`,
        );
    };
    flagMat.customProgramCacheKey = () => "hero-flags";
    const flagMesh = new THREE.InstancedMesh(flagGeo, flagMat, poles.length);
    flagMesh.frustumCulled = poleMesh.frustumCulled = false;

    // Smoke: a few soft puffs rising from the keep's hearth and leaning off downwind.
    const PUFFS = 18;
    const smokePos = new Float32Array(PUFFS * 3);
    const smokeCol = new Float32Array(PUFFS * 4);
    const smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
    smokeGeo.setAttribute("color", new THREE.BufferAttribute(smokeCol, 4));
    const smoke = new THREE.Points(
        smokeGeo,
        new THREE.PointsMaterial({ map: mats.soft, size: 0.9, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false }),
    );
    smoke.frustumCulled = false;

    // Torches either side of the gate.
    const torches = [-0.42, 0.42].map((x) => {
        const g = glowSprite(mats, EMBER, 0.6, 0);
        g.position.set(x, FLOOR + 0.55, T + 0.15);
        return g;
    });

    group.add(poleMesh, flagMesh, smoke, ...torches);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const still = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    return {
        group,
        /** spin: the keep's turn about its axis, undone here so the banners and the smoke follow the world's wind. */
        tick: (now: number, t: number, spin: number) => {
            time.value = now;
            const up = clamp01((t - 4.8) / 0.9);
            const life = 1 - (1 - up) ** 3;
            group.visible = life > 0.001;
            if (!group.visible) return;
            q.setFromEuler(e.set(0, YAW - spin, 0));
            poles.forEach((p, i) => {
                m.compose(v.set(p.x, p.y, p.z), still, s.set(1, p.h * life, 1));
                poleMesh.setMatrixAt(i, m);
                m.compose(v.set(p.x, p.y + p.h * life - 0.09 * p.f, p.z), q, s.setScalar(p.f * 0.6 * life));
                flagMesh.setMatrixAt(i, m);
            });
            poleMesh.instanceMatrix.needsUpdate = flagMesh.instanceMatrix.needsUpdate = true;
            // The wind's way in the keep's own turned space.
            const wx = WIND.x * Math.cos(spin) + WIND.y * Math.sin(spin);
            const wz = -WIND.x * Math.sin(spin) + WIND.y * Math.cos(spin);
            for (let i = 0; i < PUFFS; i++) {
                const age = (now * 0.12 + i / PUFFS) % 1;
                const lean = age ** 1.5 * 2.2;
                smokePos[i * 3] = wx * lean + Math.sin(now * 0.7 + i * 2.1) * 0.08 * age;
                smokePos[i * 3 + 1] = FLOOR + 2.0 + age * 2.4;
                smokePos[i * 3 + 2] = wz * lean + Math.cos(now * 0.6 + i * 1.7) * 0.08 * age;
                smokeCol.set([0.62, 0.65, 0.7, Math.sin(Math.PI * age) * 0.32 * life], i * 4);
            }
            smokeGeo.attributes.position!.needsUpdate = true;
            smokeGeo.attributes.color!.needsUpdate = true;
            torches.forEach((g, i) => {
                const flicker = 0.6 + 0.22 * Math.sin(now * 13 + i * 3) * Math.sin(now * 7.3 + i) + 0.1 * Math.sin(now * 23 + i * 5);
                (g.material as THREE.SpriteMaterial).opacity = flicker * life;
            });
        },
    };
}
