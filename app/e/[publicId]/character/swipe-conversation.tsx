"use client";
import { useRef, useState, type ReactNode } from "react";

export function SwipeConversation({ children, name, revealed, onReveal, onOpen, onDelete, disabled }: {
  children: ReactNode; name: string; revealed: boolean; disabled: boolean;
  onReveal: (open: boolean) => void; onOpen: () => void; onDelete: () => void;
}) {
  const gesture = useRef<{ x: number; y: number; horizontal: boolean; vertical: boolean } | null>(null);
  const ignoreClickUntil = useRef(0);
  const [offset, setOffset] = useState<number>();
  return <div className={`character-continue-item ${revealed ? "reveal-delete" : ""}`}
    onPointerDown={event => {
      if (disabled || (event.target as HTMLElement).closest(".character-continue-delete,.character-continue-actions")) return;
      gesture.current = { x: event.clientX, y: event.clientY, horizontal: false, vertical: false };
    }}
    onPointerMove={event => {
      const g = gesture.current; if (!g || g.vertical) return;
      const dx = event.clientX - g.x; const dy = event.clientY - g.y;
      if (!g.horizontal && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g.vertical = true; return; }
      if (!g.horizontal && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { g.horizontal = true; event.currentTarget.setPointerCapture(event.pointerId); }
      if (g.horizontal) { event.preventDefault(); setOffset(Math.max(-76, Math.min(0, (revealed ? -76 : 0) + dx))); }
    }}
    onPointerUp={event => {
      const g = gesture.current;
      if (g?.horizontal) { onReveal((revealed ? -76 : 0) + event.clientX - g.x < -32); ignoreClickUntil.current = Date.now() + 400; }
      gesture.current = null; setOffset(undefined);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    }}
    onPointerCancel={() => { gesture.current = null; setOffset(undefined); }}>
    <button type="button" className="character-continue-delete" aria-label={`${name} 대화 삭제`} tabIndex={revealed ? 0 : -1} disabled={disabled || !revealed} onClick={onDelete}>삭제</button>
    <div className="character-continue-front" style={{ transform: `translateX(${offset ?? (revealed ? -76 : 0)}px)`, transition: offset === undefined ? undefined : "none" }}>
      <button type="button" className="character-continue-open" disabled={disabled} onClick={() => { if (Date.now() < ignoreClickUntil.current) return; if (revealed) onReveal(false); else onOpen(); }}>{children}</button>
      <button type="button" className="character-continue-actions" aria-label={`${name} 대화 옵션`} aria-expanded={revealed} disabled={disabled} onClick={() => onReveal(!revealed)}>⋯</button>
    </div>
  </div>;
}
