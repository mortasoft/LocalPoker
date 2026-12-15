import React, { useState } from 'react';
import { Music, Settings2, Volume2, VolumeX } from 'lucide-react';
import { soundFX } from '../utils/sound';
import { Sheet } from './ui/Sheet';

export interface AudioSettingsProps {
  musicEnabled: boolean;
  musicVolume: number;
  sfxMuted: boolean;
  onToggleMusic: () => void;
  onChangeMusicVolume: (volume: number) => void;
  onToggleSfx: () => void;
}

const Toggle: React.FC<{ on: boolean }> = ({ on }) => (
  <span
    className={`relative inline-flex w-12 h-7 rounded-full transition-colors shrink-0 ${
      on ? 'bg-gradient-to-b from-gold-300 to-gold-600' : 'bg-white/10'
    }`}
  >
    <span
      className={`absolute top-1 w-5 h-5 rounded-full shadow transition-all ${
        on ? 'left-6 bg-ink-950' : 'left-1 bg-white/70'
      }`}
    />
  </span>
);

export const AudioSettingsPanel: React.FC<AudioSettingsProps> = ({
  musicEnabled,
  musicVolume,
  sfxMuted,
  onToggleMusic,
  onChangeMusicVolume,
  onToggleSfx,
}) => (
  <div className="space-y-2.5">
    <button
      type="button"
      onClick={() => {
        soundFX.playClick();
        onToggleMusic();
      }}
      className="w-full flex items-center gap-3 p-3.5 rounded-2xl vip-inset cursor-pointer text-left"
    >
      <span className="w-10 h-10 rounded-xl bg-gold-400/10 border border-gold-400/25 flex items-center justify-center text-gold-300">
        <Music className="w-5 h-5" />
      </span>
      <span className="flex-1">
        <span className="block text-sm font-semibold text-stone-100">Música lounge</span>
        <span className="block text-xs text-stone-400">Jazz lounge adaptativo: se tensa en manos decisivas</span>
      </span>
      <Toggle on={musicEnabled} />
    </button>

    {musicEnabled && (
      <div className="px-3.5 py-3 rounded-2xl vip-inset animate-fade-in">
        <div className="flex items-center justify-between text-xs font-semibold text-stone-300 mb-1">
          <span>Volumen</span>
          <span className="tabular text-gold-200">{Math.round(musicVolume * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={musicVolume}
          onChange={(e) => onChangeMusicVolume(Number(e.target.value))}
          aria-label="Volumen de la música"
          className="vip-range"
          style={{ '--fill': `${musicVolume * 100}%` } as React.CSSProperties}
        />
      </div>
    )}

    <button
      type="button"
      onClick={() => {
        onToggleSfx();
        if (sfxMuted) soundFX.playClick();
      }}
      className="w-full flex items-center gap-3 p-3.5 rounded-2xl vip-inset cursor-pointer text-left"
    >
      <span className="w-10 h-10 rounded-xl bg-gold-400/10 border border-gold-400/25 flex items-center justify-center text-gold-300">
        {sfxMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
      </span>
      <span className="flex-1">
        <span className="block text-sm font-semibold text-stone-100">Efectos de sonido</span>
        <span className="block text-xs text-stone-400">Cartas, fichas y alertas de turno</span>
      </span>
      <Toggle on={!sfxMuted} />
    </button>

    {!sfxMuted && <SfxVolumeSlider />}
  </div>
);

const SfxVolumeSlider: React.FC = () => {
  const [vol, setVol] = useState(() => soundFX.getVolume());
  return (
    <div className="px-3.5 py-3 rounded-2xl vip-inset animate-fade-in">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-300 mb-1">
        <span>Volumen de efectos</span>
        <span className="tabular text-gold-200">{Math.round(vol * 100)}%</span>
      </div>
      <input
        type="range"
        min={0.05}
        max={1}
        step={0.05}
        value={vol}
        onChange={(e) => {
          const v = Number(e.target.value);
          setVol(v);
          soundFX.setVolume(v);
        }}
        onPointerUp={() => soundFX.playCall()}
        aria-label="Volumen de los efectos"
        className="vip-range"
        style={{ '--fill': `${((vol - 0.05) / 0.95) * 100}%` } as React.CSSProperties}
      />
    </div>
  );
};

/** Botón compacto que abre los ajustes de audio en una hoja. */
export const AudioControls: React.FC<AudioSettingsProps & { compact?: boolean }> = (props) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          soundFX.playClick();
          setOpen(true);
        }}
        aria-label="Ajustes de sonido"
        className="icon-btn"
      >
        {props.musicEnabled || !props.sfxMuted ? (
          <Settings2 className="w-[18px] h-[18px]" />
        ) : (
          <VolumeX className="w-[18px] h-[18px] text-ruby-400" />
        )}
      </button>
      <Sheet open={open} title="Ajustes de sonido" onClose={() => setOpen(false)}>
        <AudioSettingsPanel {...props} />
      </Sheet>
    </>
  );
};
