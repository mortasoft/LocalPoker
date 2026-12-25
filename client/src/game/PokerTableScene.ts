import Phaser from 'phaser';
import { PlayerState, TableState } from '../types';
import { soundFX } from '../utils/sound';

/* ──────────────────────────── Constants ──────────────────────────── */

// Card textures are rendered large and scaled down so they stay crisp on retina screens.
const CARD_TEX_W = 180;
const CARD_TEX_H = 252;
const CARD_RATIO = CARD_TEX_H / CARD_TEX_W;
const CHIP_TEX = 96;

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['h', 'd', 'c', 's'];
const SUIT_INFO: Record<string, { symbol: string; color: string }> = {
  h: { symbol: '♥', color: '#c8102e' },
  d: { symbol: '♦', color: '#c8102e' },
  c: { symbol: '♣', color: '#111018' },
  s: { symbol: '♠', color: '#111018' },
};

const SANS = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const SERIF = 'Cinzel, "Playfair Display", Georgia, serif';

const CHIP_COLORS: { key: string; fill: string; edge: string }[] = [
  { key: 'chip_white', fill: '#e9e4d8', edge: '#2563eb' },
  { key: 'chip_red', fill: '#b3243a', edge: '#f5f0e6' },
  { key: 'chip_green', fill: '#13794f', edge: '#f5f0e6' },
  { key: 'chip_black', fill: '#17151d', edge: '#d9ad45' },
  { key: 'chip_purple', fill: '#5b2a86', edge: '#f3dc94' },
  { key: 'chip_gold', fill: '#c3922c', edge: '#fff3c9' },
];

const ACTION_LABELS: Record<string, { text: string; bg: number; fg: string }> = {
  FOLD: { text: 'RETIRA', bg: 0x4a1220, fg: '#ffb3c0' },
  CHECK: { text: 'PASA', bg: 0x23303f, fg: '#cfe3ff' },
  CALL: { text: 'IGUALA', bg: 0x0f3f6b, fg: '#cfe8ff' },
  RAISE: { text: 'SUBE', bg: 0x0d5a3a, fg: '#c8ffe4' },
  'ALL-IN': { text: 'ALL-IN', bg: 0x8a6418, fg: '#fff3c9' },
};

type SlotDef = [number, number];

// Seat slots (normalized around the table: x,y in [-1,1]); index 0 is always the local player.
const PORTRAIT_SLOTS: Record<number, SlotDef[]> = {
  1: [[0, 1]],
  2: [[0, 1], [0, -1]],
  3: [[0, 1], [-1, -0.64], [1, -0.64]],
  4: [[0, 1], [-1, 0.2], [0, -1], [1, 0.2]],
  5: [[0, 1], [-1, 0.4], [-1, -0.64], [1, -0.64], [1, 0.4]],
  6: [[0, 1], [-1, 0.42], [-1, -0.64], [0, -1], [1, -0.64], [1, 0.42]],
  7: [[0, 1], [-1, 0.62], [-1, 0.14], [-0.52, -1], [0.52, -1], [1, 0.14], [1, 0.62]],
  8: [[0, 1], [-1, 0.64], [-1, 0.16], [-1, -0.64], [0, -1], [1, -0.64], [1, 0.16], [1, 0.64]],
};

const LANDSCAPE_SLOTS: Record<number, SlotDef[]> = {
  1: [[0, 1]],
  2: [[0, 1], [0, -1]],
  3: [[0, 1], [-0.5, -1], [0.5, -1]],
  4: [[0, 1], [-1, 0], [0, -1], [1, 0]],
  5: [[0, 1], [-1, 0], [-0.48, -1], [0.48, -1], [1, 0]],
  6: [[0, 1], [-1, 0], [-0.55, -1], [0, -1], [0.55, -1], [1, 0]],
  7: [[0, 1], [-0.6, 1], [-1, -0.05], [-0.48, -1], [0.48, -1], [1, -0.05], [0.6, 1]],
  8: [[0, 1], [-0.6, 1], [-1, 0], [-0.55, -1], [0, -1], [0.55, -1], [1, 0], [0.6, 1]],
};

interface SeatInfo {
  x: number;
  y: number;
  /** avatar radius */
  r: number;
  /** unit vector pointing from seat to table center */
  dirX: number;
  dirY: number;
  betX: number;
  betY: number;
  isHero: boolean;
}

interface TableGeom {
  cx: number;
  cy: number;
  tw: number;
  th: number;
  rail: number;
  portrait: boolean;
}

/* ──────────────────────────── Scene ──────────────────────────── */

export class PokerTableScene extends Phaser.Scene {
  private dpr: number;
  /** device pixels per design unit */
  private u = 1;

  private tableImage!: Phaser.GameObjects.Image;
  private tableTexIdx = 0;
  private centerContainer!: Phaser.GameObjects.Container;
  private betsContainer!: Phaser.GameObjects.Container;
  private seatsContainer!: Phaser.GameObjects.Container;
  private timerGraphics!: Phaser.GameObjects.Graphics;
  private fxContainer!: Phaser.GameObjects.Container;

  private state: TableState | null = null;
  private myUserId = '';
  private lastEventSeq = 0;
  private prevCommunityCount = 0;
  private prevStage = 'WAITING';
  private prevTurnPlayerId: string | null = null;
  private prevHighestBet = 0;
  private prevBets = new Map<string, number>();
  private prevBetSpots = new Map<string, { x: number; y: number }>();
  private seats = new Map<string, SeatInfo>();
  private geom: TableGeom = { cx: 0, cy: 0, tw: 200, th: 300, rail: 14, portrait: true };
  private potPos = { x: 0, y: 0 };
  private texturesReady = false;

  constructor(dpr = 1) {
    super({ key: 'PokerTableScene' });
    this.dpr = dpr;
  }

  /* ───────────── lifecycle ───────────── */

  create(): void {
    this.createTextures();
    this.texturesReady = true;

    this.tableImage = this.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.centerContainer = this.add.container(0, 0);
    this.betsContainer = this.add.container(0, 0);
    this.seatsContainer = this.add.container(0, 0);
    this.timerGraphics = this.add.graphics();
    this.fxContainer = this.add.container(0, 0);

    this.scale.on('resize', this.handleResize, this);
    this.layoutScene();
    this.renderFullState(true);

    // Re-render once web fonts are ready so canvas text uses them.
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    fonts?.ready
      .then(() => {
        if (!this.sys || !this.sys.isActive()) return;
        this.layoutScene();
        this.renderFullState(true);
      })
      .catch(() => { });
  }

  public syncState(nextState: TableState | null, myUserId: string): void {
    this.myUserId = myUserId;
    this.state = nextState;
    if (!this.texturesReady || !this.sys || !this.sys.isActive()) return;
    try {
      this.renderFullState(false);
    } catch (err) {
      console.error('[PokerTableScene] render error', err);
    }
  }

  private handleResize(): void {
    if (!this.texturesReady) return;
    this.layoutScene();
    this.renderFullState(true);
  }

  /* ───────────── helpers ───────────── */

  private px(n: number): number {
    return n * this.u;
  }

  private font(size: number, weight = 700, family = SANS): Phaser.Types.GameObjects.Text.TextStyle {
    return {
      fontFamily: family,
      fontSize: `${Math.round(this.px(size))}px`,
      fontStyle: String(weight),
      color: '#ffffff',
    };
  }

