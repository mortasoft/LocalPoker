import React, { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import { TableState } from '../types';
import { PokerTableScene } from './PokerTableScene';

interface PhaserTableCanvasProps {
  tableState: TableState | null;
  myUserId: string;
}

export const PhaserTableCanvas: React.FC<PhaserTableCanvasProps> = ({
  tableState,
  myUserId,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PokerTableScene | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    const scene = new PokerTableScene();
    sceneRef.current = scene;

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: parent.clientWidth || 800,
      height: parent.clientHeight || 500,
      transparent: true,
      antialias: true,
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [scene],
    });
    gameRef.current = game;

    return () => {
      sceneRef.current = null;
      gameRef.current = null;
      game.destroy(true);
    };
  }, []);

  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.syncState(tableState, myUserId);
    }
  }, [tableState, myUserId]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full relative select-none touch-none"
      aria-label="Mesa de Texas Hold'em"
    />
  );
};
