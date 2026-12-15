import Phaser from 'phaser';
import { PlayerState, TableState } from '../types';
import { soundFX } from '../utils/sound';

const CARD_W = 92;
const CARD_H = 132;

const SUIT_SYMBOLS: Record<string, { symbol: string; color: string }> = {
  h: { symbol: '♥', color: '#dc2626' },
  d: { symbol: '♦', color: '#dc2626' },
  c: { symbol: '♣', color: '#0f172a' },
  s: { symbol: '♠', color: '#0f172a' },
};

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['h', 'd', 'c', 's'];

interface SeatCoords {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class PokerTableScene extends Phaser.Scene {
  private tableGraphics!: Phaser.GameObjects.Graphics;
  private timerGraphics!: Phaser.GameObjects.Graphics;
  private potContainer!: Phaser.GameObjects.Container;
  private potText!: Phaser.GameObjects.Text;
  private communityContainer!: Phaser.GameObjects.Container;
  private seatsContainer!: Phaser.GameObjects.Container;
  private fxContainer!: Phaser.GameObjects.Container;

  private state: TableState | null = null;
  private myUserId = '';
  private lastEventSeq = 0;
  private prevCommunityCount = 0;
  private prevStage = 'WAITING';
  private prevTurnPlayerId: string | null = null;
  private prevBets = new Map<string, number>();
  private seatPositions = new Map<string, SeatCoords>();
  private tableCenter = { x: 0, y: 0, rx: 200, ry: 120 };
  private isPortrait = false;
  private texturesReady = false;

  constructor() {
    super({ key: 'PokerTableScene' });
  }

  create(): void {
    this.createProceduralTextures();
    this.texturesReady = true;

    this.tableGraphics = this.add.graphics();
    this.communityContainer = this.add.container(0, 0);
    this.potContainer = this.add.container(0, 0);
    this.seatsContainer = this.add.container(0, 0);
    this.timerGraphics = this.add.graphics();
    this.fxContainer = this.add.container(0, 0);

    const chipIcon = this.add.image(-52, 0, 'chip_gold').setDisplaySize(22, 22);
    this.potText = this.add
      .text(8, 0, 'Bote: 0', {
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#fef08a',
      })
      .setOrigin(0.5);

    const potBg = this.add.graphics();
    potBg.fillStyle(0x06140e, 0.85);
    potBg.lineStyle(1.5, 0xc8a24b, 0.75);
    potBg.fillRoundedRect(-76, -18, 152, 36, 18);
    potBg.strokeRoundedRect(-76, -18, 152, 36, 18);

    this.potContainer.add([potBg, chipIcon, this.potText]);
    this.potContainer.setVisible(false);

    this.scale.on('resize', this.handleResize, this);
    this.layoutScene();

    if (this.state) {
      this.renderFullState(true);
    }
  }

