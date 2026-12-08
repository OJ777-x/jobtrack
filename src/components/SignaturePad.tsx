"use client";

import { useRef, useState } from "react";

// A plain <canvas> signature pad — no drawing library needed. Draws on
// pointer events (works for touch and mouse alike) and, on save, writes the
// canvas out as a base64 PNG into the hidden field the enclosing form submits.
export function SignaturePad({ dataFieldName }: { dataFieldName: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [dataUrl, setDataUrl] = useState("");

  function getContext() {
    const canvas = canvasRef.current;
    return canvas ? canvas.getContext("2d") : null;
  }

  function pointFromEvent(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    drawingRef.current = true;
    lastPointRef.current = pointFromEvent(e);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = getContext();
    const last = lastPointRef.current;
    const point = pointFromEvent(e);
    if (!ctx || !last) return;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    lastPointRef.current = point;
    setHasDrawn(true);
  }

  function saveToField() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setDataUrl(canvas.toDataURL("image/png"));
  }

  function handlePointerUp() {
    drawingRef.current = false;
    lastPointRef.current = null;
    saveToField();
  }

  function handleClear() {
    const canvas = canvasRef.current;
    const ctx = getContext();
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
    setDataUrl("");
  }

  return (
    <div className="space-y-1">
      <canvas
        ref={canvasRef}
        width={320}
        height={120}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="w-full touch-none rounded-md border border-slate-300 bg-white"
      />
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-400">{hasDrawn ? "Signed" : "Sign above"}</span>
        <button type="button" onClick={handleClear} className="text-xs font-medium text-slate-500 hover:underline">
          Clear
        </button>
      </div>
      <input type="hidden" name={dataFieldName} value={dataUrl} />
    </div>
  );
}
