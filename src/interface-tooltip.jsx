import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const SELECTOR = '[data-tooltip]:not([data-tooltip=""])';
const HOVER_DELAY = 500;
const HOVER_EXIT_DELAY = 120;
const EDGE = 8;
const GAP = 7;

function tooltipAnchor(target) {
  return target instanceof Element ? target.closest(SELECTOR) : null;
}

function textOverflows(element) {
  return element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight;
}

export function InterfaceTooltip() {
  const id = useId();
  const popup = useRef(null);
  const [anchor, setAnchor] = useState(null);

  useEffect(() => {
    let target = null;
    let origin = null;
    let timer;

    function hide() {
      clearTimeout(timer);
      target = null;
      origin = null;
      setAnchor(null);
    }

    function open(next, input) {
      hide();
      if (!next) return;
      target = next;
      origin = input;
      if (input === 'focus') setAnchor(next);
      else timer = setTimeout(() => { if (next.isConnected) setAnchor(next); }, HOVER_DELAY);
    }

    function onPointerOver(event) {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      if (popup.current?.contains(event.target)) {
        clearTimeout(timer);
        return;
      }
      const next = tooltipAnchor(event.target);
      if (!next || next === tooltipAnchor(event.relatedTarget)) return;
      if (next === target) {
        if (popup.current) clearTimeout(timer);
      } else {
        open(next, 'pointer');
      }
    }

    function onPointerOut(event) {
      if (origin !== 'pointer' || tooltipAnchor(event.relatedTarget) === target ||
          popup.current?.contains(event.relatedTarget)) return;
      if (tooltipAnchor(event.target) !== target && !popup.current?.contains(event.target)) return;
      clearTimeout(timer);
      timer = setTimeout(hide, HOVER_EXIT_DELAY);
    }

    function onFocusIn(event) {
      if (document.documentElement.hasAttribute('data-tab-blocked')) return;
      if (event.target.matches?.(':focus-visible')) open(tooltipAnchor(event.target), 'focus');
    }

    function onFocusOut(event) {
      if (origin === 'focus' && event.target === target) hide();
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') hide();
    }

    const listeners = [
      [document, 'pointerover', onPointerOver],
      [document, 'pointerout', onPointerOut],
      [document, 'pointerdown', hide],
      [document, 'focusin', onFocusIn],
      [document, 'focusout', onFocusOut],
      [document, 'keydown', onKeyDown],
      [document, 'scroll', hide],
      [window, 'blur', hide],
    ];
    for (const [node, event, handler] of listeners) node.addEventListener(event, handler, true);
    return () => {
      clearTimeout(timer);
      for (const [node, event, handler] of listeners) node.removeEventListener(event, handler, true);
    };
  }, []);

  useLayoutEffect(() => {
    const element = popup.current;
    if (!anchor || !element) return;

    const descriptions = anchor.getAttribute('aria-describedby')?.split(/\s+/) ?? [];
    const label = anchor.getAttribute('aria-label') || anchor.textContent.trim();
    if (anchor.matches(':focus-visible') && label !== anchor.dataset.tooltip) {
      anchor.setAttribute('aria-describedby', [...descriptions, id].join(' '));
    }

    function place() {
      const text = anchor.dataset.tooltip?.trim();
      const bounds = anchor.getBoundingClientRect();
      const fits = anchor.hasAttribute('data-tooltip-overflow-only') && !textOverflows(anchor)
        && !Array.from(anchor.querySelectorAll('[data-tooltip-overflow-part]')).some(textOverflows);
      if (!text || !bounds.width || !bounds.height || fits) {
        setAnchor(null);
        return;
      }
      element.textContent = text;
      const { offsetWidth: width, offsetHeight: height } = element;
      const left = Math.min(window.innerWidth - width - EDGE,
        Math.max(EDGE, bounds.left + (bounds.width - width) / 2));
      const above = bounds.top - height - GAP;
      const top = above >= EDGE ? above : bounds.bottom + GAP;
      element.style.left = `${Math.max(EDGE, left)}px`;
      element.style.top = `${Math.max(EDGE, Math.min(top, window.innerHeight - height - EDGE))}px`;
    }

    place();
    const observer = new ResizeObserver(place);
    observer.observe(anchor);
    const labelObserver = new MutationObserver(place);
    labelObserver.observe(anchor, { attributes: true, attributeFilter: ['data-tooltip', 'data-tooltip-overflow-only'], childList: true, characterData: true, subtree: true });
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      labelObserver.disconnect();
      window.removeEventListener('resize', place);
      const current = anchor.getAttribute('aria-describedby')?.split(/\s+/);
      if (current?.includes(id)) {
        const remaining = current.filter(description => description !== id);
        if (remaining.length) anchor.setAttribute('aria-describedby', remaining.join(' '));
        else anchor.removeAttribute('aria-describedby');
      }
    };
  }, [anchor, id]);

  return anchor && createPortal(
    <div ref={popup} id={id} className="interface-tooltip" role="tooltip"
      data-preserve-case={anchor.hasAttribute('data-tooltip-preserve-case') ? '' : undefined}/>,
    document.body,
  );
}
