// Runs before the page is drawn: apply a saved Light/Dark choice so there is no flash.
// (A separate file, not an inline script, so the iPhone app can forbid inline scripts.)
try { var t = localStorage.getItem('rc-theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) {}
