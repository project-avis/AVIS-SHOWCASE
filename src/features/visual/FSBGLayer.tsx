import { memo, useEffect, useRef } from 'react';
import { FSBGCompositor } from './runtime/FSBGCompositor';
import './visual.css';

export const FSBGLayer = memo(function FSBGLayer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let compositor: FSBGCompositor;
    try {
      compositor = new FSBGCompositor(canvas);
    } catch (error) {
      console.error('Unable to initialize the FSBG compositor.', error);
      return;
    }
    return () => compositor.dispose();
  }, []);

  return (
    <div className="fsbg-layer" aria-hidden="true">
      <canvas ref={canvasRef} className="fsbg-canvas" />
    </div>
  );
});
