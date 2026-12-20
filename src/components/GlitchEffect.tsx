/**
 * Delicate film-grain and micro-scanline atmosphere overlay.
 * Kept intentionally restrained so the 3D lenticular card remains the sole focal point.
 */
export function GlitchEffect() {
  return (
    <div className="atmosphere-layer" aria-hidden="true">
      <div className="film-grain" />
      <div className="micro-scanlines" />
    </div>
  );
}
