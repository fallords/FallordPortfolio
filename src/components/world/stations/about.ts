import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FLOOR, EMBER, hash, smooth, clamp01, noise2, noiseTexture, Mats, Built, glowSprite } from "../kit";
import { engravedDisc, smokeRing, litPoints, Uniform } from "./about-extra";

/*
 * What I do: a henge of five standing stones, one per craft (code, design, systems, AI, hardware), on a floating rock
 * whose top is an engraved disc, round a cold light core. Built after igloo.inc's end scene: the disc's rings of noise
 * travel outward over triangle etching, each stone's glyph is cut into it and glows electric blue-white from inside
 * the cut, a ribbon of smoke circles them and the motes are drawn as little lit spheres.
 *
 * Scrolling through the station (scrub) plays it as igloo plays its rings by distance: a stone far from its moment
 * floats high and turned; as its moment comes it settles, and the ring turns to bring it to the front, its glyph
 * flaring. A hairline ring of light follows the turning and closes at the end. It is all a pure function of s, so it
 * runs backwards too. The clock (tick) only adds what lives on its own, and the pointer: a stone under it rises a
 * little and its glyph burns full.
 */

const STONES = 5;
const STEP = (Math.PI * 2) / STONES;
const A0 = Math.PI / 2; // the first stone stands at the front, toward the camera
const R = 1.9; // radius of the ring of stones
const RING = 1.46; // radius of the ring of light, just inside the stones
const CZ = -0.4; // the henge's centre, a little back, where the camera looks
const DISC = 2.6; // radius of the rock's top, the engraved disc
const STONE_D = 0.38;
/** Each stone's height in the model; its glyph is cut at a little under half of it. */
const HEIGHTS = [2.05, 1.92, 2.2, 1.98, 2.1];
const GLOW = new THREE.Color(0.7, 0.8, 1.0);

/*
 * The stones and the rock are modelled in Blender (public/about/henge.glb): weathered granite with the glyphs
 * chiselled in as V-cuts, moss in the hollows and frost on the tops baked to textures; the rock's flagged top with a
 * kerb held by iron cramps, fallen lintels, rubble and an iron firebowl in a ring of hearth stones. "Base" is in the
 * pivot's space with its top at the floor; "Stone0".."Stone4" each stand at their own origin, the outer face toward
 * +z. The cuts' faces carry the material "Rune", so each stone can light its own glyph. Fetched once for the page.
 */
let henge: Promise<THREE.Group> | null = null;
const loadSet = () => (henge ??= new GLTFLoader().loadAsync("/about/henge.glb").then((g) => g.scene));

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

    /* What the scroll sets (scrub) and the clock reads (tick). */
    const rise = new Float32Array(STONES); // how high the stone floats, far from its moment
    const lit = new Float32Array(STONES);
    const hover = new Float32Array(STONES); // eased toward 1 while the pointer is over the stone
    let hovered = -1;
    let theta = 0;
    let sway = 0;

    /* The engraved disc on the rock's top. */
    const disc = engravedDisc(DISC * 0.97, noise, time, scroll);
    disc.position.y = FLOOR - 0.03;
    pivot.add(disc);

    /* The five stones, each in its own holder so it can float, turn and settle on its own. */
    const holders: THREE.Group[] = [];
    const twist: number[] = [];
    const runes: THREE.MeshStandardMaterial[] = [];
    const glyphGlows: THREE.Sprite[] = [];
    for (let i = 0; i < STONES; i++) {
        const a = A0 + i * STEP;
        const holder = new THREE.Group();
        holder.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
        holder.rotation.y = Math.PI / 2 - a; // its +z, the outer face, looks out from the ring
        holder.userData.ry = holder.rotation.y;
        twist.push((hash(i, 77) - 0.5) * 2.4);
        runes.push(new THREE.MeshStandardMaterial({ color: 0x262a31, roughness: 0.85, emissive: GLOW, emissiveIntensity: 0 }));
        const glow = glowSprite(mats, 0x9fc4ff, 0.95, 0);
        glow.position.set(0, FLOOR + HEIGHTS[i]! * 0.48, STONE_D / 2 + 0.12);
        glow.visible = false;
        glyphGlows.push(glow);
        holder.add(glow);
        pivot.add(holder);
        holders.push(holder);
    }

    // Until the model has come (or if it never does) the disc, the light and the smoke hold the station alone.
    let ready = false;
    loadSet()
        .then((scene) => {
            const base = scene.getObjectByName("Base")!.clone();
            base.position.y = FLOOR;
            pivot.add(base);
            const set = (o: THREE.Object3D, rune?: THREE.Material) =>
                o.traverse((m) => {
                    if (!(m instanceof THREE.Mesh)) return;
                    m.castShadow = m.receiveShadow = true;
                    if (rune && (m.material as THREE.Material).name === "Rune") m.material = rune;
                });
            set(base);
            holders.forEach((h, i) => {
                const stone = scene.getObjectByName(`Stone${i}`)!.clone();
                stone.position.y = FLOOR;
                set(stone, runes[i]);
                h.add(stone);
            });
            ready = true;
        })
        .catch((e) => console.warn("about: henge.glb did not load", e));
    // The pointer over a stone: a box round it in its holder's space, the ray carried there from the station's.
    const stoneBox = new THREE.Box3(new THREE.Vector3(-0.42, FLOOR - 0.1, -0.22), new THREE.Vector3(0.42, FLOOR + 2.25, 0.22));
    const toLocal = new THREE.Matrix4();
    const local = new THREE.Ray();
    const hit = new THREE.Vector3();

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
    coal.position.set(0, FLOOR + 0.15, 0); // in the firebowl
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
            // Far from its moment a stone floats high and turned; it settles as its moment comes.
            const settle = smooth(clamp01(1 - (i - fc) / 1.4));
            const p = 1 - settle;
            const focus = Math.max(0, 1 - Math.abs(fc - i));
            rise[i] = p * 0.9;
            const h = holders[i]!;
            h.position.y = rise[i]! + hover[i]! * 0.12;
            h.rotation.y = (h.userData.ry as number) + p * twist[i]!;
            h.rotation.z = p * twist[i]! * 0.25;
            lit[i] = settle * Math.max(fc >= i ? 0.35 : 0.08, focus, close * 0.85);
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
        parts: [],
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
            // Glyphs flicker on noise, as igloo's electric rims do; the one under the pointer burns steady and full.
            for (let i = 0; i < STONES; i++) {
                hover[i]! += ((i === hovered ? 1 : 0) - hover[i]!) * 0.12;
                holders[i]!.position.y = rise[i]! + hover[i]! * 0.12;
                const l = Math.max(lit[i]! * (0.7 + 0.45 * noise2(now * 6, i * 7.3)), hover[i]!);
                runes[i]!.emissiveIntensity = l * 2.4;
                const g = glyphGlows[i]!;
                (g.material as THREE.SpriteMaterial).opacity = l * 0.55;
                g.visible = ready && l > 0.01;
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
        // The pointer over a stone: the nearest stone whose box the ray passes through.
        point: (ray) => {
            hovered = -1;
            if (!ray || !ready) return;
            group.updateMatrixWorld();
            let near = Infinity;
            for (let i = 0; i < STONES; i++) {
                toLocal.copy(holders[i]!.matrixWorld).invert().multiply(group.matrixWorld);
                if (!local.copy(ray).applyMatrix4(toLocal).intersectBox(stoneBox, hit)) continue;
                const d = hit.distanceTo(local.origin);
                if (d < near) {
                    near = d;
                    hovered = i;
                }
            }
        },
        hovered: () => hovered >= 0,
    };
}

