import * as THREE from "three";
import { FLOOR, hash, smooth, Mats, Piece, Assembly, assemble, wallOf, crenelsOf, towerOf, Built, outlineOf, clamp01 } from "../kit";
import { smokeFrom, numerals, spindrift, flakes, keepStone, survey, keepCore, snowDrifts, bakedLight, GROUND, KEEP, revealed, SKY_FOG, SKY_LOW, SKY_HIGH, WIND } from "./hero-extra";
import { keepDress, settlement } from "./hero-dress";

// Squared stone with sharp arrises: a rounded block reads as a toy brick. The joints are the shader's (keepStone).
const SQUARED = new THREE.BoxGeometry(1, 1, 1);

/**
 * The keep's blocks, moved here rather than by the kit, as igloo's are:
 *   - hover: the blocks near the pointer's ray are pushed out along their own face (out of the wall), each with a
 *     little phase of its own and a two-stage ease, so they rise, overshoot softly and settle; their heat (wider than
 *     the lift) lights the joints round them. When nobody points, some of the upper blocks breathe out and back.
 * The kit places the blocks once; this composes each block's matrix from that place every frame something moves.
 *
 * Lift and heat are carried to the shader in the instance colour: its blue and its green raised over its red
 * (keepStone reads them back).
 */
function lifting(a: Assembly, pieces: Piece[]) {
    const n = pieces.length;
    const mesh = a.mesh;
    a.update(1e3, 0); // the blocks in place, whole
    mesh.frustumCulled = false; // they leave the bounds the kit measured when they part
    const col = mesh.instanceColor!.array as Float32Array;
    const shade = Float32Array.from({ length: n }, (_, i) => col[i * 3]!);
    const m = new THREE.Matrix4();
    const pos = pieces.map(() => new THREE.Vector3());
    const rot = pieces.map(() => new THREE.Quaternion());
    const size = pieces.map(() => new THREE.Vector3());
    pieces.forEach((_, i) => {
        mesh.getMatrixAt(i, m);
        m.decompose(pos[i]!, rot[i]!, size[i]!);
    });
    const now = pos.map((p) => p.clone());
    const top = Math.max(...pieces.map((b) => b.y)) - FLOOR;
    const sm = (e0: number, e1: number, x: number) => smooth(clamp01((x - e0) / (e1 - e0)));
    const height = pieces.map((b) => (b.y - FLOOR) / top);
    const idle = height.map((h) => sm(0.45, 0.7, h)); // only the upper blocks breathe
    const reach = height.map((h) => sm(0.03, 0.2, h)); // every course but the bottom one lifts under the pointer
    // Out of the wall: the block's own depth axis, turned to face away from the keep's middle.
    const out = pieces.map((b) => {
        const v = new THREE.Vector3(Math.sin(b.ry ?? 0), 0, Math.cos(b.ry ?? 0));
        return v.dot(new THREE.Vector3(b.x, 0, b.z)) < 0 ? v.negate() : v;
    });
    const axis = pieces.map((_, i) => new THREE.Vector3(hash(i, 77) - 0.5, hash(i, 78) - 0.5, hash(i, 79) - 0.5).normalize());
    const bounce = new Float32Array(n);
    const lift = new Float32Array(n);
    const heat = new Float32Array(n);
    const moved = new Uint8Array(n);
    // What never changes for a block, worked out once: thousands of them are gone through every frame.
    const swing = Float32Array.from({ length: n }, (_, i) => 0.03 * (0.5 + 1.5 * hash(i, 73)));
    const beat = Float32Array.from({ length: n }, (_, i) => hash(i, 71) * 12.342);
    const wave = Float32Array.from({ length: n }, (_, i) => 0.3 * hash(i, 72));
    const turn = Float32Array.from({ length: n }, (_, i) => hash(i, 82) * 30);
    const ray = new THREE.Ray();
    const at = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const hot = new THREE.Vector3();
    let hotAmount = 0;
    let pointing = false;
    let last = -1;
    let active = true;
    const wrapped: Assembly = {
        mesh,
        update: () => false, // placed whole at once: the forming is the shader's, top-down, not the kit's swelling
        at: (i, o) => o.copy(now[i]!),
        hoverAt: () => {},
    };
    return {
        assembly: wrapped,
        /** Where the pointer's heat is centred on the keep and how strong it is (for the light inside). */
        hot,
        heat: () => hotAmount,
        /** The blocks the pointer has lifted most, for the numerals. */
        hottest: (k: number) =>
            Array.from(heat.keys())
                .filter((i) => heat[i]! > 0.01)
                .sort((x, y) => heat[y]! - heat[x]!)
                .slice(0, k),
        point: (r: THREE.Ray | null) => {
            pointing = !!r;
            if (r) ray.copy(r);
        },
        /** Blocks next to any of these points (its windows) stay put, so none comes out over the glass. */
        hold: (points: THREE.Vector3[]) => {
            pos.forEach((p, i) => {
                if (points.some((w) => w.distanceToSquared(p) < 0.17 * 0.17)) idle[i] = reach[i] = 0;
            });
        },
        /** idling: how much the breathing is allowed (0 during the intro). */
        tick: (time: number, idling: number) => {
            const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, time - last));
            last = time;
            const k1 = 1 - Math.exp(-dt * 3.1);
            const k2 = 1 - Math.exp(-dt * 3.7);
            const k3 = 1 - Math.exp(-dt * 5);
            let any = false;
            let sum = 0;
            const breath = (Math.cos(-time) * 0.5 + 0.5) * idling;
            hot.set(0, 0, 0);
            hotAmount = 0;
            for (let i = 0; i < n; i++) {
                const b = pieces[i]!;
                const breathe = idle[i]! > 0 ? (Math.sin(-time * 2 + b.x * 3) * 0.5 + 0.5) * breath * swing[i]! * idle[i]! : 0;
                let hover = 0;
                let warm = 0;
                if (pointing) {
                    const d2 = ray.distanceSqToPoint(at.set(b.x, b.y, b.z));
                    if (d2 < 1) {
                        const d = Math.sqrt(d2);
                        hover = (1 - sm(0.25, 0.75, d)) * (0.5 + Math.sin(time + beat[i]!) * wave[i]!) * 0.3 * reach[i]!;
                        warm = 1 - sm(0.2, 1.0, d);
                    }
                }
                bounce[i]! += (Math.max(breathe, hover) - bounce[i]!) * k1;
                lift[i]! += (bounce[i]! - lift[i]!) * k2;
                heat[i]! += (warm - heat[i]!) * k3;
                if (lift[i]! > 1e-4 || heat[i]! > 1e-3) any = true;
                if (heat[i]! > 0.05) {
                    hot.addScaledVector(pos[i]!, heat[i]!);
                    sum += heat[i]!;
                    hotAmount = Math.max(hotAmount, heat[i]!);
                }
            }
            if (sum > 0) hot.divideScalar(sum);
            if (!any && !active) return;
            active = any;
            let first = n;
            let end = 0;
            for (let i = 0; i < n; i++) {
                const d = lift[i]!;
                // Only the blocks out of place, or just back in it, are composed again: most of the keep stands still.
                const off = d > 1e-4 || heat[i]! > 1e-3;
                if (!off && !moved[i]) continue;
                moved[i] = off ? 1 : 0;
                first = Math.min(first, i);
                end = i + 1;
                at.copy(pos[i]!).addScaledVector(out[i]!, d * 1.2);
                at.y += d * 0.25;
                now[i]!.copy(at);
                q.setFromAxisAngle(axis[i]!, Math.cos(d * 2 + turn[i]!) * d * 0.5).multiply(rot[i]!);
                mesh.setMatrixAt(i, m.compose(at, q, size[i]!));
                col[i * 3 + 1] = shade[i]! + heat[i]! * 0.25;
                col[i * 3 + 2] = shade[i]! + Math.min(1, d * 3) * 0.25;
            }
            if (end === 0) return;
            // Only the stretch of blocks that changed goes to the card.
            mesh.instanceMatrix.addUpdateRange(first * 16, (end - first) * 16);
            mesh.instanceColor!.addUpdateRange(first * 3, (end - first) * 3);
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor!.needsUpdate = true;
        },
    };
}

