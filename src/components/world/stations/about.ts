import * as THREE from "three";
import { FLOOR, EMBER, hash, smooth, clamp01, noise2, noiseTexture, Mats, Built, Piece, Assembly, assemble, glowSprite, rubbleRing } from "../kit";
import { engravedDisc, smokeRing, litPoints, seamMaterial, Uniform } from "./about-extra";

/*
 * What I do: a henge of five standing stones, one per craft (code, design, systems, AI, hardware), on a floating rock
 * whose top is an engraved disc, round a cold light core. Built after igloo.inc's end scene: the disc's rings of noise
 * travel outward over triangle etching, the stones' seams glow electric blue-white, a ribbon of smoke circles them
 * and the motes are drawn as little lit spheres.
 *
 * Scrolling through the station (scrub) plays it as igloo plays its rings by distance: a stone far from its moment
 * floats high, its blocks parted and turned; as its moment comes it settles and locks, and the ring turns to bring it
 * to the front, its seams and glyph flaring. A hairline ring of light follows the turning and closes at the end. It is
 * all a pure function of s, so it runs backwards too. The clock (tick) only adds what lives on its own.
 */

const STONES = 5;
const STEP = (Math.PI * 2) / STONES;
const A0 = Math.PI / 2; // the first stone stands at the front, toward the camera
const R = 1.9; // radius of the ring of stones
const RING = 1.46; // radius of the ring of light, just inside the stones
const CZ = -0.4; // the henge's centre, a little back, where the camera looks
const DISC = 2.6; // radius of the rock's top, the engraved disc
const STONE_D = 0.42;

/* ------------------------------------------------------------------ the glyphs, as hairline segments in a ±0.3 square */

/** Segments of an arc round (cx, cy), pushed as x1, y1, x2, y2 pairs. */
function arc(out: number[], cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number) {
    for (let i = 0; i < n; i++) {
        const u = a0 + ((a1 - a0) * i) / n;
        const v = a0 + ((a1 - a0) * (i + 1)) / n;
        out.push(cx + Math.cos(u) * rx, cy + Math.sin(u) * ry, cx + Math.cos(v) * rx, cy + Math.sin(v) * ry);
    }
}

const GLYPHS: (() => number[])[] = [
    // Code: angle brackets and a slash.
    () => [-0.1, 0.18, -0.28, 0, -0.28, 0, -0.1, -0.18, 0.1, 0.18, 0.28, 0, 0.28, 0, 0.1, -0.18, 0.06, 0.24, -0.06, -0.24],
    // Design: a pair of compasses drawing an arc.
    () => {
        const g = [0, 0.26, -0.18, -0.26, 0, 0.26, 0.18, -0.26, -0.1, -0.03, 0.1, -0.03];
        arc(g, 0, 0.29, 0.035, 0.035, 0, Math.PI * 2, 8);
        arc(g, 0, 0.26, 0.6, 0.6, -Math.PI * 0.62, -Math.PI * 0.38, 8);
        return g;
    },
    // Systems: a stack of discs, as a database is drawn.
    () => {
        const g = [-0.22, 0.18, -0.22, -0.18, 0.22, 0.18, 0.22, -0.18];
        arc(g, 0, 0.18, 0.22, 0.07, 0, Math.PI * 2, 16);
        arc(g, 0, 0, 0.22, 0.07, Math.PI, Math.PI * 2, 8);
        arc(g, 0, -0.18, 0.22, 0.07, Math.PI, Math.PI * 2, 8);
        return g;
    },
    // AI: an eye with a spark for its pupil.
    () => {
        const g = [0, 0.05, 0, -0.05, -0.05, 0, 0.05, 0];
        arc(g, 0, -0.14, 0.32, 0.3, Math.PI * 0.2, Math.PI * 0.8, 10);
        arc(g, 0, 0.14, 0.32, 0.3, -Math.PI * 0.8, -Math.PI * 0.2, 10);
        arc(g, 0, 0, 0.1, 0.1, 0, Math.PI * 2, 12);
        return g;
    },
    // Hardware: a chip with its pins.
    () => {
        const g: number[] = [];
        const sq = (s: number) => g.push(-s, -s, s, -s, s, -s, s, s, s, s, -s, s, -s, s, -s, -s);
        sq(0.16);
        sq(0.06);
        for (const p of [-0.09, 0, 0.09]) g.push(p, 0.16, p, 0.25, p, -0.16, p, -0.25, 0.16, p, 0.25, p, -0.16, p, -0.25, p);
        return g;
    },
];

