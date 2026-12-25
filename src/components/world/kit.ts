import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/*
 * What every station of the world is made with (World.tsx and stations/): the path's measures, noise, the textures
 * made from it, the hewn blocks that rise or grow into place (assemble) and the walls, towers and stones laid from them.
 *
 * Built is what a station hands the world. Besides its group and its blocks it may take:
 *   tick(time, t)   every frame: the clock, and seconds since the station was first reached;
 *   scrub(s)        how far the reader has scrolled through the station itself, 0 at its start to 1 just before the
 *                   change to the next: the station's own choreography, driven by the scroll (igloo's scenes move as
 *                   you scroll through them, they are not just held still between two changes);
 *   nodes           the keep's blocks marked with numerals under the pointer;
 *   dispose()       let go of anything held outside the scene (listeners), when the world is torn down;
 *   point(ray)      the pointer's ray in the station's own space, or null;
 *   picked()        which of its pieces the pointer is over, when each opens something of its own (-1: none).
 */

export const GAP = 12; // between stations along the path
/** The share of a station's stretch of the path that is its own (scrub 0..1); the rest is the change to the next. */
export const CHOREO = 0.6;
export const NEAR = 8; // how far in front of its station the camera stands when the block is centred
export const FLOOR = -1.6; // the ground under the stations
export const MIST = 0x687281; // the air at night
export const VOID = 40; // how far above the moor the stations after the keep float, in the mist where no ground shows
export const EMBER = 0xffa04a;

/* ------------------------------------------------------------------ noise */

export const hash = (x: number, y: number, s = 0) => {
    const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return h - Math.floor(h);
};
export const smooth = (t: number) => t * t * (3 - 2 * t);
/** Value noise, 0..1; `wrap` makes it tile every `wrap` cells. */
export function noise2(x: number, y: number, s = 0, wrap = 0) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smooth(x - ix);
    const fy = smooth(y - iy);
    const w = (v: number) => (wrap ? ((v % wrap) + wrap) % wrap : v);
    const a = hash(w(ix), w(iy), s);
    const b = hash(w(ix + 1), w(iy), s);
    const c = hash(w(ix), w(iy + 1), s);
    const d = hash(w(ix + 1), w(iy + 1), s);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function fbm(x: number, y: number, octaves = 5, s = 0, wrap = 0) {
    let v = 0;
    let amp = 0.5;
    let f = 1;
    for (let o = 0; o < octaves; o++) {
        v += amp * noise2(x * f, y * f, s + o, wrap ? wrap * f : 0);
        amp *= 0.5;
        f *= 2;
    }
    return v;
}

/** A tiling grey noise texture: the grain of stone, ground or cloth, used as a bump and roughness map. */
export function noiseTexture(size: number, cells: number, octaves: number, seed: number) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const v = fbm((x / size) * cells, (y / size) * cells, octaves, seed, cells);
            // Pits: the low values pulled down harder, as weathered stone is.
            const k = Math.round(255 * Math.min(1, Math.max(0, (v - 0.2) * 1.6)) ** 1.4);
            const i = (y * size + x) * 4;
            img.data[i] = img.data[i + 1] = img.data[i + 2] = k;
            img.data[i + 3] = 255;
        }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
}

/** A soft white disc fading to nothing: a bank of fog or the glow of a flame. */
export function softTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
}

/* ------------------------------------------------------------------ blocks that rise into place */

export type Mats = { stone: THREE.MeshStandardMaterial; dark: THREE.MeshStandardMaterial; wood: THREE.MeshStandardMaterial; soft: THREE.Texture; cloth: THREE.Texture };
export type Piece = { x: number; y: number; z: number; w: number; h: number; d: number; ry?: number; rz?: number; shade?: number };

export type Assembly = {
    mesh: THREE.InstancedMesh;
    /** t: seconds since the station was first reached; burst: 0 together, 1 flown apart. Says whether anything moved. */
    update: (t: number, burst?: number) => boolean;
    /** Where piece i is now, in the station's own space. */
    at: (i: number, out: THREE.Vector3) => THREE.Vector3;
    /** The pointer over the pieces (a point in the station's own space), or null: the pieces round it lift and glow. */
    hoverAt: (point: THREE.Vector3 | null) => void;
};

export const BOX = new RoundedBoxGeometry(1, 1, 1, 2, 0.14);

/**
 * Many hewn blocks as one instanced mesh, each a little off true and of its own shade. They come into place the
 * first time the station is reached: risen from below, lowest first, as a mason lays courses, or (grow) swelling
 * where they stand out of a bright outline, as igloo's blocks materialise. `burst` throws them outward from the
 * middle, turning, the way igloo's blocks part as the page moves on.
 */
