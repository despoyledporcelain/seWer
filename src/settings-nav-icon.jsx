import React from 'react';
import './settings-nav-icons.css';

const shapes = {
  playback: <>
    <rect className="bar b1 muted" x="2" y="18" width="6" height="12" rx="3"/>
    <rect className="bar b2" x="12" y="10" width="6" height="28" rx="3"/>
    <rect className="bar b3 muted" x="22" y="16" width="6" height="16" rx="3"/>
    <rect className="bar b4" x="32" y="4" width="6" height="40" rx="3"/>
    <rect className="bar b5 muted" x="42" y="18" width="6" height="12" rx="3"/>
  </>,
  library: <>
    <path className="tab" d="M4 10a6 6 0 0 1 6-6h5a6 6 0 0 1 5.5 3.8L22 10Z"/>
    <path className="folder muted" d="M4 10h34a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6Z"/>
    <path className="note" d="M23 17a1 1 0 0 1 1-1h8v1a4 4 0 0 1-4 4h-2v8a5 5 0 1 1-3-4.58Z"/>
  </>,
  lyrics: <>
    <g className="sheet">
      <path className="muted" d="M14 4h14l12 12v22a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6V10a6 6 0 0 1 6-6Z"/>
      <path d="M28 4v7a5 5 0 0 0 5 5h7Z"/>
      <rect className="line l1" x="16" y="22" width="16" height="4" rx="2"/>
      <rect className="line l2" x="16" y="30" width="12" height="4" rx="2"/>
    </g>
  </>,
  appearance: <>
    <g className="disc">
      <path className="muted" d="M24 4a20 20 0 0 0 0 40Z"/>
      <path d="M24 4a20 20 0 0 1 0 40Z"/>
    </g>
  </>,
  system: <>
    <g className="gear">
      <path className="muted" d="M20 4h8q2.2 0 3 2.4l1 3.2 3.2 1.9 3.4-.8q2.3-.6 3.4 1.4l3.7 6.4q1 1.9-.5 3.7L43 24l2.2 2.8q1.5 1.8.4 3.7L42 37q-1.1 2-3.4 1.4l-3.4-.8-3.2 1.9-1 3.2Q30.2 45 28 45h-8q-2.2 0-3-2.4l-1-3.2-3.2-1.9-3.4.8Q7.1 39 6 37l-3.7-6.5q-1-1.9.5-3.7L5 24l-2.2-2.8q-1.5-1.8-.4-3.7L6 11q1.1-2 3.4-1.4l3.4.8L16 8.5l1-2.1Q17.8 4 20 4Z" transform="translate(24 24) scale(.88 .97) translate(-24 -24)"/>
    </g>
    <circle className="hub" cx="24" cy="24" r="8"/>
  </>,
  about: <>
    <path className="bubble muted" d="M24 4a20 20 0 0 0-18 28.7L4 41a2.4 2.4 0 0 0 3 3l8.4-2A20 20 0 1 0 24 4Z"/>
    <circle className="dot" cx="24" cy="15" r="3"/>
    <rect className="stem" x="22" y="22" width="4" height="14" rx="2"/>
  </>,
};

export function SettingsNavIcon({ name }) {
  return (
    <svg className="settings-nav-glyph" viewBox="0 0 48 48" aria-hidden="true">
      {shapes[name]}
    </svg>
  );
}
