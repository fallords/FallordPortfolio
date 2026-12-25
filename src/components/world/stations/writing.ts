import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FLOOR, EMBER, Mats, Built, glowSprite, litMist, clamp01, smooth } from "../kit";
import { dais } from "../dais";
import { desk, gapLight, hewnMaterial } from "../masonry";
import { titlePage, textPages, edgeTexture, leafMaterial, bendPage, PAGE_N, PAGE_M } from "./writing-extra";

/*
 * One piece of writing: a large book open on a desk of cut stone, on the same lit stone floor as the stations before it,
 * a candle on an iron stand beside it. The pages are the piece's own: its title page on the left, its opening pages on
 * the right, large enough to read. Scrolling through the station turns them, each leaf bending as paper does. A press
 * on the book opens the piece. Everything but the candle's flicker and the pointer is a pure function of the scroll.
 */

const TILT = 0.35; // the slope of the desk, and so of the book on it
const LEAVES = 2; // leaves that turn while the reader scrolls
const PAGE_L = 0.52; // spine to fore-edge
const PAGE_D = 0.72; // head to tail
const TOP = 0.075; // the top of the blocks of pages at the gutter, in the book's own space
const STEP = 0.0014; // how far apart the turning leaves lie, so they never fight for the same depth
const turnAt = (i: number) => 0.14 + i * 0.4; // when leaf i starts to turn

/*
 * The bound book and the candle on its stand are modelled in Blender and fetched once for every piece. "Book" is in the
 * book's own space, its page blocks curved as a leaf lies at rest (bendPage), so the turning leaves lie on them.
 */
let model: Promise<THREE.Group> | null = null;
const load = () => (model ??= new GLTFLoader().loadAsync("/writing/lectern.glb").then((g) => g.scene));

