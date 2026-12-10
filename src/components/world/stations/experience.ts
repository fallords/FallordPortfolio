import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FLOOR, Mats, Built, Piece, Assembly, assemble, glowSprite, hash, clamp01, smooth, towerOf, noiseTexture } from "../kit";
import { ribbon, smokeMaterial, ashField, emblemMaterials, plusMaterial, numeralTexture, clothTexture } from "./experience-extra";

/*
 * The experience station, presented as igloo.inc presents its items: a war-standard carousel floating in the void, a
 * crown of forged iron turning round a stone column, one banner hung from it per role (newest first). Scrolling turns the
 * crown so each role in turn swings round to the front, drops from its roll, catches a gust and writes its emblem on
 * in light; the rest pass by to the sides and behind, the front of the tilted crown low and the back high, so they
 * drift up and away as they leave, as igloo's items drift up through the frame. Smoke ribbons wind round it and ash
 * drifts through, lifted by the scroll. Everything the scroll drives is a pure function of it, so it all runs back.
 *
 * Hover (igloo's rules): the column's upper blocks lift outward; the banner under the pointer billows toward the
 * camera, its seams glow, "+" markers turn into place on its emblem with hairlines from the pointer, and its number
 * appears in roman numerals.
 */

// Deep, desaturated heraldic tones that still read against the pale mist: oxblood, forest, slate blue, ochre.
const CLOTH = [0x4a1d1c, 0x1f3a2b, 0x283550, 0x7a5a26];
const H = 2.0; // the longest column of cloth
const NOTCH = 0.34; // how deep the swallow tail is cut
const SX = 10;
const SY = 26;
const CW = 0.7; // cloth width
const HW = CW / 2;
const EA = 0.7; // how far down the cloth the emblem's centre sits
const BEAM_Y = FLOOR + 3.15; // the crown's hoop
// Where the ironwork puts things, as modelled in public/experience/crown.glb. A banner's pivot is where its hanger's
// eye rests on the loop forged at its spoke's end; the cloth's top edge hangs below that, just above the feet of the
// rings on the rod (0.3 below the pivot), so they pass through it.
const RP = 1.352; // the loops, out from the axis
const YP = 0.006; // and above the hoop's centre line
const HANG = -0.322;
const MODEL = "/experience/crown.glb";
const TILT = 0.12; // the crown leans toward the camera
const MARKS = 10; // "+" markers per emblem
const TOP = FLOOR + 0.3 + 9 * 0.34; // top of the column

/* ------------------------------------------------------------------ emblems, in metres about their centre, y up */

