import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { hash } from "../kit";

/*
 * What the works' crystals are made of: a chunky, chipped shard of rock crystal per project (a convex hull of points
 * laid round an uneven prism, its foot broken and its top sheared off), the ice maps baked for it (public/works, made
 * by scratchpad/works/bake_ice.py: chipped facets, fine fractures, streaks, frost grain), and the "+" markers with
 * hairlines shown on hover.
 */

let maps: { normal: THREE.Texture; rough: THREE.Texture } | null = null;

/** The ice maps, loaded once and shared by the three crystals. */
export function iceMaps() {
    if (maps) return maps;
    const loader = new THREE.TextureLoader();
    const tile = (t: THREE.Texture) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        return t;
    };
    maps = { normal: tile(loader.load("/works/ice-normal.webp")), rough: tile(loader.load("/works/ice-rough.webp")) };
    return maps;
}

export type CrystalSpec = {
    /** Height, foot radius, sides of the prism, how much narrower the top is. */
    h: number;
    r: number;
    sides: number;
    taper: number;
    /** The slope of the sheared top across x and z. */
    shear: [number, number];
    /** Corners knocked off by flat fracture planes. */
    chips: number;
};

/**
 * The crystal: points round an uneven prism (each side its own reach, stepped a little at every level so the hull
 * breaks the long faces into several), a scatter of points for a broken foot, a ring on a tilted plane for the
 * sheared top, a few corners cut flat, all wrapped by a convex hull; then every hull face divided finely and chipped
 * (below) into a few thousand small flat facets. Each gets uv in its own plane so the ice maps lie on it unstretched.
 */
