import React, { useEffect, useRef, useState } from 'react';
import { Music, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { soundFX } from '../utils/sound';

interface AudioControlsProps {
  musicEnabled: boolean;
  musicVolume: number;
  sfxMuted: boolean;
  compact?: boolean;
  onToggleMusic: () => void;
  onChangeMusicVolume: (volume: number) => void;
  onToggleSfx: () => void;
}

export const AudioControls: React.FC<AudioControlsProps> = ({
  musicEnabled,
  musicVolume,
  sfxMuted,
  compact = false,
  onToggleMusic,
  onChangeMusicVolume,
  onToggleSfx,
}) => {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [popoverOpen]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => {
          soundFX.playClick();
          onToggleMusic();
        }}
        aria-label={musicEnabled ? 'Silenciar música' : 'Activar música'}
        title={musicEnabled ? 'Música activa' : 'Activar música'}
        className={`rounded-xl border font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
          compact ? 'p-2 min-h-[38px] min-w-[38px] justify-center' : 'px-3 py-2 min-h-[40px]'
        } ${
          musicEnabled
            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
            : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:bg-slate-700'
        }`}
      >
        <Music className="w-4 h-4" />
        {!compact && <span>{musicEnabled ? 'Música' : 'Sin música'}</span>}
      </button>

      {musicEnabled && !compact && (
        <div className="hidden sm:inline-flex items-center px-2.5 py-2 rounded-xl bg-slate-900/90 border border-slate-700">
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={musicVolume}
            onChange={(e) => onChangeMusicVolume(Number(e.target.value))}
            aria-label="Volumen de la música"
            className="w-20 accent-emerald-400 cursor-pointer"
          />
        </div>
      )}

      {musicEnabled && compact && (
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            setPopoverOpen((prev) => !prev);
          }}
          aria-label="Ajustar volumen"
          className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-800/90 border border-slate-700 text-slate-200 hover:bg-slate-700 cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      )}

      <button
        type="button"
        onClick={onToggleSfx}
        aria-label={sfxMuted ? 'Activar efectos de sonido' : 'Silenciar efectos'}
        title={sfxMuted ? 'Activar efectos' : 'Silenciar efectos'}
        className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-800/90 border border-slate-700 text-slate-200 hover:bg-slate-700 cursor-pointer"
      >
        {sfxMuted ? (
          <VolumeX className="w-4 h-4 text-rose-400" />
        ) : (
          <Volume2 className="w-4 h-4 text-emerald-400" />
        )}
      </button>

      {popoverOpen && musicEnabled && compact && (
        <div className="absolute right-0 top-full mt-2 z-50 rounded-2xl p-3 bg-slate-900 border border-slate-700 shadow-2xl w-48 space-y-2 animate-pop-in">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
            <span>Volumen música</span>
            <span>{Math.round(musicVolume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={musicVolume}
            onChange={(e) => onChangeMusicVolume(Number(e.target.value))}
            aria-label="Volumen de la música"
            className="w-full accent-emerald-400 cursor-pointer"
          />
        </div>
      )}
    </div>
  );
};
