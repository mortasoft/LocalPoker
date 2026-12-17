import React, { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import { TableState } from '../types';
import { PokerTableScene } from './PokerTableScene';

interface PhaserTableCanvasProps {
  tableState: TableState | null;
  myUserId: string;
}

/**
 * Hosts the Phaser table. The canvas is rendered at device-pixel resolution
 * (zoom = 1/dpr) so cards and text stay sharp on retina phones and tablets.
 */
export const PhaserTableCanvas: React.FC<PhaserTableCanvasProps> = ({ tableState, myUserId }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PokerTableScene | null>(null);
  const stateRef = useRef({ tableState, myUserId });
  stateRef.current = { tableState, myUserId };

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const cssW = Math.max(1, parent.clientWidth || 360);
    const cssH = Math.max(1, parent.clientHeight || 560);

    const scene = new PokerTableScene(dpr);
    sceneRef.current = scene;

    // On mobile, some Android GPUs/drivers fail to upload Phaser's runtime-generated
    // CanvasTextures (cards, chips, text) in WebGL, leaving them transparent while the
    // rest of the scene (table, graphics) renders fine. The Canvas renderer draws those
    // textures directly and is more than enough for this scene's lightweight 2D content.
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

    const game = new Phaser.Game({
      type: isMobile ? Phaser.CANVAS : Phaser.AUTO,
      parent,
      width: Math.round(cssW * dpr),
      height: Math.round(cssH * dpr),
      transparent: true,
      antialias: true,
      banner: false,
      scale: {
        mode: Phaser.Scale.NONE,
        zoom: 1 / dpr,
      },
      input: { touch: false, mouse: false, keyboard: false },
      scene: [scene],
    });

    game.events.once(Phaser.Core.Events.READY, () => {
      const { tableState: ts, myUserId: uid } = stateRef.current;
      scene.syncState(ts, uid);
    });

    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const w = Math.max(1, parent.clientWidth);
        const h = Math.max(1, parent.clientHeight);
        game.scale.resize(Math.round(w * dpr), Math.round(h * dpr));
      });
    });
    ro.observe(parent);

    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      sceneRef.current = null;
      game.destroy(true);
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.syncState(tableState, myUserId);
  }, [tableState, myUserId]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 select-none touch-none overflow-hidden [&>canvas]:block"
      aria-label="Mesa de Texas Hold'em"
    />
  );
};
