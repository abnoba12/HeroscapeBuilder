import React, { useEffect, useState } from 'react';

const NOT_FOUND_IMAGE = "/assets/img/imageNotFound.webp";

// How long to wait before each retry. The file server is occasionally unreachable for a moment.
const RETRY_DELAYS_MS = [1000, 4000];

// Plain lazy-loaded <img>: the browser's HTTP cache handles caching, decoding and eviction.
// `cacheKey` is accepted for backwards compatibility but no longer used.
export const ImageCache: React.FC<{ src?: string; alt: string; cacheKey?: string; className?: string }> = ({ src, alt, className }) => {
    // `failures` drives the retry timer; `attempt` remounts the <img> so the browser requests it again.
    const [state, setState] = useState({ src, failures: 0, attempt: 0 });
    const { failures, attempt } = state.src === src ? state : { failures: 0, attempt: 0 };
    const gaveUp = !src || failures > RETRY_DELAYS_MS.length;

    useEffect(() => {
        if (gaveUp || failures === attempt) return;
        const timer = setTimeout(() => setState({ src, failures, attempt: failures }), RETRY_DELAYS_MS[failures - 1]);
        return () => clearTimeout(timer);
    }, [src, failures, attempt, gaveUp]);

    if (!src) {
        console.error(`Image path not set: ${src}`);
    }

    return (
        <img
            key={`${src}:${attempt}`}
            src={gaveUp ? NOT_FOUND_IMAGE : src}
            alt={alt}
            className={className}
            loading="lazy"
            decoding="async"
            onError={() => { if (!gaveUp) setState({ src, failures: attempt + 1, attempt }); }}
        />
    );
};

export default ImageCache;
