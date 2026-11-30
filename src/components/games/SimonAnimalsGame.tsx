import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ANIMAL_NOTES, type AnimalInfo } from '../../config/animalConfig';
import { synth } from '../../audio/synth';
import confetti from 'canvas-confetti';
import { Sparkles, Trophy, RotateCcw, Volume2, Eye, EyeOff, Ear } from 'lucide-react';

type SimonPhase = 'listening' | 'yourTurn' | 'success' | 'tryAgain';

interface SimonAnimalsGameProps {
  activeNotes: Set<number>;
  onExit: () => void;
  audioOnlyMode?: boolean;
  onToggleAudioOnly?: (val: boolean) => void;
}

export const SimonAnimalsGame: React.FC<SimonAnimalsGameProps> = ({
  activeNotes,
  onExit,
  audioOnlyMode = false,
  onToggleAudioOnly,
}) => {
  const [sequence, setSequence] = useState<AnimalInfo[]>([]);
  const [userStep, setUserStep] = useState<number>(0);
  const [phase, setPhase] = useState<SimonPhase>('listening');
  const [activeHighlight, setActiveHighlight] = useState<AnimalInfo | null>(null);
  const [round, setRound] = useState(1);
  const [localAudioOnly, setLocalAudioOnly] = useState<boolean>(audioOnlyMode);

  const isBlindMode = onToggleAudioOnly ? audioOnlyMode : localAudioOnly;
  const handleToggleBlindMode = (val: boolean) => {
    setLocalAudioOnly(val);
    onToggleAudioOnly?.(val);
  };

  const timersRef = useRef<number[]>([]);
  const playingMidiRef = useRef<number | null>(null);
  const prevActiveNotesRef = useRef<Set<number>>(new Set());

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach(id => clearTimeout(id));
    timersRef.current = [];
    if (playingMidiRef.current !== null) {
      synth.noteOff(playingMidiRef.current);
      playingMidiRef.current = null;
    }
  }, []);

  const scheduleTimer = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(fn, delayMs);
    timersRef.current.push(id);
    return id;
  }, []);

  const getRandomAnimal = useCallback((forRound: number): AnimalInfo => {
    // Progresión gradual para 4 años:
    // Rondas 1-2: Do, Re, Mi (3 notas)
    // Rondas 3-4: Do, Re, Mi, Fa, Sol (5 notas)
    // Rondas 5+: Todas las 7 notas
    const poolSize = forRound <= 2 ? 3 : forRound <= 4 ? 5 : ANIMAL_NOTES.length;
    const pool = ANIMAL_NOTES.slice(0, poolSize);
    const randIdx = Math.floor(Math.random() * pool.length);
    return pool[randIdx];
  }, []);

  const playSequence = useCallback((seq: AnimalInfo[]) => {
    clearAllTimers();
    setPhase('listening');
    setUserStep(0);
    setActiveHighlight(null);

    const stepIntervalMs = 1100; // Ritmo tranquilo y claro ("pa... pa... pa...")
    const noteHoldMs = 680;      // Duración limpia de cada nota
    const startDelayMs = 500;

    seq.forEach((animal, index) => {
      const noteStart = startDelayMs + index * stepIntervalMs;

      scheduleTimer(() => {
        setActiveHighlight(animal);
        playingMidiRef.current = animal.midiDefault;
        synth.noteOn(animal.midiDefault, 0.85);

        scheduleTimer(() => {
          synth.noteOff(animal.midiDefault);
          if (playingMidiRef.current === animal.midiDefault) {
            playingMidiRef.current = null;
          }
          setActiveHighlight(null);
        }, noteHoldMs);
      }, noteStart);
    });

    const totalDuration = startDelayMs + seq.length * stepIntervalMs;
    scheduleTimer(() => {
      setActiveHighlight(null);
      setPhase('yourTurn');
    }, totalDuration);
  }, [clearAllTimers, scheduleTimer]);

  const startNewGame = useCallback(() => {
    clearAllTimers();
    const firstNote = [getRandomAnimal(1)];
    setSequence(firstNote);
    setRound(1);
    setUserStep(0);
    playSequence(firstNote);
  }, [clearAllTimers, getRandomAnimal, playSequence]);

  // Iniciar al montar y limpiar al salir
  useEffect(() => {
    startNewGame();
    return () => {
      clearAllTimers();
    };
  }, [startNewGame, clearAllTimers]);

  // Escuchar SOLO teclas recién pulsadas durante el turno del niño
  useEffect(() => {
    const prevNotes = prevActiveNotesRef.current;
    const newlyPressed: number[] = [];
    activeNotes.forEach(midi => {
      if (!prevNotes.has(midi)) {
        newlyPressed.push(midi);
      }
    });
    prevActiveNotesRef.current = new Set(activeNotes);

    if (newlyPressed.length === 0 || phase !== 'yourTurn' || sequence.length === 0) {
      return;
    }

    const midi = newlyPressed[0];
    const noteClass = ((midi % 12) + 12) % 12;
    const expectedAnimal = sequence[userStep];
    const touchedAnimal = ANIMAL_NOTES.find(a => a.noteClass === noteClass) || null;

    if (touchedAnimal && !isBlindMode) {
      setActiveHighlight(touchedAnimal);
      scheduleTimer(() => {
        setActiveHighlight(curr => (curr?.name === touchedAnimal.name ? null : curr));
      }, 350);
    }

    if (expectedAnimal && noteClass === expectedAnimal.noteClass) {
      const nextStep = userStep + 1;
      setUserStep(nextStep);

      if (nextStep < sequence.length) {
        // Acertó una nota intermedia de la secuencia: toque de campanita breve tras sonar su nota
        scheduleTimer(() => {
          synth.playStepHitSound();
        }, 160);
      } else {
        // ¡Completó toda la secuencia de la ronda!
        setPhase('success');
        confetti({
          particleCount: 35,
          spread: 70,
          origin: { y: 0.6 },
        });

        // Dejar que se oiga la nota que acaba de tocar (420ms) y luego lanzar la fanfarria clara de victoria
        scheduleTimer(() => {
          synth.playSuccessChime();
        }, 420);

        // Pausa clara tras la fanfarria antes de empezar la siguiente ronda
        scheduleTimer(() => {
          const nextRound = round + 1;
          setRound(nextRound);
          const nextSeq = [...sequence, getRandomAnimal(nextRound)];
          setSequence(nextSeq);
          playSequence(nextSeq);
        }, 2400);
      }
    } else {
      // Nota equivocada: dejar una breve pausa para que oiga su tecla, sonar el "Oh-oh" grave y evidente,
      // y esperar un silencio claro antes de repetir la secuencia de nuevo.
      setPhase('tryAgain');

      scheduleTimer(() => {
        synth.playErrorSound();
      }, 280);

      scheduleTimer(() => {
        playSequence(sequence);
      }, 2350);
    }
  }, [activeNotes, phase, sequence, userStep, round, isBlindMode, getRandomAnimal, playSequence, scheduleTimer]);

  return (
    <div className="mini-game-container simon-game">
      {/* Header */}
      <div className="mini-game-header">
        <button type="button" className="exit-game-btn" onClick={onExit}>
          ⬅ Volver al Escenario
        </button>

        {/* Selector de variante: Con Vista vs Solo Sonido (100% Auditivo) */}
        <div className="train-direction-controls">
          <button
            type="button"
            className={`direction-pill ${!isBlindMode ? 'active' : ''}`}
            onClick={() => handleToggleBlindMode(false)}
          >
            <Eye size={14} style={{ display: 'inline', marginRight: 5, verticalAlign: 'text-bottom' }} />
            Con Ayuda Visual
          </button>
          <button
            type="button"
            className={`direction-pill ${isBlindMode ? 'active blind-pill-active' : ''}`}
            onClick={() => handleToggleBlindMode(true)}
          >
            <EyeOff size={14} style={{ display: 'inline', marginRight: 5, verticalAlign: 'text-bottom' }} />
            🎧 Solo Sonido (Sin Ver)
          </button>
        </div>

        <div className="game-badge-score">
          <Trophy size={20} className="text-yellow-400" />
          <span>Ronda {round} ({sequence.length} {sequence.length === 1 ? 'Nota' : 'Notas'})</span>
        </div>
      </div>

      <div className="simon-scene-title">
        <h2>
          {isBlindMode ? '🎧 El Eco Misterioso (Solo Oído)' : '🎯 El Eco de los Animalitos'}
        </h2>
        <p>
          {isBlindMode
            ? 'Pantalla oculta: cierra los ojos o escucha sólo con las orejas y repite en tu piano'
            : 'Escucha las notas despacio y repítelas en tu Casio'}
        </p>
      </div>

      {/* Indicador de turno */}
      <div className="simon-status-banner">
        {phase === 'listening' && (
          <div className="turn-badge listening">
            <Volume2 size={24} className="animate-pulse" />
            <span>👂 ¡Escucha con atención!</span>
          </div>
        )}
        {phase === 'yourTurn' && (
          <div className="turn-badge your-turn animate-bounce">
            <Sparkles size={24} />
            <span>👉 ¡Tu turno! Toca {sequence.length - userStep === 1 ? '1 nota' : `${sequence.length - userStep} notas`}</span>
          </div>
        )}
        {phase === 'success' && (
          <div className="turn-badge success">
            <span>🎉 ¡¡BRAVO!! ¡Muy bien hecho!</span>
          </div>
        )}
        {phase === 'tryAgain' && (
          <div className="turn-badge try-again">
            <span>❌ ¡Oh-oh! Nota equivocada... ¡Escucha otra vez!</span>
          </div>
        )}
      </div>

      {/* Progreso de pasos en la ronda (en modo Solo Sonido no revela colores ni animales hasta completar) */}
      <div className="simon-steps-bar">
        {sequence.map((animal, idx) => {
          const isDone = phase === 'success' || idx < userStep;
          const isCurrent = phase === 'yourTurn' && idx === userStep;

          if (isBlindMode && phase !== 'success') {
            return (
              <div
                key={`${idx}-blind`}
                className={`simon-step-dot ${isDone ? 'done' : ''} ${isCurrent ? 'current' : ''}`}
                style={{
                  borderColor: isDone ? '#10B981' : isCurrent ? '#FACC15' : '#475569',
                  backgroundColor: isDone ? '#10B981' : 'rgba(15, 23, 42, 0.7)',
                }}
              >
                {isDone ? '✓' : idx + 1}
              </div>
            );
          }

          return (
            <div
              key={`${idx}-${animal.name}`}
              className={`simon-step-dot ${isDone ? 'done' : ''} ${isCurrent ? 'current' : ''}`}
              style={{
                borderColor: isDone ? animal.color : isCurrent ? '#FACC15' : '#475569',
                backgroundColor: isDone ? animal.color : 'rgba(15, 23, 42, 0.7)',
              }}
            >
              {isDone ? animal.emoji : idx + 1}
            </div>
          );
        })}
      </div>

      {/* Contenido central: Tarjetas visuales o Cortina Auditiva "Solo Sonido" */}
      {isBlindMode ? (
        <div className={`simon-blind-stage ${phase}`}>
          <div className="blind-ear-circle">
            {phase === 'listening' && <Ear size={54} className="text-amber-400 animate-pulse" />}
            {phase === 'yourTurn' && <Ear size={54} className="text-emerald-400" />}
            {phase === 'success' && <span className="blind-big-icon">🌟</span>}
            {phase === 'tryAgain' && <span className="blind-big-icon">🙈</span>}
          </div>
          <h3 className="blind-stage-title">
            {phase === 'listening' && 'Sonando secuencia secreta...'}
            {phase === 'yourTurn' && '¡Adivina con tus orejas qué notas sonaron!'}
            {phase === 'success' && (
              <>
                ¡Lo lograste de oído! Era:{' '}
                {sequence.map(a => `${a.emoji} ${a.solfege}`).join(' → ')}
              </>
            )}
            {phase === 'tryAgain' && '¡Ups! Esa no era... Prepárate para escuchar de nuevo'}
          </h3>
          <p className="blind-stage-sub">
            Las tarjetas y el teclado están ocultos para entrenar tu oído musical sin mirar la pantalla.
          </p>
        </div>
      ) : (
        <div className="simon-animals-grid">
          {ANIMAL_NOTES.map(animal => {
            const isHighlighted = activeHighlight?.name === animal.name;

            return (
              <div
                key={animal.name}
                className={`simon-card ${isHighlighted ? 'highlighted' : ''}`}
                style={{
                  borderColor: animal.color,
                  '--animal-color': animal.color,
                } as React.CSSProperties}
              >
                <div className="simon-card-emoji">{animal.emoji}</div>
                <div className="simon-card-name" style={{ color: animal.color }}>{animal.name}</div>
                <div className="simon-card-note">{animal.letter} • {animal.solfege}</div>
                <div className="simon-card-dot" style={{ backgroundColor: animal.color }} />
              </div>
            );
          })}
        </div>
      )}

      {/* Botones de acción */}
      <div className="simon-actions-bar">
        <button
          type="button"
          className="repeat-seq-btn"
          onClick={() => playSequence(sequence)}
          disabled={phase === 'listening' || phase === 'success' || phase === 'tryAgain'}
        >
          <Volume2 size={18} />
          <span>Volver a escuchar</span>
        </button>
        <button
          type="button"
          className="repeat-seq-btn"
          onClick={startNewGame}
        >
          <RotateCcw size={18} />
          <span>Empezar de cero</span>
        </button>
      </div>
    </div>
  );
};

