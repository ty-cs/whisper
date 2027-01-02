'use client';

import { useEffect, useRef } from 'react';
import { fakeCipher, prefersReducedMotion } from '@/lib/cipher';

const CELL_WIDTH = 10;
const CELL_HEIGHT = 22;
const FONT_SIZE = 14;
const SHUFFLE_MS = 90;
// One in this many letters changes each time.
const SHUFFLE_SHARE = 80;
// Keeps large screens from using much CPU.
const MAX_SHUFFLED = 60;

/** Ciphertext behind every page. A brighter copy shows around the mouse. */
export function CipherWall() {
  const wallRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wall = wallRef.current;
    if (!wall) return;
    const layers = [...wall.querySelectorAll('canvas')].map((canvas) => ({
      canvas,
      context: canvas.getContext('2d'),
    }));
    let columns = 0;
    let rows = 0;

    const drawLetter = (cell: number, letter: string) => {
      const x = (cell % columns) * CELL_WIDTH;
      const y = Math.floor(cell / columns) * CELL_HEIGHT;
      for (const { context } of layers) {
        context?.clearRect(x, y, CELL_WIDTH, CELL_HEIGHT);
        context?.fillText(letter, x, y + CELL_HEIGHT / 2);
      }
    };

    const fill = () => {
      const { clientWidth, clientHeight } = wall;
      columns = Math.ceil(clientWidth / CELL_WIDTH);
      rows = Math.ceil(clientHeight / CELL_HEIGHT);
      const scale = window.devicePixelRatio;
      for (const { canvas, context } of layers) {
        // Setting the size also clears the canvas and resets its context.
        canvas.width = clientWidth * scale;
        canvas.height = clientHeight * scale;
        if (!context) continue;
        const { color, fontFamily } = getComputedStyle(canvas);
        context.scale(scale, scale);
        context.font = `${FONT_SIZE}px ${fontFamily}`;
        context.fillStyle = color;
        context.textBaseline = 'middle';
      }
      [...fakeCipher(columns * rows)].forEach((letter, cell) => {
        drawLetter(cell, letter);
      });
    };

    const shuffle = () => {
      if (document.hidden) return;
      const count = columns * rows;
      const changes = Math.min(Math.ceil(count / SHUFFLE_SHARE), MAX_SHUFFLED);
      for (const letter of fakeCipher(changes)) {
        drawLetter(Math.floor(Math.random() * count), letter);
      }
    };

    const moveLight = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      wall.style.setProperty('--light-x', `${e.clientX}px`);
      wall.style.setProperty('--light-y', `${e.clientY}px`);
    };

    const observer = new ResizeObserver(fill);
    observer.observe(wall);
    // The first fill can come before the font has loaded.
    let isMounted = true;
    document.fonts.ready.then(() => {
      if (isMounted) fill();
    });
    const timer = prefersReducedMotion()
      ? undefined
      : setInterval(shuffle, SHUFFLE_MS);
    window.addEventListener('pointermove', moveLight);

    return () => {
      isMounted = false;
      observer.disconnect();
      clearInterval(timer);
      window.removeEventListener('pointermove', moveLight);
    };
  }, []);

  return (
    <div ref={wallRef} aria-hidden="true" className="wall">
      <canvas className="text-wall" />
      <canvas className="wall-light text-wall-lit" />
    </div>
  );
}
