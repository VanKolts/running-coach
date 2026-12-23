// Light, dark or follow the phone. Stored on this device only.
export function applyTheme() {
  const t = localStorage.getItem('rc-theme');
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t; else delete root.dataset.theme;
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  for (const m of document.querySelectorAll('meta[name=theme-color]')) m.remove();
  const m = document.createElement('meta'); m.name = 'theme-color'; m.content = dark ? '#0b0e13' : '#f2f4f8';
  document.head.append(m);
}
