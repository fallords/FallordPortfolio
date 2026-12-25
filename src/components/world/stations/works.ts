import * as THREE from "three";
import { Mats, Built, smooth, clamp01, FLOOR } from "../kit";
import { CrystalSpec, iceMaps, iceEnv, crystalGeometry, plexusMarks } from "./works-extra";

/*
 * The works: one relic per project, a single shard of clear rock crystal floating in the mist, as igloo's portfolio
 * floats a block of ice per piece. Seed 1 is a tall slender shard, seed 2 a broad one sheared steeply, seed 3 a squat
 * one with a seven-sided body.
 *
 * World rolls the relics through the frame between projects and owns the returned group's position and tilt, so all
 * of the relic's own motion is on an inner pivot. Scrolling through the station (scrub, s 0..1) turns the crystal
 * slowly and lays the hairlines round it; under the pointer a fine net of triangles comes up over its faces, as on
 * igloo's ice, "+" markers with numerals turn in round it and the hairlines join them.
 */

/** Each crystal's measure. */
function specOf(seed: number): CrystalSpec {
    if (seed === 2) return { h: 2.5, r: 0.88, sides: 5, taper: 0.12, shear: [0.55, -0.2], chips: 4 };
    if (seed === 3) return { h: 2.4, r: 0.85, sides: 7, taper: 0.2, shear: [-0.3, 0.35], chips: 5 };
    return { h: 2.8, r: 0.72, sides: 6, taper: 0.18, shear: [-0.4, 0.25], chips: 3 };
}