type Seg = number[];
const seg = (out: Seg, ...p: number[]) => out.push(...p);
const poly = (out: Seg, p: number[]) => {
    for (let k = 0; k + 3 < p.length; k += 2) out.push(p[k]!, p[k + 1]!, p[k + 2]!, p[k + 3]!);
};
const arc = (out: Seg, cx: number, cy: number, r: number, a0: number, a1: number, n: number) => {
    for (let k = 0; k < n; k++) {
        const u = a0 + ((a1 - a0) * k) / n;
        const v = a0 + ((a1 - a0) * (k + 1)) / n;
        out.push(cx + Math.cos(u) * r, cy + Math.sin(u) * r, cx + Math.cos(v) * r, cy + Math.sin(v) * r);
    }
};
const spokes = (out: Seg, cx: number, cy: number, r0: number, r1: number, n: number, turn = 0) => {
    for (let k = 0; k < n; k++) {
        const a = turn + (k / n) * Math.PI * 2;
        out.push(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    }
};

/** One sign per kind of work, abstract: the evaluator's scale and eye, the developer's gear in brackets, the education
 * office's tower over an open book, the transport ministry's wheel on a road. Returned split into short strokes (so
 * the line follows the cloth as it bends) with, per point, how far along the drawing order it comes. */
function emblem(kind: number) {
    const s: Seg = [];
    seg(s, -0.26, EA - 0.17, 0.26, EA - 0.17); // the band every banner of a house carries
    if (kind === 0) {
        seg(s, 0, -0.2, 0, 0.12, -0.2, 0.12, 0.2, 0.12, -0.09, -0.2, 0.09, -0.2);
        for (const x of [-0.2, 0.2]) {
            seg(s, x, 0.12, x - 0.06, -0.02, x, 0.12, x + 0.06, -0.02);
            arc(s, x, -0.02, 0.06, Math.PI, Math.PI * 2, 6);
        }
        arc(s, 0, 0.13, 0.11, Math.PI * 0.3, Math.PI * 0.7, 4);
        arc(s, 0, 0.27, 0.11, Math.PI * 1.3, Math.PI * 1.7, 4);
        arc(s, 0, 0.2, 0.018, 0, Math.PI * 2, 6);
    } else if (kind === 1) {
        arc(s, 0, 0, 0.11, 0, Math.PI * 2, 16);
        spokes(s, 0, 0, 0.11, 0.155, 8, Math.PI / 8);
        arc(s, 0, 0, 0.04, 0, Math.PI * 2, 8);
        poly(s, [-0.2, 0.1, -0.27, 0, -0.2, -0.1]);
        poly(s, [0.2, 0.1, 0.27, 0, 0.2, -0.1]);
    } else if (kind === 2) {
        poly(s, [-0.08, -0.12, -0.08, 0.14, -0.08, 0.19, -0.045, 0.19, -0.045, 0.15, -0.0175, 0.15, -0.0175, 0.19, 0.0175, 0.19, 0.0175, 0.15, 0.045, 0.15, 0.045, 0.19, 0.08, 0.19, 0.08, 0.14, 0.08, -0.12, -0.08, -0.12]);
        poly(s, [-0.03, -0.12, -0.03, -0.06]);
        arc(s, 0, -0.06, 0.03, Math.PI, 0, 4);
        poly(s, [0.03, -0.06, 0.03, -0.12]);
        seg(s, 0, 0.04, 0, 0.09);
        poly(s, [-0.22, -0.17, 0, -0.14, 0.22, -0.17, 0.22, -0.24, 0, -0.21, -0.22, -0.24, -0.22, -0.17]);
        seg(s, 0, -0.14, 0, -0.21);
    } else {
        arc(s, 0, 0.07, 0.13, Math.PI * 0.5, Math.PI * 2.5, 18);
        spokes(s, 0, 0.07, 0.03, 0.13, 8);
        arc(s, 0, 0.07, 0.03, 0, Math.PI * 2, 8);
        seg(s, -0.24, -0.25, -0.04, -0.075, 0.24, -0.25, 0.04, -0.075);
        seg(s, 0, -0.245, 0, -0.205, 0, -0.17, 0, -0.14, 0, -0.115, 0, -0.095);
    }
    const xy: number[] = [];
    const len: number[] = [];
    let total = 0;
    for (let k = 0; k < s.length; k += 4) {
        const [x0, y0, x1, y1] = [s[k]!, s[k + 1]!, s[k + 2]!, s[k + 3]!];
        const L = Math.hypot(x1 - x0, y1 - y0);
        const m = Math.max(1, Math.ceil(L / 0.04));
        for (let j = 0; j < m; j++) {
            xy.push(x0 + ((x1 - x0) * j) / m, y0 + ((y1 - y0) * j) / m, x0 + ((x1 - x0) * (j + 1)) / m, y0 + ((y1 - y0) * (j + 1)) / m);
            len.push(total + (L * j) / m, total + (L * (j + 1)) / m);
        }
        total += L;
    }
    return { xy, w: len.map((l) => l / total) };
}

/* ------------------------------------------------------------------ the column */

function columnPieces(): Piece[] {
    const out = towerOf(0, 0, 0.34, FLOOR + 0.3, 8, 0.34);
    for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        out.push({ x: Math.cos(a) * 0.5, y: FLOOR + 0.15, z: Math.sin(a) * 0.5, w: 0.42, h: 0.3, d: 0.4, ry: -a + Math.PI / 2, shade: 0.85 });
    }
    // Broken blocks drifting under it in the void.
    for (let k = 0; k < 5; k++) {
        const sz = 0.32 - k * 0.05;
        out.push({ x: (hash(k, 3) - 0.5) * 0.7, y: FLOOR - 0.35 - k * 0.32, z: (hash(k, 4) - 0.5) * 0.6, w: sz, h: sz * 0.8, d: sz, ry: hash(k, 5) * 3, rz: (hash(k, 6) - 0.5) * 0.8, shade: 0.8 });
    }
    return out;
}

