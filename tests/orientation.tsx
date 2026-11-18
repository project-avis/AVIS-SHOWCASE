import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../src/app/App';
import '../src/styles/tokens.css';
import '../src/styles/fonts.css';
import '../src/styles/global.css';
import '../src/styles/utilities.css';

// Dev-only fixture: exercise Screen Orientation changes, including inverse portrait.
const nativeMatchMedia = window.matchMedia.bind(window);
const portraitMedia = new EventTarget();
let direction = new URLSearchParams(location.search).get('portrait') === '1' ? 'portrait-primary' : 'landscape-primary';
const screenOrientation = new EventTarget();
Object.defineProperty(screenOrientation, 'type', { get: () => direction });
Object.defineProperty(screen, 'orientation', { configurable: true, value: screenOrientation });
const simulatedMedia = {
  // Deliberately disagree for inverse portrait to verify Screen Orientation wins.
  get matches() { return direction === 'portrait-primary'; },
  media: '(orientation: portrait)',
  onchange: null,
  addEventListener: portraitMedia.addEventListener.bind(portraitMedia),
  removeEventListener: portraitMedia.removeEventListener.bind(portraitMedia),
  dispatchEvent: portraitMedia.dispatchEvent.bind(portraitMedia),
};
window.matchMedia = (query: string) => {
  if (query === '(hover: none) and (pointer: coarse)') return { ...simulatedMedia, matches: true, media: query } as MediaQueryList;
  return query === simulatedMedia.media ? simulatedMedia as MediaQueryList : nativeMatchMedia(query);
};

function setDirection(next: string) {
  if (direction === next) return;
  direction = next;
  document.getElementById('test-state')!.textContent = direction;
  screenOrientation.dispatchEvent(new Event('change'));
  portraitMedia.dispatchEvent(new Event('change'));
}
document.getElementById('test-state')!.textContent = direction;
document.getElementById('portrait')!.addEventListener('click', () => setDirection('portrait-primary'));
document.getElementById('inverted')!.addEventListener('click', () => setDirection('portrait-secondary'));
document.getElementById('landscape')!.addEventListener('click', () => setDirection('landscape-primary'));

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