export function assemble(pieces: Piece[], mat: THREE.Material, seed: number, grow = false, block: THREE.BufferGeometry = BOX): Assembly {
    const mesh = new THREE.InstancedMesh(block, mat, pieces.length);
    mesh.castShadow = mesh.receiveShadow = true;
    const color = new THREE.Color();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const minY = Math.min(...pieces.map((b) => b.y));
    const maxY = Math.max(...pieces.map((b) => b.y));
    const cx = pieces.reduce((a, b) => a + b.x, 0) / pieces.length;
    const cy = pieces.reduce((a, b) => a + b.y, 0) / pieces.length;
    const cz = pieces.reduce((a, b) => a + b.z, 0) / pieces.length;
    const rise = (b: Piece) => (b.y - minY) / Math.max(0.01, maxY - minY);
    const delay = pieces.map((b, i) => (grow ? 2.6 + rise(b) * 1.0 + hash(i, seed) * 0.7 : rise(b) * 1.6 + hash(i, seed) * 0.5));
    const jitter = pieces.map((_, i) => [(hash(i, seed, 1) - 0.5) * 0.06, (hash(i, seed, 2) - 0.5) * 0.06, (hash(i, seed, 3) - 0.5) * 0.06]);
    const fly = pieces.map((b, i) =>
        new THREE.Vector3(b.x - cx, (b.y - cy) * 0.7 + 0.25, b.z - cz).normalize().multiplyScalar(0.9 + hash(i, seed, 5) * 1.6),
    );
    const tumble = pieces.map((_, i) => [(hash(i, seed, 6) - 0.5) * 2.2, (hash(i, seed, 7) - 0.5) * 2.2, (hash(i, seed, 8) - 0.5) * 2.2]);
    const now = pieces.map(() => new THREE.Vector3());
    const shade = pieces.map((b, i) => (b.shade ?? 1) * (0.8 + hash(i, seed, 4) * 0.3));
    pieces.forEach((_, i) => mesh.setColorAt(i, color.setScalar(shade[i]!)));
    // Lifted by the pointer: each piece eases toward its own target, so a cluster rises and settles softly.
    const lift = new Float32Array(pieces.length);
    const liftTo = new Float32Array(pieces.length);
    // The wireframe round the lifted pieces and the hairlines between them (igloo's hover).
    const MAXW = 40;
    const wirePos = new Float32Array((MAXW * 24 + MAXW * 2) * 3);
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute("position", new THREE.BufferAttribute(wirePos, 3));
    const wire = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
    wire.frustumCulled = false;
    wire.visible = false;
    mesh.add(wire);
    const cornersU: THREE.Vector3[] = [];
    for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) cornersU.push(new THREE.Vector3(x, y, z));
    const EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
    const cv = new THREE.Vector3();
    let hovering = false;
    const place = (t: number, burst: number) => {
        let moving = false;
        let lit = 0;
        let wv = 0;
        const centres: THREE.Vector3[] = [];
        const out = burst * burst * (3 - 2 * burst);
        pieces.forEach((b, i) => {
            const k = Math.min(1, Math.max(0, (t - delay[i]!) / (grow ? 0.7 : 0.9)));
            const ease = 1 - (1 - k) ** 3;
            if (k < 1) moving = true;
            const [jx, jy, jz] = jitter[i]!;
            const [tx, ty, tz] = tumble[i]!;
            const f = fly[i]!;
            lift[i]! += (liftTo[i]! - lift[i]!) * 0.14;
            const hv = lift[i]! < 0.002 ? 0 : lift[i]!;
            if (hv) lit++;
            const wob = hv * 0.18;
            if (grow) e.set(jx + tx * (out + wob), (b.ry ?? 0) + jy + ty * (out + wob), (b.rz ?? 0) + jz + tz * (out + wob));
            else e.set(jx + (1 - ease) * 0.6 + tx * (out + wob), (b.ry ?? 0) + jy + ty * (out + wob), (b.rz ?? 0) + jz + (1 - ease) * 0.4 + tz * (out + wob));
            q.setFromEuler(e);
            now[i]!.set(
                b.x + f.x * (out + hv * 0.45) + Math.sin(i * 1.7) * hv * 0.08,
                b.y - (grow ? 0 : (1 - ease) * 1.2) + f.y * out + hv * 0.5,
                b.z + f.z * (out + hv * 0.45),
            );
            const sz = grow ? Math.max(0.001, ease) : 0.2 + ease * 0.8;
            sc.set(b.w * sz, b.h * sz, b.d * sz);
            m.compose(now[i]!, q, sc);
            mesh.setMatrixAt(i, m);
            mesh.setColorAt(i, color.setScalar(shade[i]! * (1 + hv * 1.8)));
            // The lifted piece's edges, and a hairline to the last one lifted.
            if (hv > 0.25 && centres.length < MAXW) {
                for (let k = 0; k < 24; k++) {
                    cv.copy(cornersU[EDGES[k]!]!).applyMatrix4(m);
                    wirePos.set([cv.x, cv.y, cv.z], wv);
                    wv += 3;
                }
                centres.push(now[i]!.clone());
            }
        });
        // Hairlines joining the lifted pieces, one after another.
        for (let k = 1; k < centres.length; k += 1) {
            const a = centres[k - 1]!;
            const c = centres[k]!;
            if (a.distanceTo(c) > 1.6) continue;
            wirePos.set([a.x, a.y, a.z, c.x, c.y, c.z], wv);
            wv += 6;
        }
        wireGeo.setDrawRange(0, wv / 3);
        wireGeo.attributes.position!.needsUpdate = true;
        wire.visible = wv > 0;
        hovering = lit > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        return moving;
    };
    place(0, 0);
    let done = false;
    let lastBurst = 0;
    return {
        mesh,
        update: (t, burst = 0) => {
            const wanted = liftTo.some((v) => v > 0);
            if (done && burst === lastBurst && !hovering && !wanted) return false;
            const moving = place(t, burst);
            lastBurst = burst;
            done = !moving;
            mesh.userData.done = done;
            mesh.computeBoundingSphere();
            return moving || burst > 0;
        },
        at: (i, out) => out.copy(now[i]!),
        hoverAt: (point) => {
            for (let i = 0; i < pieces.length; i++) {
                const b = pieces[i]!;
                const d = point ? Math.hypot(b.x - point.x, b.y - point.y, b.z - point.z) : 9;
                liftTo[i] = d < 0.95 ? 1 - d / 0.95 : 0;
            }
        },
    };
}

