import * as THREE from "three";
import { FLOOR, EMBER, Mats, assemble, Built, Assembly, glowSprite, hash, clamp01, smooth } from "../kit";
import { emblemOf, pageTexture, edgeTexture, bendPage, PAGE_N, PAGE_M, emblemPoints, inkSamples, revealPaper, seamStone, litPoints, blurredAtlas } from "./writing-extra";

/*
 * A heavy book open on a stone lectern whose seams glow, a candle on a pillar beside it, loose leaves at its foot,
 * blurred words of the piece's title drifting in the mist round it. Scrolling through the station reads the book, the
 * way igloo's scenes play as you scroll through them: the ink of the top page lifts off as particles (the written
 * strokes sampled into points), the leaf turns, bending as paper does, the writing on its back sweeps in scrambled and
 * settles, and so on page after page, while the particles swirl up and gather, stroke by stroke, into the piece's
 * emblem above the book, whole by about s 0.8. The particles are little lit spheres held to where they should be by a
 * spring, stirred by noise, flashing while they fly fast, and parted by the pointer. Everything they aim for is a pure
 * function of the scroll and the clock, so scrolling back flies them home and writes the pages again.
 * Seed 1 is the LoRa alert thesis (oxblood, brass, a pulse between radio waves); seed 2 the privacy essay (slate green,
 * iron, a keyhole in an arched door).
 */

const TILT = 0.35; // the slope of the desk, and so of the book on it
const LEAVES = 6; // leaves that turn while the reader scrolls
const PER = 320; // particles lifted from each leaf
const P = LEAVES * PER;
const LOOSE = 6; // loose leaves at the lectern's foot
const DUST = 140;
const PAGE_L = 0.52; // spine to fore-edge
const PAGE_D = 0.72; // head to tail
const TOP = 0.1; // the top of the blocks of pages, in the book's own space
const STEP = 0.0014; // how far apart the turning leaves lie, so they never fight for the same depth
const FLY = 0.22; // the share of the scroll one particle takes from page to emblem
const turnAt = (i: number) => 0.06 + i * 0.095; // when leaf i starts to turn
const peelAt = (i: number) => turnAt(i) - 0.05; // when its ink starts to lift off

