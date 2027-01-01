'use client';

import * as anime from 'animejs';
import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/lib/cipher';

export function AnimatedTitle() {
  const containerRef = useRef<HTMLSpanElement>(null);
  const cursorRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const cursor = cursorRef.current;
    if (!containerRef.current || !cursor || prefersReducedMotion()) return;
    const wordWidth = containerRef.current.offsetWidth;

    // Use animejs v4 splitText functionality
    const split = anime.splitText(containerRef.current, {
      chars: {
        class:
          'inline-block min-w-[0.65em] text-center whitespace-pre will-change-[transform,opacity,filter]',
      },
    });

    const chars = split.chars;

    // Store original text for animations that need it (like Cypher)
    chars.forEach((el) => {
      el.setAttribute('data-orig', el.textContent || '');
    });

    // Randomly pick one of the 7 animations
    const animationIndex = Math.floor(Math.random() * 7);

    switch (animationIndex) {
      case 0: // Ghostly Reveal
        anime.animate(chars, {
          opacity: [0, 1],
          filter: ['blur(15px)', 'blur(0px)'],
          translateY: [20, 0],
          duration: 1500,
          delay: anime.stagger(100),
          ease: 'outExpo',
        });
        break;

      case 1: {
        // Cypher Stream
        const charsList = 'ABCDEFGHJKLMNOPQRSTUVWXYZ0123456789@#$%&*';
        chars.forEach((el, i) => {
          const finalChar = el.getAttribute('data-orig');
          const state = { val: 0 };
          el.style.opacity = '0';

          anime.animate(state, {
            val: 10,
            duration: 500 + i * 120,
            ease: 'linear',
            onUpdate: () => {
              if (state.val < 9) {
                el.textContent =
                  charsList[Math.floor(Math.random() * charsList.length)];
                el.style.opacity = '0.5';
              } else {
                el.textContent = finalChar || '';
                el.style.opacity = '1';
              }
            },
          });
        });
        break;
      }

      case 2: // Ethereal Drift
        anime.animate(chars, {
          translateY: [40, 0],
          opacity: [0, 1],
          duration: 1200,
          delay: anime.stagger(100),
          ease: 'outElastic(1, .6)',
          onComplete: () => {
            anime.animate(chars, {
              keyframes: [
                { translateY: -8, duration: 2000 },
                { translateY: 0, duration: 2000 },
              ],
              ease: 'inOutSine',
              delay: anime.stagger(200),
              loop: true,
            });
          },
        });
        break;

      case 3: {
        // Kinetic Shift
        anime.animate(chars, {
          translateX: 100,
          opacity: 0,
          rotateY: 0,
          duration: 0,
        });

        const tl = anime.createTimeline();
        tl.add(chars, {
          translateX: [100, 0],
          opacity: [0, 1],
          ease: 'outExpo',
          duration: 800,
          delay: anime.stagger(50),
        })
          .add(
            chars,
            {
              rotateY: [0, 360],
              duration: 1000,
              ease: 'outElastic(1, .8)',
              delay: anime.stagger(40),
            },
            '-=400',
          )
          .play();
        break;
      }

      case 4: {
        // Type: the cursor types the name
        const state = { typed: 0 };
        const show = () => {
          chars.forEach((el, i) => {
            el.style.display = i < state.typed ? 'inline-block' : 'none';
          });
        };
        show();
        // Solid while typing, then it blinks again.
        cursor.style.animation = 'none';
        anime.animate(state, {
          typed: chars.length,
          duration: 800,
          delay: 200,
          ease: 'linear',
          modifier: Math.floor,
          onUpdate: show,
          onComplete: () => {
            show();
            cursor.removeAttribute('style');
          },
        });
        break;
      }

      case 5: // Hush: a glow passes through the letters
        anime.animate(chars, {
          color: ['#33333a', '#ffffff', '#ededf0'],
          textShadow: [
            '0 0 0px rgba(255,255,255,0)',
            '0 0 8px rgba(255,255,255,0.55)',
            '0 0 0px rgba(255,255,255,0)',
          ],
          duration: 900,
          delay: anime.stagger(110),
          ease: 'linear',
        });
        break;

      case 6: {
        // Uncover: a block slides off the name and becomes the cursor
        const { offsetWidth } = cursor;
        const gap = Number.parseFloat(getComputedStyle(cursor).marginLeft);
        cursor.style.animation = 'none';
        anime.animate(cursor, {
          left: [-(wordWidth + gap), 0],
          width: [wordWidth, offsetWidth],
          duration: 800,
          delay: 200,
          ease: 'inOutQuart',
          onComplete: () => cursor.removeAttribute('style'),
        });
        break;
      }
    }

    return () => {
      anime.remove([...chars, cursor]);
      cursor.removeAttribute('style');
      // Strict mode runs this effect twice in development.
      split.revert();
    };
  }, []);

  return (
    <>
      <span ref={containerRef} className="select-none">
        whisper
      </span>
      <span
        ref={cursorRef}
        aria-hidden="true"
        className="cursor relative ml-1 inline-block h-5 w-2.5 bg-foreground"
      />
    </>
  );
}