/** Blocks laid in courses along a straight wall from a to b, each course offset by half a block. */
export function wallOf(a: [number, number], b: [number, number], y0: number, rows: number, bw = 0.68, bh = 0.36, depth = 0.42): Piece[] {
    const out: Piece[] = [];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const n = Math.max(1, Math.round(len / bw));
    const w = len / n;
    for (let r = 0; r < rows; r++) {
        // Every other course starts and ends on a half block, so the wall's ends are closed.
        const half = r % 2 === 1;
        for (let i = 0; i < n + (half ? 1 : 0); i++) {
            const end = half && (i === 0 || i === n);
            const f = !half ? (i + 0.5) / n : i === 0 ? 0.25 / n : i === n ? 1 - 0.25 / n : i / n;
            out.push({ x: a[0] + (b[0] - a[0]) * f, y: y0 + bh / 2 + r * bh, z: a[1] + (b[1] - a[1]) * f, w: w * (end ? 0.46 : 0.96), h: bh * 0.94, d: depth, ry: -ang });
        }
    }
    return out;
}

/** Merlons along the top of a wall: every other block, a course higher. */
export function crenelsOf(a: [number, number], b: [number, number], y: number, bh = 0.36, depth = 0.42, bw = 0.68): Piece[] {
    return wallOf(a, b, y, 1, bw, bh, depth).filter((_, i) => i % 2 === 0);
}

/** Blocks laid in rings: a round tower of radius r. */
export function towerOf(cx: number, cz: number, r: number, y0: number, rows: number, bh = 0.36, bw = 0.62, depth = 0.4): Piece[] {
    const out: Piece[] = [];
    const n = Math.max(7, Math.round((Math.PI * 2 * r) / bw));
    for (let row = 0; row <= rows; row++) {
        const top = row === rows;
        for (let i = 0; i < n; i++) {
            if (top && i % 2) continue;
            const a = ((i + (row % 2) * 0.5) / n) * Math.PI * 2;
            out.push({
                x: cx + Math.cos(a) * r,
                y: y0 + bh / 2 + row * bh,
                z: cz + Math.sin(a) * r,
                w: ((Math.PI * 2 * r) / n) * 0.95,
                h: bh * 0.94,
                d: depth,
                ry: -a + Math.PI / 2,
            });
        }
    }
    return out;
}

/* ------------------------------------------------------------------ the stations */