/** A glyph cut into both broad faces of a stone: z out on the outer face, and mirrored on the inner one. */
function glyphLines(segs: number[], y: number, z: number, scale: number) {
    const outer: number[] = [];
    const inner: number[] = [];
    // Drawn three times a hair apart, so the cut reads thicker than one pixel.
    for (const [dx, dy] of [[0, 0], [0.006, 0], [0, 0.006]] as const)
        for (let i = 0; i < segs.length; i += 2) {
            const x = segs[i]! * scale + dx;
            const v = y + segs[i + 1]! * scale + dy;
            outer.push(x, v, z);
            inner.push(-x, v, -z); // seen from inside the ring, so mirrored to read the same way round
        }
    const out = new Float32Array([...outer, ...inner]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(out, 3));
    const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(0.7, 0.8, 1.0).multiplyScalar(2.2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    return new THREE.LineSegments(g, mat);
}

/* ------------------------------------------------------------------ the stones and the rock they stand on */

/** One principal stone: four hewn blocks stacked a little off true, and a capstone overhanging them. Returns its top. */
function stonePieces(seed: number, out: Piece[]) {
    let y = FLOOR;
    for (let k = 0; k < 4; k++) {
        const h = 0.4 + hash(k, seed) * 0.1;
        out.push({ x: (hash(k, seed, 1) - 0.5) * 0.06, y: y + h / 2, z: 0, w: 0.6 + hash(k, seed, 2) * 0.08 - k * 0.02, h: h * 0.96, d: STONE_D, ry: (hash(k, seed, 3) - 0.5) * 0.08 });
        y += h;
    }
    out.push({ x: 0, y: y + 0.11, z: 0, w: 0.84, h: 0.2, d: 0.52, ry: (hash(9, seed) - 0.5) * 0.12, rz: (hash(9, seed, 1) - 0.5) * 0.06 });
    return y + 0.21;
}

/** Lintels that once lay across the stones, fallen outward between them, and smaller stones round the edge. */
function fallenPieces(): Piece[] {
    const fallen: Piece[] = [];
    [0, 2, 3].forEach((k, i) => {
        const a = A0 + (k + 0.5) * STEP + (hash(i, 50) - 0.5) * 0.2;
        fallen.push({ x: Math.cos(a) * 2.28, y: FLOOR + 0.12, z: Math.sin(a) * 2.28, w: 0.95, h: 0.22, d: 0.4, ry: -a + Math.PI / 2 + (hash(i, 51) - 0.5) * 0.5, rz: (hash(i, 52) - 0.5) * 0.25 });
    });
    for (let i = 0; i < 7; i++) {
        const a = hash(i, 53) * Math.PI * 2;
        const r = 2.15 + hash(i, 54) * 0.3;
        const s = 0.18 + hash(i, 55) * 0.18;
        fallen.push({ x: Math.cos(a) * r, y: FLOOR + s * 0.4, z: Math.sin(a) * r, w: s * 1.5, h: s, d: s * 1.1, ry: hash(i, 56) * 3, rz: (hash(i, 57) - 0.5) * 0.6 });
    }
    return fallen;
}

/** The underside of the floating rock: a rough cone pointing down into the mist; its flat top carries the disc. */
function rockUnder(mats: Mats) {
    const geo = new THREE.ConeGeometry(DISC, 2.2, 12, 4);
    geo.rotateX(Math.PI);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y > 1.09) continue; // the flat top stays flat, under the disc
        const x = p.getX(i);
        const z = p.getZ(i);
        // Keyed by place, so the cone's seam (duplicated vertices) moves as one.
        const k = 1 + (hash(Math.round(x * 50), Math.round(z * 50) + Math.round(y * 50) * 7, 60) - 0.5) * 0.35;
        p.setXYZ(i, x * k, y, z * k);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mats.dark);
    mesh.receiveShadow = true;
    mesh.position.y = FLOOR - 0.04 - 1.1;
    return mesh;
}