/* ------------------------------------------------------------------ the station */

/*
 * The ironwork is modelled in Blender: the crown (a hoop of beaded band iron riveted round, on a hub band), one spoke
 * with its scrolls and the loop at its end, and the hanging: eye, swivel, bail, finialled oak rod and the rings the
 * cloth hangs on. Fetched once for every banner station; the spoke and the hanging are cloned per role.
 */
let ironwork: Promise<THREE.Group> | null = null;
const loadSet = () => (ironwork ??= new GLTFLoader().loadAsync(MODEL).then((g) => g.scene));

export function banners(mats: Mats, count: number): Built {
    const n = Math.max(1, count);
    const group = new THREE.Group();

    // The column: the kit's hewn blocks (pointer lift and wireframe come with them). The pointer anywhere on it lifts
    // the upper courses, pushed out from the axis, as only igloo's upper blocks lift.
    const col = assemble(columnPieces(), mats.stone, 41);
    group.add(col.mesh);
    const lifted = new THREE.Vector3();
    const column: Assembly = { ...col, hoverAt: (p) => col.hoverAt(p ? lifted.set(p.x, Math.max(p.y, TOP - 0.75), p.z) : null) };

    // The crown: the iron hoop on its spokes, leaning toward the camera, turned by the scroll.
    const crownTilt = new THREE.Group();
    crownTilt.position.y = BEAM_Y;
    crownTilt.rotation.x = TILT;
    const crown = new THREE.Group();
    crownTilt.add(crown);
    group.add(crownTilt);

    // The cloth's grid in its rest shape: x across, a = distance down its column, cut to a swallow tail at the foot.
    // Its outline and hem drawn as seams that glow under the pointer, sharing the cloth's own positions so they cost
    // nothing to move.
    const lenAt = (x: number) => H - NOTCH * (1 - Math.abs(x) / HW);
    const cols = SX + 1;
    const verts = cols * (SY + 1);
    const seamIdx: number[] = [];
    for (let iy = 0; iy < SY; iy++) seamIdx.push(iy * cols, (iy + 1) * cols, iy * cols + SX, (iy + 1) * cols + SX);
    for (const iy of [0, 2, SY]) for (let ix = 0; ix < SX; ix++) seamIdx.push(iy * cols + ix, iy * cols + ix + 1);

    const flags = Array.from({ length: n }, (_, i) => {
        const x0 = new Float32Array(verts);
        const a0 = new Float32Array(verts);
        for (let iy = 0; iy <= SY; iy++)
            for (let ix = 0; ix <= SX; ix++) {
                const v = ix + iy * cols;
                x0[v] = ((ix / SX) * 2 - 1) * HW;
                a0[v] = (iy / SY) * lenAt(x0[v]!);
            }
        const geo = new THREE.PlaneGeometry(1, 1, SX, SY);
        // A loose fixed bound, so the pointer's ray can test the cloth however it moves.
        geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -1, 0), 1.6);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        const nor = geo.attributes.normal as THREE.BufferAttribute;

        // The emblem: strokes and glints on one buffer that rides on the cloth, the same drawing embroidered into the
        // cloth's texture (mapped down each column by its length, as the grid is) for the light to write over.
        const { xy, w } = emblem(i % 4);
        const stitched = xy.map((c, k) => (k % 2 ? (EA - c) / lenAt(xy[k - 1]!) : (c / HW + 1) / 2));
        // Woven wool: the fringe is cut out of the texture by alpha, so it hangs as threads with the cloth.
        const cloth = new THREE.Mesh(
            geo,
            new THREE.MeshStandardMaterial({ map: clothTexture(CLOTH[i % CLOTH.length]!, stitched), alphaTest: 0.5, roughness: 0.95, side: THREE.DoubleSide, bumpMap: mats.cloth, bumpScale: 1.2, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
        );
        cloth.castShadow = cloth.receiveShadow = true;
        cloth.frustumCulled = false;
        cloth.position.y = HANG;
        cloth.userData.flag = i;

        const seamGeo = new THREE.BufferGeometry();
        seamGeo.setAttribute("position", pos);
        seamGeo.setIndex(seamIdx);
        const seamMat = new THREE.LineBasicMaterial({ color: 0xffe9c4, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
        const seams = new THREE.LineSegments(seamGeo, seamMat);
        seams.frustumCulled = false;
        seams.position.y = HANG;

        const pts = xy.length / 2;
        const ex = new Float32Array(pts);
        const ea = new Float32Array(pts);
        for (let k = 0; k < pts; k++) {
            ex[k] = xy[k * 2]!;
            ea[k] = EA - xy[k * 2 + 1]!;
        }
        const embGeo = new THREE.BufferGeometry();
        embGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts * 3), 3));
        embGeo.setAttribute("aW", new THREE.BufferAttribute(Float32Array.from(w), 1));
        const emb = emblemMaterials();
        const strokes = new THREE.LineSegments(embGeo, emb.lines);
        const glints = new THREE.Points(embGeo, emb.points);
        for (const o of [strokes, glints]) {
            o.frustumCulled = false;
            o.position.y = HANG;
            o.renderOrder = 2;
        }
        const glow = glowSprite(mats, 0xffe2b0, 0.75, 0);

        // Hover dressing: "+" markers on a few emblem points, hairlines to them from the pointer and a callout from
        // the cloth's top corner to the banner's number.
        const nodes = Array.from({ length: MARKS }, (_, k) => Math.floor(pts * (0.12 + (0.86 * k) / MARKS)));
        const markGeo = new THREE.BufferGeometry();
        markGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MARKS * 3), 3));
        markGeo.setAttribute("aI", new THREE.BufferAttribute(Float32Array.from(nodes, (_, k) => k), 1));
        const markMat = plusMaterial();
        const marks = new THREE.Points(markGeo, markMat);
        const plexGeo = new THREE.BufferGeometry();
        plexGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array((MARKS * 2 + 1) * 6), 3));
        const plexMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
        const plex = new THREE.LineSegments(plexGeo, plexMat);
        for (const o of [marks, plex]) {
            o.frustumCulled = false;
            o.position.y = HANG;
            o.renderOrder = 3;
        }
        const numeral = new THREE.Sprite(new THREE.SpriteMaterial({ map: numeralTexture(i), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        numeral.scale.set(0.5, 0.25, 1);
        numeral.position.set(HW + 0.36, HANG + 0.12, 0.04);

        // The eye resting on the spoke's loop is the pivot: the banner swings out and turns about it.
        const pivot = new THREE.Group();
        pivot.add(cloth, seams, strokes, glints, glow, marks, plex, numeral);
        group.add(pivot);
        return {
            pivot, cloth, pos, nor, x0, a0, ex, ea, embGeo, emb, glow, seamMat, nodes, markGeo, markMat, plexGeo, plexMat, numeral,
            ph: hash(i, 5) * 6.28, phi: 0, drop: 0, gust: 0, act: 0, reveal: 0, hov: 0,
            hit: new THREE.Vector3(0, -EA, 0.02),
        };
    });
    type Flag = (typeof flags)[number];
    const clothes = flags.map((f) => f.cloth);

    // The ironwork, when it comes: the crown and a spoke per role turn with the crown; each banner's hanging rides on
    // its pivot. Without it the cloth hangs in the mist on its own, which still reads.
    loadSet()
        .then((scene) => {
            const part = (name: string) => {
                const o = scene.getObjectByName(name)!.clone();
                o.castShadow = o.receiveShadow = true;
                return o;
            };
            crown.add(part("Crown"));
            for (let k = 0; k < n; k++) {
                const spoke = part("Spoke");
                spoke.rotation.y = (k / n) * Math.PI * 2;
                crown.add(spoke);
            }
            for (const b of flags) b.pivot.add(part("Hanger"), part("Rod"));
        })
        .catch((e) => console.warn("experience: crown.glb did not load", e));

    // Where a point of the cloth (x across, a down its column) is now: the part already dropped hangs and waves, the
    // rest is wound on a roll under the rod. Written straight into `out` so nothing is allocated in the frame loop.
    let T = 0;
    const place = (b: Flag, x: number, a: number, out: Float32Array, o: number, zOff: number) => {
        const L = b.drop * H;
        const along = Math.min(a, L);
        const wind = 0.75 + 0.25 * Math.sin(T * 0.31 + b.ph);
        const w =
            Math.sin(T * 1.6 + along * 2.3 - x * 1.2 + b.ph) * 0.065 +
            Math.sin(T * 2.7 + along * 4.4 + x * 2.1 + b.ph * 1.7) * 0.028 +
            Math.sin(T * 4.9 + along * 8.1 - x * 4.0 + b.ph * 2.3) * 0.009;
        const free = along / H;
        // Pinned at the rod, freest at the foot and at the side edges.
        const amp = (free ** 1.3 + (x / HW) ** 2 * 0.25 * free) * wind * (1 + b.gust * 2.5);
        const belly = Math.sin(Math.PI * Math.min(1, free * 1.3));
        let y = -along;
        let z = w * amp + (b.gust * 0.18 + b.hov * 0.2 * (1 - (x / HW) ** 2 * 0.6)) * belly;
        let xx = x + Math.sin(T * 3.3 + along * 3 + b.ph) * 0.02 * free * free * (1 + b.gust);
        if (a > L) {
            // Wound up: the outer turns are the cloth nearest the drop, so the radius grows toward it.
            const r = 0.022 + (H - a) * 0.008;
            const th = (a - L) / r;
            y = -L - r * Math.sin(th);
            z += r * (1 - Math.cos(th));
            xx = x;
        }
        out[o] = xx;
        out[o + 1] = y;
        out[o + 2] = z + zOff;
    };

    // Smoke winding round the carousel, three bands at different heights and turns.
    const smokeTex = noiseTexture(128, 4, 3, 77);
    const smoke = new THREE.Group();
    group.add(smoke);
    const smokeMats = [0, 1, 2].map((k) => {
        const a0 = k * 2.1;
        const turns = 1.05 + k * 0.15;
        const radius = (u: number) => 1.7 + 0.25 * Math.sin(u * 5 + k * 2);
        const geo = ribbon(
            (u, out) => {
                const a = a0 + u * Math.PI * 2 * turns;
                out.set(Math.sin(a) * radius(u), FLOOR + 0.3 + k * 0.5 + u * 2.4 + Math.sin(u * 7 + k) * 0.2, Math.cos(a) * radius(u) - 0.2);
            },
            (u, out) => {
                const a = a0 + u * Math.PI * 2 * turns;
                out.set(Math.sin(a) * 0.45, 1, Math.cos(a) * 0.45).normalize();
            },
            0.3 + k * 0.08,
            120,
        );
        const m = smokeMaterial(smokeTex, Math.PI * 2 * 1.8 * turns);
        m.uniforms.uOpacity!.value = 0.75 - k * 0.12;
        const mesh = new THREE.Mesh(geo, m);
        mesh.frustumCulled = false;
        mesh.renderOrder = 4;
        smoke.add(mesh);
        return m;
    });

    const ash = ashField(380, { x: 2.4, y0: FLOOR - 1, y1: FLOOR + 4.2, z: 1.8, zc: 0.2 });
    group.add(ash.points);

    let focus = 0;
    let rot = 0;
    let hovered = -1;
    let last = 0;
    const raycaster = new THREE.Raycaster();
    const hits: THREE.Intersection[] = [];
    const tmp = new Float32Array(3);
    return {
        group,
        parts: [column],
        scrub: (s) => {
            // The focus moves along the roles; the crown turns to bring each to the front, where it drops.
            focus = s * (n - 1);
            rot = (-focus * Math.PI * 2) / n;
            crown.rotation.y = rot;
            smoke.rotation.y = rot * 0.35;
            for (const m of smokeMats) m.uniforms.uProgress!.value = s;
            ash.uniforms.uProgress!.value = s;
            flags.forEach((b, i) => {
                b.phi = Math.atan2(Math.sin((i * Math.PI * 2) / n + rot), Math.cos((i * Math.PI * 2) / n + rot));
                b.drop = smooth(clamp01((focus - i + 1) / 0.8));
                b.gust = 4 * b.drop * (1 - b.drop);
                b.act = Math.exp(-((i - focus) ** 2) * 2.5);
            });
        },
        point: (ray) => {
            hovered = -1;
            if (!ray) return;
            raycaster.ray.copy(ray).applyMatrix4(group.matrixWorld);
            hits.length = 0;
            raycaster.intersectObjects(clothes, false, hits);
            const h = hits[0];
            if (!h) return;
            const b = flags[h.object.userData.flag as number]!;
            if (b.drop < 0.5) return;
            hovered = h.object.userData.flag as number;
            b.hit.copy(h.point);
            b.cloth.worldToLocal(b.hit);
        },
        tick: (time) => {
            const dt = Math.min(0.1, Math.max(0, time - last));
            last = time;
            T = time;
            for (const m of smokeMats) m.uniforms.uTime!.value = time;
            ash.uniforms.uTime!.value = time;
            flags.forEach((b, i) => {
                // Hung from the leaning crown: low in front, high behind, so a banner rises as it leaves.
                b.pivot.position.set(Math.sin(b.phi) * RP, YP, Math.cos(b.phi) * RP).applyEuler(crownTilt.rotation).add(crownTilt.position);
                // Each turns partly toward the camera; the one in front swings out toward it, and the hovered one more.
                const k = time ? 1 - Math.exp(-dt * 6) : 1;
                b.hov += ((hovered === i ? 1 : 0) - b.hov) * k;
                b.pivot.rotation.set(-(b.act * 0.18 + b.gust * 0.4 + b.hov * 0.16) - Math.sin(T * 0.9 + b.ph) * 0.02 * b.drop, b.phi * 0.55, Math.sin(T * 0.6 + b.ph) * 0.015 * b.drop);

                const p = b.pos.array as Float32Array;
                for (let v = 0; v < verts; v++) place(b, b.x0[v]!, b.a0[v]!, p, v * 3, 0);
                // Normals from the neighbours on the grid: cheap, and nothing allocated.
                const nr = b.nor.array as Float32Array;
                for (let iy = 0; iy <= SY; iy++)
                    for (let ix = 0; ix <= SX; ix++) {
                        const l = 3 * (Math.max(0, ix - 1) + iy * cols);
                        const r = 3 * (Math.min(SX, ix + 1) + iy * cols);
                        const u = 3 * (ix + Math.max(0, iy - 1) * cols);
                        const d = 3 * (ix + Math.min(SY, iy + 1) * cols);
                        const ux = p[r]! - p[l]!, uy = p[r + 1]! - p[l + 1]!, uz = p[r + 2]! - p[l + 2]!;
                        const vx = p[u]! - p[d]!, vy = p[u + 1]! - p[d + 1]!, vz = p[u + 2]! - p[d + 2]!;
                        const nx = uy * vz - uz * vy;
                        const ny = uz * vx - ux * vz;
                        const nz = ux * vy - uy * vx;
                        const q = 1 / (Math.hypot(nx, ny, nz) || 1);
                        const o = 3 * (ix + iy * cols);
                        nr[o] = nx * q;
                        nr[o + 1] = ny * q;
                        nr[o + 2] = nz * q;
                    }
                b.pos.needsUpdate = true;
                b.nor.needsUpdate = true;
                b.seamMat.opacity = (0.08 + b.hov * 0.85) * clamp01(b.drop * 3);

                // The emblem writes itself on once the cloth under it is down and the banner has come round.
                const ep = b.embGeo.attributes.position as THREE.BufferAttribute;
                const ea = ep.array as Float32Array;
                for (let k2 = 0; k2 < b.ex.length; k2++) place(b, b.ex[k2]!, b.ea[k2]!, ea, k2 * 3, 0.012);
                ep.needsUpdate = true;
                const shown = clamp01((b.drop * H - (EA + 0.3)) / 0.35);
                const want = shown > 0.99 && focus > i - 0.3 ? 1 : 0;
                b.reveal = time ? Math.max(0, Math.min(1, b.reveal + Math.sign(want - b.reveal) * dt * (want ? 0.55 : 1.4))) : want;
                const u = b.emb.uniforms;
                u.uReveal.value = b.reveal;
                u.uTime.value = time;
                u.uOpacity.value = shown * (0.4 + 0.6 * b.act) * (1 + b.hov * 0.5);
                place(b, 0, EA, tmp, 0, 0.05);
                b.glow.position.set(tmp[0]!, tmp[1]! + HANG, tmp[2]!);
                (b.glow.material as THREE.SpriteMaterial).opacity = shown * b.reveal * (b.act * 0.3 + b.hov * 0.3);

                // Hover dressing, only worked out while it shows.
                b.markMat.uniforms.uHover!.value = b.hov;
                b.plexMat.opacity = b.hov * 0.8;
                (b.numeral.material as THREE.SpriteMaterial).opacity = b.hov;
                if (b.hov > 0.005) {
                    const mp = b.markGeo.attributes.position as THREE.BufferAttribute;
                    const ma = mp.array as Float32Array;
                    const la = b.plexGeo.attributes.position!.array as Float32Array;
                    for (let k2 = 0; k2 < MARKS; k2++) {
                        const e = b.nodes[k2]!;
                        place(b, b.ex[e]!, b.ea[e]!, ma, k2 * 3, 0.02);
                        // Each hairline runs out from the pointer to its marker, one after another.
                        const g = clamp01(b.hov * 1.8 - k2 * 0.06);
                        const o = k2 * 6;
                        la[o] = b.hit.x;
                        la[o + 1] = b.hit.y;
                        la[o + 2] = b.hit.z + 0.02;
                        la[o + 3] = b.hit.x + (ma[k2 * 3]! - b.hit.x) * g;
                        la[o + 4] = b.hit.y + (ma[k2 * 3 + 1]! - b.hit.y) * g;
                        la[o + 5] = b.hit.z + 0.02 + (ma[k2 * 3 + 2]! - b.hit.z - 0.02) * g;
                    }
                    // Markers joined to the next, and the callout from the rod's end to the number.
                    for (let k2 = 0; k2 < MARKS - 1; k2++) {
                        const g = clamp01(b.hov * 1.8 - (k2 + 1) * 0.06);
                        const o = (MARKS + k2) * 6;
                        const a3 = k2 * 3;
                        const b3 = (k2 + 1) * 3;
                        for (let c = 0; c < 3; c++) {
                            la[o + c] = ma[a3 + c]!;
                            la[o + 3 + c] = ma[a3 + c]! + (ma[b3 + c]! - ma[a3 + c]!) * g;
                        }
                    }
                    const o = (MARKS * 2 - 1) * 6;
                    la[o] = HW + 0.06;
                    la[o + 1] = 0;
                    la[o + 2] = 0;
                    la[o + 3] = HW + 0.06 + 0.06 * b.hov;
                    la[o + 4] = 0.1 * b.hov;
                    la[o + 5] = 0.04;
                    mp.needsUpdate = true;
                    b.plexGeo.attributes.position!.needsUpdate = true;
                }
            });
        },
    };
}
