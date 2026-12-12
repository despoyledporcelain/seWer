import React from 'react'

function Switch({ on, onChange, disabled, label }) {
  return (
    <button type="button" className="settings-switch" role="switch" aria-checked={!!on}
      aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
      <span className="settings-switch-thumb" aria-hidden="true"/>
    </button>
  );
}
/* Каждая подложка живёт у своего пункта. Никаких общих layoutId:
   активный чип только проявляется на месте, в том числе при входе в раздел. */
function SelectionFill({ active, className = '', style }) {
  return <div aria-hidden="true" className={`selection-fill ${className}`}
    data-active={String(!!active)} style={style}/>;
}

function Segmented({ value, options, onChange, disabled, stretch, label: groupLabel }) {
  return (
    <div className="settings-segmented" role={groupLabel ? 'group' : undefined} aria-label={groupLabel}
      data-stretch={stretch || undefined} data-disabled={disabled || undefined}>
      {options.map(({ v, label, icon }) => {
        const active = value === v;
        return (
          <button type="button" key={v} className="settings-segment" data-segment-value={v}
            aria-pressed={active} disabled={disabled} onClick={() => { if (!active) onChange(v); }}>
            <SelectionFill active={active} className="settings-segment-fill"/>
            <span className="settings-segment-label">{icon}{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export { Switch, SelectionFill, Segmented }