  private stadiumPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    const r = Math.max(0, Math.min(w, h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    ctx.lineTo(x + w, y + h - r);
    ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    ctx.lineTo(x + r, y + h);
    ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    ctx.lineTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    ctx.closePath();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /* ───────────── textures ───────────── */

  private createTextures(): void {
    this.createCardBack();
    for (const rank of RANKS) {
      for (const suit of SUITS) {
        this.createCardFace(rank, suit);
      }
    }
    for (const c of CHIP_COLORS) {
      this.createChip(c.key, c.fill, c.edge);
    }

    if (!this.textures.exists('sparkle')) {
      const tex = this.textures.createCanvas('sparkle', 32, 32);
      if (tex) {
        const ctx = tex.getContext();
        const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 16);
        g.addColorStop(0, '#fffbe6');
        g.addColorStop(0.35, '#f3dc94');
        g.addColorStop(1, 'rgba(217,173,69,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 32, 32);
        tex.refresh();
      }
    }
  }

  private createCardBack(): void {
    if (this.textures.exists('card_back')) return;
    const W = CARD_TEX_W;
    const H = CARD_TEX_H;
    const tex = this.textures.createCanvas('card_back', W, H);
    if (!tex) return;
    const ctx = tex.getContext();

    // White border
    ctx.fillStyle = '#f7f3ea';
    this.roundRect(ctx, 0, 0, W, H, 16);
    ctx.fill();

    // Burgundy field
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#8e1b33');
    g.addColorStop(0.5, '#6a1326');
    g.addColorStop(1, '#4a0d1b');
    ctx.fillStyle = g;
    this.roundRect(ctx, 9, 9, W - 18, H - 18, 10);
    ctx.fill();

    // Diamond lattice
    ctx.save();
    this.roundRect(ctx, 9, 9, W - 18, H - 18, 10);
    ctx.clip();
    ctx.strokeStyle = 'rgba(243, 220, 148, 0.22)';
    ctx.lineWidth = 1.5;
    for (let i = -H; i < W + H; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + H, H);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + H, 0);
      ctx.lineTo(i, H);
      ctx.stroke();
    }
    ctx.restore();

    // Gold frame
    ctx.strokeStyle = '#d9ad45';
    ctx.lineWidth = 3;
    this.roundRect(ctx, 17, 17, W - 34, H - 34, 8);
    ctx.stroke();

    // Central medallion
    const cx = W / 2;
    const cy = H / 2;
    ctx.fillStyle = '#4a0d1b';
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.fill();
    const mg = ctx.createLinearGradient(0, cy - 36, 0, cy + 36);
    mg.addColorStop(0, '#fff3c9');
    mg.addColorStop(0.5, '#e9c76a');
    mg.addColorStop(1, '#9c711f');
    ctx.strokeStyle = mg;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = mg;
    ctx.font = `bold 44px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♠', cx, cy + 2);

    tex.refresh();
  }

  private createCardFace(rank: string, suit: string): void {
    const key = `card_${rank}${suit}`;
    if (this.textures.exists(key)) return;
    const W = CARD_TEX_W;
    const H = CARD_TEX_H;
    const tex = this.textures.createCanvas(key, W, H);
    if (!tex) return;
    const ctx = tex.getContext();
    const info = SUIT_INFO[suit];

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#efe9dc');
    ctx.fillStyle = g;
    this.roundRect(ctx, 0, 0, W, H, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 2;
    this.roundRect(ctx, 1, 1, W - 2, H - 2, 15);
    ctx.stroke();

    ctx.fillStyle = info.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    // Corner index (large for mobile legibility)
    const idxFont = rank === '10' ? 54 : 62;
    ctx.font = `800 ${idxFont}px ${SANS}`;
    ctx.save();
    if (rank === '10') {
      ctx.translate(36, 0);
      ctx.scale(0.86, 1);
      ctx.fillText(rank, 0, 62);
    } else {
      ctx.fillText(rank, 36, 64);
    }
    ctx.restore();
    ctx.font = `44px ${SANS}`;
    ctx.fillText(info.symbol, 36, 108);

    // Bottom-right mirrored index (small)
    ctx.save();
    ctx.translate(W - 26, H - 20);
    ctx.rotate(Math.PI);
    ctx.font = `800 30px ${SANS}`;
    ctx.fillText(rank, 0, 6);
    ctx.font = `24px ${SANS}`;
    ctx.fillText(info.symbol, 0, 30);
    ctx.restore();

    // Center art
    const isFace = rank === 'J' || rank === 'Q' || rank === 'K';
    if (isFace) {
      const fx = 64;
      const fy = 70;
      const fw = W - 88;
      const fh = H - 104;
      const fg = ctx.createLinearGradient(0, fy, 0, fy + fh);
      fg.addColorStop(0, 'rgba(217,173,69,0.20)');
      fg.addColorStop(1, 'rgba(217,173,69,0.05)');
      ctx.fillStyle = fg;
      this.roundRect(ctx, fx, fy, fw, fh, 8);
      ctx.fill();
      ctx.strokeStyle = '#c3922c';
      ctx.lineWidth = 2.5;
      this.roundRect(ctx, fx, fy, fw, fh, 8);
      ctx.stroke();
      ctx.fillStyle = info.color;
      ctx.font = `700 74px ${SERIF}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(rank, fx + fw / 2, fy + fh / 2 - 12);
      ctx.font = `40px ${SANS}`;
      ctx.fillText(info.symbol, fx + fw / 2, fy + fh / 2 + 44);
    } else {
      ctx.textBaseline = 'middle';
      ctx.font = `${rank === 'A' ? 120 : 92}px ${SANS}`;
      ctx.fillText(info.symbol, W / 2 + 18, H / 2 + 26);
    }

