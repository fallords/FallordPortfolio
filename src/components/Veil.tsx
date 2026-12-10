import type { ReactNode } from "react";

/**
 * The one look every screen outside the world shares (the intro, the wait between pages, the error pages and the
 * 404): the world's mist drifting over its field of dots, a HUD bracket in each corner, a small engraved label, the
 * title in carved capitals, and a hairline under it. Server-safe, so the error and 404 pages can use it as they are.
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
