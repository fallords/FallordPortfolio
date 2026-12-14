"use client";

import { useLayoutEffect } from "react";
import { setWorldReady } from "@/lib/portraitProgress";

/**
 * Stands in for the 3D world when it can't be drawn (no WebGL, or it broke): the same sections become a plain page
 * that scrolls, under a still picture of the keep (world.css, data-flat).
 */
export default function WorldFailed() {
    useLayoutEffect(() => {
        const root = document.documentElement;
        ["data-stage", "data-void", "data-flight"].forEach((a) => root.removeAttribute(a));
        root.setAttribute("data-flat", "");
        setWorldReady(true);
        return () => {
            root.removeAttribute("data-flat");
            setWorldReady(false);
        };
    }, []);
    return null;
}