/**
 * How much of the sky the keep itself shuts out from each block: worked out once here, by rays over the blocks' own
 * heights, and kept as the light left (1 open, 0 shut in) at the corners of a block's front and back, which keepStone
 * blends across it. The corners between tower and wall, and the feet of the walls, so stay dark at no cost to a frame.
 */
function shutIn(pieces: Piece[], geo: THREE.BufferGeometry) {
    const CELL = 0.03;
    const N = 128;
    const cell = (v: number) => Math.min(N - 1, Math.max(0, Math.floor(v / CELL + N / 2)));
    // Each cell of the plan: how high it stands from the ground, and what hangs over it (a battlement, the gate's arch).
    const top = new Float32Array(N * N).fill(FLOOR);
    const lo = new Float32Array(N * N).fill(1e9);
    const hi = new Float32Array(N * N).fill(-1e9);
    for (const b of [...pieces].sort((p, q) => p.y - p.h / 2 - (q.y - q.h / 2))) {
        const c = Math.cos(b.ry ?? 0);
        const s = Math.sin(b.ry ?? 0);
        const nx = Math.ceil(b.w / 0.02);
        const nz = Math.ceil(b.d / 0.02);
        for (let i = 0; i <= nx; i++)
            for (let j = 0; j <= nz; j++) {
                const u = (i / nx - 0.5) * b.w;
                const v = (j / nz - 0.5) * b.d;
                const k = cell(b.z - u * s + v * c) * N + cell(b.x + u * c + v * s);
                if (b.y - b.h / 2 < top[k]! + 0.04) top[k] = Math.max(top[k]!, b.y + b.h / 2);
                else {
                    lo[k] = Math.min(lo[k]!, b.y - b.h / 2);
                    hi[k] = Math.max(hi[k]!, b.y + b.h / 2);
                }
            }
    }
    const rays: number[][] = []; // sideways, up, out, and how much each counts
    for (const el of [0.15, 0.55, 1])
        for (let a = -3; a <= 3; a++) {
            const o = Math.cos(el) * Math.cos(a * 0.42);
            rays.push([Math.cos(el) * Math.sin(a * 0.42), Math.sin(el), o, o]);
        }
    const all = rays.reduce((sum, r) => sum + r[3]!, 0);
    const steps = [0.03, 0.06, 0.1, 0.15, 0.22, 0.32, 0.45, 0.62, 0.85];
    const light = [new Float32Array(pieces.length * 4), new Float32Array(pieces.length * 4)];
    pieces.forEach((b, i) => {
        const c = Math.cos(b.ry ?? 0);
        const s = Math.sin(b.ry ?? 0);
        for (let k = 0; k < 8; k++) {
            const side = k < 4 ? 1 : -1;
            const u = (k & 1 ? 0.5 : -0.5) * b.w;
            const v = side * (b.d / 2 + 0.03);
            const x = b.x + u * c + v * s;
            const y = b.y + (k & 2 ? 0.5 : -0.5) * b.h;
            const z = b.z - u * s + v * c;
            let shut = 0;
            for (const [across, up, out, counts] of rays) {
                const dx = across! * c + out! * side * s;
                const dz = -across! * s + out! * side * c;
                for (const d of steps) {
                    const at = cell(z + dz * d) * N + cell(x + dx * d);
                    const h = y + up! * d;
                    if (h < top[at]! || (h > lo[at]! && h < hi[at]!)) {
                        shut += counts! * (1 - d); // what stands farther off shuts out less
                        break;
                    }
                }
            }
            light[k >> 2]![i * 4 + (k & 3)] = 1 - shut / all;
        }
    });
    geo.setAttribute("aFrontLight", new THREE.InstancedBufferAttribute(light[0]!, 4));
    geo.setAttribute("aBackLight", new THREE.InstancedBufferAttribute(light[1]!, 4));
    return geo;
}

