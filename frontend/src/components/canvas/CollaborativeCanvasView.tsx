import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Circle,
  Eraser,
  Image as ImageIcon,
  Pencil,
  Square,
  Type,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button, ConfirmModal } from "@/components/ui";
import { connectSocket, getSocket } from "@/lib/socket";
import { rejoinOnConnect } from "@/lib/socketRejoin";
import { useAuthStore } from "@/store/authStore";

type Tool =
  "pen" | "eraser" | "rectangle" | "circle" | "arrow" | "text" | "image";

interface Point {
  x: number;
  y: number;
}

interface CanvasElement {
  id: string;
  type: Exclude<Tool, "eraser">;
  x: number;
  y: number;
  width?: number;
  height?: number;
  color: string;
  strokeWidth: number;
  points?: Point[];
  text?: string;
  imageUrl?: string;
  /** Set by the server; absent on what was drawn here just now. */
  authorId?: string;
}

type Change = (list: CanvasElement[]) => CanvasElement[];

// One fixed drawing size, scaled by CSS, so everyone sees things in the same places.
const WIDTH = 1200;
const HEIGHT = 700;
const COLOURS = ["#000000", "#3b82f6", "#ef4444", "#10b981", "#f59e0b"];
const TOOLS = [
  ["pen", "Pencil", Pencil],
  ["rectangle", "Rectangle", Square],
  ["circle", "Circle", Circle],
  ["arrow", "Arrow", ArrowRight],
  ["text", "Text", Type],
  ["eraser", "Eraser", Eraser],
] as const;

function draw(
  ctx: CanvasRenderingContext2D,
  el: CanvasElement,
  images: Map<string, HTMLImageElement>,
  redraw: () => void,
) {
  ctx.strokeStyle = ctx.fillStyle = el.color;
  ctx.lineWidth = el.strokeWidth;
  ctx.lineCap = ctx.lineJoin = "round";
  const w = el.width ?? 0;
  const h = el.height ?? 0;
  ctx.beginPath();
  if (el.type === "pen") {
    el.points?.forEach((p, i) =>
      i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
    );
    ctx.stroke();
  } else if (el.type === "rectangle") {
    ctx.strokeRect(el.x, el.y, w, h);
  } else if (el.type === "circle") {
    ctx.ellipse(
      el.x + w / 2,
      el.y + h / 2,
      Math.abs(w / 2),
      Math.abs(h / 2),
      0,
      0,
      2 * Math.PI,
    );
    ctx.stroke();
  } else if (el.type === "arrow") {
    const [endX, endY] = [el.x + w, el.y + h];
    const angle = Math.atan2(h, w);
    ctx.moveTo(el.x, el.y);
    ctx.lineTo(endX, endY);
    for (const side of [-1, 1]) {
      ctx.moveTo(endX, endY);
      ctx.lineTo(
        endX - 14 * Math.cos(angle + (side * Math.PI) / 6),
        endY - 14 * Math.sin(angle + (side * Math.PI) / 6),
      );
    }
    ctx.stroke();
  } else if (el.type === "text") {
    ctx.font = `${el.strokeWidth * 4 + 16}px sans-serif`;
    ctx.fillText(el.text ?? "", el.x, el.y);
  } else if (el.imageUrl) {
    let image = images.get(el.id);
    if (!image) {
      image = new Image();
      image.onload = redraw;
      image.src = el.imageUrl;
      images.set(el.id, image);
    }
    // one that failed to decode is "complete" too, and drawing it throws
    if (image.complete && image.naturalWidth > 0)
      ctx.drawImage(image, el.x, el.y, w, h);
  }
}

/** Whether a click lands on the element, for the eraser. */
function hits(el: CanvasElement, at: Point) {
  if (el.type === "pen")
    return !!el.points?.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < 12);
  const w = el.type === "text" ? (el.text?.length ?? 0) * 12 : (el.width ?? 0);
  const h = el.type === "text" ? -24 : (el.height ?? 0);
  return (
    at.x >= Math.min(el.x, el.x + w) - 8 &&
    at.x <= Math.max(el.x, el.x + w) + 8 &&
    at.y >= Math.min(el.y, el.y + h) - 8 &&
    at.y <= Math.max(el.y, el.y + h) + 8
  );
}

/** A picture shrunk until it is small enough to save. */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return {
    url: canvas.toDataURL("image/jpeg", 0.8),
    width: canvas.width,
    height: canvas.height,
  };
}

