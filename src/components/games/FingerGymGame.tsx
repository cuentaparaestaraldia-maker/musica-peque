import React, { useState, useEffect, useRef, useMemo } from 'react';
import { getAnimalForMidi, type AnimalInfo } from '../../config/animalConfig';
import { getNoteDetails } from '../../config/musicConfig';
import { synth } from '../../audio/synth';
import type { FingerBadgeInfo } from '../VirtualPiano';
import confetti from 'canvas-confetti';
import { Sparkles, RotateCcw, Trophy, Volume2 } from 'lucide-react';

export type FingerNumber = 1 | 2 | 3 | 4 | 5;
export type GymHandMode = 'right' | 'left' | 'both';
export type LeftHandDirection = 'mirror' | 'ascending';

export interface FingerStep {
  hand: 'left' | 'right';
  finger: FingerNumber;
  midi: number;
  isThumbUnder?: boolean; // Indica el pase del dedo 1 por debajo del 3 (Túnel)
}

interface LevelDefinition {
  id: number;
  shortTitle: string;
  title: string;
  badge: string;
  subtitle: string;
  pedagogyTip: string;
  buildSteps: (handMode: GymHandMode, leftDir: LeftHandDirection) => FingerStep[];
}

// Nombres cariñosos de cada dedo inspirados en Faber Piano Adventures ("Finger Friends")
const FINGER_FRIENDS: Record<FingerNumber, { name: string; role: string; emoji: string }> = {
  1: { name: 'Dedo 1 • Capitán Pulgar', role: 'El gordito fuerte que sabe pasar por el túnel', emoji: '👍' },
  2: { name: 'Dedo 2 • Explorador Índice', role: 'El dedo apuntador que señala el camino', emoji: '☝️' },
  3: { name: 'Dedo 3 • Gigante del Medio', role: 'El más alto en el centro de la mano', emoji: '🖐️' },
  4: { name: 'Dedo 4 • Guardián del Anillo', role: 'El compañero tranquilo junto al pequeñín', emoji: '💍' },
  5: { name: 'Dedo 5 • Pequeñín Meñique', role: 'El más chiquitito en la esquina de la mano', emoji: '🤙' },
};

// Generadores de secuencias por mano:
// Mano Derecha: siempre desde Do4 (MIDI 60) hacia arriba (60=Do4, 62=Re4, 64=Mi4, 65=Fa4, 67=Sol4, 69=La4, 71=Si4, 72=Do5)
// Mano Izquierda en Espejo Simétrico (Recomendado 4 años): Pulgar 1 en Do4 (o Do3=48/Do4=60).
// Usaremos Do4 (60) bajando a Do3 (48) para que ambas manos estén visibles en la zona central del teclado (48 a 72):
// MI Espejo: 1=Do4(60) o Do3? Si usamos 1=Sol3(55) o 1=Do4(60)?
// Si MD empieza en Do4 (60) y MI empieza en Do3 (48) o Sol3 (55):
// ¡Mejor aún! Si MI en espejo empieza con el Dedo 1 en Sol3 (55) o en Do4 (60):
// En Bastien/Faber "Middle C Position" o "C3/C4":
// Si el niño tiene las pegatinas en Do3..Do5 (rango visible 48..74):
// - En Mano Derecha: Do4 (60, 🐶 DOG) -> Re4 (62, 🐰) -> Mi4 (64, 🐵) -> Fa4 (65, 🐸) -> Sol4 (67, 🦒) -> La4 (69, 🦁) -> Si4 (71, 🐻) -> Do5 (72, 🐶).
// - En Mano Izquierda (Espejo desde Do4=60 bajando a Do3=48):
//   Dedo 1 = Do4 (60, 🐶 DOG)
//   Dedo 2 = Si3 (59, 🐻 BEAR)
//   Dedo 3 = La3 (57, 🦁 LION)
//   Dedo 4 = Sol3 (55, 🦒 GIRAFFE)
//   Dedo 5 = Fa3 (53, 🐸 FROG)
//   (Y con túnel 1-2-3 -> 1: 1=Do4(60), 2=Si3(59), 3=La3(57) -> [🌉Túnel] -> 1=Sol3(55), 2=Fa3(53), 3=Mi3(52), 4=Re3(50), 5=Do3(48)).
//   Nota: En el Nivel 1 (Solo Dedo 1), para que diferencie mano derecha e izquierda en dos teclas Do distintas, MD toca Do4 (60) con Dedo 1 y MI toca Do3 (48) o Do4 (60). Si MI usa Do4 (60) en espejo, todas las notas (48 a 60) están 100% dentro del teclado visible en pantalla (que empieza en 48 = Do3).
// - Y si el padre elige "MI Subiendo desde Do3 (5-4-3-2-1 o 1-2-3)":
//   Do3 (48) -> Re3 (50) -> Mi3 (52) -> Fa3 (53) -> Sol3 (55).

