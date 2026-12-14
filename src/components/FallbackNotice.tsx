"use client";

/**
 * What stands in for a part of the page that failed: a line saying so and a
 * way to try again. `onRetry` re-renders just that part (an ErrorBoundary's
 * retry); without it the button reloads the page.
 */
export default function FallbackNotice({
    message,
    onRetry,
    className = "",
}: {
    message: string;
    onRetry?: () => void;
    className?: string;
}) {
    return (
        <div role="alert" className={`flex flex-col items-start gap-3 ${className}`}>
            <p className="label text-[var(--accent)]">Error</p>
            <p className="max-w-sm text-[1.0625rem] leading-relaxed text-[var(--fg-soft)]">{message}</p>
            <button
                type="button"
                onClick={onRetry ?? (() => window.location.reload())}
                className="veil-btn label mt-1"
            >
                Try again
            </button>
        </div>
    );
}