  private createProceduralTextures(): void {
    if (!this.textures.exists('card_back')) {
      const tex = this.textures.createCanvas('card_back', CARD_W, CARD_H);
      if (tex) {
        const ctx = tex.getContext();
        ctx.fillStyle = '#f8fafc';
        this.roundRect(ctx, 0, 0, CARD_W, CARD_H, 10);
        ctx.fill();

        ctx.fillStyle = '#0f4c35';
        this.roundRect(ctx, 5, 5, CARD_W - 10, CARD_H - 10, 7);
        ctx.fill();

        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 2;
        this.roundRect(ctx, 10, 10, CARD_W - 20, CARD_H - 20, 5);
        ctx.stroke();

        ctx.fillStyle = 'rgba(212, 175, 55, 0.28)';
        for (let y = 20; y < CARD_H - 20; y += 14) {
          for (let x = 18; x < CARD_W - 18; x += 14) {
            ctx.beginPath();
            ctx.arc(x, y, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        tex.refresh();
      }
    }

    for (const rank of RANKS) {
      for (const suit of SUITS) {
        const key = `card_${rank}${suit}`;
        if (this.textures.exists(key)) continue;
        const tex = this.textures.createCanvas(key, CARD_W, CARD_H);
        if (!tex) continue;
        const ctx = tex.getContext();
        const suitInfo = SUIT_SYMBOLS[suit];

        // Card base
        ctx.fillStyle = '#ffffff';
        this.roundRect(ctx, 0, 0, CARD_W, CARD_H, 10);
        ctx.fill();

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        this.roundRect(ctx, 1, 1, CARD_W - 2, CARD_H - 2, 9);
        ctx.stroke();

        ctx.fillStyle = suitInfo.color;
        ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(rank, 9, 8);

        ctx.font = '20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillText(suitInfo.symbol, 9, 32);

        ctx.font = '42px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(suitInfo.symbol, CARD_W / 2, CARD_H / 2 + 8);

        tex.refresh();
      }
    }

    this.createChipTexture('chip_gold', '#eab308', '#854d0e');
    this.createChipTexture('chip_emerald', '#10b981', '#065f46');

    if (!this.textures.exists('sparkle')) {
      const tex = this.textures.createCanvas('sparkle', 16, 16);
      if (tex) {
        const ctx = tex.getContext();
        const grad = ctx.createRadialGradient(8, 8, 1, 8, 8, 8);
        grad.addColorStop(0, '#fef08a');
        grad.addColorStop(0.5, '#f59e0b');
        grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 16, 16);
        tex.refresh();
      }
    }
  }

  private createChipTexture(key: string, fill: string, rim: string): void {
    if (this.textures.exists(key)) return;
    const tex = this.textures.createCanvas(key, 36, 36);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.beginPath();
    ctx.arc(18, 18, 16, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = rim;
    ctx.stroke();

    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(18, 18, 11, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fef9c3';
    ctx.stroke();
    ctx.setLineDash([]);
    tex.refresh();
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

  public syncState(nextState: TableState | null, myUserId: string): void {
    this.myUserId = myUserId;
    this.state = nextState;
    if (!this.texturesReady) return;
    this.renderFullState(false);
  }

  private handleResize(): void {
    if (!this.texturesReady) return;
    this.layoutScene();
    if (this.state) {
      this.renderFullState(true);
    }
  }

  private layoutScene(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    this.isPortrait = w < h;

    const cx = w / 2;
    const cy = h / 2 - (this.isPortrait ? 6 : 0);

    const rx = this.isPortrait ? Math.min(w * 0.36, 175) : Math.min(w * 0.36, 400);
    const ry = this.isPortrait ? Math.min(h * 0.31, 240) : Math.min(h * 0.32, 200);

    this.tableCenter = { x: cx, y: cy, rx, ry };

    this.tableGraphics.clear();

    // Soft outer shadow
    this.tableGraphics.fillStyle(0x000000, 0.45);
    this.tableGraphics.fillEllipse(cx, cy + 8, rx * 2 + 34, ry * 2 + 34);

    // Dark mahogany rail
    this.tableGraphics.fillStyle(0x3b2314, 1);
    this.tableGraphics.fillEllipse(cx, cy, rx * 2 + 28, ry * 2 + 28);

    // Subtle gold trim
    this.tableGraphics.lineStyle(2.5, 0xc8a24b, 0.9);
    this.tableGraphics.strokeEllipse(cx, cy, rx * 2 + 6, ry * 2 + 6);

    // Emerald felt
    this.tableGraphics.fillStyle(0x0b4229, 1);
    this.tableGraphics.fillEllipse(cx, cy, rx * 2, ry * 2);

    // Inner felt ring
    this.tableGraphics.lineStyle(1.5, 0x15803d, 0.55);
    this.tableGraphics.strokeEllipse(cx, cy, rx * 1.65, ry * 1.65);

    const commY = this.isPortrait ? cy - 28 : cy - 18;
    const potY = this.isPortrait ? cy + 44 : cy + 52;
    this.communityContainer.setPosition(cx, commY);
    this.potContainer.setPosition(cx, potY);
  }

  private renderFullState(skipAnimations: boolean): void {
    if (!this.state) return;

    const state = this.state;
    const isNewEvent = Boolean(state.lastEvent && state.lastEvent.seq !== this.lastEventSeq);
    const event = state.lastEvent;

    // Pot display
    this.potContainer.setVisible(state.pot > 0 || state.stage !== 'WAITING');
    this.potText.setText(`Bote: ${state.pot.toLocaleString('es-MX')}`);

    // Rotate players so myUserId sits at bottom-center (index 0)
    const myIdx = state.players.findIndex((p) => p.id === this.myUserId);
    const orderedPlayers: { player: PlayerState; origIdx: number }[] = [];
    if (state.players.length > 0) {
      const start = myIdx >= 0 ? myIdx : 0;
      for (let i = 0; i < state.players.length; i++) {
        const origIdx = (start + i) % state.players.length;
        orderedPlayers.push({ player: state.players[origIdx], origIdx });
      }
    }

    // Render seats
    this.seatsContainer.removeAll(true);
    this.seatPositions.clear();

    const { x: cx, y: cy, rx, ry } = this.tableCenter;
    const seatW = this.isPortrait ? 108 : 146;
    const seatH = this.isPortrait ? 78 : 82;
    const offsetX = rx + (this.isPortrait ? 34 : 58);
    const offsetY = ry + (this.isPortrait ? 44 : 44);

    orderedPlayers.forEach(({ player, origIdx }, visualIdx) => {
      const angle = Math.PI / 2 + (visualIdx * Math.PI * 2) / Math.max(1, orderedPlayers.length);
      const sx = Math.max(seatW / 2 + 8, Math.min(this.scale.width - seatW / 2 - 8, cx + Math.cos(angle) * offsetX));
      const sy = Math.max(seatH / 2 + 10, Math.min(this.scale.height - seatH / 2 - 10, cy + Math.sin(angle) * offsetY));

      this.seatPositions.set(player.id, { x: sx, y: sy, w: seatW, h: seatH });

      const isTurn =
        origIdx === state.currentTurn &&
        state.stage !== 'WAITING' &&
        state.stage !== 'SHOWDOWN';
      const isMe = player.id === this.myUserId;

      const seat = this.add.container(sx, sy);

      // Card background
      const bg = this.add.graphics();
      const fill = isMe ? 0x162238 : 0x0e1726;
      const borderColor = isTurn ? 0xfacc15 : isMe ? 0x10b981 : 0x334155;
      const borderWidth = isTurn ? 2.5 : 1.5;

      bg.fillStyle(fill, player.isFolded ? 0.55 : 0.94);
      bg.lineStyle(borderWidth, borderColor, 1);
      bg.fillRoundedRect(-seatW / 2, -seatH / 2, seatW, seatH, 12);
      bg.strokeRoundedRect(-seatW / 2, -seatH / 2, seatW, seatH, 12);
      seat.add(bg);

      // Avatar circle
      const avatarColorNum = parseInt((player.avatarColor || '#10b981').replace('#', ''), 16);
      const avatarBg = this.add.graphics();
      avatarBg.fillStyle(Number.isNaN(avatarColorNum) ? 0x10b981 : avatarColorNum, 1);
      avatarBg.fillCircle(-seatW / 2 + 18, -seatH / 2 + 18, 11);
      seat.add(avatarBg);

      const avatarLabel = player.avatarIcon || (player.username.trim()[0] || '?').toUpperCase();
      const avatarTxt = this.add
        .text(-seatW / 2 + 18, -seatH / 2 + 18, avatarLabel, {
          fontSize: player.avatarIcon ? '12px' : '11px',
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0.5);
      seat.add(avatarTxt);

      // Name & chips
      const displayName =
        player.username.length > (this.isPortrait ? 9 : 13)
          ? player.username.slice(0, this.isPortrait ? 8 : 12) + '…'
          : player.username;

      const nameTxt = this.add
        .text(-seatW / 2 + 34, -seatH / 2 + 9, displayName, {
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          fontSize: this.isPortrait ? '11px' : '12px',
          fontStyle: 'bold',
          color: player.isFolded ? '#94a3b8' : '#f8fafc',
        })
        .setOrigin(0, 0);
      seat.add(nameTxt);

      const chipsTxt = this.add
        .text(-seatW / 2 + 34, -seatH / 2 + 23, `${player.chips.toLocaleString('es-MX')}`, {
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#34d399',
        })
        .setOrigin(0, 0);
      seat.add(chipsTxt);

      // Role badges (D, SB, BB)
      const badges: { label: string; bg: number; fg: string }[] = [];
      if (origIdx === state.dealerIndex && state.players.length >= 2) {
        badges.push({ label: 'D', bg: 0xfacc15, fg: '#0f172a' });
      }
      if (origIdx === state.sbIndex && state.stage !== 'WAITING') {
        badges.push({ label: 'SB', bg: 0x2563eb, fg: '#ffffff' });
      }
      if (origIdx === state.bbIndex && state.stage !== 'WAITING') {
        badges.push({ label: 'BB', bg: 0xdc2626, fg: '#ffffff' });
      }

      badges.forEach((b, bIdx) => {
        const bx = seatW / 2 - 12 - bIdx * 22;
        const by = -seatH / 2 + 12;
        const pill = this.add.graphics();
        pill.fillStyle(b.bg, 1);
        pill.fillRoundedRect(bx - 9, by - 7, 18, 14, 5);
        const bTxt = this.add
          .text(bx, by, b.label, {
            fontSize: '9px',
            fontStyle: 'bold',
            color: b.fg,
          })
          .setOrigin(0.5);
        seat.add([pill, bTxt]);
      });

      // Pocket cards inside/above seat
      const cardScale = isMe ? (this.isPortrait ? 0.44 : 0.5) : this.isPortrait ? 0.34 : 0.4;
      const cardSpacing = isMe ? (this.isPortrait ? 24 : 28) : this.isPortrait ? 18 : 22;
      const cardY = 16;

      if (player.cards.length > 0) {
        player.cards.forEach((code, cIdx) => {
          const texKey = code === '?' ? 'card_back' : `card_${code}`;
          const finalKey = this.textures.exists(texKey) ? texKey : 'card_back';
          const cardX = (cIdx === 0 ? -cardSpacing / 2 : cardSpacing / 2) - (this.isPortrait ? 14 : 22);
          const cardImg = this.add.image(cardX, cardY, finalKey).setScale(cardScale);
          if (player.isFolded) {
            cardImg.setAlpha(0.35);
          }
          seat.add(cardImg);

          // Deal animation on new deal event
          if (!skipAnimations && isNewEvent && event?.type === 'deal' && this.prevStage === 'WAITING') {
            cardImg.setScale(0.1);
            this.tweens.add({
              targets: cardImg,
              scaleX: cardScale,
              scaleY: cardScale,
              duration: 280,
              delay: visualIdx * 65 + cIdx * 45,
              ease: 'Back.easeOut',
            });
          }
        });
      }

      // Status / Action / Current Bet
      let statusLabel = '';
      let statusColor = '#cbd5e1';
      if (state.stage === 'WAITING') {
        statusLabel = player.isReady ? 'LISTO ✓' : 'Esperando';
        statusColor = player.isReady ? '#34d399' : '#94a3b8';
      } else if (!player.isActive) {
        statusLabel = 'DESCONECTADO';
        statusColor = '#fca5a5';
      } else if (player.lastAction) {
        statusLabel =
          player.currentBet > 0 && player.lastAction !== 'FOLD'
            ? `${player.lastAction} ${player.currentBet}`
            : player.lastAction;
        statusColor =
          player.lastAction === 'FOLD'
            ? '#fca5a5'
            : player.lastAction === 'ALL-IN'
              ? '#fde047'
              : '#93c5fd';
      } else if (player.currentBet > 0) {
        statusLabel = `Apuesta ${player.currentBet}`;
        statusColor = '#fde047';
      }

      if (statusLabel) {
        const stTxt = this.add
          .text(seatW / 2 - 8, 16, statusLabel, {
            fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
            fontSize: this.isPortrait ? '9px' : '10px',
            fontStyle: 'bold',
            color: statusColor,
          })
          .setOrigin(1, 0.5);
        seat.add(stTxt);
      }

      this.seatsContainer.add(seat);

      // Chip bet flight animation when totalRoundBet increases
      const prevBet = this.prevBets.get(player.id) ?? 0;
      if (!skipAnimations && player.totalRoundBet > prevBet && state.stage !== 'SHOWDOWN') {
        this.spawnChipFlight(sx, sy, this.potContainer.x, this.potContainer.y);
      }
      this.prevBets.set(player.id, player.totalRoundBet);
    });

    // Render community cards
    this.communityContainer.removeAll(true);
    const commScale = this.isPortrait ? 0.46 : 0.6;
    const commGap = this.isPortrait ? 46 : 62;
    const count = state.communityCards.length;
    const startX = -((Math.max(1, count) - 1) * commGap) / 2;

    state.communityCards.forEach((code, idx) => {
      const texKey = this.textures.exists(`card_${code}`) ? `card_${code}` : 'card_back';
      const card = this.add.image(startX + idx * commGap, 0, texKey).setScale(commScale);
      this.communityContainer.add(card);

      if (!skipAnimations && idx >= this.prevCommunityCount) {
        card.setScale(0, commScale);
        this.tweens.add({
          targets: card,
          scaleX: commScale,
          duration: 240,
          delay: (idx - this.prevCommunityCount) * 85,
          ease: 'Cubic.easeOut',
        });
      }
    });

    // Audio & Showdown FX triggers
    if (!skipAnimations) {
      if (isNewEvent && event?.type === 'deal' && this.prevStage === 'WAITING') {
        soundFX.playCardDeal();
      } else if (count > this.prevCommunityCount) {
        soundFX.playCardFlip();
      }

      if (isNewEvent && event?.type === 'action') {
        if (event.action === 'CHECK') soundFX.playCheck();
        else if (event.action === 'FOLD') soundFX.playFold();
        else if (event.action === 'ALL-IN') soundFX.playAllIn();
        else if (event.action === 'CALL' || event.action === 'RAISE') soundFX.playChipBet();
      }

      // Turn alert when it becomes my turn
      const currentTurnId =
        state.currentTurn >= 0 && state.stage !== 'WAITING' && state.stage !== 'SHOWDOWN'
          ? state.players[state.currentTurn]?.id ?? null
          : null;
      if (currentTurnId === this.myUserId && this.prevTurnPlayerId !== this.myUserId) {
        soundFX.playTurnAlert();
      }
      this.prevTurnPlayerId = currentTurnId;

      // Showdown winner chip flights & particles
      if (state.stage === 'SHOWDOWN' && this.prevStage !== 'SHOWDOWN' && state.showdownResults) {
        soundFX.playWin();
        for (const winner of state.showdownResults.winners) {
          const target = this.seatPositions.get(winner.playerId);
          if (target) {
            for (let i = 0; i < 4; i++) {
              this.time.delayedCall(i * 70, () => {
                this.spawnChipFlight(this.potContainer.x, this.potContainer.y, target.x, target.y);
              });
            }
            this.spawnWinParticles(target.x, target.y);
          }
        }
      }
    }

    if (event) {
      this.lastEventSeq = event.seq;
    }
    this.prevCommunityCount = count;
    this.prevStage = state.stage;
  }

  private spawnChipFlight(fromX: number, fromY: number, toX: number, toY: number): void {
    const chip = this.add.image(fromX, fromY, 'chip_gold').setDisplaySize(20, 20);
    this.fxContainer.add(chip);
    this.tweens.add({
      targets: chip,
      x: toX,
      y: toY,
      duration: 360,
      ease: 'Cubic.easeOut',
      onComplete: () => chip.destroy(),
    });
  }

  private spawnWinParticles(x: number, y: number): void {
    const emitter = this.add.particles(x, y, 'sparkle', {
      speed: { min: 45, max: 130 },
      scale: { start: 1.1, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 700,
      quantity: 18,
      emitting: false,
    });
    this.fxContainer.add(emitter);
    emitter.explode(18);
    this.time.delayedCall(800, () => emitter.destroy());
  }

  update(): void {
    this.timerGraphics.clear();
    if (
      !this.state ||
      this.state.stage === 'WAITING' ||
      this.state.stage === 'SHOWDOWN' ||
      this.state.currentTurn === -1 ||
      !this.state.turnDeadline
    ) {
      return;
    }

    const turnPlayer = this.state.players[this.state.currentTurn];
    if (!turnPlayer) return;
    const coords = this.seatPositions.get(turnPlayer.id);
    if (!coords) return;

    const remaining = Math.max(0, this.state.turnDeadline - Date.now());
    const duration = Math.max(1000, this.state.turnDurationMs || 30000);
    const ratio = Math.min(1, remaining / duration);

    const barColor =
      remaining <= 5000 ? 0xef4444 : remaining <= 10000 ? 0xf59e0b : 0x10b981;

    // Progress bar along the bottom edge of the active player's seat
    const barW = (coords.w - 16) * ratio;
    const barX = coords.x - (coords.w - 16) / 2;
    const barY = coords.y + coords.h / 2 - 5;

    this.timerGraphics.fillStyle(0x0f172a, 0.9);
    this.timerGraphics.fillRoundedRect(barX, barY, coords.w - 16, 4, 2);
    if (barW > 0) {
      this.timerGraphics.fillStyle(barColor, 1);
      this.timerGraphics.fillRoundedRect(barX, barY, barW, 4, 2);
    }
  }
}
