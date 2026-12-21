"use client";

import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ImagePlus, Type, Circle as CircleIcon, Square, MoveUpRight, Trash2, CheckCircle2, XCircle, Loader2, ArrowUpToLine } from "lucide-react";
import {
    DebrisLineDrawingPrepared,
    createLineDrawingCanvas,
    renderDebrisLineDrawing
} from "@/utils/report-generators/debris-line-drawing";

/* -------------------------------------------------------------------------- */
/*  Overlay model                                                             */
/* -------------------------------------------------------------------------- */

type OverlayKind = "emoji" | "text" | "arrow" | "circle" | "rect" | "image";

interface OverlayItem {
    id: string;
    kind: OverlayKind;
    /** centre of the item as a fraction of stage width / height (0..1) */
    cx: number;
    cy: number;
    /** width (or font size for emoji / text) as a fraction of stage width */
    size: number;
    rotation: number; // degrees
    color: string;
    text?: string; // emoji glyph or text content
    src?: string; // image data url
    aspect?: number; // image height / width
}

const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const TEXT_FONT = "Helvetica, Arial, sans-serif";

const DEBRIS_PALETTE: { glyph: string; label: string }[] = [
    { glyph: "🪢", label: "Rope" },
    { glyph: "🕸️", label: "Net" },
    { glyph: "🛞", label: "Tyre" },
    { glyph: "🛢️", label: "Drum" },
    { glyph: "⛓️", label: "Chain" },
    { glyph: "🪵", label: "Wood" },
    { glyph: "🔩", label: "Bolt / metal" },
    { glyph: "🔧", label: "Tool" },
    { glyph: "🪜", label: "Ladder / scaffold" },
    { glyph: "🧱", label: "Block" },
    { glyph: "🪨", label: "Rock" },
    { glyph: "🎣", label: "Fishing line" },
    { glyph: "📏", label: "Pipe / bar" },
    { glyph: "🗑️", label: "Waste" },
    { glyph: "⚠️", label: "Warning" },
    { glyph: "❗", label: "Attention" },
    { glyph: "📍", label: "Pin" },
    { glyph: "🚩", label: "Flag" },
    { glyph: "❌", label: "Cross" },
    { glyph: "🔴", label: "Red dot" },
    { glyph: "🟡", label: "Yellow dot" },
    { glyph: "🔵", label: "Blue dot" }
];

const COLORS = ["#dc2626", "#f59e0b", "#16a34a", "#2563eb", "#111827", "#ffffff"];

const uid = () => Math.random().toString(36).slice(2, 10);

const itemBox = (it: OverlayItem, stageW: number) => {
    const w = it.size * stageW;
    if (it.kind === "image") return { w, h: w * (it.aspect || 1) };
    if (it.kind === "arrow") return { w, h: w * 0.4 };
    if (it.kind === "rect") return { w, h: w * 0.6 };
    if (it.kind === "circle") return { w, h: w };
    return { w, h: w }; // emoji / text: box is only used for the selection frame
};

/* -------------------------------------------------------------------------- */
/*  Dialog                                                                    */
/* -------------------------------------------------------------------------- */

interface LineDrawingDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    prepared: DebrisLineDrawingPrepared | null;
    fileBaseName: string;
    /** Called with the final PNG (sketch + flattened overlays) when the user chooses to use it */
    onUse: (file: File) => void;
}

