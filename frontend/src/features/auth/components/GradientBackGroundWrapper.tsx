import React from 'react';
import { AUTH_GRADIENT_PRESET } from '@/lib/classBannerGradients';
import './GradientBackGroundWrapper.scss';

/** Two soft discs of each colour, in the order they are laid over each other. */
const DISCS = [...AUTH_GRADIENT_PRESET.particles, ...AUTH_GRADIENT_PRESET.particles];

/**
 * The moving background of the sign-in pages: discs of colour that drift over a dark ground, under a noise. The
 * stylesheet moves them, by `transform` alone, so the browser's compositor does it and the page's thread stays free.
 * Under reduced motion they stand where they are.
 */
const GradientBackgroundWrapper: React.FC = () => (
  <div className="backgroundContainer" aria-hidden="true">
    <div className="auth-gradient" style={{ backgroundColor: AUTH_GRADIENT_PRESET.background }}>
      <div className="auth-gradient__discs">
        {DISCS.map((color, i) => (
          <div key={i} className="auth-gradient__across">
            <div className="auth-gradient__disc" style={{ color }} />
          </div>
        ))}
      </div>
    </div>
    <div className="noiseOverlay" />
  </div>
);

export default React.memo(GradientBackgroundWrapper);