export function tome(mats: Mats, seed: number, el: HTMLElement, phone: boolean): Built {
    const group = new THREE.Group();
    const floor = dais(phone);
    group.add(floor.mesh);

    // Darker than the other stones' tops, so the paper stands out on it.
    const stone = hewnMaterial({ frost: 0.1 });
    const { base, slab } = desk(phone);
    const foot = new THREE.Mesh(base, stone.mat);
    foot.position.y = FLOOR;
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.95, 0.56).translate(0, FLOOR + 0.52, 0), gapLight());
    group.add(foot, light);

    const book = new THREE.Group();
    // On the desk: the book's back on the desk's face, which slopes toward the reader.
    book.position.set(0, FLOOR + 1.27 + Math.cos(TILT) * 0.052, Math.sin(TILT) * 0.052);
    book.rotation.x = TILT;
    const top = new THREE.Mesh(slab, stone.mat);
    book.add(top);
    group.add(book);
    for (const m of [foot, top]) m.castShadow = m.receiveShadow = true;

    const H = phone ? 640 : 1024;
    // Two sides to each leaf, and the page left lying under them.
    const pages = textPages(H, seed * 10, el.dataset.text ?? "", LEAVES * 2 + 1);
    const paper = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, roughness: 1, bumpMap: mats.cloth, bumpScale: 0.4 });
    const ours: Record<string, THREE.Material> = {
        Leather: new THREE.MeshPhysicalMaterial({ color: seed === 2 ? 0x26362c : 0x4a2527, roughness: 0.85, sheen: 0.7, sheenColor: 0xc08a5a, sheenRoughness: 0.45, bumpMap: mats.cloth, bumpScale: 1.5 }),
        Brass: new THREE.MeshStandardMaterial({ color: seed === 2 ? 0x55595e : 0x8a6a3a, roughness: 0.45, metalness: 0.55 }),
        PaperL: paper(titlePage(H, seed, el.dataset)),
        PaperR: paper(pages[LEAVES * 2]!),
        PageEdge: new THREE.MeshStandardMaterial({ map: edgeTexture(), roughness: 1 }),
    };
    const leaves = Array.from({ length: LEAVES }, (_, i) => {
        const geo = new THREE.PlaneGeometry(1, 1, PAGE_N, PAGE_M);
        const mesh = new THREE.Mesh(geo, leafMaterial(pages[i * 2]!, pages[i * 2 + 1]!, mats.cloth));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false; // bent every frame: the bounds taken at the start are not its own
        mesh.visible = false; // until the book has come, or they would hang in the air
        book.add(mesh);
        return { geo, mesh, last: -1 };
    });

    // The candle, in the model beside the desk. Its flame and the light it gives are ours.
    const candle = new THREE.Group();
    candle.visible = false;
    const CX = 0.95;
    const CZ = -0.3;
    const CY = FLOOR + 1.24;
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
    const halo = glowSprite(mats, EMBER, 0.45, 0.8);
    const lamp = new THREE.PointLight(EMBER, 2, 4, 2);
    flame.position.set(CX, CY, CZ);
    halo.position.copy(flame.position);
    lamp.position.copy(flame.position);
    const mist = litMist(mats, [[CX, CY, CZ]], 1.3);
    candle.add(flame, halo, mist.points);
    group.add(candle, lamp);

    load()
        .then((scene) => {
            const part = (name: string) => {
                const o = scene.getObjectByName(name)!.clone();
                o.traverse((m) => {
                    if (!(m instanceof THREE.Mesh)) return;
                    m.castShadow = m.receiveShadow = true;
                    m.material = ours[(m.material as THREE.Material).name] ?? m.material;
                });
                return o;
            };
            book.add(part("Book"));
            for (const name of ["Stand", "Candle", "Wick"]) {
                const o = part(name);
                o.position.y = FLOOR - 0.2; // modelled on a step of its own
                candle.add(o);
            }
            candle.visible = true;
            leaves.forEach((l) => (l.mesh.visible = true));
        })
        // Without it the station is its stone desk, and the words beside it.
        .catch((e) => console.warn("writing: lectern.glb did not load", e));

    // The pointer over the book: a box round it, in its own space.
    const solid = new THREE.Box3(new THREE.Vector3(-0.6, -0.05, -0.4), new THREE.Vector3(0.6, 0.2, 0.4));
    const inv = new THREE.Matrix4();
    const ray = new THREE.Ray();
    book.updateMatrix();
    inv.copy(book.matrix).invert();
    let over = false;
    let hv = 0;
    let s = 0;
    let last = -1;
    return {
        group,
        parts: [],
        scrub: (amount) => (s = amount),
        point: (r) => (over = !!r && ray.copy(r).applyMatrix4(inv).intersectsBox(solid)),
        hovered: () => over,
        tick: (time) => {
            const dt = last < 0 || time <= last ? 0 : Math.min(0.05, time - last);
            last = time;
            // Under the pointer the next leaf rises higher in the candle's draught, and the stone's light with it.
            hv = dt ? hv + ((over ? 1 : 0) - hv) * (1 - Math.exp(-dt * 6)) : over ? 1 : 0;
            floor.uniforms.uTime.value = stone.uniforms.uTime.value = time;
            floor.uniforms.uLight.value = 1 + hv * 0.5;

            let stirring = true;
            leaves.forEach((leaf, i) => {
                const p = smooth(clamp01((s - turnAt(i)) / 0.36));
                const flutter = p === 0 && stirring ? (0.03 + hv * 0.16) * (0.6 + 0.4 * Math.sin(time * 1.6 + seed)) : 0;
                if (p === 0) stirring = false;
                const key = p * 10 + flutter;
                if (key === leaf.last) return;
                leaf.last = key;
                bendPage(leaf.geo, Math.PI * p, p, flutter, PAGE_L, PAGE_D, TOP + 0.0005 + (LEAVES - i + (2 * i - LEAVES) * p) * STEP);
            });

            // The candle: a flicker in two rhythms, and a lean.
            const f = 1 + Math.sin(time * 12 + seed) * 0.08 + Math.sin(time * 19.3) * 0.04 + Math.sin(time * 3.1) * 0.05;
            lamp.intensity = candle.visible ? 2 * f : 0;
            halo.scale.setScalar(0.45 * f);
            mist.tick(time, 0.18 * f);
            flame.scale.set(0.9 + f * 0.1, 2.4 * f, 0.9 + f * 0.1);
            flame.position.x = CX + Math.sin(time * 2.3) * 0.006;
        },
    };
}
