import type { ReactNode } from "react";

/**
 * The one look every screen outside the world shares (the intro, the wait between pages, the error pages and the
 * 404): the world's mist drifting over its field of dots, a HUD bracket in each corner, a small engraved label, the
 * title in carved capitals, and under it the ringed stone floor the world's pieces stand on. Server-safe, so the error and 404 pages can use it as they are.
 */
export default function Veil({
    label,
    title,
    children,
    corner = "Fadhlan Bani",
    status,
    mark,
    className = "",
    role,
    titleAs: Title = "p",
}: {
    label?: ReactNode;
    title: ReactNode;
    children?: ReactNode;
    /** Top left, as the HUD's name. */
    corner?: ReactNode;
    /** Bottom left, as the HUD's place in the world. */
    status?: ReactNode;
    /** Bottom right, as the HUD's counter. */
    mark?: ReactNode;
    className?: string;
    role?: "status" | "alert";
    titleAs?: "h1" | "p";
}) {
    return (
        <div className={`veil ${className}`} role={role}>
            <span className="veil-mist" aria-hidden="true" />
            <svg className="veil-floor" viewBox="-600 -200 1200 400" aria-hidden="true">
                <ellipse className="veil-stone" rx="590" ry="190" />
                {/* The joints between the slabs, from ring to ring. */}
                {Array.from({ length: 18 }, (_, i) => {
                    const a = ((i + 0.5) * Math.PI) / 9;
                    const [x, y] = [Math.cos(a), Math.sin(a) * 0.322].map((v) => +v.toFixed(4));
                    return <line key={i} x1={x! * 200} y1={y! * 200} x2={x! * 590} y2={y! * 590} />;
                })}
                {[200, 350, 500].map((r) => (
                    <ellipse key={r} className="veil-ring" rx={r} ry={Math.round(r * 0.322)} />
                ))}
            </svg>
            <span className="veil-frame" aria-hidden="true" />
            <p className="veil-corner label" aria-hidden="true">
                {corner}
            </p>
            <div className="veil-body">
                {label && <p className="veil-label label">{label}</p>}
                <Title className="veil-title display">{title}</Title>
                {children}
            </div>
            {status && (
                <p className="veil-status label" aria-hidden="true">
                    {status}
                </p>
            )}
            {mark && (
                <p className="veil-mark label" aria-hidden="true">
                    {mark}
                </p>
            )}
        </div>
    );
}