export const LineDrawingDialog: React.FC<LineDrawingDialogProps> = ({ open, onOpenChange, prepared, fileBaseName, onUse }) => {
    const [baseUrl, setBaseUrl] = React.useState<string>("");
    const [items, setItems] = React.useState<OverlayItem[]>([]);
    const [selectedId, setSelectedId] = React.useState<string | null>(null);
    const [stageW, setStageW] = React.useState(0);
    const [busy, setBusy] = React.useState(false);
    const [textDraft, setTextDraft] = React.useState("Label");
    const [color, setColor] = React.useState(COLORS[0]);

    const baseCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
    const stageRef = React.useRef<HTMLDivElement | null>(null);
    const fileInputRef = React.useRef<HTMLInputElement | null>(null);
    const dragRef = React.useRef<{ id: string; dx: number; dy: number } | null>(null);

    // Render the sketch with the same renderer used by the Debris Location report
    React.useEffect(() => {
        if (!open) return;
        setItems([]);
        setSelectedId(null);
        if (!prepared) { setBaseUrl(""); return; }
        try {
            const canvas = createLineDrawingCanvas();
            renderDebrisLineDrawing(prepared, canvas, false);
            baseCanvasRef.current = canvas;
            setBaseUrl(canvas.toDataURL("image/png"));
        } catch (e) {
            console.error("[LineDrawing] render failed", e);
            toast.error("Could not render the line drawing.");
            setBaseUrl("");
        }
    }, [open, prepared]);

    // Track the on-screen stage width so overlay sizes scale with the preview
    React.useEffect(() => {
        if (!open || !baseUrl) return;
        const el = stageRef.current;
        if (!el) return;
        const update = () => setStageW(el.clientWidth);
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, [open, baseUrl]);

    const stageH = baseCanvasRef.current && stageW ? stageW * (baseCanvasRef.current.height / baseCanvasRef.current.width) : 0;
    const selected = items.find(i => i.id === selectedId) || null;

    const addItem = (partial: Omit<OverlayItem, "id" | "cx" | "cy" | "rotation" | "color"> & Partial<Pick<OverlayItem, "cx" | "cy" | "rotation" | "color">>) => {
        const jitter = (items.length % 6) * 0.02;
        const item: OverlayItem = {
            id: uid(),
            cx: 0.5 + jitter,
            cy: 0.5 + jitter,
            rotation: 0,
            color,
            ...partial
        };
        setItems(prev => [...prev, item]);
        setSelectedId(item.id);
    };

    const updateSelected = (patch: Partial<OverlayItem>) => {
        if (!selectedId) return;
        setItems(prev => prev.map(i => (i.id === selectedId ? { ...i, ...patch } : i)));
    };

    const removeSelected = React.useCallback(() => {
        if (!selectedId) return;
        setItems(prev => prev.filter(i => i.id !== selectedId));
        setSelectedId(null);
    }, [selectedId]);

    const bringToFront = () => {
        if (!selectedId) return;
        setItems(prev => {
            const it = prev.find(i => i.id === selectedId);
            return it ? [...prev.filter(i => i.id !== selectedId), it] : prev;
        });
    };

    /* ------------------------------- dragging ------------------------------ */

    const onItemPointerDown = (e: React.PointerEvent, it: OverlayItem) => {
        e.preventDefault();
        e.stopPropagation();
        const stage = stageRef.current;
        if (!stage) return;
        const rect = stage.getBoundingClientRect();
        dragRef.current = {
            id: it.id,
            dx: (e.clientX - rect.left) / rect.width - it.cx,
            dy: (e.clientY - rect.top) / rect.height - it.cy
        };
        setSelectedId(it.id);
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };

    const onItemPointerMove = (e: React.PointerEvent) => {
        const drag = dragRef.current;
        const stage = stageRef.current;
        if (!drag || !stage) return;
        const rect = stage.getBoundingClientRect();
        const cx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width - drag.dx));
        const cy = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height - drag.dy));
        setItems(prev => prev.map(i => (i.id === drag.id ? { ...i, cx, cy } : i)));
    };

    const onItemPointerUp = (e: React.PointerEvent) => {
        dragRef.current = null;
        try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };

    const onStageDrop = (e: React.DragEvent) => {
        e.preventDefault();
        const glyph = e.dataTransfer.getData("text/x-line-drawing-emoji");
        const stage = stageRef.current;
        if (!glyph || !stage) return;
        const rect = stage.getBoundingClientRect();
        addItem({
            kind: "emoji",
            text: glyph,
            size: 0.05,
            cx: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
            cy: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
        });
    };

    // Delete key removes the selected overlay (unless typing in a field)
    React.useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement | null)?.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA") return;
            if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
                e.preventDefault();
                removeSelected();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, selectedId, removeSelected]);

    const handleImageFile = (file: File | undefined) => {
        if (!file || !file.type.startsWith("image/")) return;
        const reader = new FileReader();
        reader.onload = () => {
            const src = String(reader.result || "");
            const img = new Image();
            img.onload = () => addItem({ kind: "image", src, size: 0.15, aspect: img.naturalHeight / Math.max(1, img.naturalWidth) });
            img.src = src;
        };
        reader.readAsDataURL(file);
    };

    /* -------------------------------- export ------------------------------- */

    const loadImage = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
        });

    const flatten = async (): Promise<Blob> => {
        const base = baseCanvasRef.current;
        if (!base) throw new Error("No drawing");
        const out = document.createElement("canvas");
        out.width = base.width;
        out.height = base.height;
        const ctx = out.getContext("2d")!;
        ctx.drawImage(base, 0, 0);
        const W = out.width;
        const H = out.height;

        for (const it of items) {
            const w = it.size * W;
            ctx.save();
            ctx.translate(it.cx * W, it.cy * H);
            ctx.rotate((it.rotation * Math.PI) / 180);
            ctx.lineJoin = "round";
            ctx.lineCap = "round";
            if (it.kind === "emoji") {
                ctx.font = `${w}px ${EMOJI_FONT}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(it.text || "", 0, 0);
            } else if (it.kind === "text") {
                ctx.font = `bold ${w}px ${TEXT_FONT}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.lineWidth = Math.max(2, w * 0.18);
                ctx.strokeStyle = it.color.toLowerCase() === "#ffffff" ? "#111827" : "#ffffff";
                ctx.strokeText(it.text || "", 0, 0);
                ctx.fillStyle = it.color;
                ctx.fillText(it.text || "", 0, 0);
            } else if (it.kind === "circle") {
                ctx.lineWidth = Math.max(2, w * 0.05);
                ctx.strokeStyle = it.color;
                ctx.beginPath();
                ctx.arc(0, 0, w / 2 - ctx.lineWidth / 2, 0, Math.PI * 2);
                ctx.stroke();
            } else if (it.kind === "rect") {
                const h = w * 0.6;
                ctx.lineWidth = Math.max(2, w * 0.05);
                ctx.strokeStyle = it.color;
                ctx.strokeRect(-w / 2 + ctx.lineWidth / 2, -h / 2 + ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
            } else if (it.kind === "arrow") {
                const lw = Math.max(3, w * 0.07);
                const head = w * 0.28;
                ctx.lineWidth = lw;
                ctx.strokeStyle = it.color;
                ctx.fillStyle = it.color;
                ctx.beginPath();
                ctx.moveTo(-w / 2, 0);
                ctx.lineTo(w / 2 - head * 0.6, 0);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(w / 2, 0);
                ctx.lineTo(w / 2 - head, -head * 0.6);
                ctx.lineTo(w / 2 - head, head * 0.6);
                ctx.closePath();
                ctx.fill();
            } else if (it.kind === "image" && it.src) {
                const img = await loadImage(it.src);
                const h = w * (it.aspect || img.naturalHeight / img.naturalWidth);
                ctx.drawImage(img, -w / 2, -h / 2, w, h);
            }
            ctx.restore();
        }
        return await new Promise<Blob>((resolve, reject) => out.toBlob(b => (b ? resolve(b) : reject(new Error("Export failed"))), "image/png"));
    };

    const handleUse = async () => {
        setBusy(true);
        try {
            const blob = await flatten();
            const safe = (fileBaseName || "Debris_Location_Sketch").replace(/[^\w\-]+/g, "_");
            const file = new File([blob], `${safe}.png`, { type: "image/png" });
            onUse(file);
            onOpenChange(false);
        } catch (e) {
            console.error("[LineDrawing] export failed", e);
            toast.error("Could not create the line drawing attachment.");
        } finally {
            setBusy(false);
        }
    };

    /* -------------------------------- render ------------------------------- */

    // Sizes use container-query units (1cqw = 1% of the stage width) so overlays always scale with the
    // preview and never depend on a measured pixel width.
    const renderItem = (it: OverlayItem) => {
        const isSel = it.id === selectedId;
        const sizeCq = `${it.size * 100}cqw`;
        const common: React.CSSProperties = {
            position: "absolute",
            zIndex: 10,
            left: `${it.cx * 100}%`,
            top: `${it.cy * 100}%`,
            transform: `translate(-50%, -50%) rotate(${it.rotation}deg)`,
            cursor: "grab",
            touchAction: "none",
            userSelect: "none",
            outline: isSel ? "1.5px dashed #3b82f6" : "none",
            outlineOffset: 2,
            lineHeight: 1
        };
        let content: React.ReactNode = null;
        if (it.kind === "emoji") {
            content = <span style={{ fontSize: sizeCq, fontFamily: EMOJI_FONT, display: "block", lineHeight: 1 }}>{it.text}</span>;
        } else if (it.kind === "text") {
            const halo = it.color.toLowerCase() === "#ffffff" ? "#111827" : "#ffffff";
            content = (
                <span
                    style={{
                        fontSize: sizeCq, fontFamily: TEXT_FONT, fontWeight: 700, color: it.color, whiteSpace: "pre", display: "block", lineHeight: 1,
                        textShadow: `-1px -1px 0 ${halo}, 1px -1px 0 ${halo}, -1px 1px 0 ${halo}, 1px 1px 0 ${halo}`
                    }}
                >
                    {it.text}
                </span>
            );
        } else if (it.kind === "circle") {
            content = <svg viewBox="0 0 100 100" style={{ width: sizeCq, height: sizeCq, display: "block" }}><circle cx={50} cy={50} r={47.5} fill="none" stroke={it.color} strokeWidth={5} /></svg>;
        } else if (it.kind === "rect") {
            content = <svg viewBox="0 0 100 60" style={{ width: sizeCq, height: `${it.size * 60}cqw`, display: "block" }}><rect x={2.5} y={2.5} width={95} height={55} fill="none" stroke={it.color} strokeWidth={5} /></svg>;
        } else if (it.kind === "arrow") {
            content = (
                <svg viewBox="-50 -20 100 40" style={{ width: sizeCq, height: `${it.size * 40}cqw`, display: "block", overflow: "visible" }}>
                    <line x1={-50} y1={0} x2={33.2} y2={0} stroke={it.color} strokeWidth={7} strokeLinecap="round" />
                    <polygon points="50,0 22,-16.8 22,16.8" fill={it.color} />
                </svg>
            );
        } else if (it.kind === "image") {
            // eslint-disable-next-line @next/next/no-img-element
            content = <img src={it.src} alt="" draggable={false} style={{ width: sizeCq, height: `${it.size * 100 * (it.aspect || 1)}cqw`, maxWidth: "none", display: "block", pointerEvents: "none" }} />;
        }
        return (
            <div
                key={it.id}
                style={common}
                onPointerDown={e => onItemPointerDown(e, it)}
                onPointerMove={onItemPointerMove}
                onPointerUp={onItemPointerUp}
                onPointerCancel={onItemPointerUp}
            >
                {content}
            </div>
        );
    };

    const hasTextLike = selected && (selected.kind === "text" || selected.kind === "emoji");

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-[1100px] w-[96vw] max-h-[94vh] overflow-y-auto p-4 gap-3">
                <DialogHeader>
                    <DialogTitle className="text-sm font-black uppercase tracking-wide">Line Drawing - Debris Location Sketch</DialogTitle>
                    <DialogDescription className="text-xs">
                        Preview of the sketch used in the Debris Location report. Drag emojis, text, shapes or images onto it, then choose whether to attach it.
                    </DialogDescription>
                </DialogHeader>

                {!baseUrl ? (
                    <div className="h-64 flex items-center justify-center text-slate-500 text-xs gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" /> Preparing sketch...
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-3">
                        <div
                            ref={stageRef}
                            className="relative w-full select-none bg-white border border-slate-300 rounded overflow-hidden"
                            style={{ containerType: "inline-size", aspectRatio: baseCanvasRef.current ? `${baseCanvasRef.current.width} / ${baseCanvasRef.current.height}` : undefined }}
                            onPointerDown={() => setSelectedId(null)}
                            onDragOver={e => e.preventDefault()}
                            onDrop={onStageDrop}
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={baseUrl} alt="Debris location sketch" draggable={false} className="absolute inset-0 w-full h-full pointer-events-none" />
                            {items.map(renderItem)}
                        </div>

                        <div className="space-y-3 text-xs">
                            <div>
                                <div className="font-bold uppercase text-[10px] text-slate-500 mb-1">Debris / markers (click or drag onto sketch)</div>
                                <div className="grid grid-cols-6 gap-1">
                                    {DEBRIS_PALETTE.map(p => (
                                        <button
                                            key={p.glyph}
                                            type="button"
                                            title={p.label}
                                            draggable
                                            onDragStart={e => e.dataTransfer.setData("text/x-line-drawing-emoji", p.glyph)}
                                            onClick={() => addItem({ kind: "emoji", text: p.glyph, size: 0.05 })}
                                            className="h-8 text-lg rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                            style={{ fontFamily: EMOJI_FONT }}
                                        >
                                            {p.glyph}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <div className="font-bold uppercase text-[10px] text-slate-500 mb-1">Text</div>
                                <div className="flex gap-1">
                                    <Input value={textDraft} onChange={e => setTextDraft(e.target.value)} className="h-7 text-xs" placeholder="Label..." />
                                    <Button type="button" size="sm" variant="outline" className="h-7 px-2" onClick={() => textDraft.trim() && addItem({ kind: "text", text: textDraft.trim(), size: 0.025 })}>
                                        <Type className="w-3.5 h-3.5" />
                                    </Button>
                                </div>
                            </div>

                            <div>
                                <div className="font-bold uppercase text-[10px] text-slate-500 mb-1">Shapes & image</div>
                                <div className="flex gap-1">
                                    <Button type="button" size="sm" variant="outline" className="h-7 px-2" title="Arrow" onClick={() => addItem({ kind: "arrow", size: 0.12 })}><MoveUpRight className="w-3.5 h-3.5" /></Button>
                                    <Button type="button" size="sm" variant="outline" className="h-7 px-2" title="Circle" onClick={() => addItem({ kind: "circle", size: 0.07 })}><CircleIcon className="w-3.5 h-3.5" /></Button>
                                    <Button type="button" size="sm" variant="outline" className="h-7 px-2" title="Rectangle" onClick={() => addItem({ kind: "rect", size: 0.1 })}><Square className="w-3.5 h-3.5" /></Button>
                                    <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px] font-bold" onClick={() => fileInputRef.current?.click()}><ImagePlus className="w-3.5 h-3.5 mr-1" />Image</Button>
                                    <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={e => { handleImageFile(e.target.files?.[0]); e.target.value = ""; }} />
                                </div>
                                <div className="flex gap-1 mt-2">
                                    {COLORS.map(c => (
                                        <button
                                            key={c}
                                            type="button"
                                            onClick={() => { setColor(c); if (selected && selected.kind !== "emoji" && selected.kind !== "image") updateSelected({ color: c }); }}
                                            className="w-5 h-5 rounded-full border border-slate-400"
                                            style={{ background: c, outline: color === c ? "2px solid #3b82f6" : "none", outlineOffset: 1 }}
                                            title="Colour for new text / shapes"
                                        />
                                    ))}
                                </div>
                            </div>

                            <div className="border-t border-slate-200 dark:border-slate-700 pt-2">
                                <div className="font-bold uppercase text-[10px] text-slate-500 mb-1">Selected overlay</div>
                                {!selected ? (
                                    <div className="text-slate-400 text-[11px]">Click an overlay on the sketch to resize, rotate or delete it.</div>
                                ) : (
                                    <div className="space-y-2">
                                        {selected.kind === "text" && (
                                            <Input value={selected.text || ""} onChange={e => updateSelected({ text: e.target.value })} className="h-7 text-xs" />
                                        )}
                                        <label className="flex items-center gap-2">
                                            <span className="w-12 text-[10px] text-slate-500">Size</span>
                                            <input type="range" min={hasTextLike ? 0.015 : 0.03} max={0.4} step={0.0025} value={selected.size} onChange={e => updateSelected({ size: Number(e.target.value) })} className="flex-1" />
                                        </label>
                                        <label className="flex items-center gap-2">
                                            <span className="w-12 text-[10px] text-slate-500">Rotate</span>
                                            <input type="range" min={-180} max={180} step={1} value={selected.rotation} onChange={e => updateSelected({ rotation: Number(e.target.value) })} className="flex-1" />
                                        </label>
                                        <div className="flex gap-1">
                                            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={bringToFront}><ArrowUpToLine className="w-3.5 h-3.5 mr-1" />Front</Button>
                                            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[10px] text-red-600" onClick={removeSelected}><Trash2 className="w-3.5 h-3.5 mr-1" />Delete</Button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500">{items.length} overlay{items.length === 1 ? "" : "s"} - will be flattened into the attachment image.</span>
                    <div className="flex gap-2">
                        <Button type="button" variant="outline" size="sm" className="h-8 text-xs font-bold" onClick={() => onOpenChange(false)} disabled={busy}>
                            <XCircle className="w-4 h-4 mr-1" /> Cancel
                        </Button>
                        <Button type="button" size="sm" className="h-8 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white" onClick={handleUse} disabled={busy || !baseUrl}>
                            {busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-1" />} Attach
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
};