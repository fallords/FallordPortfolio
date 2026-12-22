import * as THREE from "three";
import { hash } from "../kit";

/*
 * What is on the faces of the device's layers (about.ts), drawn once to canvases: the code on the screen, the screens
 * laid out on the drawing, and the copper and lettering of the circuit board.
 */

export const LAYER_W = 2.3;
export const LAYER_D = 1.45;
const PX = 1024;
const MONO = '"IBM Plex Mono", ui-monospace, Consolas, monospace';

function sheet(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
    const canvas = document.createElement("canvas");
    canvas.width = PX;
    canvas.height = Math.round((PX * LAYER_D) / LAYER_W);
    draw(canvas.getContext("2d")!, canvas.width, canvas.height);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
}

/** A few lines of the fall alarm's own logic, in an editor's colours. */
export const codeArt = () =>
    sheet((ctx, w, h) => {
        const KEY = "#e9a86a";
        const NAME = "#9cc4ff";
        const TEXT = "#d9e2f0";
        const DIM = "#75829a";
        const lines: [string, string][][] = [
            [["// one fall, from the wrist to the ward", DIM]],
            [["const ", KEY], ["PEAK", NAME], [" = 23.1; ", TEXT], ["// m/s²", DIM]],
            [],
            [["export async function ", KEY], ["onReading", NAME], ["(r: Reading) {", TEXT]],
            [["  const ", KEY], ["smv", NAME], [" = Math.hypot(r.x, r.y, r.z);", TEXT]],
            [["  if ", KEY], ["(smv < PEAK) ", TEXT], ["return", KEY], [";", TEXT]],
            [["  await ", KEY], ["radio.send", NAME], ["({ id: r.id, smv });", TEXT]],
            [["  await ", KEY], ["ward.alert", NAME], ["(r.id);", TEXT]],
            [["}", TEXT]],
        ];
        ctx.fillStyle = "rgba(140,165,205,0.14)";
        ctx.fillRect(0, 0, w, 54);
        ["#e07a5f", "#e9c46a", "#81b29a"].forEach((c, i) => {
            ctx.fillStyle = c;
            ctx.beginPath();
            ctx.arc(34 + i * 32, 27, 9, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.font = `500 31px ${MONO}`;
        const pitch = (h - 90) / lines.length;
        lines.forEach((line, i) => {
            const y = 104 + i * pitch;
            ctx.fillStyle = "#5a667c";
            ctx.fillText(String(i + 1), 26, y);
            let x = 82;
            for (const [text, color] of line) {
                ctx.fillStyle = color;
                ctx.fillText(text, x, y);
                x += ctx.measureText(text).width;
            }
        });
    });

/** A phone screen and a desktop one laid out in thin lines on a fine grid, a curve with its handles between them. */
export const sketchArt = () =>
    sheet((ctx, w, h) => {
        ctx.strokeStyle = "rgba(60,84,122,0.16)";
        ctx.lineWidth = 1;
        for (let x = 32; x < w; x += 32) ctx.strokeRect(x, 12, 0, h - 24);
        for (let y = 32; y < h; y += 32) ctx.strokeRect(12, y, w - 24, 0);
        ctx.strokeStyle = "#33496d";
        ctx.fillStyle = "rgba(51,73,109,0.14)";
        ctx.lineWidth = 4;
        const frame = (x: number, y: number, fw: number, fh: number, fill = false) => {
            ctx.beginPath();
            ctx.roundRect(x, y, fw, fh, 10);
            if (fill) ctx.fill();
            ctx.stroke();
        };
        // The desktop screen: a header, a picture with its diagonals, lines of text.
        frame(64, 96, 460, 400);
        ctx.lineWidth = 2.5;
        frame(64, 96, 460, 48, true);
        frame(92, 172, 190, 150);
        ctx.beginPath();
        ctx.moveTo(92, 172);
        ctx.lineTo(282, 322);
        ctx.moveTo(282, 172);
        ctx.lineTo(92, 322);
        for (const [i, len] of [160, 190, 130, 170].entries()) {
            ctx.moveTo(312, 188 + i * 38);
            ctx.lineTo(312 + len, 188 + i * 38);
        }
        ctx.stroke();
        for (let k = 0; k < 3; k++) frame(92 + k * 138, 354, 124, 108, true);
        // The phone's, where the loose cards lie.
        ctx.lineWidth = 4;
        frame(594, 70, 264, 500);
        ctx.strokeStyle = "#a8562f";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(524, 440);
        ctx.bezierCurveTo(580, 440, 540, 250, 594, 250);
        ctx.stroke();
        for (const [x, y] of [[524, 440], [594, 250]] as const) ctx.strokeRect(x - 7, y - 7, 14, 14);
        ctx.fillStyle = "#33496d";
        ctx.font = `500 24px ${MONO}`;
        ctx.fillText("1440", 64, 80);
        ctx.fillText("390", 594, 54);
    });

/** Copper runs at right angles and halves of them, each ending in a pad, and the white lettering round the parts. */
export const boardArt = () =>
    sheet((ctx, w, h) => {
        ctx.lineJoin = "round";
        const pad = (x: number, y: number, r = 6) => {
            ctx.fillStyle = "#c79a4e";
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#0c1f1c";
            ctx.beginPath();
            ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
            ctx.fill();
        };
        for (let i = 0; i < 46; i++) {
            let x = 60 + hash(i, 1) * (w - 120);
            let y = 80 + hash(i, 2) * (h - 160);
            const from = [x, y] as const;
            let dir = Math.floor(hash(i, 3) * 4) * 2;
            ctx.strokeStyle = i % 3 ? "#2f6b5f" : "#3d8071";
            ctx.lineWidth = i % 7 ? 3 : 7;
            ctx.beginPath();
            ctx.moveTo(x, y);
            for (let k = 0; k < 4; k++) {
                const a = (dir * Math.PI) / 4;
                const len = 30 + hash(i, k, 4) * 90;
                x = Math.max(36, Math.min(w - 36, x + Math.cos(a) * len));
                y = Math.max(74, Math.min(h - 74, y + Math.sin(a) * len));
                ctx.lineTo(x, y);
                dir += hash(i, k, 5) > 0.5 ? 1 : -1;
            }
            ctx.stroke();
            pad(...from);
            pad(x, y);
        }
        for (const x of [40, w - 40]) for (const y of [40, h - 40]) pad(x, y, 20);
        ctx.strokeStyle = ctx.fillStyle = "rgba(226,236,240,0.85)";
        ctx.lineWidth = 2.5;
        ctx.font = `500 22px ${MONO}`;
        // Boxes round the parts, in the board's own measure (about.ts places them from its middle).
        const at = (x: number, z: number) => [(x / LAYER_W + 0.5) * w, (z / LAYER_D + 0.5) * h] as const;
        for (const [x, z, bw, bd, name] of [
            [-0.5, -0.1, 0.52, 0.46, "ESP32-C3"],
            [0.48, -0.22, 0.42, 0.42, "LoRa 922 MHz"],
            [0.02, 0.24, 0.26, 0.26, "MPU6050"],
        ] as const) {
            const [px, py] = at(x - bw / 2, z - bd / 2);
            ctx.strokeRect(px, py, (bw / LAYER_W) * w, (bd / LAYER_D) * h);
            ctx.fillText(name, px, py - 8);
        }
    });
