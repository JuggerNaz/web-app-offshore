import type { jsPDF } from "jspdf";

/**
 * Minimal Canvas 2D adapter that implements the subset of the jsPDF drawing API used by the
 * member-sketch renderers (drawElevationView / drawPlanView / drawPanelTitle / drawFlagLegend).
 *
 * It lets the exact same drawing code that builds the Debris Location report sketch render onto a
 * <canvas>, so the inspection form can preview / export the very same figure as an image.
 *
 * All coordinates are in millimetres (like jsPDF with the default "mm" unit); `pxPerMm` scales them.
 */

const PT_TO_MM = 25.4 / 72;

type Style = "S" | "F" | "FD" | "DF" | undefined;

export class CanvasDoc {
    private ctx: CanvasRenderingContext2D;
    private pxPerMm: number;
    private fontFamily = "Helvetica, Arial, sans-serif";
    private fontWeight: "normal" | "bold" = "normal";
    private fontStyleName: "normal" | "italic" = "normal";
    private fontSizePt = 10;
    private lineWidthMm = 0.2;
    private drawColor = "rgb(0,0,0)";
    private fillColor = "rgb(0,0,0)";
    private textColor = "rgb(0,0,0)";

    constructor(canvas: HTMLCanvasElement, pxPerMm: number) {
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas 2D context is not available");
        this.ctx = ctx;
        this.pxPerMm = pxPerMm;
        ctx.lineJoin = "miter";
        ctx.lineCap = "butt";
        ctx.textBaseline = "alphabetic";
    }

    /** Casts to the jsPDF type so it can be handed to the shared sketch renderers */
    asJsPdf(): jsPDF {
        return this as unknown as jsPDF;
    }

    private px(mm: number) {
        return mm * this.pxPerMm;
    }

    private rgb(r: number, g?: number, b?: number) {
        const gg = g === undefined ? r : g;
        const bb = b === undefined ? r : b;
        return `rgb(${Math.round(r)},${Math.round(gg)},${Math.round(bb)})`;
    }

    private applyFont() {
        this.ctx.font = `${this.fontStyleName} ${this.fontWeight} ${this.fontSizePt * PT_TO_MM * this.pxPerMm}px ${this.fontFamily}`;
    }

    /* ----------------------------- state setters ---------------------------- */

    setDrawColor(r: number, g?: number, b?: number) {
        this.drawColor = this.rgb(r, g, b);
        return this;
    }
    setFillColor(r: number, g?: number, b?: number) {
        this.fillColor = this.rgb(r, g, b);
        return this;
    }
    setTextColor(r: number, g?: number, b?: number) {
        this.textColor = this.rgb(r, g, b);
        return this;
    }
    setLineWidth(w: number) {
        this.lineWidthMm = w;
        return this;
    }
    setLineCap(cap: string | number) {
        const map: Record<string, CanvasLineCap> = { "0": "butt", "1": "round", "2": "square", butt: "butt", round: "round", square: "square" };
        this.ctx.lineCap = map[String(cap)] || "butt";
        return this;
    }
    setLineDashPattern(pattern: number[], _phase = 0) {
        this.ctx.setLineDash((pattern || []).map(v => this.px(v)));
        return this;
    }
    setFontSize(size: number) {
        this.fontSizePt = size;
        return this;
    }
    setFont(_name: string, style?: string) {
        const s = (style || "normal").toLowerCase();
        this.fontWeight = s.includes("bold") ? "bold" : "normal";
        this.fontStyleName = s.includes("italic") ? "italic" : "normal";
        return this;
    }
    getTextWidth(text: string) {
        this.applyFont();
        return this.ctx.measureText(String(text)).width / this.pxPerMm;
    }

    /* -------------------------------- drawing ------------------------------- */

    private paint(style: Style) {
        const ctx = this.ctx;
        const fill = style === "F" || style === "FD" || style === "DF";
        const stroke = style === undefined || style === "S" || style === "FD" || style === "DF";
        if (fill) {
            ctx.fillStyle = this.fillColor;
            ctx.fill();
        }
        if (stroke) {
            ctx.strokeStyle = this.drawColor;
            ctx.lineWidth = Math.max(0.5, this.px(this.lineWidthMm));
            ctx.stroke();
        }
    }

    line(x1: number, y1: number, x2: number, y2: number) {
        const ctx = this.ctx;
        ctx.beginPath();
        ctx.moveTo(this.px(x1), this.px(y1));
        ctx.lineTo(this.px(x2), this.px(y2));
        ctx.strokeStyle = this.drawColor;
        ctx.lineWidth = Math.max(0.5, this.px(this.lineWidthMm));
        ctx.stroke();
        return this;
    }

    rect(x: number, y: number, w: number, h: number, style?: Style) {
        this.ctx.beginPath();
        this.ctx.rect(this.px(x), this.px(y), this.px(w), this.px(h));
        this.paint(style);
        return this;
    }

    roundedRect(x: number, y: number, w: number, h: number, rx: number, _ry: number, style?: Style) {
        const ctx = this.ctx;
        const r = Math.min(this.px(rx), this.px(w) / 2, this.px(h) / 2);
        const X = this.px(x), Y = this.px(y), W = this.px(w), H = this.px(h);
        ctx.beginPath();
        ctx.moveTo(X + r, Y);
        ctx.lineTo(X + W - r, Y);
        ctx.arcTo(X + W, Y, X + W, Y + r, r);
        ctx.lineTo(X + W, Y + H - r);
        ctx.arcTo(X + W, Y + H, X + W - r, Y + H, r);
        ctx.lineTo(X + r, Y + H);
        ctx.arcTo(X, Y + H, X, Y + H - r, r);
        ctx.lineTo(X, Y + r);
        ctx.arcTo(X, Y, X + r, Y, r);
        ctx.closePath();
        this.paint(style);
        return this;
    }

    circle(x: number, y: number, r: number, style?: Style) {
        this.ctx.beginPath();
        this.ctx.arc(this.px(x), this.px(y), Math.max(0, this.px(r)), 0, Math.PI * 2);
        this.paint(style);
        return this;
    }

    triangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, style?: Style) {
        const ctx = this.ctx;
        ctx.beginPath();
        ctx.moveTo(this.px(x1), this.px(y1));
        ctx.lineTo(this.px(x2), this.px(y2));
        ctx.lineTo(this.px(x3), this.px(y3));
        ctx.closePath();
        this.paint(style);
        return this;
    }

    text(text: string | string[], x: number, y: number, opts?: { align?: "left" | "center" | "right" }) {
        const ctx = this.ctx;
        this.applyFont();
        ctx.fillStyle = this.textColor;
        ctx.textAlign = opts?.align === "center" ? "center" : opts?.align === "right" ? "right" : "left";
        const lines = Array.isArray(text) ? text : [String(text)];
        const lineH = this.fontSizePt * PT_TO_MM * 1.15;
        lines.forEach((ln, i) => ctx.fillText(ln, this.px(x), this.px(y + i * lineH)));
        ctx.textAlign = "left";
        return this;
    }
}
