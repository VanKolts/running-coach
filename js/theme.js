// Light, dark or follow the phone. Stored on this device only.
import { native, call } from './native.js';

export function applyTheme() {
  const t = localStorage.getItem('rc-theme');
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t; else delete root.dataset.theme;
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  for (const m of document.querySelectorAll('meta[name=theme-color]')) m.remove();
  const m = document.createElement('meta'); m.name = 'theme-color'; m.content = dark ? '#0b0e13' : '#f2f4f8';
  document.head.append(m);
  // In the iPhone app, the area behind the page (seen when pulling past the top or
  // bottom) and the tab bar follow the same choice, not the phone's own setting.
  if (native) call('ui.theme', { theme: t === 'light' || t === 'dark' ? t : 'auto' }).catch(() => {});
}