/** The saved, shared whiteboard of one channel. */
export default function CollaborativeCanvasView({
  channelId,
}: {
  channelId: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const userId = useAuthStore((s) => s.user?.id);
  const images = useRef(new Map<string, HTMLImageElement>());
  const current = useRef<CanvasElement | null>(null);
  const [elements, setElements] = useState<CanvasElement[]>([]);
  const [access, setAccess] = useState<{
    canDraw: boolean;
    canClear: boolean;
  } | null>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLOURS[1]);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [typing, setTyping] = useState<(Point & { text: string }) | null>(null);
  const [clearing, setClearing] = useState(false);
  const [, setFrame] = useState(0);

  const [failed, setFailed] = useState(false);
  // changes heard while a copy of the board is on its way; replayed on top of it
  const heard = useRef<Change[] | null>(null);
  const joins = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined);

  const join = useCallback(() => {
    const mine = ++joins.current;
    clearTimeout(retry.current);
    heard.current = [];
    setFailed(false);
    const attempt = (left: number) =>
      getSocket().emit("canvas:join", { channelId }, (res: any) => {
        if (mine !== joins.current) return;
        if (res?.success) {
          const changes = heard.current ?? [];
          heard.current = null;
          setElements(
            changes.reduce((list, change) => change(list), res.elements),
          );
          setAccess({ canDraw: res.canDraw, canClear: res.canClear });
          return;
        }
        // refused while an earlier board was still loading, or for going too fast
        if (left > 0) retry.current = setTimeout(() => attempt(left - 1), 1000);
        else setFailed(true);
      });
    attempt(4);
  }, [channelId]);

  useEffect(() => {
    connectSocket();
    const socket = getSocket();
    const stopRejoin = rejoinOnConnect(socket, join);
    const mine = (p: { channelId: string }) => p.channelId === channelId;
    const apply = (change: Change) => {
      heard.current?.push(change);
      setElements(change);
    };
    const added = (p: { channelId: string; element: CanvasElement }) => {
      if (!mine(p)) return;
      apply((list) =>
        list.some((e) => e.id === p.element.id)
          ? list.map((e) => (e.id === p.element.id ? p.element : e))
          : [...list, p.element],
      );
    };
    const removed = (p: { channelId: string; id: string }) => {
      if (mine(p)) apply((list) => list.filter((e) => e.id !== p.id));
    };
    const cleared = (p: { channelId: string }) => {
      if (mine(p)) apply(() => []);
    };
    socket.on("canvas:added", added);
    socket.on("canvas:removed", removed);
    socket.on("canvas:cleared", cleared);
    return () => {
      stopRejoin();
      joins.current += 1;
      clearTimeout(retry.current);
      socket.off("canvas:added", added);
      socket.off("canvas:removed", removed);
      socket.off("canvas:cleared", cleared);
      socket.emit("canvas:leave", { channelId });
    };
  }, [channelId, join]);

  const redraw = useCallback(() => setFrame((n) => n + 1), []);

  // every render: the list, or the shape being drawn, has changed
  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    for (const el of elements) draw(ctx, el, images.current, redraw);
    if (current.current) draw(ctx, current.current, images.current, redraw);
  });

  /** Sends a change; if the server refuses it, shows what is really saved. */
  const send = (event: string, body: object, refused: string) =>
    getSocket().emit(event, { channelId, ...body }, (res: any) => {
      if (res?.success) return;
      toast.error(refused);
      join();
    });

  const add = (el: CanvasElement) => {
    setElements((list) => [...list, el]);
    send("canvas:add", { element: el }, "Could not save that drawing");
  };

  const point = (e: React.PointerEvent): Point => {
    const box = canvasRef.current!.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - box.left) * WIDTH) / box.width),
      y: Math.round(((e.clientY - box.top) * HEIGHT) / box.height),
    };
  };

  const down = (e: React.PointerEvent) => {
    if (!access?.canDraw || tool === "image") return;
    const at = point(e);
    if (tool === "eraser") {
      const found = [...elements]
        .reverse()
        .find(
          (el) =>
            (access.canClear || !el.authorId || el.authorId === userId) &&
            hits(el, at),
        );
      if (!found) return;
      setElements((list) => list.filter((el) => el.id !== found.id));
      send("canvas:remove", { id: found.id }, "Could not erase that");
      return;
    }
    if (tool === "text") {
      e.preventDefault();
      setTyping({ ...at, text: "" });
      return;
    }
    canvasRef.current!.setPointerCapture(e.pointerId);
    current.current = {
      id: crypto.randomUUID(),
      type: tool,
      ...at,
      color,
      strokeWidth,
      ...(tool === "pen" ? { points: [at] } : { width: 0, height: 0 }),
    };
  };

  const move = (e: React.PointerEvent) => {
    const el = current.current;
    if (!el) return;
    const at = point(e);
    // long strokes are kept within the server's limit
    if (el.points) {
      if (el.points.length < 1000) el.points.push(at);
    } else {
      el.width = at.x - el.x;
      el.height = at.y - el.y;
    }
    redraw();
  };

  const up = () => {
    const el = current.current;
    current.current = null;
    // a click without a drag draws nothing
    if (!el || (el.points ? el.points.length < 2 : !el.width && !el.height))
      return redraw();
    add(el);
  };

  const finishText = () => {
    const text = typing?.text.trim();
    if (typing && text)
      add({
        id: crypto.randomUUID(),
        type: "text",
        x: typing.x,
        y: typing.y,
        text: text.slice(0, 500),
        color,
        strokeWidth,
      });
    setTyping(null);
  };

  const addImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const { url, width, height } = await shrink(file);
      add({
        id: crypto.randomUUID(),
        type: "image",
        x: 40,
        y: 40,
        width,
        height,
        imageUrl: url,
        color: "#000000",
        strokeWidth: 1,
      });
    } catch {
      toast.error("That file is not a picture");
    }
  };

  if (failed)
    return (
      <div className="p-4 space-y-2">
        <p className="text-body-sm text-ink-muted">Could not load the board.</p>
        <Button size="sm" variant="secondary" onClick={join}>
          Retry
        </Button>
      </div>
    );
  if (!access)
    return <p className="p-4 text-body-sm text-ink-muted">Opening board...</p>;

  const button = (active: boolean) =>
    `p-2 rounded-md ${active ? "bg-primary text-white" : "text-ink-muted hover:bg-surface-hover"}`;

  return (
    <div className="flex flex-col h-full bg-surface rounded-md border border-hairline overflow-hidden">
      {access.canDraw ? (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-hairline">
          {TOOLS.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={tool === id}
              onClick={() => setTool(id)}
              className={button(tool === id)}
            >
              <Icon size={16} />
            </button>
          ))}
          <label
            title="Add picture"
            className={`${button(false)} cursor-pointer`}
          >
            <ImageIcon size={16} />
            <input
              type="file"
              accept="image/*"
              aria-label="Add picture"
              className="sr-only"
              onChange={addImage}
            />
          </label>
          {COLOURS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Colour ${c}`}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              style={{ backgroundColor: c }}
              className={`w-5 h-5 rounded-full border-2 ${color === c ? "border-ink scale-125" : "border-hairline"}`}
            />
          ))}
          <select
            aria-label="Line width"
            value={strokeWidth}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            className="h-8 px-2 rounded-md bg-surface border border-hairline text-caption text-ink"
          >
            <option value={3}>Thin</option>
            <option value={6}>Medium</option>
            <option value={10}>Thick</option>
          </select>
          {access.canClear && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setClearing(true)}
            >
              Clear board
            </Button>
          )}
        </div>
      ) : (
        <p className="px-3 py-2 border-b border-hairline text-caption text-ink-muted">
          You can view this board but not draw on it.
        </p>
      )}

      <div className="flex-1 overflow-auto bg-canvas-soft p-2">
        <div
          className="relative mx-auto w-full"
          style={{ maxWidth: WIDTH, aspectRatio: `${WIDTH} / ${HEIGHT}` }}
        >
          <canvas
            ref={canvasRef}
            width={WIDTH}
            height={HEIGHT}
            role="img"
            aria-label="Whiteboard"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            className="w-full h-full bg-white rounded-sm touch-none cursor-crosshair"
          />
          {typing && (
            <input
              autoFocus
              aria-label="Board text"
              value={typing.text}
              onChange={(e) => setTyping({ ...typing, text: e.target.value })}
              onBlur={finishText}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              style={{
                left: `${(typing.x / WIDTH) * 100}%`,
                top: `${(typing.y / HEIGHT) * 100}%`,
                color,
              }}
              className="absolute -translate-y-full bg-white/80 border-b-2 border-primary text-body-sm outline-none"
            />
          )}
        </div>
      </div>

      <ConfirmModal
        isOpen={clearing}
        onClose={() => setClearing(false)}
        onConfirm={() => {
          setClearing(false);
          setElements([]);
          send("canvas:clear", {}, "Could not clear the board");
        }}
        title="Clear board"
        description="Everything on this board is removed for everyone."
        confirmLabel="Clear"
      />
    </div>
  );
}