export function tome(mats: Mats, seed: number): Built {
    const group = new THREE.Group();
    // Everything that passes through the frame as the reader scrolls (igloo's items rise through the void).
    const rig = new THREE.Group();
    group.add(rig);
    const lora = seed !== 2;
    const leather = lora ? 0x5a2420 : 0x26362c;
    const metalColor = lora ? 0x8a6a3a : 0x55595e;
    const glyph = new THREE.Color(lora ? 0xd6ebff : 0xffdcaa);

    /* -------------------------------------------------------------- the lectern and the candle's pillar, hewn */

    const D = Math.PI / 2;
    const stone = seamStone(mats.stone);
    const lectern = assemble(
        [
            { x: -0.5, y: FLOOR + 0.1, z: 0, w: 0.9, h: 0.2, d: 1.2 },
            { x: 0.42, y: FLOOR + 0.1, z: 0.02, w: 0.9, h: 0.2, d: 1.15, shade: 0.9 },
            { x: 0, y: FLOOR + 0.33, z: 0, w: 0.5, h: 0.26, d: 0.45 },
            { x: 0, y: FLOOR + 0.6, z: 0, w: 0.44, h: 0.28, d: 0.4, ry: 0.08, shade: 0.92 },
            { x: 0, y: FLOOR + 0.87, z: 0, w: 0.48, h: 0.26, d: 0.43, ry: -0.05 },
            { x: 0, y: FLOOR + 1.06, z: 0, w: 0.75, h: 0.12, d: 0.6 },
            // The sloping desk: turned a quarter about y, so its tilt about z slopes it toward the reader.
            { x: -0.3, y: FLOOR + 1.27, z: 0, w: 0.82, h: 0.1, d: 0.58, ry: D, rz: TILT },
            { x: 0.3, y: FLOOR + 1.27, z: 0, w: 0.82, h: 0.1, d: 0.58, ry: D, rz: TILT, shade: 0.93 },
            { x: 0, y: FLOOR + 1.2, z: 0.42, w: 1.25, h: 0.09, d: 0.07, shade: 0.85 },
            // The candle's pillar.
            { x: 0.95, y: FLOOR + 0.35, z: -0.3, w: 0.3, h: 0.3, d: 0.3 },
            { x: 0.95, y: FLOOR + 0.63, z: -0.3, w: 0.27, h: 0.26, d: 0.27, ry: 0.3, shade: 0.9 },
            { x: 0.95, y: FLOOR + 0.88, z: -0.3, w: 0.3, h: 0.24, d: 0.3 },
            { x: 0.95, y: FLOOR + 1.04, z: -0.3, w: 0.36, h: 0.08, d: 0.36 },
        ],
        stone.mat,
        80 + seed,
    );
    rig.add(lectern.mesh);
    // The world finds the pointer in the station's space; the lectern stands in the moving rig, so carry it across.
    const rigInv = new THREE.Matrix4();
    const hp = new THREE.Vector3();
    const lecternPart: Assembly = { ...lectern, hoverAt: (p) => lectern.hoverAt(p ? hp.copy(p).applyMatrix4(rigInv) : null) };

    /* -------------------------------------------------------------- the book */

    const book = new THREE.Group();
    // On the desk: its centre, lifted along the desk's face by half its thickness.
    book.position.set(0, FLOOR + 1.27 + Math.cos(TILT) * 0.052, Math.sin(TILT) * 0.052);
    book.rotation.x = TILT;
    rig.add(book);
    const cover = new THREE.MeshStandardMaterial({ color: leather, roughness: 0.85, bumpMap: mats.cloth, bumpScale: 1.5 });
    const metal = new THREE.MeshStandardMaterial({ color: metalColor, roughness: 0.45, metalness: 0.55 });
    const mark = emblemOf(seed);
    const script = pageTexture(seed, null);
    const front = pageTexture(seed + 7, mark);
    const edge = new THREE.MeshStandardMaterial({ map: edgeTexture(), roughness: 1 });
    const inked = new THREE.MeshStandardMaterial({ map: script, roughness: 1, bumpMap: mats.cloth, bumpScale: 0.4, side: THREE.DoubleSide });
    const frontPaper = new THREE.MeshStandardMaterial({ map: front, roughness: 1, bumpMap: mats.cloth, bumpScale: 0.4 });
    const coverGeo = new THREE.BoxGeometry(0.56, 0.03, 0.78);
    const blockGeo = new THREE.BoxGeometry(0.51, 0.07, 0.72);
    const cornerGeo = new THREE.BoxGeometry(0.08, 0.036, 0.08);
    [-1, 1].forEach((dir) => {
        const c = new THREE.Mesh(coverGeo, cover);
        c.position.set(dir * 0.29, 0.015, 0);
        // A block of pages: fore-edge lines on its sides, writing on top (the frontispiece on the left).
        const block = new THREE.Mesh(blockGeo, [edge, edge, dir < 0 ? frontPaper : inked, edge, edge, edge]);
        block.position.set(dir * 0.27, TOP - 0.035, 0);
        book.add(c, block);
        for (const z of [-1, 1]) {
            const k = new THREE.Mesh(cornerGeo, metal);
            k.position.set(dir * 0.54, 0.015, z * 0.36);
            book.add(k);
        }
    });
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.78, 12, 1, true, Math.PI / 2, Math.PI), cover);
    spine.rotation.x = Math.PI / 2;
    spine.position.y = 0.01;
    book.add(spine);
    // Two clasps: leather straps hanging off the fore-edge of the right cover, a metal catch at each end.
    const strapGeo = new THREE.BoxGeometry(0.14, 0.01, 0.06);
    const catchGeo = new THREE.BoxGeometry(0.04, 0.02, 0.08);
    for (const z of [-0.2, 0.2]) {
        const strap = new THREE.Group();
        strap.position.set(0.56, 0.02, z);
        strap.rotation.z = -1.1;
        const s = new THREE.Mesh(strapGeo, cover);
        s.position.x = 0.07;
        const k = new THREE.Mesh(catchGeo, metal);
        k.position.x = 0.15;
        strap.add(s, k);
        book.add(strap);
    }
    book.traverse((o) => (o.castShadow = o.receiveShadow = true));

    // The leaves that turn: each its own geometry, bent every frame it moves, and its own ink, which can come and go.
    const leaves = Array.from({ length: LEAVES }, () => {
        const geo = new THREE.PlaneGeometry(1, 1, PAGE_N, PAGE_M);
        const paper = revealPaper(script, mats.cloth);
        const mesh = new THREE.Mesh(geo, paper.mat);
        mesh.castShadow = true;
        book.add(mesh);
        return { geo, reveal: paper.reveal, last: -1 };
    });

    // The ribbon: along the gutter of the open pages, then hanging over the tail, swaying.
    const RIB = 20;
    const ribbon = new THREE.PlaneGeometry(1, 1, 1, RIB);
    const ribbonMesh = new THREE.Mesh(ribbon, new THREE.MeshStandardMaterial({ color: lora ? 0x8c1f1a : 0x24456a, roughness: 0.6, side: THREE.DoubleSide }));
    ribbonMesh.frustumCulled = false;
    book.add(ribbonMesh);
    // Straight down in the book's own (tilted) space.
    const downY = -Math.cos(TILT);
    const downZ = Math.sin(TILT);

    /* -------------------------------------------------------------- the candle, and a cold light opposite it */

    const CX = 0.95;
    const CZ = -0.3;
    const CB = FLOOR + 1.08; // the top of its pillar
    const wax = new THREE.MeshStandardMaterial({ color: 0xe4dac4, roughness: 0.55 });
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.3, 14), wax);
    candle.position.set(CX, CB + 0.15, CZ);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.014, 16), wax);
    pool.position.set(CX + 0.02, CB + 0.007, CZ + 0.01);
    rig.add(candle, pool);
    // Runs of wax down its side, and one drop that keeps sliding down and forming again.
    const runGeo = new THREE.CapsuleGeometry(0.012, 1, 3, 6);
    for (let i = 0; i < 5; i++) {
        const a = hash(i, seed, 20) * Math.PI * 2;
        const l = 0.04 + hash(i, seed, 21) * 0.14;
        const run = new THREE.Mesh(runGeo, wax);
        run.scale.set(1, l, 1);
        run.position.set(CX + Math.cos(a) * 0.048, CB + 0.3 - l / 2 - 0.01, CZ + Math.sin(a) * 0.048);
        rig.add(run);
    }
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), wax);
    rig.add(drop);
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 4), new THREE.MeshBasicMaterial({ color: 0x1a1410 }));
    wick.position.set(CX, CB + 0.315, CZ);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
    flame.position.set(CX, CB + 0.36, CZ);
    const halo = glowSprite(mats, EMBER, 0.45, 0.85);
    const core = glowSprite(mats, 0xfff2d8, 0.12, 1);
    halo.position.copy(flame.position);
    core.position.copy(flame.position);
    const light = new THREE.PointLight(EMBER, 2.4, 4, 2);
    light.position.copy(flame.position);
    // Cold blue-white from the far side, so the stone has igloo's two lights: warm flame, cold sky.
    const cold = new THREE.PointLight(0xcfe0ff, 1.4, 5, 2);
    cold.position.set(-1.1, FLOOR + 2.3, -0.9);
    rig.add(wick, flame, halo, core, light, cold);

    /* -------------------------------------------------------------- the particles: ink to emblem */

    // The emblem in the air above the book, turned a little toward the camera.
    const E = { x: -0.05, y: FLOOR + 2.15, z: -0.3, s: 0.42, ry: -0.2 };
    const cosE = Math.cos(E.ry);
    const sinE = Math.sin(E.ry);
    const target = emblemPoints(mark, P, seed);
    for (let j = 0; j < P; j++) {
        const x = target[j * 3]! * E.s;
        const z = target[j * 3 + 2]!;
        target[j * 3] = E.x + x * cosE + z * sinE;
        target[j * 3 + 1] = E.y + target[j * 3 + 1]! * E.s;
        target[j * 3 + 2] = E.z - x * sinE + z * cosE;
    }
    // Each particle starts on a written stroke of its leaf's upper face, where that leaf lies before it turns.
    const ink = inkSamples(script);
    const home = new Float32Array(P * 3);
    const release = new Float32Array(P);
    const lift = new Float32Array(P);
    const phase = new Float32Array(P);
    book.updateMatrix();
    const v = new THREE.Vector3();
    for (let j = 0; j < P; j++) {
        const leaf = Math.floor(j / PER);
        const n = Math.floor(hash(j, seed, 90) * (ink.length / 2)) * 2;
        v.set(ink[n]! * PAGE_L, TOP + 0.002 + (LEAVES - leaf) * STEP, -PAGE_D / 2 + (1 - ink[n + 1]!) * PAGE_D).applyMatrix4(book.matrix);
        home.set([v.x, v.y, v.z], j * 3);
        // Released in stroke order within the leaf's peel, so the emblem is drawn in the air stroke by stroke.
        release[j] = peelAt(leaf) + ((j % PER) / PER) * 0.07 + hash(j, seed, 91) * 0.015;
        lift[j] = 0.25 + hash(j, seed, 92) * 0.45;
        phase[j] = hash(j, seed, 93) * Math.PI * 2;
    }
    const pos = new Float32Array(home);
    const vel = new Float32Array(P * 3);
    const size = new Float32Array(P);
    const speed = new Float32Array(P);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    pGeo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    pGeo.setAttribute("aSpeed", new THREE.BufferAttribute(speed, 1));
    // Greyish at rest, as igloo's clouds are, so they read on the pale mist; bright only while flying fast.
    const lit = litPoints(glyph.clone().multiplyScalar(0.28), glyph.clone().multiplyScalar(1.05), new THREE.Color(2.2, 2.2, 2.4));
    const particles = new THREE.Points(pGeo, lit.mat);
    particles.frustumCulled = false;
    const buf = new THREE.Vector2();
    particles.onBeforeRender = (renderer) => (lit.scale.value = renderer.getDrawingBufferSize(buf).y * 0.5);
    // The emblem lights the lectern from above as it forms.
    const markLight = new THREE.PointLight(glyph, 0, 4, 2);
    markLight.position.set(E.x, E.y, E.z + 0.2);
    rig.add(particles, markLight);

    // The pointer's ray, in the rig's space, or none.
    const ray = new THREE.Ray();
    let pointing = false;

    /* -------------------------------------------------------------- loose leaves and dust */

    const looseGeo = new THREE.PlaneGeometry(0.2, 0.27, 4, 1);
    looseGeo.rotateX(-Math.PI / 2);
    const lp = looseGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < lp.count; i++) lp.setY(i, (lp.getX(i) / 0.1) ** 2 * 0.012);
    looseGeo.computeVertexNormals();
    const loose = Array.from({ length: LOOSE }, (_, i) => {
        const m = new THREE.Mesh(looseGeo, inked);
        m.castShadow = true;
        const onPillar = i === LOOSE - 1;
        const rest = onPillar
            ? new THREE.Vector3(CX - 0.06, CB + 0.004, CZ + 0.13)
            : new THREE.Vector3(-0.85 + hash(i, seed, 51) * 1.6, FLOOR + 0.202 + i * 0.002, -0.4 + hash(i, seed, 52) * 0.8);
        // Not where the lectern's column stands.
        if (!onPillar && Math.abs(rest.x) < 0.33 && Math.abs(rest.z) < 0.3) rest.x += 0.45 * Math.sign(rest.x || 1);
        rig.add(m);
        return { m, rest, ry: hash(i, seed, 50) * Math.PI * 2, start: 0.12 + i * 0.07, dir: i % 2 ? 1 : -1 };
    });

    const dustPos = new Float32Array(DUST * 3);
    const dustBase = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++) dustBase.set([-0.9 + hash(i, seed, 60) * 2.2, FLOOR + 0.9 + hash(i, seed, 61) * 1.5, -0.8 + hash(i, seed, 62) * 1.4], i * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    // Additive light ignores the mist: fog would tint it grey where it should only glow.
    const dust = new THREE.Points(
        dustGeo,
        new THREE.PointsMaterial({ size: 0.018, map: mats.soft, color: 0xfff0d8, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    dust.frustumCulled = false;
    rig.add(dust);

    /* -------------------------------------------------------------- blurred words of the title, drifting */

    const phrases = lora
        ? ["LoRa", "emergency alert", "for the elderly", "a thesis", "signal", "case study", "help, far off"]
        : ["Privacy", "as boundary", "and pretext", "an essay", "the door", "who may look", "a keyhole"];
    const atlas = blurredAtlas(phrases);
    // Kept to the sides and behind the book: the space in front of the camera stays clear for the flight onward.
    const floats = Array.from({ length: 9 }, (_, i) => {
        const row = atlas.rows[i % phrases.length]!;
        const geo = new THREE.PlaneGeometry(1, 1);
        const uv = geo.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * row.u1, row.v0 + uv.getY(k) * (row.v1 - row.v0));
        const mat = new THREE.MeshBasicMaterial({ map: atlas.tex, transparent: true, opacity: 0, depthWrite: false });
        const m = new THREE.Mesh(geo, mat);
        const depth = hash(i, seed, 70); // 0 far .. 1 near
        const h = 0.16 + depth * 0.2;
        m.scale.set(h * row.aspect, h, 1);
        const side = i % 2 ? 1 : -1;
        group.add(m);
        return { m, mat, depth, x: side * (0.9 + hash(i, seed, 71) * 1.3), z: -2.6 + depth * 2.4, y0: hash(i, seed, 72), ph: hash(i, seed, 73) * 20 };
    });

    /* -------------------------------------------------------------- each frame */

    let s = 0;
    let last = -1;
    return {
        group,
        parts: [lecternPart],
        scrub: (amount) => (s = amount),
        point: (r) => {
            pointing = !!r;
            if (r) ray.copy(r).applyMatrix4(rigInv);
        },
        tick: (time) => {
            const dt = last < 0 || time <= last ? 0 : Math.min(0.05, time - last);
            last = time;
            stone.time.value = time;

            // The scene passes through the frame: it rises and turns a little as the reader scrolls on.
            rig.position.y = (s - 0.5) * 0.5;
            rig.rotation.y = (0.5 - s) * 0.4;
            rig.updateMatrix();
            rigInv.copy(rig.matrix).invert();

            // The leaves: each turns in its own window of the scroll; the next to turn stirs in the candle's draught.
            let stirring = true;
            leaves.forEach((leaf, i) => {
                const p = smooth(clamp01((s - turnAt(i)) / 0.18));
                // Its ink lifts off before it turns; the writing on its back sweeps in once it has landed.
                leaf.reveal.set(1 - smooth(clamp01((s - peelAt(i)) / 0.07)), smooth(clamp01((s - turnAt(i) - 0.15) / 0.12)));
                const flutter = p === 0 && stirring ? 0.07 * (0.6 + 0.4 * Math.sin(time * 2.1 + seed)) : 0;
                if (p === 0) stirring = false;
                const key = p * 10 + flutter;
                if (key === leaf.last) return;
                leaf.last = key;
                const base = TOP + 0.0005 + (LEAVES - i + (2 * i - LEAVES) * p) * STEP;
                bendPage(leaf.geo, Math.PI * p, p, flutter, PAGE_L, PAGE_D, base);
            });

            const rp = ribbon.attributes.position as THREE.BufferAttribute;
            const ry = TOP + (LEAVES + 1) * STEP;
            for (let r = 0; r <= RIB; r++) {
                let x = 0.03;
                let y = ry;
                let z = -0.36 + Math.min(r, 12) * 0.06;
                if (r > 12) {
                    const d = (r - 12) * 0.032;
                    x += Math.sin(time * 1.3 + seed) * 0.05 * (d / 0.26) ** 1.5 + s * 0.02;
                    y += downY * d;
                    z += downZ * d + Math.sin(time * 0.9) * 0.01 * d;
                }
                rp.setXYZ(r * 2, x - 0.016, y, z);
                rp.setXYZ(r * 2 + 1, x + 0.016, y, z);
            }
            rp.needsUpdate = true;
            ribbon.computeVertexNormals();

            // The candle: a flicker in two rhythms, a lean, and its drop of wax sliding down.
            const f = 1 + Math.sin(time * 12 + seed) * 0.12 + Math.sin(time * 19.3) * 0.06 + Math.sin(time * 3.1) * 0.05;
            light.intensity = 2.4 * f;
            halo.scale.setScalar(0.45 * f);
            core.scale.setScalar(0.12 * (0.9 + f * 0.1));
            flame.scale.set(0.9 + f * 0.1, 2.4 * f, 0.9 + f * 0.1);
            flame.position.x = CX + Math.sin(time * 2.3) * 0.006;
            flame.position.y = CB + 0.34 + 0.026 * f;
            const dr = (time * 0.07 + hash(seed, 70)) % 1;
            drop.position.set(CX + 0.035, CB + 0.29 - dr * 0.26, CZ + 0.033);
            drop.scale.set(1, 1 + dr * 0.6, 1);

            // The particles. Where each should be is a pure function of the scroll and the clock; a spring carries it
            // there, noise stirs it, and the pointer's ray pushes it aside. With no clock (reduced motion) it is there.
            const k = dt * 60;
            const damp = Math.pow(0.86, k);
            for (let j = 0; j < P; j++) {
                const o = j * 3;
                const q = clamp01((s - release[j]!) / FLY);
                const e = smooth(q);
                const arc = Math.sin(Math.PI * q);
                const ph = phase[j]!;
                const sw = ph + time * 0.7 + q * 5;
                const breathe = Math.sin(time * 1.3 + ph) * 0.006 * e;
                const hx = home[o]! + (target[o]! - home[o]!) * e + Math.cos(sw) * arc * 0.3;
                const hy = home[o + 1]! + (target[o + 1]! - home[o + 1]!) * e + arc * lift[j]! + breathe;
                const hz = home[o + 2]! + (target[o + 2]! - home[o + 2]!) * e + Math.sin(sw) * arc * 0.24 + breathe;
                size[j] = q <= 0 ? 0 : (0.008 + hash(j, 3) * 0.008) * smooth(clamp01(q / 0.06));
                if (k === 0) {
                    pos[o] = hx;
                    pos[o + 1] = hy;
                    pos[o + 2] = hz;
                    vel[o] = vel[o + 1] = vel[o + 2] = speed[j] = 0;
                    continue;
                }
                const x = pos[o]!;
                const y = pos[o + 1]!;
                const z = pos[o + 2]!;
                // A cheap curl-like stir: crossed sines of the other two axes, strongest in flight.
                const amp = (0.0004 + arc * 0.0025) * k;
                let ax = (hx - x) * 0.09 * k + (Math.sin(y * 7 + time) + Math.cos(z * 6.3 - time * 0.8)) * amp;
                let ay = (hy - y) * 0.09 * k + (Math.sin(z * 7.1 + time * 1.1) + Math.cos(x * 5.7)) * amp;
                let az = (hz - z) * 0.09 * k + (Math.sin(x * 6.9 - time) + Math.cos(y * 6.1)) * amp;
                if (pointing && size[j]! > 0) {
                    const wx = x - ray.origin.x;
                    const wy = y - ray.origin.y;
                    const wz = z - ray.origin.z;
                    const t = wx * ray.direction.x + wy * ray.direction.y + wz * ray.direction.z;
                    const cx = wx - ray.direction.x * t;
                    const cy = wy - ray.direction.y * t;
                    const cz = wz - ray.direction.z * t;
                    const d = Math.hypot(cx, cy, cz);
                    if (d < 0.3 && d > 1e-4) {
                        const push = ((0.3 - d) / 0.3) * 0.012 * k;
                        ax += (cx / d) * push;
                        ay += (cy / d) * push;
                        az += (cz / d) * push;
                    }
                }
                const vx = (vel[o]! + ax) * damp;
                const vy = (vel[o + 1]! + ay) * damp;
                const vz = (vel[o + 2]! + az) * damp;
                vel[o] = vx;
                vel[o + 1] = vy;
                vel[o + 2] = vz;
                pos[o] = x + vx * k;
                pos[o + 1] = y + vy * k;
                pos[o + 2] = z + vz * k;
                speed[j] = (Math.hypot(vx, vy, vz) * k) / dt;
            }
            pGeo.attributes.position!.needsUpdate = true;
            pGeo.attributes.aSize!.needsUpdate = true;
            pGeo.attributes.aSpeed!.needsUpdate = true;
            markLight.intensity = smooth(clamp01((s - 0.3) / 0.5)) * 1.6;

            // Loose leaves: lifted in turn, they circle the lectern, fluttering; the scroll carries them on round.
            loose.forEach((l, i) => {
                const kk = smooth(clamp01((s - l.start) / 0.35));
                const a = l.ry + time * 0.22 * l.dir + s * 2.2 * l.dir;
                const r = 1.2 + Math.sin(time * 0.5 + i) * 0.12;
                const tx = Math.cos(a) * r;
                const ty = FLOOR + 1.0 + Math.sin(i * 2.1) * 0.35 + s * 0.4 + Math.sin(time * 0.8 + i) * 0.06;
                const tz = Math.sin(a) * r * 0.8 - 0.15;
                l.m.position.set(l.rest.x + (tx - l.rest.x) * kk, l.rest.y + (ty - l.rest.y) * kk, l.rest.z + (tz - l.rest.z) * kk);
                const idle = Math.sin(time * 1.7 + i * 1.3) * 0.02 * (1 - kk);
                l.m.rotation.set(idle + Math.sin(time * 1.3 + i) * 0.6 * kk, l.ry + (-a - l.ry) * kk, Math.sin(time * 0.9 + i * 0.7) * 0.4 * kk);
            });

            // Dust turning slowly in the candle's light.
            for (let i = 0; i < DUST; i++) {
                const o = i * 3;
                const ph = i * 1.37;
                dustPos[o] = dustBase[o]! + Math.sin(time * 0.13 + ph) * 0.15;
                dustPos[o + 1] = dustBase[o + 1]! + Math.sin(time * 0.09 + ph * 1.7) * 0.2;
                dustPos[o + 2] = dustBase[o + 2]! + Math.cos(time * 0.11 + ph) * 0.15;
            }
            dustGeo.attributes.position!.needsUpdate = true;

            // The blurred words: rising with the scroll, the near ones faster (parallax), wrapping round, each fading
            // in and out on its own slow noise, and turned to the camera as it comes round.
            floats.forEach((w) => {
                const u = (w.y0 + s * (0.5 + w.depth * 1.1) + time * 0.006 * (1 + w.depth)) % 1;
                w.m.position.set(w.x + Math.sin(time * 0.05 + w.ph) * 0.15, FLOOR + 0.4 + u * 3.2, w.z);
                w.m.rotation.y = -0.35 * (1 - s);
                const patch = smooth(clamp01((Math.sin(time * 0.31 + w.ph) + Math.sin(time * 0.17 + w.ph * 1.9)) * 0.5 + 0.3));
                w.mat.opacity = patch * Math.sin(Math.PI * u) * (0.3 + w.depth * 0.35);
            });
        },
    };
}
