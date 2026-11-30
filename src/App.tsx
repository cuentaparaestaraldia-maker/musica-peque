import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { Song, AppSettings, MidiDeviceInfo } from './types/music';
import { INITIAL_SONGS } from './config/songs';
import { DEFAULT_SETTINGS, DEFAULT_NOTE_COLORS, getNoteDetails } from './config/musicConfig';
import { midiManager } from './audio/midi';
import { synth } from './audio/synth';
import './App.css';

import { Navbar, type ActiveGameTab } from './components/Navbar';
import { PianoHeroCanvas } from './components/PianoHeroCanvas';
import { VirtualPiano, type FingerBadgeInfo } from './components/VirtualPiano';
import { StaffView } from './components/StaffView';
import { SongSelector } from './components/SongSelector';
import { SettingsModal } from './components/SettingsModal';
import { Celebration } from './components/Celebration';
import { MidiDiagnosticModal } from './components/MidiDiagnosticModal';
import { FindAnimalGame } from './components/games/FindAnimalGame';
import { AnimalTrainGame } from './components/games/AnimalTrainGame';
import { SimonAnimalsGame } from './components/games/SimonAnimalsGame';
import { FingerGymGame } from './components/games/FingerGymGame';
import { RefreshCw } from 'lucide-react';

const SETTINGS_STORAGE_KEY = 'musica_peque_settings_v1';
const CUSTOM_SONGS_STORAGE_KEY = 'musica_peque_custom_songs_v1';

// Mapeo amigable de teclado QWERTY a notas para pruebas rápidas
const QWERTY_NOTE_MAP: Record<string, number> = {
  // Octava 4 (C4 a B4)
  a: 60, // Do / C
  w: 61, // Do# / C#
  s: 62, // Re / D
  e: 63, // Re# / D#
  d: 64, // Mi / E
  f: 65, // Fa / F
  t: 66, // Fa# / F#
  g: 67, // Sol / G
  y: 68, // Sol# / G#
  h: 69, // La / A
  u: 70, // La# / A#
  j: 71, // Si / B
  k: 72, // Do5 / C5
  o: 73, // Do#5 / C#5
  l: 74, // Re5 / D5
};