function buildLevels(): LevelDefinition[] {
  return [
    {
      id: 1,
      shortTitle: 'Nivel 1: Dedo 1',
      title: 'Nivel 1: El Capitán Pulgar (Dedo 1)',
      badge: '1️⃣ Solo 1 Dedo',
      subtitle: 'Despertamos el Dedo 1 (Pulgar) en la mano derecha y en la mano izquierda',
      pedagogyTip: 'El Dedo 1 siempre es el pulgar (el gordito). Toca suave con el lateral de la punta del pulgar.',
      buildSteps: (handMode) => {
        const rh: FingerStep[] = [
          { hand: 'right', finger: 1, midi: 60 }, // Do4
          { hand: 'right', finger: 1, midi: 62 }, // Re4
          { hand: 'right', finger: 1, midi: 64 }, // Mi4
          { hand: 'right', finger: 1, midi: 60 }, // Do4
        ];
        const lh: FingerStep[] = [
          { hand: 'left', finger: 1, midi: 48 },  // Do3
          { hand: 'left', finger: 1, midi: 55 },  // Sol3
          { hand: 'left', finger: 1, midi: 53 },  // Fa3
          { hand: 'left', finger: 1, midi: 48 },  // Do3
        ];
        if (handMode === 'right') return rh;
        if (handMode === 'left') return lh;
        return [
          { hand: 'right', finger: 1, midi: 60 },
          { hand: 'left', finger: 1, midi: 48 },
          { hand: 'right', finger: 1, midi: 64 },
          { hand: 'left', finger: 1, midi: 55 },
          { hand: 'right', finger: 1, midi: 60 },
          { hand: 'left', finger: 1, midi: 48 },
        ];
      },
    },
    {
      id: 2,
      shortTitle: 'Nivel 2: Dedos 1-2',
      title: 'Nivel 2: Los Dos Exploradores (Dedos 1 y 2)',
      badge: '2️⃣ Dos Dedos (1-2)',
      subtitle: 'Caminamos alternando el Pulgar (1) y el Índice (2)',
      pedagogyTip: 'En ambas manos, el Dedo 1 es el pulgar y el Dedo 2 es el índice que apunta. ¡Caminan como dos patitos!',
      buildSteps: (handMode, leftDir) => {
        const rh: FingerStep[] = [
          { hand: 'right', finger: 1, midi: 60 }, // Do4
          { hand: 'right', finger: 2, midi: 62 }, // Re4
          { hand: 'right', finger: 1, midi: 60 }, // Do4
          { hand: 'right', finger: 2, midi: 62 }, // Re4
        ];
        const lhMirror: FingerStep[] = [
          { hand: 'left', finger: 1, midi: 60 },  // Do4
          { hand: 'left', finger: 2, midi: 59 },  // Si3
          { hand: 'left', finger: 1, midi: 60 },  // Do4
          { hand: 'left', finger: 2, midi: 59 },  // Si3
        ];
        const lhAsc: FingerStep[] = [
          { hand: 'left', finger: 2, midi: 48 },  // Do3
          { hand: 'left', finger: 1, midi: 50 },  // Re3
          { hand: 'left', finger: 2, midi: 48 },  // Do3
          { hand: 'left', finger: 1, midi: 50 },  // Re3
        ];
        const lh = leftDir === 'mirror' ? lhMirror : lhAsc;
        if (handMode === 'right') return rh;
        if (handMode === 'left') return lh;
        return [...rh, ...lh];
      },
    },
    {
      id: 3,
      shortTitle: 'Nivel 3: Dedos 1-2-3',
      title: 'Nivel 3: La Escalera de Tres (Dedos 1, 2 y 3)',
      badge: '3️⃣ Tres Dedos (1-2-3)',
      subtitle: 'Subimos y volvemos con los tres dedos más fuertes de la mano',
      pedagogyTip: 'Redondea la mano como si sujetaras una pelotita o una burbuja mágica. Usa los dedos 1, 2 y 3.',
      buildSteps: (handMode, leftDir) => {
        const rh: FingerStep[] = [
          { hand: 'right', finger: 1, midi: 60 }, // Do4
          { hand: 'right', finger: 2, midi: 62 }, // Re4
          { hand: 'right', finger: 3, midi: 64 }, // Mi4
          { hand: 'right', finger: 2, midi: 62 }, // Re4
          { hand: 'right', finger: 1, midi: 60 }, // Do4
        ];
        const lhMirror: FingerStep[] = [
          { hand: 'left', finger: 1, midi: 60 },  // Do4
          { hand: 'left', finger: 2, midi: 59 },  // Si3
          { hand: 'left', finger: 3, midi: 57 },  // La3
          { hand: 'left', finger: 2, midi: 59 },  // Si3
          { hand: 'left', finger: 1, midi: 60 },  // Do4
        ];
        const lhAsc: FingerStep[] = [
          { hand: 'left', finger: 3, midi: 48 },  // Do3
          { hand: 'left', finger: 2, midi: 50 },  // Re3
          { hand: 'left', finger: 1, midi: 52 },  // Mi3
          { hand: 'left', finger: 2, midi: 50 },  // Re3
          { hand: 'left', finger: 3, midi: 48 },  // Do3
        ];
        const lh = leftDir === 'mirror' ? lhMirror : lhAsc;
        if (handMode === 'right') return rh;
        if (handMode === 'left') return lh;
        return [...rh, ...lh];
      },
    },
    {
      id: 4,
      shortTitle: 'Nivel 4: Pase 1-2-3 ➔ 1',
      title: 'Nivel 4: 🌉 El Túnel Mágico (1 - 2 - 3 y Pase al 1)',
      badge: '🌉 Túnel del Pulgar',
      subtitle: 'Toca 1, 2, 3 y haz que el Dedo 1 pase por debajo del puente para seguir',
      pedagogyTip: '¡El secreto de los pianistas! Cuando llegues al Dedo 3, forma un puente alto y esconde el Dedo 1 por debajo hasta la siguiente tecla.',
      buildSteps: (handMode, leftDir) => {
        const rh: FingerStep[] = [
          { hand: 'right', finger: 1, midi: 60 }, // Do4
          { hand: 'right', finger: 2, midi: 62 }, // Re4
          { hand: 'right', finger: 3, midi: 64 }, // Mi4
          { hand: 'right', finger: 1, midi: 65, isThumbUnder: true }, // Fa4 (¡Pase al 1!)
          { hand: 'right', finger: 2, midi: 67 }, // Sol4
          { hand: 'right', finger: 3, midi: 69 }, // La4
        ];
        // En espejo, la mano izquierda hace exactamente el mismo gesto anatómico hacia abajo:
        // 1 (Do4) -> 2 (Si3) -> 3 (La3) -> [🌉 Pase del 1 por debajo] -> 1 (Sol3) -> 2 (Fa3) -> 3 (Mi3)
        const lhMirror: FingerStep[] = [
          { hand: 'left', finger: 1, midi: 60 }, // Do4
          { hand: 'left', finger: 2, midi: 59 }, // Si3
          { hand: 'left', finger: 3, midi: 57 }, // La3
          { hand: 'left', finger: 1, midi: 55, isThumbUnder: true }, // Sol3 (¡Pase al 1!)
          { hand: 'left', finger: 2, midi: 53 }, // Fa3
          { hand: 'left', finger: 3, midi: 52 }, // Mi3
        ];
        // Si elige dirección ascendente desde Sol3 bajando o Do3 subiendo (3-2-1 -> pase del 3 por encima)
        const lhAsc: FingerStep[] = [
          { hand: 'left', finger: 1, midi: 55 }, // Sol3
          { hand: 'left', finger: 2, midi: 53 }, // Fa3
          { hand: 'left', finger: 3, midi: 52 }, // Mi3
          { hand: 'left', finger: 1, midi: 50, isThumbUnder: true }, // Re3 (¡Pase al 1!)
          { hand: 'left', finger: 2, midi: 48 }, // Do3
        ];
        const lh = leftDir === 'mirror' ? lhMirror : lhAsc;
        if (handMode === 'right') return rh;
        if (handMode === 'left') return lh;
        return [...rh, ...lh];
      },
    },
    {
      id: 5,
      shortTitle: 'Nivel 5: Los 5 Dedos',
      title: 'Nivel 5: 🖐️ La Familia Completa (Dedos 1, 2, 3, 4 y 5)',
      badge: '🖐️ Todos los Dedos (1-5)',
      subtitle: 'Despertamos al Dedo 4 (Anular) y al Dedo 5 (Meñique) sin cambiar la mano de sitio',
      pedagogyTip: 'Cada uno de los 5 dedos tiene su propia casita. El Dedo 4 y el 5 son más pequeñitos: ¡acompáñalos con calma!',
      buildSteps: (handMode, leftDir) => {
        const rh: FingerStep[] = [
          { hand: 'right', finger: 1, midi: 60 }, // Do4
          { hand: 'right', finger: 2, midi: 62 }, // Re4
          { hand: 'right', finger: 3, midi: 64 }, // Mi4
          { hand: 'right', finger: 4, midi: 65 }, // Fa4
          { hand: 'right', finger: 5, midi: 67 }, // Sol4
          { hand: 'right', finger: 4, midi: 65 }, // Fa4
          { hand: 'right', finger: 3, midi: 64 }, // Mi4
          { hand: 'right', finger: 2, midi: 62 }, // Re4
          { hand: 'right', finger: 1, midi: 60 }, // Do4
        ];
        const lhMirror: FingerStep[] = [
          { hand: 'left', finger: 1, midi: 60 }, // Do4
          { hand: 'left', finger: 2, midi: 59 }, // Si3
          { hand: 'left', finger: 3, midi: 57 }, // La3
          { hand: 'left', finger: 4, midi: 55 }, // Sol3
          { hand: 'left', finger: 5, midi: 53 }, // Fa3
          { hand: 'left', finger: 4, midi: 55 }, // Sol3
          { hand: 'left', finger: 3, midi: 57 }, // La3
          { hand: 'left', finger: 2, midi: 59 }, // Si3
          { hand: 'left', finger: 1, midi: 60 }, // Do4
        ];
        const lhAsc: FingerStep[] = [
          { hand: 'left', finger: 5, midi: 48 }, // Do3
          { hand: 'left', finger: 4, midi: 50 }, // Re3
          { hand: 'left', finger: 3, midi: 52 }, // Mi3
          { hand: 'left', finger: 2, midi: 53 }, // Fa3
          { hand: 'left', finger: 1, midi: 55 }, // Sol3
          { hand: 'left', finger: 2, midi: 53 }, // Fa3
          { hand: 'left', finger: 3, midi: 52 }, // Mi3
          { hand: 'left', finger: 4, midi: 50 }, // Re3
          { hand: 'left', finger: 5, midi: 48 }, // Do3
        ];
        const lh = leftDir === 'mirror' ? lhMirror : lhAsc;
        if (handMode === 'right') return rh;
        if (handMode === 'left') return lh;
        return [...rh, ...lh];
      },
    },
    {
      id: 6,
      shortTitle: 'Nivel 6: Gran Escala',
      title: 'Nivel 6: 🏆 La Gran Escala con Túnel (1-2-3 ➔ 1-2-3-4-5)',
      badge: '🏆 Escala de 8 Notas',
      subtitle: 'Combinamos el Túnel Mágico (1-2-3 ➔ 1) con los 5 dedos para viajar de Do a Do',
      pedagogyTip: '¡Digitación real de conservatorio adaptada para peques! 1 - 2 - 3, túnel al 1 - 2 - 3 - 4 - 5.',
      buildSteps: (handMode) => {
        const rh: FingerStep[] = [
          { hand: 'right', finger: 1, midi: 60 }, // Do4
          { hand: 'right', finger: 2, midi: 62 }, // Re4
          { hand: 'right', finger: 3, midi: 64 }, // Mi4
          { hand: 'right', finger: 1, midi: 65, isThumbUnder: true }, // Fa4 (Túnel)
          { hand: 'right', finger: 2, midi: 67 }, // Sol4
          { hand: 'right', finger: 3, midi: 69 }, // La4
          { hand: 'right', finger: 4, midi: 71 }, // Si4
          { hand: 'right', finger: 5, midi: 72 }, // Do5
        ];
        const lh: FingerStep[] = [
          { hand: 'left', finger: 1, midi: 60 }, // Do4
          { hand: 'left', finger: 2, midi: 59 }, // Si3
          { hand: 'left', finger: 3, midi: 57 }, // La3
          { hand: 'left', finger: 1, midi: 55, isThumbUnder: true }, // Sol3 (Túnel)
          { hand: 'left', finger: 2, midi: 53 }, // Fa3
          { hand: 'left', finger: 3, midi: 52 }, // Mi3
          { hand: 'left', finger: 4, midi: 50 }, // Re3
          { hand: 'left', finger: 5, midi: 48 }, // Do3
        ];
        if (handMode === 'right') return rh;
        if (handMode === 'left') return lh;
        return [...rh, ...lh];
      },
    },
  ];
}

