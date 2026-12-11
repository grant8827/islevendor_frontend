import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

// A finger or mouse signature pad. The parent reads the drawing through the
// ref: { toPng(), points, clear() }. `points` counts what was drawn, so an
// untouched pad can be refused (the server refuses fewer than 10 points too).
const SignaturePad = forwardRef(function SignaturePad({ onChange, height = 180 }, ref) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const last = useRef(null);
  const [points, setPoints] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
  }, []);

  useEffect(() => onChange?.(points), [points, onChange]);

  const at = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * canvasRef.current.width, y: ((e.clientY - rect.top) / rect.height) * canvasRef.current.height };
  };

  function down(e) {
    e.preventDefault();
    canvasRef.current.setPointerCapture?.(e.pointerId);
    drawing.current = true;
    last.current = at(e);
  }
  function move(e) {
    if (!drawing.current) return;
    e.preventDefault();
    const p = at(e);
    const ctx = canvasRef.current.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    setPoints((n) => n + 1);
  }
  function up() {
    drawing.current = false;
  }

  function clear() {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setPoints(0);
  }

  useImperativeHandle(ref, () => ({ toPng: () => canvasRef.current.toDataURL('image/png'), points, clear }), [points]);

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={600}
        height={height * 2}
        aria-label="Signature pad — sign here"
        className="w-full bg-white border-2 border-dashed border-slate-300 rounded-lg touch-none"
        style={{ height }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        onPointerCancel={up}
      />
      <div className="flex justify-between text-[11px] text-slate-500 mt-1">
        <span>Sign above with a finger</span>
        <button type="button" onClick={clear} className="font-bold text-slate-600 hover:underline">
          Clear
        </button>
      </div>
    </div>
  );
});

export default SignaturePad;