export type Built = {
    group: THREE.Group;
    parts: Assembly[];
    /** time: the clock; t: seconds since the station was first reached. */
    tick?: (time: number, t: number) => void;
    /** Points on the piece marked with numerals under the pointer, in the station's own space. */
    nodes?: (out: THREE.Vector3[]) => void;
    /** The pointer's ray in the station's own space, or null. */
    point?: (ray: THREE.Ray | null) => void;
    /** How far through the station's own stretch of the path the reader is, 0 to 1 (its choreography). */
    scrub?: (s: number) => void;
    /** Where the piece has drifted to inside its station (station space), added to the callouts' anchors. */
    anchorOffset?: THREE.Vector3;
    /** Whether the pointer is over the piece by the station's own test (when it hovers through point, not parts). */
    hovered?: () => boolean;
    picked?: () => number;
    /** Lets go of anything the station holds outside the scene, such as listeners on the page. */
    dispose?: () => void;
};

export function glowSprite(mats: Mats, color: number, size: number, opacity: number) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: mats.soft, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(size);
    return s;
}

/**
 * Mist lit by the flames in it: one drifting, uneven puff of light round each place, in one draw call. It stands in for
 * light scattered through real fog, which an integrated graphics chip cannot march through. tick(now, opacity).
 */
export function litMist(mats: Mats, at: number[][], size: number) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(at.flat(), 3));
    const mat = new THREE.PointsMaterial({ color: EMBER, size, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const uniforms = { uTime: { value: 0 }, tNoise: { value: mats.stone.bumpMap } };
    mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying float vSeed;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSeed = float(gl_VertexID) * 0.37;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform sampler2D tNoise;\nvarying float vSeed;")
            .replace(
                "#include <map_particle_fragment>",
                `vec2 puff = gl_PointCoord * 2.0 - 1.0;
float near = max(0.0, 1.0 - length(puff * vec2(1.0, 1.25)));
vec2 drift = gl_PointCoord * vec2(0.22, 0.34) + vSeed;
float wisps = texture2D(tNoise, drift + uTime * vec2(-0.012, 0.004)).r + texture2D(tNoise, drift * 1.9 + uTime * vec2(-0.02, 0.011)).r;
diffuseColor.a *= near * near * (0.25 + 1.5 * wisps * wisps);`,
            );
    };
    mat.customProgramCacheKey = () => "lit-mist";
    return {
        points: new THREE.Points(geo, mat),
        tick: (now: number, opacity: number) => {
            uniforms.uTime.value = now;
            mat.opacity = opacity;
        },
    };
}

/**
 * Light coming through something thin, as cloth or paper: what falls on its far side shows on this one, in a colour
 * deepened by the stuff itself. For a double-sided MeshStandardMaterial's onBeforeCompile; `much` is how thin it is.
 */
