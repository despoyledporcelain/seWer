import React from "react";
import icons from "./motion-icons.json";
import "./motion-icons.css";

export const motionIconNames = Object.keys(icons);

/** Put className="sw-motion-trigger" on the existing button, not on this span.
 *  `active` optionally animates an icon programmatically (e.g. keyboard interaction).
 */
export default function MotionIcon({ name, size, active = false, className = "", style = {} }) {
  const icon = icons[name];
  if (!icon) return null;
  const iconSize = typeof size === "number" ? `${size}px` : size;
  return (
    <span data-icon={name} aria-hidden="true" className={`sw-motion-icon ${className}`}
      data-motion={active ? "on" : undefined}
      style={{ ...(iconSize ? {"--sw-icon-size":iconSize} : {}), ...style }}>
      {icon.layers.map((layer, i) => (
        <span key={i} className="sw-motion-layer" style={{
          "--sw-mask": `url("${layer.src}")`,
          "--sw-to": layer.transform,
          "--sw-origin": layer.origin,
          "--sw-ms": `${layer.duration}ms`,
          "--sw-delay": `${layer.delay}ms`,
          "--sw-opacity": layer.opacity,
          "--sw-base-opacity": layer.baseOpacity ?? 1
        }}/>
      ))}
    </span>
  );
}