export function relic(_mats: Mats, seed: number, phone = false): Built {
    const spec = specOf(seed);
    const mid = FLOOR + 1.45;
    const group = new THREE.Group();
    // pivot carries all the relic's own motion; World moves `group` itself.
    const pivot = new THREE.Group();
    pivot.position.y = mid;
    group.add(pivot);

    const { normal, rough } = iceMaps();
    const geo = crystalGeometry(spec, seed);
    // Clear ice, only faintly blue in its depth: real refraction of the mist behind it, a
    // spectral fringe at the edges (dispersion), the baked chips and fractures in the normal and roughness (clear on
    // most faces, frosted in patches), and a smooth clearcoat over them so every flat chip flashes as it turns.
    const mat = new THREE.MeshPhysicalMaterial({
        color: phone ? 0x4d6485 : 0xf6f9fc, // see-through ice without refraction: dark in itself, bright only where it reflects
        metalness: 0,
        roughness: 0.32,
        roughnessMap: rough,
        normalMap: normal,
        normalScale: new THREE.Vector2(1.5, 1.5),
        // On a phone no real refraction (it draws the whole scene again each frame): clear see-through ice instead.
        transmission: phone ? 0 : 1,
        transparent: phone,
        opacity: phone ? 0.62 : 1,
        thickness: 1.2,
        ior: 1.45,
        dispersion: phone ? 0 : 0.35,
        attenuationColor: new THREE.Color(0x83a1c5),
        attenuationDistance: 7,
        envMapIntensity: phone ? 1.6 : 1.3,
        specularIntensity: 1,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        // The thin melt on its faces breaks the light into faint colours, as oil does on water.
        iridescence: 0.6,
        iridescenceIOR: 1.35,
        iridescenceThicknessRange: [180, 420],
        emissive: new THREE.Color(0xa9bfdb),
        emissiveIntensity: 0,
    });
    const crystal = new THREE.Mesh(geo, mat);
    // The world has no environment of its own; the ice gets a studio's light to reflect (the PMREM needs the renderer).
    // Made while the stage warms up, or, if the reader is there first, on the first frame it is drawn.
    const light = (renderer: THREE.WebGLRenderer) => {
        if (mat.envMap) return;
        mat.envMap = iceEnv(renderer);
        mat.needsUpdate = true;
    };
    crystal.userData.ready = light;
    crystal.onBeforeRender = light;
    pivot.add(crystal);

    // The crystal's arrises as faint hairlines, so its cut reads crisply against the mist.
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    pivot.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 35), edgeMat));

    // Under the pointer, a fine net of triangles over its faces: the crystal's own triangles as hairlines, on a shell a
    // hair outside it so they never sink into the faces, lit only where the pointer is and where it has just been (a
    // trail that fades, as igloo's frost follows the pointer), each little triangle flickering on in its own moment.
    const TRAIL = 8;
    const trail = Array.from({ length: TRAIL }, () => new THREE.Vector4(0, 0, 0, 0));
    const netMat = new THREE.ShaderMaterial({
        uniforms: { uTrail: { value: trail }, uTime: { value: 0 }, uHit: { value: new THREE.Vector3() }, uR: { value: 0 } },
        transparent: true,
        depthWrite: false,
        vertexShader: `
varying vec3 vP;
void main() {
    vP = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
        fragmentShader: `
uniform vec4 uTrail[${TRAIL}];
uniform float uTime;
uniform vec3 uHit;
uniform float uR;
varying vec3 vP;
float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
    float a = 0.0;
    for (int i = 0; i < ${TRAIL}; i++) {
        float d = distance(vP, uTrail[i].xyz);
        // A ring running out from each point as it is laid, over a lit patch that shrinks as the point fades.
        float r = uTrail[i].w;
        float lit = 1.0 - smoothstep(0.08, 0.1 + 0.5 * r, d);
        float wave = smoothstep(0.06, 0.0, abs(d - (1.0 - r) * 0.8)) * r;
        a = max(a, r * lit + wave * 0.8);
    }
    // While the pointer stays, the net spreads out from it over the whole crystal, a bright front running ahead,
    // and draws back into it when the pointer leaves; each little triangle comes on as the front reaches it.
    float cell = h(floor(vP * 14.0));
    float dc = distance(vP, uHit) + cell * 0.18;
    float cover = 1.0 - smoothstep(uR - 0.3, uR, dc);
    float front = (1.0 - smoothstep(0.0, 0.14, abs(dc - uR))) * step(0.02, uR);
    a = max(a, cover * 0.45 + front * 0.95);
    // Each little triangle (its cell) flickers on and off at its own rate.
    a *= 0.55 + 0.45 * step(0.3, fract(cell * 7.13 + uTime * (0.6 + cell)));
    if (a < 0.004) discard;
    gl_FragColor = vec4(vec3(1.0), a * 0.6);
}`,
    });
    // Under the net, the ice itself frosts over round the pointer: a pale glow in the faces that spreads with the net.
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uHit = netMat.uniforms.uHit!;
        shader.uniforms.uR = netMat.uniforms.uR!;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vIce;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvIce = position;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vIce;\nuniform vec3 uHit;\nuniform float uR;")
            .replace(
                "#include <emissivemap_fragment>",
                "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.78, 0.86, 1.0) * (1.0 - smoothstep(0.0, 0.15 + uR * 0.5, distance(vIce, uHit))) * min(uR * 2.5, 1.0) * 0.3;",
            )
            // The sun's glint, held down: let free, its bloom hides the whole crystal as a facet turns into it.
            .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.5));");
    };
    // Where the pointer meets the faces, found against the crystal's own triangles (in the pivot's space).
    const tri = geo.attributes.position as THREE.BufferAttribute;
    const ta = new THREE.Vector3();
    const tb = new THREE.Vector3();
    const tc = new THREE.Vector3();
    const at = new THREE.Vector3();
    const at2 = new THREE.Vector3();
    const tmpV = new THREE.Vector3();
    let lead = 0;
    let last = -1;
    const meet = (r: THREE.Ray, out: THREE.Vector3) => {
        let best = Infinity;
        for (let i = 0; i < tri.count; i += 3) {
            ta.fromBufferAttribute(tri, i);
            tb.fromBufferAttribute(tri, i + 1);
            tc.fromBufferAttribute(tri, i + 2);
            if (r.intersectTriangle(ta, tb, tc, true, at)) {
                const d = at.distanceToSquared(r.origin);
                if (d < best) {
                    best = d;
                    out.copy(at);
                }
            }
        }
        return best < Infinity;
    };
    const net = new THREE.LineSegments(new THREE.WireframeGeometry(geo), netMat);
    net.scale.setScalar(1.004);
    net.visible = false;
    pivot.add(net);

    const box = geo.boundingBox!;
    // The plexus: a few of the crystal's corners on the side facing the camera, and two points off in the mist,
    // joined round in order and across.
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const corners: THREE.Vector3[] = [];
    for (let i = 0; i < pos.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(pos, i);
        if (p.z > 0.1 && corners.every((c) => c.distanceTo(p) > 0.45)) corners.push(p);
    }
    corners.sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
    const nodes = corners.filter((_, i) => i % Math.max(1, Math.floor(corners.length / 6)) === 0).slice(0, 6);
    const out = box.max.x + 0.5;
    nodes.push(new THREE.Vector3(out, box.max.y * 0.55, 0.3), new THREE.Vector3(-out, box.min.y * 0.4, 0.2));
    const m = nodes.length;
    const links: [number, number][] = [];
    for (let i = 0; i < m - 2; i++) links.push([i, (i + 1) % (m - 2)]);
    links.push([0, m - 2], [Math.floor((m - 2) / 2), m - 1], [1, Math.min(m - 3, 3)]);
    const plexus = plexusMarks(nodes, links);
    pivot.add(plexus.group);

    const lean = seed === 2 ? -1 : 1;
    let s = 0;
    let hover = 0;

    // World hands the pointer in the station group's space; the crystal lives in the pivot, so the ray
    // is carried through the pivot's own transform only (no world matrices, which World may not have updated yet).
    const inv = new THREE.Matrix4();
    const hit = box.clone().expandByScalar(-0.06);
    const ray = new THREE.Ray();
    const local = new THREE.Ray();
    let aiming = false;
    let over = false;

    return {
        group,
        parts: [],
        scrub: (v) => {
            s = v;
        },
        point: (r) => {
            aiming = !!r;
            if (r) ray.copy(r);
        },
        hovered: () => over,
        tick: (time, t) => {
            // A slow turn through the stretch, with a slower sway and bob of its own.
            // Scrolling does not turn it: only a slow sway of its own.
            pivot.rotation.y = -0.35 + Math.sin(time * 0.18 + seed) * 0.08;
            pivot.rotation.z = 0.07 * lean;
            pivot.rotation.x = 0.05 + Math.sin(time * 0.3 + seed) * 0.025;
            pivot.position.y = mid + Math.sin(time * 0.6 + seed) * 0.05;

            // Over the crystal: the pointer's ray against its box, a little inside, in the pivot's space.
            pivot.updateMatrix();
            if (aiming) local.copy(ray).applyMatrix4(inv.copy(pivot.matrix).invert());
            over = aiming && local.intersectsBox(hit) && meet(local, at2);
            // The trail: a new point each time the pointer has moved on a little; every point fades over about a second.
            const dt = last < 0 ? 0 : Math.min(0.1, time - last);
            last = time;
            trail.forEach((p) => (p.w = Math.max(0, p.w - dt * 0.9)));
            if (over) {
                const head = trail[lead]!;
                if (head.w <= 0 || at2.distanceTo(tmpV.set(head.x, head.y, head.z)) > 0.12) {
                    lead = (lead + 1) % TRAIL;
                    trail[lead]!.set(at2.x, at2.y, at2.z, 1);
                } else head.w = 1;
            }
            netMat.uniforms.uTime.value = time;
            // The spread: following the pointer softly, growing over about two seconds while it stays, shrinking faster.
            const u = netMat.uniforms;
            if (over) (u.uHit!.value as THREE.Vector3).lerp(at2, u.uR!.value > 0 ? 0.12 : 1);
            // A small patch only, as igloo's: lit round the point under the pointer, not spreading over the crystal.
            u.uR!.value = over ? Math.min(0.4, u.uR!.value + dt * 1.6) : Math.max(0, u.uR!.value - dt * 1.6);
            hover += ((over ? 1 : 0) - hover) * 0.07;
            plexus.set(hover, smooth(clamp01(s / 0.8)));

            const intro = smooth(clamp01((t - 0.6) / 1.8));
            net.visible = netMat.uniforms.uR!.value > 0 || trail.some((p) => p.w > 0);
            mat.roughness = 0.32 + hover * 0.1;
            mat.emissiveIntensity = hover * 0.08;
            edgeMat.opacity = intro * (0.14 + hover * 0.2);
        },
    };
}