    tex.refresh();
  }

  private createChip(key: string, fill: string, edge: string): void {
    if (this.textures.exists(key)) return;
    const S = CHIP_TEX;
    const tex = this.textures.createCanvas(key, S, S);
    if (!tex) return;
    const ctx = tex.getContext();
    const c = S / 2;
    const r = S / 2 - 3;

    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(c, c + 2, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fill();

    // Edge stripes
    ctx.fillStyle = edge;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c, c, r, a - 0.16, a + 0.16);
      ctx.arc(c, c, r * 0.74, a + 0.16, a - 0.16, true);
      ctx.closePath();
      ctx.fill();
    }

    // Inner ring
    ctx.strokeStyle = edge;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(c, c, r * 0.56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Gloss
    const gl = ctx.createRadialGradient(c - r * 0.35, c - r * 0.4, 2, c, c, r);
    gl.addColorStop(0, 'rgba(255,255,255,0.45)');
    gl.addColorStop(0.5, 'rgba(255,255,255,0.05)');
    gl.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fill();

    tex.refresh();
  }

  private drawTableTexture(): void {
    const { tw, th, rail } = this.geom;
    const pad = Math.round(this.px(36));
    const W = Math.ceil(tw + rail * 2 + pad * 2);
    const H = Math.ceil(th + rail * 2 + pad * 2);
    const key = `table_bg_${this.tableTexIdx++ % 2}`;
    if (this.textures.exists(key)) this.textures.remove(key);
    const tex = this.textures.createCanvas(key, W, H);
    if (!tex) return;
    const ctx = tex.getContext();
    const ox = pad;
    const oy = pad;
    const outerW = tw + rail * 2;
    const outerH = th + rail * 2;

    // Drop shadow + rail base
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = this.px(34);
    ctx.shadowOffsetY = this.px(14);
    ctx.fillStyle = '#1b100a';
    this.stadiumPath(ctx, ox, oy, outerW, outerH);
    ctx.fill();
    ctx.restore();

    // Leather rail
    const lg = ctx.createLinearGradient(0, oy, 0, oy + outerH);
    lg.addColorStop(0, '#4a2c1c');
    lg.addColorStop(0.5, '#2a170e');
    lg.addColorStop(1, '#1a0d07');
    ctx.fillStyle = lg;
    this.stadiumPath(ctx, ox, oy, outerW, outerH);
    ctx.fill();

    // Rail top highlight
    ctx.strokeStyle = 'rgba(255, 220, 180, 0.10)';
    ctx.lineWidth = this.px(2);
    this.stadiumPath(ctx, ox + this.px(2), oy + this.px(2), outerW - this.px(4), outerH - this.px(4));
    ctx.stroke();

    // Gold inlay
    const inset = rail * 0.55;
    const gg = ctx.createLinearGradient(0, oy, 0, oy + outerH);
    gg.addColorStop(0, '#fff3c9');
    gg.addColorStop(0.4, '#d9ad45');
    gg.addColorStop(1, '#75531a');
    ctx.strokeStyle = gg;
    ctx.lineWidth = Math.max(1.5, this.px(1.6));
    this.stadiumPath(ctx, ox + inset, oy + inset, outerW - inset * 2, outerH - inset * 2);
    ctx.stroke();

    // Felt
    const fx = ox + rail;
    const fy = oy + rail;
    const fg = ctx.createRadialGradient(
      fx + tw / 2,
      fy + th * 0.42,
      Math.min(tw, th) * 0.05,
      fx + tw / 2,
      fy + th / 2,
      Math.max(tw, th) * 0.72
    );
    fg.addColorStop(0, '#22955f');
    fg.addColorStop(0.45, '#127048');
    fg.addColorStop(0.8, '#0a4a30');
    fg.addColorStop(1, '#063222');
    ctx.fillStyle = fg;
    this.stadiumPath(ctx, fx, fy, tw, th);
    ctx.fill();

    // Felt grain
    ctx.save();
    this.stadiumPath(ctx, fx, fy, tw, th);
    ctx.clip();
    const dots = Math.min(5000, Math.round((tw * th) / 90));
    for (let i = 0; i < dots; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(fx + Math.random() * tw, fy + Math.random() * th, 1.4, 1.4);
    }
    // Inner shadow from the rail
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = this.px(18);
    ctx.lineWidth = this.px(10);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    this.stadiumPath(ctx, fx - this.px(5), fy - this.px(5), tw + this.px(10), th + this.px(10));
    ctx.stroke();
    ctx.restore();

    // Betting line
    const bl = this.px(this.geom.portrait ? 26 : 30);
    ctx.strokeStyle = 'rgba(233, 199, 106, 0.22)';
    ctx.lineWidth = Math.max(1, this.px(1.2));
    this.stadiumPath(ctx, fx + bl, fy + bl, tw - bl * 2, th - bl * 2);
    ctx.stroke();

    // Watermark
    const wmY = fy + th / 2 + (this.geom.portrait ? th * 0.16 : th * 0.2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.font = `700 ${Math.round(this.px(this.geom.portrait ? 17 : 20))}px ${SERIF}`;
    if ('letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${this.px(5)}px`;
    }
    ctx.fillText('MORTAPOKER', fx + tw / 2, wmY);
    ctx.font = `600 ${Math.round(this.px(8.5))}px ${SERIF}`;
    if ('letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${this.px(4)}px`;
    }
    ctx.fillStyle = 'rgba(233, 199, 106, 0.22)';
    ctx.fillText('VIP CLUB · TEXAS HOLD’EM', fx + tw / 2, wmY + this.px(18));

    tex.refresh();

    const oldKey = this.tableImage.texture.key;
    this.tableImage.setTexture(key);
    this.tableImage.setOrigin(0.5);
    this.tableImage.setPosition(this.geom.cx, this.geom.cy);
    this.tableImage.setDisplaySize(W, H);
    this.tableImage.setVisible(true);
    if (oldKey.startsWith('table_bg_') && oldKey !== key && this.textures.exists(oldKey)) {
      this.textures.remove(oldKey);
    }
  }

  /* ───────────── layout ───────────── */

  private layoutScene(): void {
    const W = this.scale.width;
    const H = this.scale.height;
    const cssW = W / this.dpr;
    const cssH = H / this.dpr;
    const portrait = cssW / cssH < 1.0;

    // Global UI scale: grows on tablets/desktop, shrinks slightly on tiny phones.
    const base = portrait ? Math.min(cssW / 390, cssH / 640) : Math.min(cssW / 760, cssH / 430);
    const k = Phaser.Math.Clamp(base, 0.66, 1.45);
    this.u = this.dpr * k;

    let tw: number;
    let th: number;
    if (portrait) {
      const padX = this.px(40);
      const padTop = this.px(66);
      const padBottom = this.px(124);
      tw = Math.min(W - padX * 2, this.px(330));
      th = Math.min(H - padTop - padBottom, tw * 1.85);
      tw = Math.min(tw, th * 0.78);
      const cy = padTop + th / 2 + (H - padTop - padBottom - th) * 0.45;
      this.geom = { cx: W / 2, cy, tw, th, rail: this.px(13), portrait };
    } else {
      const padX = this.px(84);
      const padTop = this.px(58);
      const padBottom = this.px(96);
      th = Math.min(H - padTop - padBottom, this.px(330));
      tw = Math.min(W - padX * 2, th * 2.15);
      th = Math.min(th, tw * 0.6);
      const cy = padTop + th / 2 + (H - padTop - padBottom - th) * 0.45;
      this.geom = { cx: W / 2, cy, tw, th, rail: this.px(15), portrait };
    }

    this.geom.tw = Math.max(this.geom.tw, this.px(120));
    this.geom.th = Math.max(this.geom.th, this.px(80));
    this.drawTableTexture();
  }

  private computeSeats(ordered: PlayerState[]): void {
    this.seats.clear();
    const n = Phaser.Math.Clamp(ordered.length, 1, 8);
    const { cx, cy, tw, th, rail, portrait } = this.geom;
    const slots = (portrait ? PORTRAIT_SLOTS : LANDSCAPE_SLOTS)[n] ?? PORTRAIT_SLOTS[8];
    const rx = tw / 2 + rail;
    const ry = th / 2 + rail;
    const W = this.scale.width;
    const H = this.scale.height;

    ordered.forEach((player, i) => {
      const [nx, ny] = slots[i] ?? [0, -1];
      const isHero = player.id === this.myUserId;
      const r = this.px(isHero ? 25 : portrait ? 20 : 22);

      let x: number;
      let y: number;
      if (i === 0) {
        x = cx;
        y = cy + ry + this.px(portrait ? 22 : 14);
      } else {
        const sideOff = this.px(portrait ? 4 : 10);
        const topOff = this.px(portrait ? 20 : 14);
        x = cx + nx * (rx + (Math.abs(nx) === 1 ? sideOff : 0));
        y = cy + ny * (ry + (Math.abs(ny) === 1 ? topOff : 0));
        if (Math.abs(nx) === 1 && Math.abs(ny) < 1) {
          // Side seats follow the rounded ends of the stadium
          if (portrait) {
            const straight = Math.max(0, ry - rx);
            const dy = Math.abs(y - cy);
            if (dy > straight) {
              const over = dy - straight;
              const inset = rx - Math.sqrt(Math.max(0, rx * rx - over * over));
              x -= nx * inset * 0.9;
            }
          } else {
            x = cx + nx * (rx + sideOff);
          }
        }
      }

      const plateHalfW = this.px(isHero ? 56 : 46);
      x = Phaser.Math.Clamp(x, plateHalfW + this.px(4), W - plateHalfW - this.px(4));
      y = Phaser.Math.Clamp(y, r + this.px(isHero ? 70 : 22), H - r - this.px(isHero ? 50 : 34));

      const vx = cx - x;
      const vy = cy - y;
      const len = Math.max(1, Math.hypot(vx, vy));
      const dirX = vx / len;
      const dirY = vy / len;

      // Bet spot sits on the felt, just inside the betting line
      const betDist = isHero
        ? ry * (portrait ? 0.62 : 0.66)
        : Math.min(len * 0.46, this.px(portrait ? 70 : 88)) + (portrait ? 0 : this.px(6));
      let betX = x + dirX * betDist;
      let betY = y + dirY * betDist;
      if (isHero) {
        if (portrait) {
          betX = cx;
          betY = y - Math.max(betDist, this.px(122));
        } else {
          betX = cx + this.px(84);
          betY = y - this.px(64);
        }
      }

      this.seats.set(player.id, { x, y, r, dirX, dirY, betX, betY, isHero });
    });
  }

  /* ───────────── rendering ───────────── */

  private clearContainer(container: Phaser.GameObjects.Container): void {
    const kill = (obj: Phaser.GameObjects.GameObject) => {
      this.tweens.killTweensOf(obj);
      if (obj instanceof Phaser.GameObjects.Container) obj.list.forEach(kill);
    };
    container.list.forEach(kill);
    container.removeAll(true);
  }

  private renderFullState(skipAnimations: boolean): void {
    this.clearContainer(this.betsContainer);
    this.clearContainer(this.seatsContainer);
    this.clearContainer(this.centerContainer);

    const state = this.state;
    if (!state) {
      this.renderCenterIdle('Conectando con la mesa…');
      return;
    }

    const isNewEvent = Boolean(state.lastEvent && state.lastEvent.seq !== this.lastEventSeq);
    const event = state.lastEvent;
    const isDealEvent =
      !skipAnimations && isNewEvent && event?.type === 'deal' && this.prevStage !== state.stage;

    // Rotate so that the local player is index 0
    const myIdx = state.players.findIndex((p) => p.id === this.myUserId);
    const start = myIdx >= 0 ? myIdx : 0;
    const ordered: { player: PlayerState; origIdx: number }[] = [];
    for (let i = 0; i < state.players.length; i++) {
      const origIdx = (start + i) % state.players.length;
      ordered.push({ player: state.players[origIdx], origIdx });
    }
    this.computeSeats(ordered.map((o) => o.player));

    const inHand = state.stage !== 'WAITING' && state.stage !== 'SHOWDOWN';
    const winners = new Map(
      (state.showdownResults?.winners ?? []).map((w) => [w.playerId, w] as const)
    );
    const winningCards = new Set<string>(
      state.stage === 'SHOWDOWN' ? state.showdownResults?.winners.flatMap((w) => w.cards) ?? [] : []
    );
    const handNames = new Map(
      (state.showdownResults?.allPlayerHands ?? []).map((h) => [h.playerId, h] as const)
    );

    /* Center: pot + community cards */
    this.renderCenter(state, skipAnimations, winningCards);

    /* Stage transition: sweep previous bets into the pot */
    if (!skipAnimations && this.prevStage !== state.stage && this.prevStage !== 'WAITING') {
      for (const [, spot] of this.prevBetSpots) {
        this.spawnChipFlight(spot.x, spot.y, this.potPos.x, this.potPos.y, 'chip_red');
      }
      if (this.prevBetSpots.size > 0) soundFX.playChipsToPot();
    }
    this.prevBetSpots.clear();

    /* Seats */
    ordered.forEach(({ player, origIdx }, visualIdx) => {
      const seat = this.seats.get(player.id);
      if (!seat) return;
      const isTurn = inHand && origIdx === state.currentTurn;
      const isNext =
        inHand &&
        state.nextTurn !== undefined &&
        state.nextTurn >= 0 &&
        origIdx === state.nextTurn &&
        !isTurn;
      const winner = winners.get(player.id);
      const handInfo = handNames.get(player.id);

      this.renderSeat(state, player, seat, {
        isTurn,
        isNext,
        isDealer: origIdx === state.dealerIndex && state.players.length >= 2,
        isSB: origIdx === state.sbIndex && state.stage !== 'WAITING',
        isBB: origIdx === state.bbIndex && state.stage !== 'WAITING',
        winnerAmount: winner?.amountWon ?? 0,
        handName: state.stage === 'SHOWDOWN' && handInfo && !handInfo.isFolded ? handInfo.handName : null,
        revealedCards:
          state.stage === 'SHOWDOWN' && handInfo && !handInfo.isFolded && handInfo.cards.length
            ? handInfo.cards
            : null,
        winningCards,
        dealAnim: isDealEvent && player.cards.length > 0,
        dealOrder: visualIdx,
      });

      // Bet chips in front of the seat
      if (player.currentBet > 0 && state.stage !== 'SHOWDOWN') {
        this.renderBet(seat.betX, seat.betY, player.currentBet);
        this.prevBetSpots.set(player.id, { x: seat.betX, y: seat.betY });
        const prevBet = this.prevBets.get(player.id) ?? 0;
        if (!skipAnimations && player.currentBet > prevBet) {
          this.spawnChipFlight(seat.x, seat.y, seat.betX, seat.betY, 'chip_black');
        }
      }
      this.prevBets.set(player.id, player.currentBet);
    });

    /* Audio & FX */
    if (!skipAnimations) {
      const count = state.communityCards.length;
      if (isDealEvent) {
        // One swish per card, timed with each card's flight from the deck
        ordered.forEach(({ player }, visualIdx) => {
          if (!player.cards.length) return;
          const pan = this.panFor(player.id);
          player.cards.forEach((_, i) => {
            soundFX.playCardDeal((visualIdx * 70 + i * 260) / 1000 + 0.02, pan);
          });
        });
      } else if (count > this.prevCommunityCount) {
        for (let idx = this.prevCommunityCount; idx < count; idx++) {
          soundFX.playCardFlip(((idx - this.prevCommunityCount) * 140 + 270) / 1000);
        }
      }

      if (isNewEvent && event?.type === 'action') {
        const pan = event.actorId ? this.panFor(event.actorId) : 0;
        if (event.action === 'CHECK') soundFX.playCheck(pan);
        else if (event.action === 'FOLD') soundFX.playFold(pan);
        else if (event.action === 'ALL-IN') soundFX.playAllIn(pan);
        else if (event.action === 'CALL') soundFX.playCall(pan);
        else if (event.action === 'RAISE') {
          if (this.prevHighestBet === 0 && state.stage !== 'PRE_FLOP') soundFX.playBet(pan);
          else soundFX.playRaise(pan);
        }
      }

      const currentTurnId = inHand ? state.players[state.currentTurn]?.id ?? null : null;
      if (currentTurnId === this.myUserId && this.prevTurnPlayerId !== this.myUserId) {
        soundFX.playTurnAlert();
      }
      this.prevTurnPlayerId = currentTurnId;

      if (state.stage === 'SHOWDOWN' && this.prevStage !== 'SHOWDOWN' && state.showdownResults) {
        const mine = state.showdownResults.winners.find((w) => w.playerId === this.myUserId);
        if (mine) {
          const me = state.players.find((p) => p.id === this.myUserId);
          const bbs = mine.amountWon / Math.max(1, state.bigBlind);
          let tier: 'small' | 'medium' | 'big' = bbs >= 50 ? 'big' : bbs >= 15 ? 'medium' : 'small';
          if (me?.isAllIn && tier === 'small') tier = 'medium';
          this.time.delayedCall(220, () => soundFX.playWin(tier, this.panFor(this.myUserId)));
        } else if (state.showdownResults.winners[0]) {
          // Lost or spectating: neutral chips sliding away, never a "fail" sound
          const w0 = state.showdownResults.winners[0].playerId;
          this.time.delayedCall(260, () => soundFX.playPotToOther(this.panFor(w0)));
        }
        for (const w of state.showdownResults.winners) {
          const target = this.seats.get(w.playerId);
          if (!target) continue;
          for (let i = 0; i < 7; i++) {
            this.time.delayedCall(260 + i * 70, () => {
              this.spawnChipFlight(
                this.potPos.x + Phaser.Math.Between(-12, 12) * this.u,
                this.potPos.y,
                target.x,
                target.y,
                i % 2 ? 'chip_gold' : 'chip_black'
              );
            });
          }
          this.time.delayedCall(700, () => this.spawnWinParticles(target.x, target.y));
        }
      }
    }

    if (event) this.lastEventSeq = event.seq;
    this.prevHighestBet = state.currentHighestBet;
    this.prevCommunityCount = state.communityCards.length;
    this.prevStage = state.stage;
  }

  private renderCenterIdle(message: string): void {
    const { cx, cy } = this.geom;
    const t = this.add
      .text(cx, cy - this.px(6), message, {
        ...this.font(13, 600),
        color: '#e9dcb8',
      })
      .setOrigin(0.5)
      .setAlpha(0.85);
    this.centerContainer.add(t);
  }

  private cardSize(kind: 'community' | 'hero' | 'other' | 'reveal'): { w: number; h: number } {
    const { tw, portrait } = this.geom;
    let w: number;
    switch (kind) {
      case 'community':
        w = Math.min((tw - this.px(portrait ? 30 : 120)) / 5.45, this.px(portrait ? 50 : 58));
        break;
      case 'hero':
        w = this.px(portrait ? 54 : 58);
        break;
      case 'reveal':
        w = this.px(portrait ? 30 : 34);
        break;
      default:
        w = this.px(portrait ? 19 : 22);
    }
    return { w, h: w * CARD_RATIO };
  }

  private renderCenter(state: TableState, skipAnimations: boolean, winningCards: Set<string>): void {
    const { cx, cy, th, portrait } = this.geom;
    const { w: cw, h: ch } = this.cardSize('community');
    const gap = cw * 0.12;
    const rowW = cw * 5 + gap * 4;
    const commY = cy - (portrait ? th * 0.1 : th * 0.06);

    const potY = portrait ? commY - ch / 2 - this.px(26) : commY + ch / 2 + this.px(22);
    this.potPos = { x: cx, y: potY };

    if (state.stage === 'WAITING') {
      const ready = state.players.filter((p) => p.isReady && p.isActive).length;
      const active = state.players.filter((p) => p.isActive).length;
      const title = this.add
        .text(cx, commY - this.px(10), active < 2 ? 'Esperando jugadores' : 'Esperando que todos estén listos', {
          ...this.font(portrait ? 13 : 15, 700),
          color: '#f3dc94',
          align: 'center',
          wordWrap: { width: this.geom.tw * 0.8 },
        })
        .setOrigin(0.5);
      const sub = this.add
        .text(cx, commY + this.px(14), `${ready}/${active} listos · Ciegas ${state.smallBlind}/${state.bigBlind}`, {
          ...this.font(11, 600),
          color: '#cfe9dc',
        })
        .setOrigin(0.5)
        .setAlpha(0.8);
      this.centerContainer.add([title, sub]);
      this.tweens.add({
        targets: title,
        alpha: { from: 1, to: 0.55 },
        duration: 1400,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
      return;
    }

    // Empty card slots
    const slots = this.add.graphics();
    slots.lineStyle(Math.max(1, this.px(1.2)), 0xe9c76a, 0.18);
    for (let i = 0; i < 5; i++) {
      const sx = cx - rowW / 2 + i * (cw + gap);
      slots.strokeRoundedRect(sx, commY - ch / 2, cw, ch, this.px(5));
    }
    this.centerContainer.add(slots);

    // Community cards
    state.communityCards.forEach((code, idx) => {
      const key = this.textures.exists(`card_${code}`) ? `card_${code}` : 'card_back';
      const x = cx - rowW / 2 + idx * (cw + gap) + cw / 2;
      const highlight = winningCards.size > 0 && winningCards.has(code);
      const dim = winningCards.size > 0 && !highlight;

      const shadow = this.add
        .rectangle(x + this.px(1.5), commY + this.px(3), cw, ch, 0x000000, 0.35)
        .setOrigin(0.5);
      const card = this.add.image(x, commY, key).setDisplaySize(cw, ch);
      const fullScaleX = card.scaleX;
      this.centerContainer.add([shadow, card]);

      if (highlight) {
        card.y -= this.px(6);
        const glow = this.add.graphics();
        glow.lineStyle(this.px(2.5), 0xf3dc94, 1);
        glow.strokeRoundedRect(x - cw / 2, card.y - ch / 2, cw, ch, this.px(5));
        this.centerContainer.add(glow);
      }
      if (dim) card.setTint(0x777777);

      if (!skipAnimations && idx >= this.prevCommunityCount) {
        const delay = (idx - this.prevCommunityCount) * 140;
        card.setTexture('card_back').setDisplaySize(cw, ch);
        card.setScale(fullScaleX, card.scaleY);
        card.y -= this.px(10);
        card.setAlpha(0);
        this.tweens.chain({
          targets: card,
          tweens: [
            { alpha: 1, y: commY, duration: 160, delay, ease: 'Cubic.easeOut' },
            {
              scaleX: 0,
              duration: 110,
              ease: 'Sine.easeIn',
              onComplete: () => {
                if (card.active && card.scene) card.setTexture(key).setDisplaySize(0, ch);
              },
            },
            { displayWidth: cw, duration: 130, ease: 'Sine.easeOut' },
          ],
        });
      }
    });

    // Pot pill
    if (state.pot > 0) {
      const potText = this.add
        .text(this.px(9), 0, state.pot.toLocaleString('es-MX'), {
          ...this.font(portrait ? 14 : 15, 800),
          color: '#fff3c9',
        })
        .setOrigin(0, 0.5);
      const label = this.add
        .text(0, 0, 'BOTE', { ...this.font(9, 700), color: '#d9ad45' })
        .setOrigin(0, 0.5);
      const chip = this.add.image(0, 0, 'chip_gold').setDisplaySize(this.px(18), this.px(18));
      const totalW = this.px(18) + this.px(6) + label.width + this.px(6) + potText.width;
      const pillW = totalW + this.px(26);
      const pillH = this.px(28);
      const bg = this.add.graphics();
      bg.fillStyle(0x050407, 0.72);
      bg.fillRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
      bg.lineStyle(Math.max(1, this.px(1)), 0xd9ad45, 0.6);
      bg.strokeRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
      let x = -totalW / 2;
      chip.setPosition(x + this.px(9), 0);
      x += this.px(18) + this.px(6);
      label.setPosition(x, 0);
      x += label.width + this.px(6);
      potText.setPosition(x, 0);
      const pot = this.add.container(cx, potY, [bg, chip, label, potText]);
      this.centerContainer.add(pot);
    }

    // Stage label under the board
    const stageNames: Record<string, string> = {
      PRE_FLOP: 'PRE-FLOP',
      FLOP: 'FLOP',
      TURN: 'TURN',
      RIVER: 'RIVER',
      SHOWDOWN: 'SHOWDOWN',
    };
    if (!portrait) return;
    const stage = this.add
      .text(cx, commY + ch / 2 + this.px(14), stageNames[state.stage] ?? '', {
        ...this.font(9, 700, SERIF),
        color: '#e9c76a',
      })
      .setOrigin(0.5)
      .setAlpha(0.6)
      .setLetterSpacing(this.px(3));
    this.centerContainer.add(stage);
  }

  private renderSeat(
    state: TableState,
    player: PlayerState,
    seat: SeatInfo,
    opts: {
      isTurn: boolean;
      isNext: boolean;
      isDealer: boolean;
      isSB: boolean;
      isBB: boolean;
      winnerAmount: number;
      handName: string | null;
      revealedCards: string[] | null;
      winningCards: Set<string>;
      dealAnim: boolean;
      dealOrder: number;
    }
  ): void {
    const { x, y, r, isHero } = seat;
    const c = this.add.container(x, y);
    const isWinner = opts.winnerAmount > 0;
    const folded = player.isFolded && state.stage !== 'WAITING';

    /* Hole cards (behind avatar for opponents, above it for the hero) */
    const cardsLayer = this.add.container(0, 0);
    let revealPlacement: 'side' | 'below' | 'above' | 'none' = 'none';
    if (player.cards.length > 0 && state.stage !== 'WAITING') {
      const codes = opts.revealedCards ?? player.cards;
      const faceUp = codes.some((code) => code !== '?');
      const kind = isHero ? 'hero' : faceUp ? 'reveal' : 'other';
      const { w: cw, h: ch } = this.cardSize(kind);
      const towardX = seat.dirX >= 0 ? 1 : -1;
      revealPlacement = Math.abs(seat.dirX) > 0.6 ? 'side' : seat.dirY > 0 ? 'below' : 'above';
      if (!faceUp || isHero) revealPlacement = 'none';

      codes.forEach((code, i) => {
        const key = code !== '?' && this.textures.exists(`card_${code}`) ? `card_${code}` : 'card_back';
        let cxp: number;
        let cyp: number;
        let rot: number;
        if (isHero) {
          cxp = (i === 0 ? -1 : 1) * cw * 0.36;
          cyp = -r - ch / 2 + this.px(6);
          rot = i === 0 ? -7 : 7;
        } else if (faceUp) {
          const spread = (i === 0 ? -1 : 1) * cw * 0.52;
          rot = i === 0 ? -4 : 4;
          if (revealPlacement === 'side') {
            cxp = towardX * (r + cw * 1.05) + spread;
            cyp = -r * 0.1;
          } else if (revealPlacement === 'below') {
            cxp = spread;
            cyp = r + this.px(30) + ch * 0.55;
          } else {
            cxp = spread;
            cyp = -r - ch * 0.38;
          }
        } else {
          cxp = towardX * (r * 0.95) + (i === 0 ? -cw * 0.22 : cw * 0.22);
          cyp = -r * 0.35;
          rot = (i === 0 ? -9 : 9) + towardX * 6;
        }
        const card = this.add
          .image(cxp, cyp, key)
          .setDisplaySize(cw, ch)
          .setAngle(rot);

        const highlight = opts.winningCards.size > 0 && opts.winningCards.has(code);
        if (folded) {
          card.setAlpha(isHero ? 0.4 : 0);
        } else if (opts.winningCards.size > 0 && faceUp && !highlight) {
          card.setTint(0x8a8a8a);
        }
        if (highlight) {
          const glow = this.add.graphics();
          glow.lineStyle(this.px(2.5), 0xf3dc94, 1);
          glow.strokeRoundedRect(-cw / 2, -ch / 2, cw, ch, this.px(4));
          const gc = this.add.container(cxp, cyp - this.px(4), [glow]).setAngle(rot);
          card.y -= this.px(4);
          cardsLayer.add([card, gc]);
        } else {
          cardsLayer.add(card);
        }

        if (opts.dealAnim) {
          const fromX = this.geom.cx - x;
          const fromY = this.geom.cy - y;
          const sx = card.scaleX;
          const sy = card.scaleY;
          const finalX = card.x;
          const finalY = card.y;
          card.setPosition(fromX, fromY).setScale(sx * 0.4, sy * 0.4).setAlpha(0).setAngle(rot - 90);
          this.tweens.add({
            targets: card,
            x: finalX,
            y: finalY,
            scaleX: sx,
            scaleY: sy,
            angle: rot,
            alpha: folded ? card.alpha : 1,
            duration: 320,
            delay: opts.dealOrder * 70 + i * 260,
            ease: 'Cubic.easeOut',
          });
        }
      });
    }
    if (!isHero) c.add(cardsLayer);

    /* Turn / next / winner glow */
    if (opts.isTurn || isWinner) {
      const glow = this.add.image(0, 0, 'sparkle').setDisplaySize(r * 3.5, r * 3.5);
      glow.setAlpha(isWinner ? 0.85 : 0.65);
      if (!isWinner) glow.setTint(isHero ? 0x34d399 : 0xfacc15);
      c.add(glow);
      this.tweens.add({
        targets: glow,
        alpha: { from: glow.alpha, to: glow.alpha * 0.45 },
        duration: 800,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }

    /* Avatar */
    const avatar = this.add.graphics();
    const colorNum = Phaser.Display.Color.HexStringToColor(player.avatarColor || '#10b981').color;
    const ringColor = isWinner
      ? 0xf3dc94
      : opts.isTurn
        ? isHero
          ? 0x34d399
          : 0xfacc15
        : opts.isNext
          ? 0x38bdf8
          : isHero
            ? 0xd9ad45
            : 0x6b6478;
    avatar.fillStyle(0x000000, 0.45);
    avatar.fillCircle(0, this.px(2), r + this.px(3));
    avatar.fillStyle(ringColor, 1);
    avatar.fillCircle(0, 0, r + this.px(2.5));
    avatar.fillStyle(0x0b0a10, 1);
    avatar.fillCircle(0, 0, r + this.px(0.5));
    avatar.fillStyle(colorNum, 1);
    avatar.fillCircle(0, 0, r - this.px(1.5));
    // Gloss
    avatar.fillStyle(0xffffff, 0.16);
    avatar.fillCircle(-r * 0.25, -r * 0.3, r * 0.55);
    c.add(avatar);

    const label = player.avatarIcon || (player.username.trim()[0] || '?').toUpperCase();
    const avatarTxt = this.add
      .text(0, player.avatarIcon ? 0 : this.px(1), label, {
        ...this.font(player.avatarIcon ? r / this.u : (r / this.u) * 0.95, 700, player.avatarIcon ? SANS : SERIF),
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setShadow(0, this.px(1), 'rgba(0,0,0,0.5)', this.px(2));
    c.add(avatarTxt);

    if (!player.isActive) {
      const off = this.add.graphics();
      off.fillStyle(0x000000, 0.6);
      off.fillCircle(0, 0, r - this.px(1));
      const offTxt = this.add.text(0, 0, '⏸', this.font(r / this.u, 700)).setOrigin(0.5);
      c.add([off, offTxt]);
    }

    /* Name plate */
    const plateW = this.px(isHero ? 108 : 88);
    const plateH = this.px(isHero ? 38 : 34);
    const plateY = r + plateH / 2 + this.px(isHero ? 6 : 4);
    const plate = this.add.graphics();
    plate.fillStyle(0x08070b, 0.9);
    plate.fillRoundedRect(-plateW / 2, plateY - plateH / 2, plateW, plateH, this.px(10));
    plate.lineStyle(
      Math.max(1, this.px(1)),
      isWinner ? 0xf3dc94 : opts.isTurn ? 0xe9c76a : isHero ? 0xd9ad45 : 0x3a3445,
      isHero || opts.isTurn || isWinner ? 0.9 : 1
    );
    plate.strokeRoundedRect(-plateW / 2, plateY - plateH / 2, plateW, plateH, this.px(10));
    c.add(plate);

    const maxChars = isHero ? 12 : 9;
    const name = player.username.length > maxChars ? `${player.username.slice(0, maxChars - 1)}…` : player.username;
    const nameTxt = this.add
      .text(0, plateY - plateH * 0.2, isHero ? `${name}` : name, {
        ...this.font(isHero ? 11.5 : 10.5, 600),
        color: folded ? '#8b8496' : '#efe8da',
      })
      .setOrigin(0.5);
    c.add(nameTxt);

    const chipsLabel = player.isAllIn && state.stage !== 'SHOWDOWN' && player.chips === 0
      ? 'ALL-IN'
      : player.chips.toLocaleString('es-MX');
    const chipsTxt = this.add
      .text(this.px(6), plateY + plateH * 0.22, chipsLabel, {
        ...this.font(isHero ? 12.5 : 11, 800),
        color: player.isAllIn ? '#ffd36b' : '#f3dc94',
      })
      .setOrigin(0.5);
    const chipIcon = this.add
      .image(-chipsTxt.width / 2 + this.px(6) - this.px(8), plateY + plateH * 0.22, 'chip_gold')
      .setDisplaySize(this.px(11), this.px(11));
    c.add([chipIcon, chipsTxt]);

    /* Hero cards sit above the avatar */
    if (isHero) c.add(cardsLayer);

    /* Animated pointer arrow above active turn player */
    if (opts.isTurn && !isWinner) {
      const arrowY = isHero ? -r - this.cardSize('hero').h - this.px(10) : -r - this.px(14);
      const ptr = this.add.graphics();
      ptr.fillStyle(isHero ? 0x34d399 : 0xfacc15, 1);
      ptr.fillTriangle(-this.px(6), arrowY - this.px(8), this.px(6), arrowY - this.px(8), 0, arrowY);
      c.add(ptr);
      this.tweens.add({
        targets: ptr,
        y: { from: -this.px(3), to: this.px(2) },
        duration: 520,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }

    /* Status / action pill */
    let pill: { text: string; bg: number; fg: string } | null = null;
    if (state.stage === 'WAITING') {
      pill = player.isReady
        ? { text: 'LISTO ✓', bg: 0x0d5a3a, fg: '#c8ffe4' }
        : { text: 'ESPERANDO', bg: 0x2a2633, fg: '#b8b0c4' };
    } else if (isWinner) {
      pill = { text: `+${opts.winnerAmount.toLocaleString('es-MX')}`, bg: 0x8a6418, fg: '#fff3c9' };
    } else if (state.stage === 'SHOWDOWN') {
      pill = !isHero && opts.handName ? { text: opts.handName, bg: 0x17151d, fg: '#d6d0c4' } : null;
    } else if (!player.isActive) {
      pill = { text: 'DESCONECTADO', bg: 0x4a1220, fg: '#ffb3c0' };
    } else if (player.isSittingOut) {
      pill = { text: 'DESCANSANDO', bg: 0x262626, fg: '#d6d3d1' };
    } else if (opts.isTurn) {
      pill = isHero
        ? { text: 'TU TURNO', bg: 0x065f46, fg: '#a7f3d0' }
        : { text: 'TURNO', bg: 0x854d0e, fg: '#fef08a' };
    } else if (opts.isNext && !(player.lastAction && ACTION_LABELS[player.lastAction])) {
      pill = { text: 'SIGUIENTE', bg: 0x0c4a6e, fg: '#bae6fd' };
    } else if (player.lastAction && ACTION_LABELS[player.lastAction]) {
      pill = ACTION_LABELS[player.lastAction];
    }
    if (pill) {
      const pt = this.add.text(0, 0, pill.text, { ...this.font(9, 800), color: pill.fg }).setOrigin(0.5);
      const pw = pt.width + this.px(14);
      const ph = this.px(17);
      const below = isHero || revealPlacement === 'above';
      const py = below ? plateY + plateH / 2 + ph / 2 + this.px(3) : -r - ph / 2 - this.px(3);
      const pbg = this.add.graphics();
      pbg.fillStyle(pill.bg, 0.96);
      pbg.fillRoundedRect(-pw / 2, py - ph / 2, pw, ph, ph / 2);
      pbg.lineStyle(Math.max(1, this.px(0.8)), 0xffffff, 0.14);
      pbg.strokeRoundedRect(-pw / 2, py - ph / 2, pw, ph, ph / 2);
      pt.setY(py);
      c.add([pbg, pt]);
      if (isWinner) {
        this.tweens.add({ targets: [pbg, pt], scale: { from: 0.6, to: 1 }, duration: 380, ease: 'Back.easeOut' });
      }
    }

    /* Subtle SIGUIENTE badge on opposite side when player also has an action pill */
    if (
      opts.isNext &&
      !isWinner &&
      state.stage !== 'WAITING' &&
      state.stage !== 'SHOWDOWN' &&
      player.isActive &&
      player.lastAction &&
      ACTION_LABELS[player.lastAction]
    ) {
      const st = this.add.text(0, 0, 'SIGUIENTE', { ...this.font(8, 800), color: '#bae6fd' }).setOrigin(0.5);
      const sw = st.width + this.px(12);
      const sh = this.px(15);
      const below = !(isHero || revealPlacement === 'above');
      const sy = below ? plateY + plateH / 2 + sh / 2 + this.px(3) : -r - sh / 2 - this.px(3);
      const sbg = this.add.graphics();
      sbg.fillStyle(0x0c4a6e, 0.95);
      sbg.fillRoundedRect(-sw / 2, sy - sh / 2, sw, sh, sh / 2);
      sbg.lineStyle(Math.max(1, this.px(0.8)), 0x38bdf8, 0.4);
      sbg.strokeRoundedRect(-sw / 2, sy - sh / 2, sw, sh, sh / 2);
      st.setY(sy);
      c.add([sbg, st]);
    }

    /* Hand name at showdown */
    if (opts.handName && isHero) {
      const hy = -r - this.cardSize('hero').h - this.px(2);
      const ht = this.add
        .text(0, hy, opts.handName, {
          ...this.font(isHero ? 11 : 9.5, 700),
          color: isWinner ? '#fff3c9' : '#d6d0c4',
          backgroundColor: isWinner ? 'rgba(138,100,24,0.92)' : 'rgba(8,7,11,0.85)',
          padding: { x: this.px(6), y: this.px(2.5) },
        })
        .setOrigin(0.5);
      c.add(ht);
    }

    /* Dealer / blind markers */
    if (opts.isDealer) {
      let dx: number;
      let dy: number;
      if (isHero) {
        dx = plateW / 2 + this.px(16);
        dy = plateY;
      } else if (Math.abs(seat.dirX) > 0.6) {
        dx = Math.sign(seat.dirX) * (r + this.px(13));
        dy = r * 0.55;
      } else {
        dx = (seat.x <= this.geom.cx ? 1 : -1) * (plateW / 2 + this.px(13));
        dy = plateY;
      }
      const d = this.add.graphics();
      const dr = this.px(9.5);
      d.fillStyle(0x000000, 0.4);
      d.fillCircle(dx, dy + this.px(1.5), dr);
      d.fillStyle(0xfaf6ec, 1);
      d.fillCircle(dx, dy, dr);
      d.lineStyle(Math.max(1, this.px(1.2)), 0xc3922c, 1);
      d.strokeCircle(dx, dy, dr - this.px(1.5));
      const dt = this.add.text(dx, dy, 'D', { ...this.font(10, 800, SERIF), color: '#17151d' }).setOrigin(0.5);
      c.add([d, dt]);
    }

    if (folded) c.setAlpha(isHero ? 0.75 : 0.5);

    this.seatsContainer.add(c);

    // Blinds tag near the bet (small)
    if ((opts.isSB || opts.isBB) && state.stage === 'PRE_FLOP' && player.currentBet > 0) {
      const tag = this.add
        .text(seat.betX - this.px(22), seat.betY, opts.isSB ? 'SB' : 'BB', {
          ...this.font(8, 800),
          color: opts.isSB ? '#cfe3ff' : '#ffd0d8',
          backgroundColor: opts.isSB ? 'rgba(30,64,175,0.85)' : 'rgba(168,38,60,0.9)',
          padding: { x: this.px(4), y: this.px(1) },
        })
        .setOrigin(1, 0.5);
      this.betsContainer.add(tag);
    }
  }

  private chipKeysFor(amount: number): string[] {
    const keys: string[] = [];
    const denoms: [number, string][] = [
      [5000, 'chip_gold'],
      [1000, 'chip_purple'],
      [500, 'chip_black'],
      [100, 'chip_green'],
      [25, 'chip_red'],
      [1, 'chip_white'],
    ];
    let rest = amount;
    for (const [v, k] of denoms) {
      while (rest >= v && keys.length < 4) {
        keys.push(k);
        rest -= v;
      }
    }
    return keys.length ? keys : ['chip_white'];
  }

  private renderBet(x: number, y: number, amount: number): void {
    const size = this.px(17);
    const stack = this.chipKeysFor(amount);
    const container = this.add.container(x, y);
    stack.forEach((key, i) => {
      const chip = this.add.image(-this.px(9), -i * this.px(2.6), key).setDisplaySize(size, size);
      container.add(chip);
    });
    const txt = this.add
      .text(this.px(7), 0, amount.toLocaleString('es-MX'), {
        ...this.font(10.5, 800),
        color: '#fff3c9',
      })
      .setOrigin(0, 0.5);
    const pw = txt.width + this.px(12);
    const ph = this.px(18);
    const bg = this.add.graphics();
    bg.fillStyle(0x050407, 0.75);
    bg.fillRoundedRect(this.px(1), -ph / 2, pw, ph, ph / 2);
    container.add([bg, txt]);
    this.betsContainer.add(container);
  }

  private spawnChipFlight(fromX: number, fromY: number, toX: number, toY: number, key: string): void {
    const size = this.px(16);
    const chip = this.add.image(fromX, fromY, key).setDisplaySize(size, size);
    this.fxContainer.add(chip);
    this.tweens.add({
      targets: chip,
      x: toX,
      y: toY,
      duration: 420,
      ease: 'Cubic.easeInOut',
      onComplete: () => {
        this.tweens.add({
          targets: chip,
          alpha: 0,
          duration: 120,
          onComplete: () => chip.destroy(),
        });
      },
    });
  }

  private spawnWinParticles(x: number, y: number): void {
    const emitter = this.add.particles(x, y, 'sparkle', {
      speed: { min: 60 * this.u, max: 170 * this.u },
      scale: { start: 0.55 * this.u, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 900,
      gravityY: 120 * this.u,
      emitting: false,
    });
    this.fxContainer.add(emitter);
    emitter.explode(28);
    this.time.delayedCall(1000, () => emitter.destroy());
  }

  /** Stereo position of a seat: left seats sound left, right seats right. */
  private panFor(playerId: string): number {
    const seat = this.seats.get(playerId);
    if (!seat || !this.scale.width) return 0;
    return Phaser.Math.Clamp(((seat.x / this.scale.width) * 2 - 1) * 0.7, -0.7, 0.7);
  }

  /* ───────────── per-frame: turn timer ring ───────────── */

  update(): void {
    this.timerGraphics.clear();
    const state = this.state;
    if (
      !state ||
      state.stage === 'WAITING' ||
      state.stage === 'SHOWDOWN' ||
      state.currentTurn < 0 ||
      !state.turnDeadline
    ) {
      return;
    }
    const turnPlayer = state.players[state.currentTurn];
    if (!turnPlayer) return;
    const seat = this.seats.get(turnPlayer.id);
    if (!seat) return;

    const remaining = Math.max(0, state.turnDeadline - Date.now());
    const duration = Math.max(1000, state.turnDurationMs || 30000);
    const ratio = Phaser.Math.Clamp(remaining / duration, 0, 1);

    const color =
      remaining <= 5000 ? 0xef4444 : remaining <= 10000 ? 0xf59e0b : 0xf3dc94;
    const radius = seat.r + this.px(5.5);
    const lw = this.px(3.5);

    this.timerGraphics.lineStyle(lw, 0x000000, 0.55);
    this.timerGraphics.strokeCircle(seat.x, seat.y, radius);
    if (ratio > 0) {
      const startA = -Math.PI / 2;
      this.timerGraphics.lineStyle(lw, color, 1);
      this.timerGraphics.beginPath();
      this.timerGraphics.arc(seat.x, seat.y, radius, startA, startA + Math.PI * 2 * ratio, false);
      this.timerGraphics.strokePath();
    }
  }
}
