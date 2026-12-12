import React, { useRef, useLayoutEffect, useEffect } from 'react'

/* шкала громкости. ползунок линеен по ПОЗИЦИИ (0..1), а gain, который идёт
   в audio.volume, проходит перцептивную степень: audio.volume линейна по
   амплитуде, а слух — нет, поэтому на тихой громкости линейный ползунок
   отдавал весь полезный диапазон в самый низ и приходилось тянуть едва ли
   не в ноль. gain = pos^VOL_GAMMA — верх ползунка по-прежнему 100% */

const VOL_GAMMA = 2.2;
const volPosToGain = p => Math.pow(Math.max(0, Math.min(1, p)), VOL_GAMMA);
const volGainToPos = g => Math.pow(Math.max(0, Math.min(1, g)), 1 / VOL_GAMMA);

function PlaybackVolume({ volume, onChange, onLiveChange, label, vertical = false }) {
  const inputRef = useRef(null);
  const railRef = useRef(null);
  const valueRef = useRef(null);
  const pointerRef = useRef(null);
  const initialPosition = useRef(volGainToPos(volume) * 100);

  function showPosition(position) {
    railRef.current.style.setProperty('--volume-position', `${position}%`);
    valueRef.current.textContent = `${Math.round(position)}%`;
  }

  useLayoutEffect(() => {
    const input = inputRef.current;
    const position = volGainToPos(volume) * 100;
    if (!input || pointerRef.current != null) return;
    input.value = String(position);
    showPosition(position);
  }, [volume]);

  useEffect(() => {
    const finish = event => {
      const input = inputRef.current;
      if (!input || pointerRef.current == null) return;
      if (event.type !== 'blur' && event.pointerId !== pointerRef.current) return;
      pointerRef.current = null;
      onChange(volPosToGain(input.valueAsNumber / 100));
    };
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', finish);
    };
  }, [onChange]);

  return (
    <label className="player-volume" data-party-motion="volume">
      <span className="player-volume-caption">
        <span>{label}</span>
        <span ref={valueRef} aria-hidden="true">{Math.round(initialPosition.current)}%</span>
      </span>
      <span className="player-volume-slider" ref={railRef}>
        <input ref={inputRef} type="range" min="0" max="100" step="any" defaultValue={initialPosition.current}
          aria-label={label} aria-orientation={vertical ? 'vertical' : undefined}
          onPointerDown={event => {
            if (event.isPrimary && event.button === 0) pointerRef.current = event.pointerId;
          }}
          onChange={event => {
            const position = event.currentTarget.valueAsNumber;
            showPosition(position);
            const gain = volPosToGain(position / 100);
            onLiveChange(gain);
            if (pointerRef.current == null) onChange(gain);
          }}/>
      </span>
    </label>
  );
}

export { PlaybackVolume }