export function crystalGeometry(spec: CrystalSpec, seed: number) {
    const { h, r, sides, taper } = spec;
    const pts: THREE.Vector3[] = [];
    const ang: number[] = [];
    const reach: number[] = [];
    for (let i = 0; i < sides; i++) {
        ang.push(((i + (hash(i, seed, 1) - 0.5) * 0.55) / sides) * Math.PI * 2);
        reach.push(r * (0.78 + hash(i, seed, 2) * 0.36));
    }
    const width = (y: number) => 1 - taper * (y / h + 0.5);
    [-0.4, -0.26, -0.11, 0.04, 0.19, 0.32].forEach((f, L) => {
        const y = f * h;
        for (let i = 0; i < sides; i++) {
            const a = ang[i]! + (hash(i, seed + L, 3) - 0.5) * 0.12;
            const rr = reach[i]! * width(y) * (0.9 + hash(i, seed + L, 4) * 0.16);
            pts.push(new THREE.Vector3(Math.cos(a) * rr, y + (hash(i, seed + L, 5) - 0.5) * 0.12, Math.sin(a) * rr));
        }
    });
    // The sheared top: a ring on a tilted plane, a little rough.
    const [sx, sz] = spec.shear;
    for (let i = 0; i < sides; i++) {
        const rr = reach[i]! * width(h / 2) * (0.78 + hash(i, seed, 6) * 0.14);
        const x = Math.cos(ang[i]!) * rr;
        const z = Math.sin(ang[i]!) * rr;
        pts.push(new THREE.Vector3(x, h / 2 - sx * x - sz * z + (hash(i, seed, 7) - 0.5) * 0.06, z));
    }
    // The broken foot: points scattered through the last stretch, so the hull closes in many small facets.
    for (let i = 0; i < 18; i++) {
        const a = hash(i, seed, 8) * Math.PI * 2;
        const rr = r * (0.25 + hash(i, seed, 9) * 0.6);
        pts.push(new THREE.Vector3(Math.cos(a) * rr, -h / 2 + hash(i, seed, 10) * 0.35 * (rr / r), Math.sin(a) * rr));
    }
    // Corners knocked off: everything past a plane falls onto it, a fresh flat chip.
    for (let k = 0; k < spec.chips; k++) {
        const n = new THREE.Vector3(hash(k, seed, 11) - 0.5, (hash(k, seed, 12) - 0.5) * 1.4, hash(k, seed, 13) - 0.5).normalize();
        const far = Math.max(...pts.map((p) => p.dot(n)));
        const c = far * (0.82 + hash(k, seed, 14) * 0.1);
        for (const p of pts) {
            const d = p.dot(n) - c;
            if (d > 0) p.addScaledVector(n, -d);
        }
    }
    const hull = new ConvexGeometry(pts);
    hull.center();
    const hp = hull.attributes.position as THREE.BufferAttribute;
    const hn = hull.attributes.normal as THREE.BufferAttribute;
    const faces = hp.count / 3;

    // Chips: patches of the skin sheared off flat, each a plane a little under the surface, tilted off it, reaching
    // only so far. Inside its reach the skin drops onto the plane; at the edge of the reach it steps back up, so the
    // faces break into small planar chips with stepped fractures between them, as igloo's ice does.
    const chips: number[][] = [];
    const a = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let k = 0; k < 46; k++) {
        const f = Math.floor(hash(k, seed, 16) * faces) * 3;
        const w0 = hash(k, seed, 17);
        const w1 = hash(k, seed, 18) * (1 - w0);
        a.fromBufferAttribute(hp, f).multiplyScalar(1 - w0 - w1);
        a.addScaledVector(new THREE.Vector3().fromBufferAttribute(hp, f + 1), w0).addScaledVector(new THREE.Vector3().fromBufferAttribute(hp, f + 2), w1);
        n.fromBufferAttribute(hn, f);
        n.add(new THREE.Vector3(hash(k, seed, 19) - 0.5, hash(k, seed, 20) - 0.5, hash(k, seed, 21) - 0.5).multiplyScalar(0.7)).normalize();
        const depth = 0.02 + hash(k, seed, 22) * 0.06;
        chips.push([n.x, n.y, n.z, a.dot(n) - depth, a.x, a.y, a.z, 0.16 + hash(k, seed, 23) * 0.3]);
    }
    const carve = (p: THREE.Vector3) => {
        for (const [nx, ny, nz, c, cx, cy, cz, reach] of chips) {
            if ((p.x - cx!) ** 2 + (p.y - cy!) ** 2 + (p.z - cz!) ** 2 > reach! * reach!) continue;
            const d = p.x * nx! + p.y * ny! + p.z * nz! - c!;
            if (d > 0) p.set(p.x - nx! * d, p.y - ny! * d, p.z - nz! * d);
        }
        return p;
    };

    // Each hull face divided into a grid of the same count, so neighbouring faces meet point for point and carving
    // (a function of position alone) leaves no cracks between them.
    const N = 7;
    const out: number[] = [];
    const face: number[] = [];
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const at = (i: number, j: number) => new THREE.Vector3().copy(a).addScaledVector(b, i / N).addScaledVector(c, j / N);
    for (let f = 0; f < faces; f++) {
        a.fromBufferAttribute(hp, f * 3);
        b.fromBufferAttribute(hp, f * 3 + 1).sub(a);
        c.fromBufferAttribute(hp, f * 3 + 2).sub(a);
        const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => {
            for (const v of [p, q, r]) out.push(...carve(v).toArray());
            face.push(f);
        };
        for (let i = 0; i < N; i++)
            for (let j = 0; i + j < N; j++) {
                tri(at(i, j), at(i + 1, j), at(i, j + 1));
                if (i + j + 1 < N) tri(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
            }
    }
    hull.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
    g.computeVertexNormals(); // unindexed: one flat normal per triangle, so every chip is a crisp plane
    const pos = g.attributes.position as THREE.BufferAttribute;
    const nrm = g.attributes.normal as THREE.BufferAttribute;
    const uv = new Float32Array(pos.count * 2);
    const u = new THREE.Vector3();
    const v = new THREE.Vector3();
    const p = new THREE.Vector3();
    const D = 0.55; // the maps' tile is a little under two units of ice
    for (let i = 0; i < pos.count; i += 3) {
        n.fromBufferAttribute(nrm, i);
        // The face's own axes, with its "up" kept as near the crystal's up as the face allows, so the streaks run along the prism.
        u.set(0, 1, 0).cross(n);
        if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
        u.normalize();
        v.crossVectors(n, u);
        const off = hash(face[i / 3]!, seed, 15) * 7; // each hull face starts somewhere else on the tile
        for (let j = 0; j < 3; j++) {
            p.fromBufferAttribute(pos, i + j);
            uv.set([p.dot(u) * D + off, p.dot(v) * D + off * 0.7], (i + j) * 2);
        }
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
}

let env: THREE.Texture | null = null;

/** A studio's light (RoomEnvironment: pale walls, a few bright panels) for the ice's reflections only, made once. */
export function iceEnv(renderer: THREE.WebGLRenderer) {
    if (env) return env;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    env = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    return env;
}

const viewport = new THREE.Vector4();

/**
 * Markers round the crystal on hover: a thin "+" that turns and grows into place one after another, a roman numeral
 * beside it, and hairlines joining them (igloo's plexus). `set(hover, reach)`: hover 0..1 plays the markers and lines
 * in; reach 0..1 (the scroll) lays out a share of the lines on its own, fainter.
 */
export function plexusMarks(at: THREE.Vector3[], links: [number, number][]) {
    const n = at.length;
    const atlas = document.createElement("canvas");
    atlas.width = 64 * n;
    atlas.height = 64;
    const ctx = atlas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.font = "500 14px ui-monospace, monospace";
    ctx.textBaseline = "middle";
    const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
    for (let i = 0; i < n; i++) ctx.fillText(roman[i] ?? "", i * 64 + 42, 18);
    const tex = new THREE.CanvasTexture(atlas);
    const geo = new THREE.BufferGeometry().setFromPoints(at);
    geo.setAttribute("aIdx", new THREE.Float32BufferAttribute(at.map((_, i) => i), 1));
    const uniforms = {
        uHover: { value: 0 },
        uSize: { value: 0.3 },
        uHalfH: { value: 400 },
        uCount: { value: n },
        uAtlas: { value: tex },
    };
    const mat = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: /* glsl */ `
            attribute float aIdx;
            uniform float uHover;
            uniform float uSize;
            uniform float uHalfH;
            varying float vP;
            varying float vIdx;
            void main() {
                vP = clamp(uHover * 1.8 - aIdx * 0.12, 0.0, 1.0);
                vIdx = aIdx;
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * mvPosition;
                gl_PointSize = uSize * vP * projectionMatrix[1][1] * uHalfH / -mvPosition.z;
            }`,
        fragmentShader: /* glsl */ `
            uniform sampler2D uAtlas;
            uniform float uCount;
            varying float vP;
            varying float vIdx;
            void main() {
                if (vP <= 0.0) discard;
                vec2 q = gl_PointCoord - 0.5;
                float a = mix(1.3, 0.0, vP);
                q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
                float plus = max(step(abs(q.x), 0.012) * step(abs(q.y), 0.11), step(abs(q.y), 0.012) * step(abs(q.x), 0.11));
                float text = texture2D(uAtlas, vec2((vIdx + gl_PointCoord.x) / uCount, 1.0 - gl_PointCoord.y)).a;
                float alpha = max(plus, text * smoothstep(0.6, 1.0, vP));
                if (alpha < 0.01) discard;
                gl_FragColor = vec4(vec3(1.0), alpha);
            }`,
    });
    const points = new THREE.Points(geo, mat);
    points.renderOrder = 10;
    points.frustumCulled = false;
    points.onBeforeRender = (renderer) => {
        renderer.getCurrentViewport(viewport);
        uniforms.uHalfH.value = viewport.w / 2;
    };
    const seg: number[] = [];
    for (const [a, b] of links) seg.push(at[a]!.x, at[a]!.y, at[a]!.z, at[b]!.x, at[b]!.y, at[b]!.z);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    lines.renderOrder = 10;
    lines.frustumCulled = false;
    const group = new THREE.Group();
    group.add(points, lines);
    group.visible = false;
    return {
        group,
        set: (hover: number, reach: number) => {
            uniforms.uHover.value = hover;
            points.visible = hover > 0.005;
            // Joined one after another: as the markers come in, or as the reader scrolls through the station.
            const share = Math.max(hover * 1.3 - 0.2, reach * 0.8);
            lineMat.opacity = Math.max(hover * 0.7, reach * 0.25);
            lineGeo.setDrawRange(0, Math.round(Math.max(0, Math.min(1, share)) * links.length) * 2);
            group.visible = hover > 0.005 || reach > 0.02;
        },
    };
}