const LEVELS = buildLevels();

interface HandSvgProps {
  hand: 'left' | 'right';
  activeFinger: FingerNumber | null;
  targetColor: string;
  targetAnimal: AnimalInfo | null;
  isThumbUnder: boolean;
  isDimmed: boolean;
}

// Ilustración interactiva de una manita vista desde arriba (como el niño ve sus propias manos al tocar)
// En Mano Izquierda (de izquierda a derecha): 5 (Meñique) - 4 (Anular) - 3 (Medio) - 2 (Índice) - 1 (Pulgar a la derecha)
// En Mano Derecha (de izquierda a derecha): 1 (Pulgar a la izquierda) - 2 (Índice) - 3 (Medio) - 4 (Anular) - 5 (Meñique)
const HandIllustration: React.FC<HandSvgProps> = ({
  hand,
  activeFinger,
  targetColor,
  targetAnimal,
  isThumbUnder,
  isDimmed,
}) => {
  // Coordenadas (x, y, longitud, ángulo) de los 5 dedos vistas desde arriba
  const leftFingers: Array<{ num: FingerNumber; x: number; tipY: number; baseY: number; r: number }> = [
    { num: 5, x: 34,  tipY: 66, baseY: 118, r: 15 }, // Meñique izq
    { num: 4, x: 68,  tipY: 44, baseY: 110, r: 16 }, // Anular izq
    { num: 3, x: 104, tipY: 32, baseY: 108, r: 17 }, // Medio izq
    { num: 2, x: 140, tipY: 44, baseY: 112, r: 16 }, // Índice izq
    { num: 1, x: 180, tipY: 84, baseY: 136, r: 18 }, // Pulgar izq (hacia el centro)
  ];

  const rightFingers: Array<{ num: FingerNumber; x: number; tipY: number; baseY: number; r: number }> = [
    { num: 1, x: 40,  tipY: 84, baseY: 136, r: 18 }, // Pulgar der (hacia el centro)
    { num: 2, x: 80,  tipY: 44, baseY: 112, r: 16 }, // Índice der
    { num: 3, x: 116, tipY: 32, baseY: 108, r: 17 }, // Medio der
    { num: 4, x: 152, tipY: 44, baseY: 110, r: 16 }, // Anular der
    { num: 5, x: 186, tipY: 66, baseY: 118, r: 15 }, // Meñique der
  ];

  const fingers = hand === 'left' ? leftFingers : rightFingers;
  const isHandActive = activeFinger !== null;

  return (
    <div className={`finger-hand-card ${isHandActive ? 'hand-active' : ''} ${isDimmed ? 'hand-dimmed' : ''}`}>
      <div className="hand-card-header">
        <span className="hand-title-badge">
          {hand === 'left' ? '🤚 MANO IZQUIERDA' : '✋ MANO DERECHA'}
        </span>
        {isHandActive && (
          <span className="hand-turn-pill" style={{ backgroundColor: targetColor }}>
            ¡Usa el Dedo {activeFinger}!
          </span>
        )}
      </div>

      <svg className="hand-svg" viewBox="0 0 220 205">
        {/* Palma de la mano suave y redondeada */}
        <path
          d={
            hand === 'left'
              ? 'M 24 115 Q 24 95 104 95 Q 170 95 186 132 Q 192 178 145 194 L 60 194 Q 24 185 24 115 Z'
              : 'M 196 115 Q 196 95 116 95 Q 50 95 34 132 Q 28 178 75 194 L 160 194 Q 196 185 196 115 Z'
          }
          fill={isHandActive ? '#FDE68A' : '#CBD5E1'}
          stroke={isHandActive ? '#F59E0B' : '#64748B'}
          strokeWidth="3"
        />

        {/* Arco de Túnel Mágico cuando hay pase del Dedo 1 por debajo del Dedo 3 */}
        {isHandActive && isThumbUnder && (
          <g className="thumb-tunnel-arc">
            <path
              d={
                hand === 'right'
                  ? 'M 40 84 Q 90 155 135 75'
                  : 'M 180 84 Q 130 155 85 75'
              }
              fill="none"
              stroke="#A855F7"
              strokeWidth="4"
              strokeDasharray="6 4"
            />
            <rect
              x="46"
              y="148"
              width="128"
              height="24"
              rx="12"
              fill="#7C3AED"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            <text
              x="110"
              y="164"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="11"
              fontWeight="900"
            >
              🌉 ¡TÚNEL AL DEDO 1!
            </text>
          </g>
        )}

        {/* Cada uno de los 5 dedos */}
        {fingers.map(f => {
          const isTargetFinger = activeFinger === f.num;
          const fingerColor = isTargetFinger ? targetColor : isHandActive ? '#FDE68A' : '#CBD5E1';
          const strokeColor = isTargetFinger ? '#FFFFFF' : isHandActive ? '#F59E0B' : '#64748B';

          return (
            <g key={f.num} className={`svg-finger-group ${isTargetFinger ? 'finger-pulsing' : ''}`}>
              {/* Cuerpo del dedo */}
              <line
                x1={f.x}
                y1={f.baseY}
                x2={f.x}
                y2={f.tipY}
                stroke={fingerColor}
                strokeWidth={f.r * 1.75}
                strokeLinecap="round"
              />

              {/* Halo pulsante si es el dedo que toca ahora */}
              {isTargetFinger && (
                <circle
                  cx={f.x}
                  cy={f.tipY}
                  r={f.r + 9}
                  fill={targetColor}
                  opacity="0.35"
                />
              )}

              {/* Yema circular con el número del dedo */}
              <circle
                cx={f.x}
                cy={f.tipY}
                r={isTargetFinger ? f.r + 3 : f.r}
                fill={isTargetFinger ? targetColor : '#1E293B'}
                stroke={strokeColor}
                strokeWidth={isTargetFinger ? 3.5 : 2}
              />

              {/* Número grande 1, 2, 3, 4, 5 */}
              <text
                x={f.x}
                y={f.tipY + 6}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize={isTargetFinger ? '20' : '16'}
                fontWeight="900"
              >
                {f.num}
              </text>

              {/* Si es el dedo activo, mostrar el emoji del animalito justo encima de la yema */}
              {isTargetFinger && targetAnimal && (
                <text
                  x={f.x}
                  y={f.tipY - f.r - 8}
                  textAnchor="middle"
                  fontSize="20"
                >
                  {targetAnimal.emoji}
                </text>
              )}
            </g>
          );
        })}

        {/* Etiqueta en la palma */}
        {!isThumbUnder && (
          <text
            x="110"
            y="165"
            textAnchor="middle"
            fill={isHandActive ? '#92400E' : '#475569'}
            fontSize="13"
            fontWeight="900"
          >
            {hand === 'left' ? '5 • 4 • 3 • 2 • 1' : '1 • 2 • 3 • 4 • 5'}
          </text>
        )}
      </svg>
    </div>
  );
};

