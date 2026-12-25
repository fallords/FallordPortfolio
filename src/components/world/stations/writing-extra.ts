import * as THREE from "three";
import { letThrough, hash } from "../kit";

/*
 * What the open book is made of besides its meshes: its pages, set as a printed piece is (the title page, then the
 * piece's own text), the edge of a block of pages, and the shape of a leaf part way through being turned.
 */

const INK = "#2e231a";
const SERIF = 'Georgia, "Times New Roman", serif';

/** A sheet of old paper to print on, as tall as `H`, in the shape of the book's pages. */
function sheet(H: number, seed: number) {
    const canvas = document.createElement("canvas");
    const W = Math.round(H * 0.722);
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#cdc9be";
    ctx.fillRect(0, 0, W, H);
    // Foxing: a few faint stains, so the page is old.
    for (let i = 0; i < 16; i++) {
        ctx.fillStyle = `rgba(120,90,50,${0.02 + hash(i, seed, 9) * 0.035})`;
        ctx.beginPath();
        ctx.arc(hash(i, seed, 1) * W, hash(i, seed, 2) * H, (0.02 + hash(i, seed, 3) * 0.1) * H, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.fillStyle = INK;
    ctx.textBaseline = "alphabetic";
    return { canvas, ctx, W, H };
}

function print(canvas: HTMLCanvasElement, flip: boolean) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    // The model's UVs are glTF's, upside down to a canvas texture's.
    tex.flipY = flip;
    return tex;
}

/** Words into lines no wider than `max`, in the font already set. */
function wrapped(ctx: CanvasRenderingContext2D, text: string, max: number) {
    const out: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(next).width > max) {
            out.push(line);
            line = word;
        } else line = next;
    }
    if (line) out.push(line);
    return out;
}

/** The title page: what it is and when, the title, its second line, and whose it is. */
export function titlePage(H: number, seed: number, d: DOMStringMap) {
    const { canvas, ctx, W } = sheet(H, seed);
    const m = W * 0.12;
    ctx.font = `${H * 0.022}px ${SERIF}`;
    ctx.fillText((d.kind ?? "").toUpperCase(), m, H * 0.1);
    ctx.textAlign = "right";
    ctx.fillText(d.year ?? "", W - m, H * 0.1);
    ctx.textAlign = "left";
    ctx.fillRect(m, H * 0.116, W - m * 2, 1.5);
    let y = H * 0.25;
    ctx.font = `bold ${H * 0.05}px ${SERIF}`;
    for (const l of wrapped(ctx, d.label ?? "", W - m * 2)) {
        ctx.fillText(l, m, y);
        y += H * 0.06;
    }
    y += H * 0.012;
    ctx.font = `${H * 0.027}px ${SERIF}`;
    for (const l of wrapped(ctx, d.subtitle ?? "", W - m * 2)) {
        ctx.fillText(l, m, y);
        y += H * 0.037;
    }
    ctx.fillRect(m, H * 0.875, W - m * 2, 1.5);
    ctx.font = `${H * 0.027}px ${SERIF}`;
    ctx.fillText("Fadhlan Bani Nugraha", m, H * 0.915);
    return print(canvas, false);
}

/**
 * The first `n` pages of the piece itself, justified, in a size that can be read when the camera stands over the book.
 * The last one is printed for the model's own page (see print).
 */
export function textPages(H: number, seed: number, text: string, n: number) {
    const size = H * 0.029;
    const lead = size * 1.42;
    const ROWS = Math.floor((H * 0.8) / lead);
    const probe = sheet(8, 0).ctx;
    probe.font = `${size}px ${SERIF}`;
    const W = Math.round(H * 0.722);
    const m = W * 0.12;
    const width = W - m * 2;
    // Every line of the text, with whether it closes its paragraph (set ragged) and opens one (indented).
    const lines = text.split("\n").flatMap((par) => {
        const ls = wrapped(probe, `\u2003${par}`, width);
        return ls.map((t, i) => ({ t, end: i === ls.length - 1 }));
    });
    return Array.from({ length: n }, (_, k) => {
        const { canvas, ctx } = sheet(H, seed + k + 1);
        ctx.font = `${size}px ${SERIF}`;
        lines.slice(k * ROWS, (k + 1) * ROWS).forEach(({ t, end }, i) => {
            const y = H * 0.1 + i * lead;
            if (end) return ctx.fillText(t, m, y);
            const words = t.split(" ");
            const gap = (width - words.reduce((a, w) => a + ctx.measureText(w).width, 0)) / Math.max(1, words.length - 1);
            let x = m;
            for (const w of words) {
                ctx.fillText(w, x, y);
                x += ctx.measureText(w).width + gap;
            }
        });
        ctx.textAlign = "center";
        ctx.fillText(String(k + 1), W / 2, H * 0.95);
        return print(canvas, k < n - 1);
    });
}

/** The fore-edge of a block of pages: fine lines of paper, a little uneven. */
export function edgeTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    for (let y = 0; y < 64; y++) {
        const v = 196 + Math.round(hash(y, 3) * 30);
        ctx.fillStyle = `rgb(${v},${v - 7},${v - 20})`;
        ctx.fillRect(0, y, 8, 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

/** A leaf printed on both sides: `front` looks up while it lies on the right, `back` once it has been turned over. */
export function leafMaterial(front: THREE.Texture, back: THREE.Texture, bump: THREE.Texture) {
    const mat = new THREE.MeshStandardMaterial({ map: front, roughness: 1, bumpMap: bump, bumpScale: 0.4, side: THREE.DoubleSide });
    mat.userData.back = back; // where World.tsx finds it to send it to the card ahead of time
    mat.onBeforeCompile = (sh) => {
        letThrough(sh, 1.5); // the candle shows through a page as it turns
        sh.uniforms.tBack = { value: back };
        sh.fragmentShader =
            "uniform sampler2D tBack;\n" +
            sh.fragmentShader.replace(
                "#include <map_fragment>",
                "diffuseColor *= gl_FrontFacing ? texture2D(map, vMapUv) : texture2D(tBack, vec2(1.0 - vMapUv.x, vMapUv.y));",
            );
    };
    mat.customProgramCacheKey = () => "book-leaf";
    return mat;
}

export const PAGE_N = 16; // segments from spine to fore-edge
export const PAGE_M = 4; // segments from head to tail

/**
 * Lays a page (a PlaneGeometry of PAGE_N x PAGE_M segments) out from the spine along its turning curve. `a` is how
 * far over it is (0 lying right, PI lying left) and `p` how far through its turn: mid-turn the fore-edge trails behind
 * the spine and the lower corner leads, so the page bends as paper does instead of flipping like a board. `lift` raises
 * the fore-edge a little (the draught over the next page).
 */
export function bendPage(geo: THREE.BufferGeometry, a: number, p: number, lift: number, len: number, depth: number, base: number) {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const du = len / PAGE_N;
    const mid = Math.sin(Math.PI * p);
    const curl = Math.cos(a) * 0.3;
    for (let iy = 0; iy <= PAGE_M; iy++) {
        const tz = iy / PAGE_M - 0.5;
        const z = tz * depth;
        let x = 0;
        let y = base;
        for (let ix = 0; ix <= PAGE_N; ix++) {
            pos.setXYZ(iy * (PAGE_N + 1) + ix, x, y, z);
            const k = (ix + 0.5) / PAGE_N;
            const th = a + curl * (1 - k) ** 3 - mid * 0.95 * k ** 1.3 + mid * 0.7 * tz * k + lift * k * k;
            x += Math.cos(th) * du;
            y += Math.sin(th) * du;
        }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
}
