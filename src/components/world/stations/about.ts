import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FLOOR, hash, smooth, clamp01, noise2, Mats, Built, glowSprite } from "../kit";
import { dais } from "../dais";
import { litPoints } from "./about-extra";

/*
 * What I do: five standing stones, one per craft (code, design, systems, AI, hardware), on a round stone floor with
 * light in its steps (dais.ts), round a small cold light. Scrolling through the station turns the floor and the stones
 * on it, a stone at a time, to bring each to the front, its glyph lighting as it comes. It is all a pure function of s,
 * so it runs backwards too. The clock (tick) only adds what lives on its own, and the pointer: the glyph under it burns
 * full.
 */

const STONES = 5;
const STEP = (Math.PI * 2) / STONES;
const A0 = Math.PI / 2; // the first stone stands at the front, toward the camera
const R = 1.9; // radius of the ring of stones
const CZ = -0.4; // the henge's centre, a little back, where the camera looks
const STONE_D = 0.38;
/** Each stone's height in the model; its glyph is cut at a little under half of it. */
const HEIGHTS = [2.05, 1.92, 2.2, 1.98, 2.1];
const STONE = 0x9299a3;
const GLOW = new THREE.Color(0.7, 0.8, 1.0);

/*
 * The stones are modelled in Blender (public/about/henge.glb): weathered granite with the glyphs chiselled in as V-cuts,
 * moss in the hollows and frost on the tops baked to textures. "Stone0".."Stone4" each stand at their own origin, the
 * outer face toward +z. The cuts' faces carry the material "Rune", so each stone can light its own glyph. Fetched once
 * for the page. (Its "Base", the rock they once stood on, is not used.)
 */
let henge: Promise<THREE.Group> | null = null;
const loadSet = () => (henge ??= new GLTFLoader().loadAsync("/about/henge.glb").then((g) => g.scene));

/* ------------------------------------------------------------------ the station */

export function circle(mats: Mats, phone: boolean): Built {
    const group = new THREE.Group();
    // pivot turns with the scroll (the world itself sets group.rotation for dragging); still holds what does not turn.
    const pivot = new THREE.Group();
    const still = new THREE.Group();
    pivot.position.z = still.position.z = CZ;
    group.add(pivot, still);

    /* What the scroll sets (scrub) and the clock reads (tick). */
    const lit = new Float32Array(STONES);
    const hover = new Float32Array(STONES); // eased toward 1 while the pointer is over the stone
    let hovered = -1;
    let theta = 0;

    const floor = dais(phone);
    pivot.add(floor.mesh);

    /* The five stones, each in its own holder at its place round the ring. */
    const holders: THREE.Group[] = [];
    const runes: THREE.MeshStandardMaterial[] = [];
    const glyphGlows: THREE.Mesh[] = [];
    const glowGeo = new THREE.PlaneGeometry(0.95, 0.95);
    for (let i = 0; i < STONES; i++) {
        const a = A0 + i * STEP;
        const holder = new THREE.Group();
        holder.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
        holder.rotation.y = Math.PI / 2 - a; // its +z, the outer face, looks out from the ring
        runes.push(new THREE.MeshStandardMaterial({ color: 0x262a31, roughness: 0.85, emissive: GLOW, emissiveIntensity: 0 }));
        // Flat on the stone's face: a sprite turned to the camera would cut into the leaning view of it.
        const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: mats.soft, color: 0x9fc4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
        glow.position.set(0, FLOOR + HEIGHTS[i]! * 0.48, STONE_D / 2 + 0.12);
        glow.visible = false;
        glyphGlows.push(glow);
        holder.add(glow);
        pivot.add(holder);
        holders.push(holder);
    }

    // Until the model has come (or if it never does) the floor and the light hold the station alone.
    let ready = false;
    loadSet()
        .then((scene) => {
            const set = (o: THREE.Object3D, rune?: THREE.Material) =>
                o.traverse((m) => {
                    if (!(m instanceof THREE.Mesh)) return;
                    m.castShadow = m.receiveShadow = true;
                    const mat = m.material as THREE.MeshStandardMaterial;
                    if (rune && mat.name === "Rune") m.material = rune;
                    else mat.color.set(STONE); // the baked granite is paler than the keep's stone: brought down to it
                });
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

    /* A cold light at the middle: a small ball of motes, as igloo's particle cloud. */
    const core = new THREE.PointLight(0xcfe0ff, 5, 6, 2);
    core.position.set(0, FLOOR + 0.6, 0);
    const coreGlow = glowSprite(mats, 0xbcd4ff, 1.1, 0.4);
    coreGlow.position.copy(core.position);
    const CORE = 150;
    const motes = litPoints(CORE);
    still.add(core, coreGlow, motes.points);

    const scrub = (s: number) => {
        // fc: which stone is at the front (0..4). The ring turns a stone at a time, pausing as each comes round.
        const fc = clamp01((s - 0.04) / 0.84) * (STONES - 1);
        const step = Math.min(STONES - 1, Math.floor(fc));
        theta = (step + smooth(smooth(fc - step))) * STEP;
        pivot.rotation.y = theta;
        const close = smooth(clamp01((s - 0.9) / 0.1));
        for (let i = 0; i < STONES; i++) {
            // Dark until its moment, full at the front, then left glowing; all of them together at the end.
            const focus = Math.max(0, 1 - Math.abs(fc - i));
            lit[i] = Math.max(fc >= i ? 0.35 : 0.08, focus, close * 0.85);
        }
    };
    scrub(0);

    return {
        group,
        parts: [],
        scrub,
        tick: (now) => {
            floor.uniforms.uTime.value = now;
            const f = 1 + Math.sin(now * 7) * 0.06 + Math.sin(now * 13.1) * 0.04;
            core.intensity = 5 * f;
            coreGlow.scale.setScalar(1.1 * f);
            // Glyphs flicker on noise, as igloo's electric rims do; the one under the pointer burns steady and full.
            for (let i = 0; i < STONES; i++) {
                hover[i]! += ((i === hovered ? 1 : 0) - hover[i]!) * 0.12;
                const l = Math.max(lit[i]! * (0.7 + 0.45 * noise2(now * 6, i * 7.3)), hover[i]!);
                runes[i]!.emissiveIntensity = l * 2.4;
                const g = glyphGlows[i]!;
                (g.material as THREE.MeshBasicMaterial).opacity = l * 0.55;
                g.visible = ready && l > 0.01;
            }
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