interface FingerGymGameProps {
  activeNotes: Set<number>;
  onExit: () => void;
  onTargetChange?: (targetMidis: Set<number>, badges: Map<number, FingerBadgeInfo>) => void;
}

export const FingerGymGame: React.FC<FingerGymGameProps> = ({
  activeNotes,
  onExit,
  onTargetChange,
}) => {
  const [levelId, setLevelId] = useState<number>(1);
  const [handMode, setHandMode] = useState<GymHandMode>('both');
  const [leftDirection, setLeftDirection] = useState<LeftHandDirection>('mirror');
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [completedCount, setCompletedCount] = useState<number>(0);
  const [status, setStatus] = useState<'playing' | 'wrong' | 'levelComplete'>('playing');

  const prevActiveNotesRef = useRef<Set<number>>(new Set());
  const timerRef = useRef<number | null>(null);

  const currentLevel = useMemo(
    () => LEVELS.find(l => l.id === levelId) || LEVELS[0],
    [levelId]
  );

  const steps = useMemo(
    () => currentLevel.buildSteps(handMode, leftDirection),
    [currentLevel, handMode, leftDirection]
  );

  const currentStep: FingerStep | null = status === 'levelComplete' ? null : (steps[stepIndex] || null);
  const currentAnimal = currentStep ? getAnimalForMidi(currentStep.midi) : null;
  const currentNoteDetails = currentStep ? getNoteDetails(currentStep.midi) : null;
  const currentFingerFriend = currentStep ? FINGER_FRIENDS[currentStep.finger] : null;
  const accentColor = currentAnimal?.color || '#38BDF8';

  // Sincronizar la tecla objetivo y la medalla de dedo con el VirtualPiano inferior
  useEffect(() => {
    if (!onTargetChange) return;
    if (!currentStep) {
      onTargetChange(new Set(), new Map());
      return;
    }
    const targetSet = new Set<number>([currentStep.midi]);
    const badgeMap = new Map<number, FingerBadgeInfo>();
    badgeMap.set(currentStep.midi, {
      finger: currentStep.finger,
      hand: currentStep.hand,
      isThumbUnder: currentStep.isThumbUnder,
    });
    onTargetChange(targetSet, badgeMap);

    return () => {
      onTargetChange(new Set(), new Map());
    };
  }, [currentStep, onTargetChange]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Detectar pulsación de tecla en el Casio Privia o teclado virtual
  useEffect(() => {
    const prevNotes = prevActiveNotesRef.current;
    const newlyPressed: number[] = [];
    activeNotes.forEach(midi => {
      if (!prevNotes.has(midi)) {
        newlyPressed.push(midi);
      }
    });
    prevActiveNotesRef.current = new Set(activeNotes);

    if (newlyPressed.length === 0 || !currentStep || status === 'levelComplete') return;

    const pressedMidi = newlyPressed[0];
    const pressedClass = ((pressedMidi % 12) + 12) % 12;
    const expectedClass = ((currentStep.midi % 12) + 12) % 12;

    // Aceptamos tanto el MIDI exacto como la misma nota (por si toca en otra octava sin querer, aunque se ilumina la octava exacta)
    const isHit = pressedMidi === currentStep.midi || pressedClass === expectedClass;

    if (isHit) {
      setStatus('playing');
      const nextIdx = stepIndex + 1;

      if (nextIdx < steps.length) {
        synth.playStepHitSound();
        setStepIndex(nextIdx);
      } else {
        // ¡Completó todos los pasos del nivel!
        setStatus('levelComplete');
        setCompletedCount(c => c + 1);
        confetti({
          particleCount: 55,
          spread: 80,
          origin: { y: 0.55 },
        });
        setTimeout(() => {
          synth.playSuccessChime();
        }, 320);
      }
    } else {
      // Se equivocó de tecla
      setStatus('wrong');
      setTimeout(() => {
        synth.playErrorSound();
      }, 220);

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setStatus(s => (s === 'wrong' ? 'playing' : s));
      }, 1500);
    }
  }, [activeNotes, currentStep, stepIndex, steps.length, status]);

  const handleSelectLevel = (id: number) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setLevelId(id);
    setStepIndex(0);
    setStatus('playing');
  };

  const handleSelectHandMode = (mode: GymHandMode) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setHandMode(mode);
    setStepIndex(0);
    setStatus('playing');
  };

  const handleRestartLevel = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setStepIndex(0);
    setStatus('playing');
  };

  const handleNextLevel = () => {
    const nextId = levelId < LEVELS.length ? levelId + 1 : 1;
    handleSelectLevel(nextId);
  };

  const handlePlayDemoNote = () => {
    if (!currentStep) return;
    synth.noteOn(currentStep.midi, 0.85);
    setTimeout(() => synth.noteOff(currentStep.midi), 550);
  };

  return (
    <div className="mini-game-container finger-gym-game">
      {/* Barra superior: Salir, Filtro de Mano y Trofeos */}
      <div className="mini-game-header">
        <button type="button" className="exit-game-btn" onClick={onExit}>
          ⬅ Volver al Escenario
        </button>

        {/* Selector de Mano: Derecha, Izquierda o Ambas */}
        <div className="train-direction-controls">
          <button
            type="button"
            className={`direction-pill ${handMode === 'right' ? 'active' : ''}`}
            onClick={() => handleSelectHandMode('right')}
          >
            ✋ Mano Derecha
          </button>
          <button
            type="button"
            className={`direction-pill ${handMode === 'left' ? 'active' : ''}`}
            onClick={() => handleSelectHandMode('left')}
          >
            🤚 Mano Izquierda
          </button>
          <button
            type="button"
            className={`direction-pill ${handMode === 'both' ? 'active' : ''}`}
            onClick={() => handleSelectHandMode('both')}
          >
            🙌 Ambas Manos
          </button>

          {handMode !== 'right' && levelId >= 2 && levelId <= 5 && (
            <button
              type="button"
              className="direction-pill mirror-toggle-pill"
              onClick={() => {
                setLeftDirection(d => (d === 'mirror' ? 'ascending' : 'mirror'));
                handleRestartLevel();
              }}
              title="En modo Espejo el Dedo 1 de la mano izquierda empieza en Do y baja (simétrico a la mano derecha)"
            >
              {leftDirection === 'mirror' ? '🪞 Izq: Espejo (1=Do ⬇)' : '🚀 Izq: Subiendo (Do ⬆)'}
            </button>
          )}
        </div>

        <div className="game-badge-score">
          <Trophy size={18} className="text-yellow-400" />
          <span>¡{completedCount} Completados!</span>
        </div>
      </div>

      {/* Selector de los 6 Niveles Progresivos */}
      <div className="finger-levels-bar">
        {LEVELS.map(lvl => (
          <button
            key={lvl.id}
            type="button"
            className={`finger-level-tab ${lvl.id === levelId ? 'active' : ''}`}
            onClick={() => handleSelectLevel(lvl.id)}
          >
            <span className="lvl-num">{lvl.shortTitle}</span>
          </button>
        ))}
      </div>

      {/* Barra de progreso de pasos del ejercicio actual */}
      <div className="finger-steps-track">
        {steps.map((st, idx) => {
          const isDone = status === 'levelComplete' || idx < stepIndex;
          const isCurrent = status !== 'levelComplete' && idx === stepIndex;
          const stAnimal = getAnimalForMidi(st.midi);
          const dotColor = stAnimal?.color || '#38BDF8';

          return (
            <React.Fragment key={`${idx}-${st.hand}-${st.finger}-${st.midi}`}>
              {st.isThumbUnder && (
                <div className={`tunnel-bridge-connector ${isCurrent ? 'active' : ''}`} title="¡Pase del Dedo 1 por debajo!">
                  🌉 Túnel
                </div>
              )}
              <div
                className={`finger-step-chip ${isDone ? 'done' : ''} ${isCurrent ? 'current' : ''}`}
                style={{
                  borderColor: isDone || isCurrent ? dotColor : '#475569',
                  backgroundColor: isDone ? dotColor : isCurrent ? 'rgba(30, 41, 59, 0.95)' : 'rgba(15, 23, 42, 0.65)',
                }}
              >
                <span className="step-chip-hand">{st.hand === 'left' ? '🤚' : '✋'}</span>
                <span className="step-chip-finger">Dedo {st.finger}</span>
                <span className="step-chip-note">{stAnimal ? `${stAnimal.emoji} ${stAnimal.solfege}` : ''}</span>
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {/* Área Central: Las Dos Manitas + Tarjeta de Instrucción del Dedo Actual */}
      {status !== 'levelComplete' && currentStep && currentFingerFriend ? (
        <div className="finger-gym-stage">
          {/* Mano Izquierda */}
          <HandIllustration
            hand="left"
            activeFinger={currentStep.hand === 'left' ? currentStep.finger : null}
            targetColor={accentColor}
            targetAnimal={currentAnimal}
            isThumbUnder={currentStep.hand === 'left' && !!currentStep.isThumbUnder}
            isDimmed={handMode === 'right'}
          />

          {/* Panel Central de Instrucción Didáctica */}
          <div
            className={`finger-mission-card ${status === 'wrong' ? 'wrong-shake' : ''} ${currentStep.isThumbUnder ? 'tunnel-highlight' : ''}`}
            style={{ borderColor: accentColor }}
          >
            {currentStep.isThumbUnder && (
              <div className="tunnel-alert-ribbon">
                🌉 ¡PASE POR EL TÚNEL! Pasa el Dedo 1 por debajo del Dedo 3
              </div>
            )}

            <div className="mission-hand-label">
              {currentStep.hand === 'left' ? '🤚 USA TU MANO IZQUIERDA' : '✋ USA TU MANO DERECHA'}
            </div>

            <div className="mission-big-finger-row">
              <div className="big-finger-circle" style={{ backgroundColor: accentColor }}>
                <span className="big-finger-number">{currentStep.finger}</span>
              </div>
              <div className="mission-finger-texts">
                <h3 className="mission-finger-title">{currentFingerFriend.name}</h3>
                <p className="mission-finger-role">{currentFingerFriend.role}</p>
              </div>
            </div>

            {currentAnimal && currentNoteDetails && (
              <div className="mission-target-key-box" style={{ backgroundColor: currentAnimal.bgLight, borderColor: accentColor }}>
                <span className="mission-animal-emoji">{currentAnimal.emoji}</span>
                <div className="mission-key-details">
                  <span className="mission-key-action">Aprieta la tecla de:</span>
                  <strong className="mission-key-name" style={{ color: accentColor }}>
                    {currentAnimal.name} ({currentAnimal.solfege} • {currentNoteDetails.name})
                  </strong>
                </div>
                <button
                  type="button"
                  className="mission-listen-btn"
                  style={{ backgroundColor: accentColor }}
                  onClick={handlePlayDemoNote}
                  title="Escuchar cómo suena esta tecla"
                >
                  <Volume2 size={18} />
                </button>
              </div>
            )}

            {status === 'wrong' ? (
              <div className="finger-wrong-banner">
                ❌ ¡Ups! Esa no es. Busca a {currentAnimal?.emoji} <strong>{currentAnimal?.solfege}</strong> con el <strong>Dedo {currentStep.finger}</strong>
              </div>
            ) : (
              <div className="finger-pedagogy-tip">
                💡 {currentLevel.pedagogyTip}
              </div>
            )}
          </div>

          {/* Mano Derecha */}
          <HandIllustration
            hand="right"
            activeFinger={currentStep.hand === 'right' ? currentStep.finger : null}
            targetColor={accentColor}
            targetAnimal={currentAnimal}
            isThumbUnder={currentStep.hand === 'right' && !!currentStep.isThumbUnder}
            isDimmed={handMode === 'left'}
          />
        </div>
      ) : (
        /* Pantalla de Victoria del Nivel */
        <div className="finger-level-complete-card">
          <div className="complete-header">
            <Sparkles size={36} className="text-yellow-400" />
            <h2>¡¡DEDITOS CAMPEONES!! 🎉🖐️</h2>
            <Sparkles size={36} className="text-yellow-400" />
          </div>
          <p className="complete-sub">
            ¡Has completado <strong>{currentLevel.title}</strong>! Tus dedos son cada vez más ágiles.
          </p>
          <div className="complete-actions">
            <button type="button" className="action-btn kid-btn replay-btn" onClick={handleRestartLevel}>
              <RotateCcw size={20} />
              <span>Repetir este Nivel</span>
            </button>
            <button type="button" className="action-btn kid-btn next-btn" onClick={handleNextLevel}>
              <Sparkles size={20} />
              <span>{levelId < LEVELS.length ? `Ir al Nivel ${levelId + 1} ➔` : 'Volver al Nivel 1'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
