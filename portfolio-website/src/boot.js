// Runs before first paint: marks the page as scripted (enables entrance animations) and
// guarantees the "ready" state even if fonts never load. Kept external so the CSP needs no 'unsafe-inline'.
document.documentElement.classList.add('js');
setTimeout(() => document.documentElement.classList.add('is-ready'), 1800);
