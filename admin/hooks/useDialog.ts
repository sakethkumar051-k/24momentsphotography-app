'use client';

import { useEffect, useRef } from 'react';

// A stack prevents Escape/Tab in a nested editor from also closing its parent.
const activeDialogs: HTMLElement[] = [];
const focusable = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function useDialog<T extends HTMLElement = HTMLDivElement>(onClose: () => void, enabled = true) {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const panel = ref.current;
    if (!enabled || !panel) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    activeDialogs.push(panel);
    const controls = () => Array.from(panel.querySelectorAll<HTMLElement>(focusable)).filter(el => el.getClientRects().length > 0 && !el.closest('[inert]'));
    (controls()[0] || panel).focus();
    const isTop = () => activeDialogs[activeDialogs.length - 1] === panel;
    function keyboard(event: KeyboardEvent) {
      if (!isTop()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        close.current();
      } else if (event.key === 'Tab') {
        const nodes = controls();
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (!first) { event.preventDefault(); panel?.focus(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    function retainFocus(event: FocusEvent) {
      if (isTop() && event.target instanceof Node && !panel?.contains(event.target)) (controls()[0] || panel)?.focus();
    }
    document.addEventListener('keydown', keyboard, true);
    document.addEventListener('focusin', retainFocus);
    return () => {
      activeDialogs.splice(activeDialogs.indexOf(panel), 1);
      document.removeEventListener('keydown', keyboard, true);
      document.removeEventListener('focusin', retainFocus);
      if (previous?.isConnected) previous.focus();
    };
  }, [enabled]);
  return ref;
}