/* ------------------------------------------------------------------ the station */

export function circle(mats: Mats, _n: number): Built {
    void _n; // always the five crafts, whatever the count
    const group = new THREE.Group();
    // pivot turns with the scroll (the world itself sets group.rotation for dragging); still holds what does not turn.
    const pivot = new THREE.Group();
    const still = new THREE.Group();
    pivot.position.z = still.position.z = CZ;
    group.add(pivot, still);
    const time: Uniform<number> = { value: 0 };
    const scroll: Uniform<number> = { value: 0 };
    const noise = noiseTexture(128, 4, 4, 17);

    /* What the scroll sets (scrub) and the clock reads (tick, and each stone's update). */
    const parted = new Float32Array(STONES); // 1: the stone's blocks floating apart, far from its moment
    const focus = new Float32Array(STONES); // 1: the stone's moment, at the front
    const lit = new Float32Array(STONES);
    let theta = 0;
    let sway = 0;

    const parts: Assembly[] = [];
    // The world hands hoverAt a point in the station's own space; these pieces live in moving holders, so carry the
    // point into each mesh's own space first. A stone's own update also parts its blocks by the scroll (assemble's
    // burst), breathing a little while it is in front, as igloo's lit ring pieces do.
    const tmp = new THREE.Vector3();
    const own = (a: Assembly, k = -1): Assembly => ({
        ...a,
        update: (t) => a.update(t, k < 0 ? 0 : parted[k]! * 0.4 + focus[k]! * 0.03 * (0.5 + 0.5 * Math.sin(t * 1.4 + k * 2))),
        hoverAt: (point) => a.hoverAt(point ? a.mesh.worldToLocal(group.localToWorld(tmp.copy(point))) : null),
    });

    /* The rock, its engraved top, the fallen stones and the hearth. */
    const disc = engravedDisc(DISC * 0.97, noise, time, scroll);
    disc.position.y = FLOOR - 0.03;
    const debris = assemble(fallenPieces(), mats.stone, 71);
    const pit = rubbleRing(mats, 60, 0.28, 0.42, 14);
    pivot.add(rockUnder(mats), disc, debris.mesh, pit.mesh);
    parts.push(own(debris), own(pit));

    /* The five stones, each in its own holder so it can float, turn and settle on its own. */
    const holders: THREE.Group[] = [];
    const twist: number[] = [];
    const focusU: Uniform<number>[] = [];
    const glyphMats: THREE.LineBasicMaterial[] = [];
    const glyphGlows: THREE.Sprite[] = [];
    for (let i = 0; i < STONES; i++) {
        const a = A0 + i * STEP;
        const holder = new THREE.Group();
        holder.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
        holder.rotation.y = Math.PI / 2 - a; // its +z, the outer face, looks out from the ring
        holder.userData.ry = holder.rotation.y;
        twist.push((hash(i, 77) - 0.5) * 2.4);
        const pieces: Piece[] = [];
        const top = stonePieces(300 + i, pieces);
        const fu: Uniform<number> = { value: 0 };
        focusU.push(fu);
        const stone = assemble(pieces, seamMaterial(mats.stone, time, fu), 300 + i);
        holder.add(stone.mesh);
        parts.push(own(stone, i));
        const gy = FLOOR + (top - FLOOR) * 0.48;
        const lines = glyphLines(GLYPHS[i]!(), gy, STONE_D / 2 + 0.035, 0.85);
        glyphMats.push(lines.material as THREE.LineBasicMaterial);
        const glow = glowSprite(mats, 0x9fc4ff, 0.95, 0);
        glow.position.set(0, gy, STONE_D / 2 + 0.12);
        glyphGlows.push(glow);
        holder.add(lines, glow);
        pivot.add(holder);
        holders.push(holder);
    }

    /* The ring of light: two hairlines laid step by step, so a draw range draws them round to any angle. */
    const SEGS = 96;
    const ringPos = new Float32Array(SEGS * 2 * 2 * 3);
    for (let k = 0; k < SEGS; k++)
        [RING, RING + 0.035].forEach((r, j) => {
            const u = A0 + (k / SEGS) * Math.PI * 2;
            const v = A0 + ((k + 1) / SEGS) * Math.PI * 2;
            ringPos.set([Math.cos(u) * r, FLOOR + 0.04, Math.sin(u) * r, Math.cos(v) * r, FLOOR + 0.04, Math.sin(v) * r], (k * 2 + j) * 6);
        });
    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute("position", new THREE.BufferAttribute(ringPos, 3));
    ringGeo.setDrawRange(0, 0);
    const ringMat = new THREE.LineBasicMaterial({ color: 0xdfeaff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.LineSegments(ringGeo, ringMat);
    ring.frustumCulled = false;
    const head = glowSprite(mats, 0xdfeaff, 0.45, 0);
    pivot.add(ring, head);

    /* The hearth: a cold light core as igloo's particle cloud, with one faint warm coal beneath it. */
    const core = new THREE.PointLight(0xcfe0ff, 5, 6, 2);
    core.position.set(0, FLOOR + 0.6, 0);
    const coreGlow = glowSprite(mats, 0xbcd4ff, 1.3, 0.75);
    coreGlow.position.copy(core.position);
    const coal = glowSprite(mats, EMBER, 0.55, 0.22);
    coal.position.set(0, FLOOR + 0.12, 0);
    const CORE = 150;
    const SPARKS = 60;
    const motes = litPoints(CORE + SPARKS);
    still.add(core, coreGlow, coal, motes.points);

    /* A ribbon of smoke round the henge, and a bank of mist under the rock it floats on. */
    const smoke = smokeRing(2.75, 0.9, noise, time, scroll);
    smoke.position.y = FLOOR + 0.35;
    const under = new THREE.Sprite(new THREE.SpriteMaterial({ map: mats.soft, color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
    under.scale.set(7, 3.5, 1);
    under.position.y = FLOOR - 1.6;
    still.add(smoke, under);

    const scrub = (s: number) => {
        scroll.value = s;
        // fc: which stone is at the front (0..4). The ring turns a stone at a time, pausing as each comes round.
        const fc = clamp01((s - 0.04) / 0.84) * (STONES - 1);
        const step = Math.min(STONES - 1, Math.floor(fc));
        theta = (step + smooth(smooth(fc - step))) * STEP;
        pivot.rotation.y = theta + sway;
        const close = smooth(clamp01((s - 0.9) / 0.1));
        for (let i = 0; i < STONES; i++) {
            // Far from its moment a stone floats high, turned and parted; it settles and locks as its moment comes.
            const settle = smooth(clamp01(1 - (i - fc) / 1.4));
            const p = 1 - settle;
            parted[i] = p;
            focus[i] = Math.max(0, 1 - Math.abs(fc - i));
            const h = holders[i]!;
            h.position.y = p * 0.9;
            h.rotation.y = (h.userData.ry as number) + p * twist[i]!;
            h.rotation.z = p * twist[i]! * 0.25;
            lit[i] = settle * Math.max(fc >= i ? 0.35 : 0.08, focus[i]!, close * 0.85);
            focusU[i]!.value = settle * Math.max(focus[i]!, close * 0.6);
        }
        // The ring of light is drawn behind the turning, its head always at the front, and closes at the end.
        const sweep = theta + STEP * close;
        const segs = Math.round((sweep / (Math.PI * 2)) * SEGS);
        ringGeo.setDrawRange(0, segs * 4);
        const ha = A0 + sweep;
        head.position.set(Math.cos(ha) * (RING + 0.02), FLOOR + 0.06, Math.sin(ha) * (RING + 0.02));
        (head.material as THREE.SpriteMaterial).opacity = segs > 0 ? 0.9 * (1 - close) : 0;
    };
    scrub(0);

    return {
        group,
        parts,
        scrub,
        tick: (now) => {
            time.value = now;
            const f = 1 + Math.sin(now * 7) * 0.06 + Math.sin(now * 13.1) * 0.04;
            core.intensity = 5 * f;
            coreGlow.scale.setScalar(1.3 * f);
            // The rock drifts a little in the mist, and the ring sways about where the scroll has turned it.
            pivot.position.y = Math.sin(now * 0.6) * 0.05;
            sway = Math.sin(now * 0.23) * 0.025;
            pivot.rotation.y = theta + sway;
            // Glyphs flicker on noise, as igloo's electric rims do.
            for (let i = 0; i < STONES; i++) {
                const l = lit[i]! * (0.7 + 0.45 * noise2(now * 6, i * 7.3));
                glyphMats[i]!.opacity = l;
                const g = glyphGlows[i]!;
                (g.material as THREE.SpriteMaterial).opacity = l * 0.55;
                g.visible = l > 0.01;
            }
            ringMat.opacity = 0.75 + Math.sin(now * 2.2) * 0.15;
            const { pos, size, life } = motes;
            // The core: motes held in a ball, circling, each glinting bright now and then.
            for (let i = 0; i < CORE; i++) {
                const ph = Math.acos(2 * hash(i, 90) - 1);
                const rr = (0.12 + 0.26 * Math.cbrt(hash(i, 91))) * (1 + 0.12 * Math.sin(now * 1.7 + i));
                const an = hash(i, 92) * Math.PI * 2 + now * (0.4 + hash(i, 93) * 0.6) * (i % 2 ? 1 : -1);
                pos[i * 3] = Math.sin(ph) * Math.cos(an) * rr;
                pos[i * 3 + 1] = FLOOR + 0.6 + Math.cos(ph) * rr * 0.8;
                pos[i * 3 + 2] = Math.sin(ph) * Math.sin(an) * rr;
                size[i] = 0.035 + hash(i, 94) * 0.03;
                life[i * 2] = 0.15 + 0.85 * Math.max(0, Math.sin(now * 2.3 + i * 1.37)) ** 8;
                life[i * 2 + 1] = 0.9;
            }
            // Sparks: each loops up from the core on its own period, spiralling out, bright when fresh, then fading.
            for (let j = 0; j < SPARKS; j++) {
                const i = CORE + j;
                const lf = (now * (0.25 + hash(j, 95) * 0.3) + hash(j, 96)) % 1;
                const an = hash(j, 97) * Math.PI * 2 + now * 0.8 + lf * 3;
                const r = 0.1 + lf * 0.5;
                pos[i * 3] = Math.cos(an) * r;
                pos[i * 3 + 1] = FLOOR + 0.7 + lf * 2.4;
                pos[i * 3 + 2] = Math.sin(an) * r;
                size[i] = 0.03 + hash(j, 98) * 0.025;
                life[i * 2] = 1 - lf;
                life[i * 2 + 1] = (1 - lf) ** 1.2 * Math.min(1, lf * 8);
            }
            motes.geo.attributes.position!.needsUpdate = true;
            motes.geo.attributes.size!.needsUpdate = true;
            motes.geo.attributes.life!.needsUpdate = true;
        },
    };
}

