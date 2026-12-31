import { useEffect, useRef, useState } from "react";
import { Maximize2, X } from "lucide-react";
import { PostPhoto } from "./Art";
import { Button, IconButton } from "./ui";
import { Sheet } from "./Sheet";
import { frameRatio, isCropped } from "../lib/photo";
import { cx } from "../lib/util";
import s from "./Photo.module.css";

interface PhotoFrameProps {
  src: string;
  alt: string;
  /** Width and height in pixels, so the page doesn't jump when the photo loads. */
  size?: [number, number] | null;
  className?: string;
  onSize?: (size: [number, number]) => void;
}

/** A photo as the feed shows it. Tap for the whole picture. */
export function PhotoFrame({ src, alt, size, className, onSize }: PhotoFrameProps) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<[number, number] | null>(null);
  const known = size ?? loaded;
  const cropped = known ? isCropped(...known) : false;
  if (src.startsWith("art:")) {
    return (
      <div className={cx(s.frame, className)}>
        <PostPhoto src={src} alt={alt} />
      </div>
    );
  }
  return (
    <>
      <button type="button" className={cx(s.frame, known && !cropped && s.whole, className)} style={{ aspectRatio: known ? frameRatio(...known) : undefined }} onClick={() => setOpen(true)} aria-label={`${alt}. Tap to see the whole photo`}>
        <img
          src={src}
          alt=""
          width={known?.[0]}
          height={known?.[1]}
          loading="lazy"
          decoding="async"
          onLoad={(e) => {
            const found: [number, number] = [e.currentTarget.naturalWidth, e.currentTarget.naturalHeight];
            if (!found[0]) return;
            setLoaded(found);
            onSize?.(found);
          }}
        />
        <span className={s.expand}>
          <Maximize2 size={16} aria-hidden />
          {cropped && "See it all"}
        </span>
      </button>
      {open && <PhotoViewer src={src} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The whole photo over everything else. Pinch to zoom; tap beside it, Escape or Back closes it. */
function PhotoViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={s.viewer}
      aria-label={alt}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (!(e.target instanceof HTMLImageElement)) onClose();
      }}
    >
      <img src={src} alt={alt} />
      <IconButton icon={X} label="Close photo" variant="secondary" className={s.close} onClick={onClose} />
    </dialog>
  );
}

/* ---------- Choosing the circle for a profile photo ---------- */

const OUTPUT = 640;
const MAX_ZOOM = 4;

/** Drag and zoom a photo inside the circle everyone will see. Nothing is uploaded until "Use photo". */
export function AvatarCropper({ file, onCancel, onDone }: { file: File | null; onCancel: () => void; onDone: (cropped: File) => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [natural, setNatural] = useState<[number, number] | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  // Where the middle of the circle sits on the photo, as a share of its width and height.
  const [at, setAt] = useState({ x: 0.5, y: 0.5 });
  const img = useRef<HTMLImageElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setSrc(url);
    setNatural(null);
    setFailed(false);
    setZoom(1);
    setAt({ x: 0.5, y: 0.5 });
    return () => void setTimeout(() => URL.revokeObjectURL(url), 1000); // the sheet still shows it on its way out
  }, [file]);

  const [w, h] = natural ?? [1, 1];
  const short = Math.min(w, h);
  /** Half of what the circle covers, as a share of each side: the middle can't go closer to an edge than this. */
  const half = (z: number) => ({ x: short / z / w / 2, y: short / z / h / 2 });
  const keepIn = (p: { x: number; y: number }, z: number) => {
    const m = half(z);
    return { x: Math.min(1 - m.x, Math.max(m.x, p.x)), y: Math.min(1 - m.y, Math.max(m.y, p.y)) };
  };
  const zoomTo = (z: number) => {
    const next = Math.min(MAX_ZOOM, Math.max(1, z));
    setZoom(next);
    setAt((p) => keepIn(p, next));
  };
  /** Move the photo by this many screen pixels. */
  const drag = (dx: number, dy: number) => {
    const box = stage.current?.clientWidth ?? 1;
    const m = half(zoom);
    setAt((p) => keepIn({ x: p.x - (dx / box) * m.x * 2, y: p.y - (dy / box) * m.y * 2 }, zoom));
  };

  const use = () => {
    if (!img.current || !natural || !file) return;
    const side = short / zoom;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.round(Math.min(OUTPUT, side));
    canvas.getContext("2d")?.drawImage(img.current, at.x * w - side / 2, at.y * h - side / 2, side, side, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => (blob ? onDone(new File([blob], "avatar.jpg", { type: "image/jpeg" })) : setFailed(true)), "image/jpeg", 0.9);
  };

  const pct = (n: number) => `${n * 100}%`;
  return (
    <Sheet
      open={Boolean(file)}
      onClose={onCancel}
      title="Position your photo"
      footer={
        <Button variant="primary" size="lg" block onClick={use} disabled={!natural}>
          Use photo
        </Button>
      }
    >
      {failed ? (
        <p role="alert">That file isn’t a photo we can read. Use a JPEG, PNG or WebP.</p>
      ) : (
        <div className={s.cropper}>
          <div
            ref={stage}
            className={s.stage}
            tabIndex={0}
            role="group"
            aria-label="Your photo. Drag it, or use the arrow keys, to choose what the circle shows"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }}
            onPointerMove={(e) => {
              const from = fingers.current.get(e.pointerId);
              if (!from) return;
              const to = { x: e.clientX, y: e.clientY };
              const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
              fingers.current.set(e.pointerId, to);
              if (!other) return drag(to.x - from.x, to.y - from.y);
              const apart = Math.hypot(from.x - other.x, from.y - other.y);
              if (apart > 0) zoomTo((zoom * Math.hypot(to.x - other.x, to.y - other.y)) / apart);
            }}
            onPointerUp={(e) => fingers.current.delete(e.pointerId)}
            onPointerCancel={(e) => fingers.current.delete(e.pointerId)}
            onKeyDown={(e) => {
              const step = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key];
              if (!step) return;
              e.preventDefault();
              drag(step[0], step[1]);
            }}
          >
            {src && (
              <img
                ref={img}
                src={src}
                alt=""
                draggable={false}
                onLoad={(e) => setNatural([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
                onError={() => setFailed(true)}
                style={{
                  width: pct((w / short) * zoom),
                  height: pct((h / short) * zoom),
                  left: pct(0.5 - at.x * (w / short) * zoom),
                  top: pct(0.5 - at.y * (h / short) * zoom),
                }}
              />
            )}
            <span className={s.circle} aria-hidden />
          </div>
          <label className={s.zoom}>
            <span>Zoom</span>
            <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} />
          </label>
          <p className={s.hint}>Drag the photo to move it. The circle is what everyone sees.</p>
        </div>
      )}
    </Sheet>
  );
}