/**
 * The keep: a square tower in the middle, four round towers at the corners, curtain walls between, all laid in
 * courses. It opens as igloo's igloo does: a net of survey lines spreading over the mist and the keep's outline drawn
 * in, the stone forming from the top down behind a lit edge with its seams glowing, the lines going as it sets; the
 * blocks under the pointer push out of the wall with the light inside showing through the opened joints, and the
 * upper ones breathe on their own, a few of the lifted ones marked with numerals. The keep stays whole as the page
 * moves on: the camera draws back from it instead (World.tsx).
 */
export function castle(mats: Mats, phone = false): Built {
    const group = new THREE.Group();
    const S = 0.55; // the whole castle's scale, set into its coordinates so the blocks stay true
    const P = (pieces: Piece[]) => pieces.map((b) => ({ ...b, x: b.x * S, y: FLOOR + b.y * S, z: b.z * S, w: b.w * S, h: b.h * S, d: b.d * S }));
    const T = 2.1;
    const corners: [number, number][] = [
        [-T, -T],
        [T, -T],
        [T, T],
        [-T, T],
    ];
    /** The castle's blocks, laid in courses `bh` high of blocks `bw` long; the same castle whatever their size. */
    const lay = (bh: number, bw: number) => {
        const pieces: Piece[] = [];
        const { depth } = KEEP;
        const [keepRows, towerRows, wallRows] = [KEEP.keep, KEEP.tower, KEEP.wall].map((n) => Math.round((n * KEEP.bh) / bh)) as [number, number, number];
        const K = 0.9;
        const keep: [number, number][] = [
            [-K, -K],
            [K, -K],
            [K, K],
            [-K, K],
        ];
        // The blocks open to the sky (the top course and the merlons) are marked by a shade over 2, which keepStone reads
        // as snow on their tops; the rest have a course over them, so their tops, seen through the joints, stay bare.
        const open = (ps: Piece[], above = -1e9) => ps.map((p) => (p.y > above ? { ...p, shade: 3 } : p));
        keep.forEach((a, i) => {
            const b = keep[(i + 1) % 4]!;
            pieces.push(...open(wallOf(a, b, 0, keepRows, bw, bh, depth), (keepRows - 1) * bh), ...open(crenelsOf(a, b, keepRows * bh, KEEP.mh, depth, KEEP.mw)));
        });
        // Each tower with a wider battlement standing out round its head: full courses 0.4 high, then big merlons.
        const head = KEEP.tower * KEEP.bh + 0.2;
        corners.forEach(([x, z]) =>
            pieces.push(
                ...towerOf(x, z, 0.6, 0, towerRows, bh, bw, depth),
                ...open(towerOf(x, z, 0.7, head - 0.4, Math.round(0.4 / bh), bh, bw, depth).filter((p) => p.y < head), head - bh),
                ...open(towerOf(x, z, 0.7, head, 0, KEEP.mh, KEEP.mw, depth)),
            ),
        );
        corners.forEach((a, i) => {
            const b = corners[(i + 1) % 4]!;
            // Stop short of the towers' walls.
            const dx = Math.sign(b[0] - a[0]) * 0.6;
            const dz = Math.sign(b[1] - a[1]) * 0.6;
            const a2: [number, number] = [a[0] + dx, a[1] + dz];
            const b2: [number, number] = [b[0] - dx, b[1] - dz];
            const front = i === 2; // the wall facing the camera, with its gate
            const wall = wallOf(a2, b2, 0, wallRows, bw, bh, depth).filter((p) => !(front && Math.abs(p.x) < 0.42 && p.y < 1.0));
            pieces.push(...open(wall, (wallRows - 1) * bh), ...open(crenelsOf(a2, b2, wallRows * bh, KEEP.mh, depth, KEEP.mw)));
        });
        return pieces;
    };
    const placed = P(lay(KEEP.bh, KEEP.bw));
    // Its own stone, so it alone can glow white while it forms and from within when it parts.
    const mat = mats.stone.clone();
    mat.emissive = new THREE.Color(0xdfe8ff);
    mat.emissiveIntensity = 0;
    const look = keepStone(mat);
    const lifted = lifting(assemble(placed, mat, 1, true, shutIn(placed, SQUARED.clone())), placed);
    const stone = lifted.assembly;
    // Drawn in bigger blocks than it is built of: the small ones' edges would fill in solid white.
    const lines = outlineOf(P(lay(KEEP.mh, KEEP.mw)));
    const net = survey();
    const inner = keepCore(S);
    // Snow blown up against the walls.
    const piled = snowDrifts();
    // The light inside, seen when the blocks part.
    const core = new THREE.PointLight(0xe6eeff, 0, 7, 2);
    core.position.set(0, FLOOR + 1.1, 0);
    // The wind and the life about the keep once it has formed.
    const drift = spindrift(mats, phone ? 120 : 320);
    const smoke = smokeFrom(mats, [[0, FLOOR + 3.1, -0.15, 1]]);
    const dress = keepDress(mats, phone, look.uIntro, corners.map(([x, z]) => [x * S, z * S]), lifted.hold);
    const air = flakes(phone ? 2000 : 7000);
    group.add(stone.mesh, inner.mesh, piled.mesh, lines, net.group, core, drift.mesh, smoke.points, dress.group, air.mesh);

    const total = lines.geometry.attributes.position!.count;
    /** Up to `n` of the given blocks (hottest first), each at least a block and a half from the others, so their numerals do not pile up. */
    const apart = (hot: number[], n: number) => {
        const out: number[] = [];
        for (const i of hot) {
            const b = placed[i]!;
            if (out.every((j) => Math.hypot(placed[j]!.x - b.x, placed[j]!.y - b.y, placed[j]!.z - b.z) > 0.55)) out.push(i);
            if (out.length === n) break;
        }
        return out;
    };
    return {
        group,
        parts: [], // its blocks answer the pointer's ray themselves (lifting): no need to look for the one it hits
        tick: (time, t) => {
            // After the intro lifts: the survey lines, then the keep drawn as a wireframe block by block (0-2.4s), held,
            // the stone forming top-down over it with a lit edge (2.4-4.6s), the lines gone by 5.7s.
            const tt = t - 0.9;
            lines.geometry.setDrawRange(0, Math.floor(total * clamp01(tt / 2.4)) & ~1);
            (lines.material as THREE.LineBasicMaterial).opacity = 0.95 * (1 - clamp01((tt - 3.4) / 1.4));
            lines.visible = tt < 4.9;
            net.tick(t);
            net.group.position.y = Math.sin(time * 0.11) * 0.25;
            // The wisps and the banners follow the world's wind, so the keep's own turn is undone for them.
            const spin = group.rotation.y;
            drift.mesh.rotation.y = -spin;
            drift.tick(time, t);
            air.tick(time, t);
            smoke.tick(time, clamp01((t - 4.8) / 0.9), spin);
            dress.tick(time, t, spin);
            piled.tick(t);
            // The stone forms top-down from 2.4s to 4.6s, over the drawn outline; its shadow comes with it.
            const form = clamp01((t - 2.4) / 2.2);
            look.uIntro.value = form < 1 ? 1 - (1 - form) ** 2 : 1;
            // The light inside forms with the stone (FORM's front, from over the spire down past the keep's foot), so it
            // is never seen ahead of the blocks.
            inner.uniforms.uFront.value = 3.1 + (FLOOR - 3.45) * look.uIntro.value;
            look.uTime.value = time;
            stone.mesh.castShadow = form >= 1;
            lifted.tick(time, clamp01((t - 6) / 2));
            // The light inside: up full as the stone forms (its seams glowing), down to a faint glow in the joints once
            // it has set, gathered round the pointer's heat, and up again as the keep parts.
            const forming = clamp01((t - 2.2) / 0.6) * (1 - clamp01((t - 4.6) / 1.6));
            inner.uniforms.uBase.value = forming * 0.85;
            inner.uniforms.uHeat.value = lifted.heat();
            inner.uniforms.uHot.value.copy(lifted.hot);
            core.intensity = lifted.heat() * 0.9;
        },
        // While it parts, the marked blocks; while the pointer is on it, the blocks it has lifted most, round the keep
        // in order so the hairline joining them does not cross itself.
        nodes: (out) => {
            const pick = apart(lifted.hottest(40), 6).sort((a, b) => Math.atan2(placed[a]!.z, placed[a]!.x) - Math.atan2(placed[b]!.z, placed[b]!.x));
            pick.forEach((i, k) => stone.at(i, (out[k] ??= new THREE.Vector3())));
        },
        hovered: () => lifted.heat() > 0.3,
        point: lifted.point,
    };
}