export function letThrough(shader: { fragmentShader: string }, much: number) {
    shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
vec3 through = vec3(0.0);
#if NUM_DIR_LIGHTS > 0
for (int i = 0; i < NUM_DIR_LIGHTS; i++) through += directionalLights[i].color * max(0.0, dot(-normal, directionalLights[i].direction));
#endif
#if NUM_POINT_LIGHTS > 0
for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
    vec3 toLamp = pointLights[i].position + vViewPosition;
    float far = length(toLamp);
    through += pointLights[i].color * getDistanceAttenuation(far, pointLights[i].distance, pointLights[i].decay) * max(0.0, dot(-normal, toLamp / far));
}
#endif
reflectedLight.directDiffuse += through * RECIPROCAL_PI * diffuseColor.rgb * sqrt(diffuseColor.rgb) * ${much.toFixed(2)};`,
    );
}

/** Random triangles of hairline drawn round the keep while it is being drawn, as igloo's survey lines. */
export function plexus(n: number, seed: number) {
    const pts: number[] = [];
    for (let i = 0; i < n; i++) {
        const cx = (hash(i, seed) - 0.5) * 20;
        const cy = FLOOR + 0.5 + hash(i, seed, 1) * 7;
        const cz = -8 + hash(i, seed, 2) * 11;
        const r = 0.8 + hash(i, seed, 3) * 1.8;
        const v = [0, 1, 2].map((k) => {
            const a = hash(i, seed, 4 + k) * Math.PI * 2;
            const b = (hash(i, seed, 7 + k) - 0.5) * Math.PI;
            return [cx + Math.cos(a) * Math.cos(b) * r, cy + Math.sin(b) * r, cz + Math.sin(a) * Math.cos(b) * r];
        });
        for (let k = 0; k < 3; k++) pts.push(...v[k]!, ...v[(k + 1) % 3]!);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
}

/** Every edge of every block, at its place: the keep's outline, drawn in before the stone. */
export function outlineOf(pieces: Piece[]) {
    const c = [-0.5, 0.5];
    const corners: THREE.Vector3[] = [];
    for (const x of c) for (const y of c) for (const z of c) corners.push(new THREE.Vector3(x, y, z));
    const edges = [
        [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const pts = new Float32Array(pieces.length * 24 * 3);
    const m = new THREE.Matrix4();
    const v = new THREE.Vector3();
    let o = 0;
    pieces.forEach((b) => {
        m.compose(new THREE.Vector3(b.x, b.y, b.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, b.ry ?? 0, b.rz ?? 0)), new THREE.Vector3(b.w, b.h, b.d));
        edges.forEach(([a, z]) => {
            v.copy(corners[a]!).applyMatrix4(m);
            pts.set([v.x, v.y, v.z], o);
            v.copy(corners[z]!).applyMatrix4(m);
            pts.set([v.x, v.y, v.z], o + 3);
            o += 6;
        });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Which of a station's `n` pieces is in front at `s` of its stretch (0..n-1): it rests at each, then moves on to the next. */
export const dwell = (s: number, n: number) => {
    const c = clamp01(s) * (n - 1);
    return Math.floor(c) + smooth(smooth(c % 1));
};

/** A standing stone, irregular, with a sigil cut into its face glowing faintly; rubble at its foot. */
export function standingStone(mats: Mats, seed: number, h = 2.6, w = 0.95, sigil = true) {
    const geo = new RoundedBoxGeometry(w, h, 0.42, 4, 0.14);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const n = fbm(x * 1.6 + seed, y * 1.6, 3, seed) - 0.5;
        const taper = 1 - (y / h + 0.5) * 0.25;
        p.setXYZ(i, x * taper + n * 0.18, y + n * 0.1, z * (1 + n * 0.4));
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mats.stone);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.y = FLOOR + h / 2 - 0.1;
    mesh.rotation.z = (hash(seed, 3) - 0.5) * 0.08;
    const holder = new THREE.Group();
    holder.add(mesh);
    if (sigil) {
        let s = seed * 9301 + 49297;
        const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
        const pts: number[] = [];
        const stem = (r() - 0.5) * w * 0.2;
        pts.push(stem, -h * 0.28, 0, stem, h * 0.28, 0);
        for (let i = 0; i < 3; i++) {
            const y = (r() - 0.5) * h * 0.45;
            const dir = r() < 0.5 ? -1 : 1;
            pts.push(stem, y, 0, stem + dir * w * (0.15 + r() * 0.15), y + (r() - 0.3) * h * 0.18, 0);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
        const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(EMBER).multiplyScalar(1.6), transparent: true, opacity: 0.85 }));
        lines.position.set(0, FLOOR + h / 2 - 0.1, 0.23);
        holder.add(lines);
    }
    return holder;
}

/** The keep's blocks, placed, without building anything: for the motes at the end. */
export function keepShape(): Piece[] {
    const S = 0.55;
    const pieces: Piece[] = [];
    const K = 0.9;
    const keep: [number, number][] = [
        [-K, -K],
        [K, -K],
        [K, K],
        [-K, K],
    ];
    keep.forEach((a, i) => pieces.push(...wallOf(a, keep[(i + 1) % 4]!, 0, 10), ...crenelsOf(a, keep[(i + 1) % 4]!, 10 * 0.36)));
    const T = 2.1;
    const corners: [number, number][] = [
        [-T, -T],
        [T, -T],
        [T, T],
        [-T, T],
    ];
    corners.forEach(([x, z]) => pieces.push(...towerOf(x, z, 0.6, 0, 7)));
    corners.forEach((a, i) => {
        const b = corners[(i + 1) % 4]!;
        const dx = Math.sign(b[0] - a[0]) * 0.6;
        const dz = Math.sign(b[1] - a[1]) * 0.6;
        pieces.push(...wallOf([a[0] + dx, a[1] + dz], [b[0] - dx, b[1] - dz], 0, 4), ...crenelsOf([a[0] + dx, a[1] + dz], [b[0] - dx, b[1] - dz], 4 * 0.36));
    });
    return pieces.map((b) => ({ ...b, x: b.x * S, y: FLOOR + b.y * S, z: b.z * S, w: b.w * S, h: b.h * S, d: b.d * S }));
}
