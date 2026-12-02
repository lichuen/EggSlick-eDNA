import React from 'react';

export function Tooltip({ tooltip }) {
  if (!tooltip) return null;

  return (
    <div
      className="d3-tooltip"
      role="status"
      aria-live="polite"
      style={{
        left: `${Math.min(tooltip.x + 14, window.innerWidth - 270)}px`,
        top: `${Math.max(tooltip.y - 12, 12)}px`,
      }}
    >
      <div className="d3-tooltip-title">{tooltip.title}</div>
      {tooltip.lines?.map((line, i) => (
        <div key={i} className="d3-tooltip-line">
          <span>{line.label}</span>
          <strong>{line.value}</strong>
        </div>
      ))}
    </div>
  );
}