/**
 * Where the land and its pictures lie. All of it, from the keep to the far mountains, is one stretch made by
 * scripts/make-moor.py: furrowed by water down every slope, its colour, normals and unchanging light (hollows shut in,
 * hills shading hills) worked out there as igloo's is. Net and texels are packed round the keep, each axis by
 * x = c + s·sinh(k(t − t0)) for t 0..1 across the map, so the near snow gets fine ones and the mist the coarse. The
 * shader inverts this from the world position. The numbers are the script's own (it prints them).
 */
const WARP = { x: { c: 1, s: 5, k: 6.608917, t0: 0.502219 }, z: { c: 3, s: 5, k: 5.447335, t0: 0.624582 } };
const warpGLSL = (v: string, w: { c: number; s: number; k: number; t0: number }) => `(${w.t0.toFixed(6)} + asinh((${v} - ${w.c.toFixed(3)}) / ${w.s.toFixed(6)}) / ${w.k.toFixed(6)})`;
const LAND = { n: 257, low: -6, range: 26 }; // GRID, LOW and RANGE of the script

/** The land's net from its heights (moor-height.dat), every `skip`th point of it. */
function landNet(heights: Uint16Array, skip: number) {
    const n = (LAND.n - 1) / skip + 1;
    const at = (w: { c: number; s: number; k: number; t0: number }, i: number) => w.c + w.s * Math.sinh(w.k * (i / (n - 1) - w.t0));
    const pos = new Float32Array(n * n * 3);
    const index: number[] = [];
    for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
            const a = j * n + i;
            pos.set([at(WARP.x, i), LAND.low + (heights[(j * LAND.n + i) * skip]! / 65535) * LAND.range, at(WARP.z, j)], a * 3);
            // Nothing the camera over the keep never turns to: what lies behind it, or wide of even a very wide screen.
            const seen = Math.abs(pos[a * 3]! - 1) < 6 + 1.25 * (17 - pos[a * 3 + 2]!);
            if (i && j && seen) index.push(a - n - 1, a - 1, a, a - n - 1, a, a - n);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
}

