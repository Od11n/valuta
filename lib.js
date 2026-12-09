// Чисті функції, які використовують і сайт, і тести.

/** Ліміт у відсотках → частка, обрізана в [0, 1]. */
export function toRatio(percent) {
    const n = Number(percent);
    if (!Number.isFinite(n)) return 0;
    return Math.min(1, Math.max(0,
