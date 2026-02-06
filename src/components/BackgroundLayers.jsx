import React from 'react';

/**
 * BackgroundLayers
 * Small reusable component that renders decorative SVG layers behind the app.
 * Add or remove <g> blocks inside the SVG to change the visual layers.
 * Keep it lightweight and purely presentational.
 */
export default function BackgroundLayers({ className = '' }) {
  return (
    <div className={`bg-layers ${className}`} aria-hidden>
      <svg className="bg-svg" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bgA" x1="0" x2="1">
            <stop offset="0" stopColor="#7b5cff" stopOpacity="0.08" />
            <stop offset="1" stopColor="#2dd4bf" stopOpacity="0.04" />
          </linearGradient>
          <linearGradient id="bgB" x1="0" x2="1">
            <stop offset="0" stopColor="#7b5cff" stopOpacity="0.04" />
            <stop offset="1" stopColor="#2dd4bf" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Large soft gradient blob */}
        <g>
          <ellipse cx="200" cy="120" rx="420" ry="160" fill="url(#bgA)" />
        </g>

        {/* Secondary transparent band */}
        <g>
          <path d="M1200 300C980 220 760 160 540 180C320 200 100 280 0 340L0 600L1200 600Z" fill="url(#bgB)" />
        </g>
      </svg>
    </div>
  );
}