/**
 * The moor: the keep on a low rise, level where it stands, falling away into worn hills that rise to mountains behind,
 * each ridge paler in the mist. Until its heights come, or if they never do, its picture lies on a flat sheet. `mats`
 * is for the hamlet.
 */
export function moor(phone: boolean, windMap: THREE.Texture, mats: Mats) {
    const wind = { value: 0 };
    const reveal = { value: 0 };
    const shared = { wind, reveal, windMap };
    const loader = new THREE.TextureLoader();
    const map = (url: string) => {
        const tex = loader.load(url);
        tex.anisotropy = 8; // the snow is seen at a low slant
        return tex;
    };
    const albedo = map("/hero/moor-colour.jpg");
    albedo.colorSpace = THREE.SRGBColorSpace;
    const normals = map("/hero/moor-normal.jpg");
    // The ground's height round the keep, for the spindrift (hero-extra GROUND); level ground until it arrives.
    loader.load("/hero/moor-low.png", (tex) => (GROUND.value = tex));

    const mat = new THREE.MeshLambertMaterial({ reflectivity: 0 }); // snow has no shine worth its cost: this fills most of the screen
    mat.onBeforeCompile = (shader) => {
        revealed(shader, shared, `\nuniform sampler2D tAlbedo;\nuniform sampler2D tNormal;\nuniform vec3 uSkyLow;\nuniform vec3 uSkyHigh;`);
        bakedLight(shader, "vGround");
        shader.uniforms.tAlbedo = { value: albedo };
        shader.uniforms.tNormal = { value: normals };
        shader.uniforms.uSkyLow = { value: SKY_LOW };
        shader.uniforms.uSkyHigh = { value: SKY_HIGH };
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <fog_pars_fragment>", `#include <fog_pars_fragment>${SKY_FOG}`)
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
vec2 terrUv = vec2(${warpGLSL("vGround.x", WARP.x)}, ${warpGLSL("vGround.z", WARP.z)});
vec3 snowAlbedo = texture2D(tAlbedo, terrUv).rgb;
diffuseColor.rgb *= snowAlbedo;`,
            )
            // The baked normals are in world space (so the decimated mesh's own facets never show in the light).
            .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(texture2D(tNormal, terrUv).xyz * 2.0 - 1.0, 0.0)).xyz);")
            .replace(
                "#include <fog_fragment>",
                `// igloo's wind: two noises scrolling downwind at slightly different scales and speeds, multiplied, whitening
// the ground most in the low places, where blown snow gathers.
vec2 wdir = vec2(${WIND.x}, ${WIND.y});
float w = texture2D(tWind, vGround.xz * 0.15 - wdir * uWind * 0.15).r;
w *= texture2D(tWind, vGround.xz * 0.17 + 0.31 - wdir * uWind * 0.19).r;
float lowGround = 1.0 - clamp((vGround.y - ${FLOOR.toFixed(2)}) * 0.6 + 0.75, 0.0, 1.0);
gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.5, 0.54, 0.64), clamp((w - 0.12) * 5.0, 0.0, 1.0) * lowGround * 0.4);
// Sparkle: a few grains in the snow (not the rock) catch the light, each in its own moment, only near enough to be
// seen as grains.
vec2 grain = floor(vGround.xz * 38.0);
float glint = step(0.993, cellHash(grain)) * pow(0.5 + 0.5 * sin(uWind * 2.3 + cellHash(grain + 3.1) * 40.0 + vClip.x * 3.0), 6.0);
gl_FragColor.rgb += glint * 0.55 * (1.0 - smoothstep(4.0, 13.0, vFogDepth)) * smoothstep(0.16, 0.26, snowAlbedo.g);
// The squares just reached light blue-white, each a moment, and settle as the front moves on.
vec3 blue = vec3(0.55, 0.72, 1.0);
float fresh = (1.0 - smoothstep(0.0, 2.5 + cellHash(gCell) * 2.0, behind)) * (1.0 - smoothstep(18.0, 34.0, length(vGround.xz)));
gl_FragColor.rgb = mix(gl_FragColor.rgb, blue * 1.35 + 0.15, fresh * 0.75);
gl_FragColor.rgb = mix(gl_FragColor.rgb, skyAt(vClip), min(hazeAt(vFogDepth, vGround.y), mix(0.93, 0.6, smoothstep(-2.0, 11.0, vGround.y))));`,
            );
    };
    mat.customProgramCacheKey = () => "hero-moor";
    // The map's square, flat, just under the keep's foot.
    const land = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>(new THREE.PlaneGeometry(96, 96).rotateX(-Math.PI / 2).translate(0, FLOOR - 0.08, -22), mat);
    land.userData.wind = wind;
    land.userData.reveal = reveal;
    land.receiveShadow = true;
    land.renderOrder = 1; // after the keep and the trees, so what they hide of it is never shaded
    land.frustumCulled = false; // it is all round the camera

    // Not .bin: download managers (IDM) take files so named away from the page and answer 204 with nothing in it.
    fetch("/hero/moor-height.dat")
        .then((r) => (r.status === 200 ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
        .then(
            (b) => {
                land.geometry.dispose();
                land.geometry = landNet(new Uint16Array(b), phone ? 2 : 1);
            },
            () => {},
        );
    land.add(numerals(shared)); // of the opening
    // The wood, the cottages and the lanterns.
    const folk = settlement(mats, phone, shared);
    land.userData.tick = folk.tick;
    land.add(folk.group);
    return land;
}
