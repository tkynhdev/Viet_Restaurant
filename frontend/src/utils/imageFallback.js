export const FALLBACK_FOOD_IMAGE =
    "data:image/svg+xml;charset=UTF-8," +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">` +
            `<rect width="400" height="300" fill="#f3f4f6"/>` +
            `<circle cx="200" cy="135" r="44" fill="#e5e7eb"/>` +
            `<path d="M180 135h40M200 115v40" stroke="#9ca3af" stroke-width="4" stroke-linecap="round"/>` +
            `<text x="200" y="210" text-anchor="middle" fill="#6b7280" font-family="sans-serif" font-size="18" font-weight="600">Viet Restaurant</text>` +
        `</svg>`
    );

export const handleImageError = (e) => {
    e.currentTarget.onerror = null;
    e.currentTarget.src = FALLBACK_FOOD_IMAGE;
};