export const App: React.FC = () => {
  // Estado de canciones
  const [songs, setSongs] = useState<Song[]>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_SONGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return [...INITIAL_SONGS, ...parsed];
      }
    } catch {}
    return INITIAL_SONGS;
  });

  const [currentSong, setCurrentSong] = useState<Song>(INITIAL_SONGS[0]);

  // Estado de configuración persistente
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          keyRangeEnd: Math.max(74, parsed.keyRangeEnd || DEFAULT_SETTINGS.keyRangeEnd),
          noteColors: { ...DEFAULT_NOTE_COLORS, ...(parsed.noteColors || {}) },
        };
      }
    } catch {}
    return DEFAULT_SETTINGS;
  });

  // Guardar configuración en localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {}
    synth.setMuted(settings.muteInternalAudio);
  }, [settings]);

  // Estado de reproducción y juego
  const [isPlaying, setIsPlaying] = useState(false);
  const [isDemoPlaying, setIsDemoPlaying] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(0);
  const [activeNotes, setActiveNotes] = useState<Set<number>>(new Set());
  const [targetNotes, setTargetNotes] = useState<Set<number>>(new Set());
  const [isFinished, setIsFinished] = useState(false);

  // Estado de modales y modo de juego
  const [activeGameTab, setActiveGameTab] = useState<ActiveGameTab>('songs');
  const [simonAudioOnly, setSimonAudioOnly] = useState(false);
  const [fingerGymTargets, setFingerGymTargets] = useState<Set<number>>(new Set());
  const [fingerGymBadges, setFingerGymBadges] = useState<Map<number, FingerBadgeInfo>>(new Map());
  const [isSongSelectorOpen, setIsSongSelectorOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMidiDiagOpen, setIsMidiDiagOpen] = useState(false);

  // Estado de dispositivos MIDI y registro en vivo
  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>([]);
  const [lastMidiEvent, setLastMidiEvent] = useState<string | null>(null);

  // Referencias para el loop de animación
  const currentBeatRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const isDemoPlayingRef = useRef<boolean>(false);
  const currentSongRef = useRef<Song>(currentSong);
  const settingsRef = useRef<AppSettings>(settings);
  const playedNotesSetRef = useRef<Set<string>>(new Set());
  const demoTriggeredNotesRef = useRef<Set<string>>(new Set());
  const demoActiveNotesRef = useRef<Map<string, number>>(new Map());
  const lastTimeRef = useRef<number | null>(null);

  // Sincronizar referencias
  currentBeatRef.current = currentBeat;
  isPlayingRef.current = isPlaying;
  isDemoPlayingRef.current = isDemoPlaying;
  currentSongRef.current = currentSong;
  settingsRef.current = settings;

  // Actualizar configuración
  const handleUpdateSettings = (newPartial: Partial<AppSettings>) => {
    setSettings(prev => ({ ...prev, ...newPartial }));
  };

  // Agregar canción personalizada
  const handleAddSong = (newSong: Song) => {
    setSongs(prev => {
      const updated = [newSong, ...prev.filter(s => s.id !== newSong.id)];
      try {
        const customOnly = updated.filter(s => !INITIAL_SONGS.some(init => init.id === s.id));
        localStorage.setItem(CUSTOM_SONGS_STORAGE_KEY, JSON.stringify(customOnly));
      } catch {}
      return updated;
    });
  };

  // Inicializar Web MIDI y escuchar cambios
  useEffect(() => {
    midiManager.init();
    const unsubDevices = midiManager.onDevicesChange(devices => {
      setMidiDevices(devices);
    });

    const unsubNoteOn = midiManager.onNoteOn((midi, velocity) => {
      handleUserNoteTrigger(midi, velocity);
    });

    const unsubNoteOff = midiManager.onNoteOff(midi => {
      handleUserNoteRelease(midi);
    });

    // Desbloquear AudioContext en el primer clic del usuario
    const unlockAudio = () => {
      synth.resume();
    };
    window.addEventListener('click', unlockAudio, { once: true });

    return () => {
      unsubDevices();
      unsubNoteOn();
      unsubNoteOff();
      window.removeEventListener('click', unlockAudio);
    };
  }, []);

  const handleManualMidiConnect = async () => {
    await synth.resume();
    const res = await midiManager.init();
    if (res.devices.length > 0) {
      synth.playSuccessChime();
      setIsMidiDiagOpen(false);
    } else {
      setIsMidiDiagOpen(true);
    }
  };

  // Manejar teclado físico del ordenador (QWERTY)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      const midi = QWERTY_NOTE_MAP[key];
      if (midi !== undefined) {
        handleUserNoteTrigger(midi, 0.8);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const midi = QWERTY_NOTE_MAP[key];
      if (midi !== undefined) {
        handleUserNoteRelease(midi);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Cuando el usuario toca una nota (desde MIDI, QWERTY o VirtualPiano)
  const handleUserNoteTrigger = useCallback((midi: number, velocity: number = 0.8) => {
    setActiveNotes(prev => new Set(prev).add(midi));
    synth.noteOn(midi, velocity);

    const noteInfo = getNoteDetails(midi);
    const nowStr = new Date().toLocaleTimeString();
    setLastMidiEvent(`[${nowStr}] ${noteInfo.solfege} (${noteInfo.letter}${noteInfo.octave}, MIDI ${midi}) • Fuerza: ${(velocity * 100).toFixed(0)}%`);

    const song = currentSongRef.current;
    const beat = currentBeatRef.current;
    const mode = settingsRef.current.mode;
    const hands = settingsRef.current.hands;

    // Buscar si esta nota coincide con alguna nota pendiente en la ventana de impacto
    const visibleNotes = song.notes.filter(n => {
      if (hands === 'right') return n.hand === 'right';
      if (hands === 'left') return n.hand === 'left';
      return true;
    });

    // Ventana de tolerancia: en wait mode puede ser +/- 0.4 beat; en flow mode +/- 0.5 beat
    const tolerance = mode === 'wait' ? 0.35 : 0.5;
    const hitNote = visibleNotes.find(n => {
      if (n.midi !== midi) return false;
      if (playedNotesSetRef.current.has(n.id)) return false;
      return Math.abs(n.time - beat) <= tolerance;
    });

    if (hitNote) {
      playedNotesSetRef.current.add(hitNote.id);
      hitNote.played = true;

      // Si estábamos en pausa de wait mode en esta nota, se desbloquea
      setTargetNotes(prev => {
        const next = new Set(prev);
        next.delete(midi);
        return next;
      });
    }
  }, []);

  const handleUserNoteRelease = useCallback((midi: number) => {
    setActiveNotes(prev => {
      const next = new Set(prev);
      next.delete(midi);
      return next;
    });
    synth.noteOff(midi);
  }, []);

  const stopDemo = useCallback(() => {
    demoActiveNotesRef.current.forEach(midi => {
      synth.noteOff(midi);
    });
    demoActiveNotesRef.current.clear();
    demoTriggeredNotesRef.current.clear();
    setActiveNotes(new Set());
    setIsDemoPlaying(false);
  }, []);

  // Bucle de animación y tiempo de la canción
  useEffect(() => {
    let animId: number;

    const tick = (now: number) => {
      if (!isPlayingRef.current) {
        lastTimeRef.current = null;
        animId = requestAnimationFrame(tick);
        return;
      }

      if (lastTimeRef.current === null) {
        lastTimeRef.current = now;
        animId = requestAnimationFrame(tick);
        return;
      }

      const deltaSec = Math.min(0.1, (now - lastTimeRef.current) / 1000);
      lastTimeRef.current = now;

      const song = currentSongRef.current;
      const { mode, speed, hands } = settingsRef.current;

      const visibleNotes = song.notes.filter(n => {
        if (hands === 'right') return n.hand === 'right';
        if (hands === 'left') return n.hand === 'left';
        return true;
      });

      let nextBeat = currentBeatRef.current;

      if (isDemoPlayingRef.current) {
        // Modo Escuchar Modelo: reproducción continua con audio y teclas iluminadas
        const beatsPerSec = (song.tempo / 60) * speed;
        nextBeat += deltaSec * beatsPerSec;

        let activeChanged = false;
        const notesToPlay = song.notes;

        for (const n of notesToPlay) {
          if (!demoTriggeredNotesRef.current.has(n.id) && nextBeat >= n.time) {
            demoTriggeredNotesRef.current.add(n.id);
            demoActiveNotesRef.current.set(n.id, n.midi);
            synth.noteOn(n.midi, n.hand === 'left' ? 0.45 : 0.85);
            activeChanged = true;
          }

          const releaseBeat = n.time + Math.max(0.25, n.duration * 0.9);
          if (demoActiveNotesRef.current.has(n.id) && nextBeat >= releaseBeat) {
            demoActiveNotesRef.current.delete(n.id);
            // Solo apagar si otra nota demo no está sosteniendo el mismo MIDI
            const stillHeld = Array.from(demoActiveNotesRef.current.values()).includes(n.midi);
            if (!stillHeld) {
              synth.noteOff(n.midi);
            }
            activeChanged = true;
          }
        }

        if (activeChanged) {
          setActiveNotes(new Set(demoActiveNotesRef.current.values()));
        }

        const currentActive = visibleNotes.filter(
          n => Math.abs(n.time - nextBeat) < 0.25
        );
        setTargetNotes(new Set(currentActive.map(n => n.midi)));

        currentBeatRef.current = nextBeat;
        setCurrentBeat(nextBeat);

        const lastAnyNote = song.notes[song.notes.length - 1];
        if (lastAnyNote && nextBeat > lastAnyNote.time + lastAnyNote.duration + 1.0) {
          stopDemo();
          setIsPlaying(false);
          currentBeatRef.current = 0;
          setCurrentBeat(0);
          setTargetNotes(new Set());
        }

        animId = requestAnimationFrame(tick);
        return;
      }

      // Comprobar si hay notas en wait mode esperando
      if (mode === 'wait') {
        // Encontrar la primera nota pendiente en o antes del beat actual
        const firstPending = visibleNotes.find(
          n => !playedNotesSetRef.current.has(n.id) && n.time <= nextBeat + 0.05
        );

        if (firstPending) {
          // Congelar el beat exactamente en firstPending.time hasta que se toquen todas las notas de ese instante
          nextBeat = firstPending.time;
          const chordPending = visibleNotes.filter(
            n => !playedNotesSetRef.current.has(n.id) && Math.abs(n.time - firstPending.time) < 0.05
          );
          setTargetNotes(new Set(chordPending.map(n => n.midi)));
        } else {
          // Avanzar normalmente
          const beatsPerSec = (song.tempo / 60) * speed;
          nextBeat += deltaSec * beatsPerSec;
          setTargetNotes(new Set());
        }
      } else {
        // Modo flow continuo
        const beatsPerSec = (song.tempo / 60) * speed;
        nextBeat += deltaSec * beatsPerSec;

        // Notas activas próximas para resaltar
        const currentActive = visibleNotes.filter(
          n => Math.abs(n.time - nextBeat) < 0.25 && !playedNotesSetRef.current.has(n.id)
        );
        setTargetNotes(new Set(currentActive.map(n => n.midi)));
      }

      currentBeatRef.current = nextBeat;
      setCurrentBeat(nextBeat);

      // Comprobar si se completó la canción
      const lastNote = visibleNotes[visibleNotes.length - 1];
      if (lastNote && nextBeat > lastNote.time + lastNote.duration + 1.5) {
        setIsPlaying(false);
        setIsFinished(true);
      }

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [stopDemo]);

  // Control de transporte
  const handleTogglePlay = () => {
    if (isDemoPlaying) {
      stopDemo();
      currentBeatRef.current = 0;
      setCurrentBeat(0);
      playedNotesSetRef.current.clear();
      setIsPlaying(true);
      return;
    }
    setIsPlaying(p => !p);
  };

  const handleToggleDemo = async () => {
    await synth.resume();
    if (isDemoPlaying) {
      stopDemo();
      setIsPlaying(false);
      currentBeatRef.current = 0;
      setCurrentBeat(0);
      setTargetNotes(new Set());
      return;
    }
    stopDemo();
    currentBeatRef.current = 0;
    setCurrentBeat(0);
    playedNotesSetRef.current.clear();
    currentSong.notes.forEach(n => {
      n.played = false;
    });
    setTargetNotes(new Set());
    setIsFinished(false);
    setIsDemoPlaying(true);
    setIsPlaying(true);
  };

  const handleListenDemoSong = async (song: Song) => {
    await synth.resume();
    stopDemo();
    setCurrentSong(song);
    currentBeatRef.current = 0;
    setCurrentBeat(0);
    playedNotesSetRef.current.clear();
    song.notes.forEach(n => {
      n.played = false;
    });
    setTargetNotes(new Set());
    setIsFinished(false);
    setActiveGameTab('songs');
    setIsDemoPlaying(true);
    setIsPlaying(true);
  };

  const handleRestartSong = () => {
    stopDemo();
    currentBeatRef.current = 0;
    setCurrentBeat(0);
    playedNotesSetRef.current.clear();
    currentSong.notes.forEach(n => {
      n.played = false;
    });
    setTargetNotes(new Set());
    setIsFinished(false);
    setIsPlaying(true);
  };

  const handleSelectSong = (song: Song) => {
    stopDemo();
    setCurrentSong(song);
    currentBeatRef.current = 0;
    setCurrentBeat(0);
    playedNotesSetRef.current.clear();
    song.notes.forEach(n => {
      n.played = false;
    });
    setTargetNotes(new Set());
    setIsFinished(false);
    setIsPlaying(true);
  };

  const handleNextSong = () => {
    const currentIndex = songs.findIndex(s => s.id === currentSong.id);
    const nextIndex = (currentIndex + 1) % songs.length;
    handleSelectSong(songs[nextIndex]);
  };

  const hasMidi = midiDevices.length > 0;

  return (
    <div className="musica-peque-app">
      {/* Barra de navegación superior */}
      <Navbar
        currentSong={currentSong}
        isPlaying={isPlaying}
        isDemoPlaying={isDemoPlaying}
        onTogglePlay={handleTogglePlay}
        onToggleDemo={handleToggleDemo}
        onRestartSong={handleRestartSong}
        onOpenSongSelector={() => setIsSongSelectorOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        settings={settings}
        onToggleStaff={() => handleUpdateSettings({ showStaff: !settings.showStaff })}
        midiDevices={midiDevices}
        onOpenMidiDiag={() => setIsMidiDiagOpen(true)}
        onManualConnect={handleManualMidiConnect}
        activeGameTab={activeGameTab}
        onChangeGameTab={(tab) => {
          setActiveGameTab(tab);
          if (tab !== 'songs') {
            stopDemo();
            setIsPlaying(false);
          }
        }}
      />

      {/* Banner de aviso y reconexión inmediata si el Casio no está conectado */}
      {!hasMidi && (
        <div className="midi-reconnect-bar">
          <div className="reconnect-text-group">
            <span className="reconnect-pulse-dot" />
            <span className="reconnect-title">¿Tu Casio Privia no responde?</span>
            <span className="reconnect-hint">Haz clic aquí para activar el permiso del piano y el audio en tu Mac</span>
          </div>
          <button
            type="button"
            className="reconnect-action-btn"
            onClick={handleManualMidiConnect}
          >
            <RefreshCw size={17} className="spin-on-hover" />
            <span>🔌 Conectar / Despertar Piano</span>
          </button>
        </div>
      )}

      {/* Área principal de juego */}
      <main className="game-stage">
        {activeGameTab === 'songs' && (
          <>
            {/* Pentagrama opcional */}
            {settings.showStaff && (
              <div className="staff-panel-wrapper">
                <StaffView
                  song={currentSong}
                  settings={settings}
                  currentBeat={currentBeat}
                />
              </div>
            )}

            {/* Cascada de notas estilo Guitar Hero */}
            <div className="waterfall-stage-wrapper">
              <PianoHeroCanvas
                song={currentSong}
                settings={settings}
                currentBeat={currentBeat}
                isPlaying={isPlaying}
                activeNotes={activeNotes}
              />
            </div>
          </>
        )}

        {/* Minijuego 1: ¿Dónde vive el animalito? */}
        {activeGameTab === 'find-animal' && (
          <div className="mini-game-stage-wrapper">
            <FindAnimalGame
              activeNotes={activeNotes}
              onNoteTriggered={(midi) => handleUserNoteTrigger(midi, 0.8)}
              onExit={() => setActiveGameTab('songs')}
            />
          </div>
        )}

        {/* Minijuego 2: El Tren de las Escalas */}
        {activeGameTab === 'train' && (
          <div className="mini-game-stage-wrapper">
            <AnimalTrainGame
              activeNotes={activeNotes}
              onExit={() => setActiveGameTab('songs')}
            />
          </div>
        )}

        {/* Minijuego 3: El Eco de los Animales */}
        {activeGameTab === 'simon' && (
          <div className="mini-game-stage-wrapper">
            <SimonAnimalsGame
              activeNotes={activeNotes}
              onExit={() => setActiveGameTab('songs')}
              audioOnlyMode={simonAudioOnly}
              onToggleAudioOnly={setSimonAudioOnly}
            />
          </div>
        )}

        {/* Minijuego 4: El Gimnasio de los Deditos (Dedos 1-5 y Pase del Pulgar) */}
        {activeGameTab === 'fingers' && (
          <div className="mini-game-stage-wrapper">
            <FingerGymGame
              activeNotes={activeNotes}
              onExit={() => setActiveGameTab('songs')}
              onTargetChange={(targets, badges) => {
                setFingerGymTargets(targets);
                setFingerGymBadges(badges);
              }}
            />
          </div>
        )}

        {/* Teclado de piano visual con pegatinas y nombres de notas (Oculto si El Eco está en modo Solo Sonido) */}
        {!(activeGameTab === 'simon' && simonAudioOnly) && (
          <div className="piano-stage-wrapper">
            <VirtualPiano
              settings={settings}
              activeNotes={activeNotes}
              targetNotes={activeGameTab === 'fingers' ? fingerGymTargets : targetNotes}
              targetFingerBadges={activeGameTab === 'fingers' ? fingerGymBadges : undefined}
              onNotePress={(midi) => handleUserNoteTrigger(midi, 0.8)}
              onNoteRelease={(midi) => handleUserNoteRelease(midi)}
            />
          </div>
        )}
      </main>

      {/* Pantalla de celebración infantil con confeti */}
      {isFinished && (
        <Celebration
          songTitle={currentSong.title}
          onReplay={handleRestartSong}
          onNextSong={handleNextSong}
        />
      )}

      {/* Selector de Canciones */}
      <SongSelector
        isOpen={isSongSelectorOpen}
        onClose={() => setIsSongSelectorOpen(false)}
        songs={songs}
        currentSongId={currentSong.id}
        onSelectSong={handleSelectSong}
        onListenDemo={handleListenDemoSong}
        onAddSong={handleAddSong}
      />

      {/* Modal de Ajustes para Padres */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
      />

      {/* Modal de Diagnóstico MIDI */}
      <MidiDiagnosticModal
        isOpen={isMidiDiagOpen}
        onClose={() => setIsMidiDiagOpen(false)}
        devices={midiDevices}
        onRetry={handleManualMidiConnect}
        lastMidiEvent={lastMidiEvent}
      />
    </div>
  );
};
export default App;
