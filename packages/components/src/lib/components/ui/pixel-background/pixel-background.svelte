<script lang="ts">
  import { onMount } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { cn } from '../../../utils.js';

  let {
    class: className,
    density = 1,
    contrast = 1,
    colorScale = [1, 1, 1],
    shadeOffset = 0,
    accentRatio = 0,
    shape = 'valley',
    ditherTransition = false,
    varySquareSize = false,
    upwardSpread = 0,
    transitionHeight = 128,
    pixelDensity = 1,
    colorVariance = 1,
    darkPixelRatio = 0.2,
    gridSpacing = 9,
    minSquareSize = 2,
    maxSquareSize = 6,
    animationSpeed = 1,
    vShapeIntensity = 1,
    valleyOffset = 0.22,
    valleyRoughness = 1,
    fadeStart = 0.1,
    fadeEnd = 1,
    maxOpacity = 1,
    ...restProps
  }: HTMLAttributes<HTMLCanvasElement> & {
    density?: number;
    contrast?: number;
    /** Red, green, and blue multipliers for the generated shades. */
    colorScale?: [number, number, number];
    shadeOffset?: number;
    /** Fraction of pixels using the element's CSS text color. */
    accentRatio?: number;
    shape?: 'valley' | 'eye' | 'focus' | 'trace' | 'wave' | 'closing';
    /** Dissolve the element's text color into the background below it. */
    ditherTransition?: boolean;
    /** Vary fragment sizes in dither mode while preserving the solid upper surface. */
    varySquareSize?: boolean;
    /** Height in pixels, or 'full' for the whole surface above the dissolve. */
    upwardSpread?: number | 'full';
    /** Height in pixels of the dissolve below the solid surface. */
    transitionHeight?: number;
    pixelDensity?: number;
    colorVariance?: number;
    /** Fraction of textured cells that use the darker neutral shade. */
    darkPixelRatio?: number;
    gridSpacing?: number;
    minSquareSize?: number;
    maxSquareSize?: number;
    animationSpeed?: number;
    vShapeIntensity?: number;
    /** Vertical position of the valley's edges, as a fraction of the canvas height. */
    valleyOffset?: number;
    valleyRoughness?: number;
    /** Vertical positions where the opacity fade starts and reaches full strength. */
    fadeStart?: number;
    fadeEnd?: number;
    maxOpacity?: number;
  } = $props();

  let canvas: HTMLCanvasElement;
  let ready = $state(false);
  let redraw = $state<(() => void) | undefined>();

  $effect(() => {
    // Track visual settings so static reduced-motion frames respond to prop updates.
    void [
      density,
      contrast,
      colorScale,
      shadeOffset,
      accentRatio,
      shape,
      ditherTransition,
      varySquareSize,
      upwardSpread,
      transitionHeight,
      pixelDensity,
      colorVariance,
      darkPixelRatio,
      gridSpacing,
      minSquareSize,
      maxSquareSize,
      animationSpeed,
      vShapeIntensity,
      valleyOffset,
      valleyRoughness,
      fadeStart,
      fadeEnd,
      maxOpacity
    ];
    redraw?.();
  });

  const hash = (x: number, y: number, z = 0) => {
    let value = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1442695041);
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  };

  // Three-dimensional gradient noise changes smoothly in space and time without looping.
  const noise = (x: number, y: number, z: number) => {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z);
    const fx = x - ix,
      fy = y - iy,
      fz = z - iz;
    const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    const dot = (dx: number, dy: number, dz: number) => {
      const h = Math.floor(hash(ix + dx, iy + dy, iz + dz) * 12);
      const a = h < 8 ? fx - dx : fy - dy;
      const b = h < 4 ? fy - dy : h === 12 || h === 14 ? fx - dx : fz - dz;
      return (h & 1 ? -a : a) + (h & 2 ? -b : b);
    };
    const u = fade(fx),
      v = fade(fy),
      w = fade(fz);
    return mix(
      mix(mix(dot(0, 0, 0), dot(1, 0, 0), u), mix(dot(0, 1, 0), dot(1, 1, 0), u), v),
      mix(mix(dot(0, 0, 1), dot(1, 0, 1), u), mix(dot(0, 1, 1), dot(1, 1, 1), u), v),
      w
    );
  };

  onMount(() => {
    const context = canvas.getContext('2d');
    if (!context) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0,
      height = 0,
      visible = false,
      frame = 0,
      revealFrame = 0,
      revealScheduled = false,
      lastFrame = 0,
      elapsed = 0,
      previousTime = 0;
    const colorProbe = document
      .createElement('canvas')
      .getContext('2d', { willReadFrequently: true });
    let ditherColorKey = '';
    let ditherPalette: string[] = [];

    const draw = () => {
      const spacing = Math.max(2, gridSpacing);
      const columns = Math.ceil(width / spacing),
        rows = Math.ceil(height / spacing);
      const time = elapsed * 0.001 * animationSpeed;
      const accentStyles = accentRatio > 0 ? getComputedStyle(canvas) : null;
      const accentColor = accentStyles
        ? accentStyles.getPropertyValue('--pixel-accent-color').trim() || accentStyles.color
        : '';
      if (ditherTransition) {
        context.clearRect(0, 0, width, height);
        context.globalAlpha = 1;
        const styles = getComputedStyle(canvas);
        const baseColor = styles.color;
        const pageColor = styles.getPropertyValue('--background').trim();
        const colorKey = `${baseColor}|${pageColor}|${colorVariance}|${colorScale.join(',')}`;
        if (colorKey !== ditherColorKey) {
          ditherColorKey = colorKey;
          ditherPalette = [baseColor];
          if (colorProbe && pageColor) {
            colorProbe.fillStyle = baseColor;
            colorProbe.fillRect(0, 0, 1, 1);
            const base = colorProbe.getImageData(0, 0, 1, 1).data;
            colorProbe.fillStyle = pageColor;
            colorProbe.fillRect(0, 0, 1, 1);
            const page = colorProbe.getImageData(0, 0, 1, 1).data;
            const variance = Math.max(0, colorVariance);
            ditherPalette.push(
              `rgb(${[0, 1, 2].map((channel) => Math.max(0, Math.min(255, Math.round((base[channel] - 10 * variance) * (0.75 + 0.25 * colorScale[channel]))))).join(', ')})`
            );
            for (const mix of [0.15, 0.3, 0.45]) {
              ditherPalette.push(
                `rgb(${[0, 1, 2].map((channel) => Math.max(0, Math.min(255, Math.round(base[channel] + (page[channel] - base[channel]) * mix * variance)))).join(', ')})`
              );
            }
            ditherPalette.push(pageColor);
          }
        }
        const transitionStart = Math.max(0, height - Math.max(1, transitionHeight));
        const surfaceStart =
          upwardSpread === 'full' ? 0 : Math.max(0, transitionStart - Math.max(0, upwardSpread));
        for (let row = 0; row < rows; row++) {
          const y = row * spacing;
          const progress = Math.max(
            0,
            Math.min(1, (y - transitionStart) / Math.max(1, height - transitionStart - spacing))
          );
          const surfaceProgress =
            transitionStart > surfaceStart
              ? Math.max(0, Math.min(1, (y - surfaceStart) / (transitionStart - surfaceStart)))
              : 1;
          const coverage = 1 - progress * progress * (3 - 2 * progress);
          for (let column = 0; column < columns; column++) {
            const seed = hash(column, row);
            const variation = noise(column * 0.16, row * 0.16, time * 0.7 + seed * 7);
            if (
              y < transitionStart ||
              (row < rows - 1 && seed + variation * 1.2 * coverage * (1 - coverage) < coverage)
            ) {
              const cluster = noise(column * 0.06, row * 0.06, time * 0.18);
              const textureChance =
                row === 0
                  ? 0
                  : Math.max(
                      0,
                      Math.min(
                        1,
                        pixelDensity * 0.14 * Math.pow(surfaceProgress, 1.6) * (1 + cluster)
                      )
                    );
              const textureSeed = hash(column, row, 11);
              const textured =
                row !== 0 && textureSeed + variation * 0.12 * surfaceProgress < textureChance;
              const shadeSeed = hash(column, row, 23);
              const darkRatio = Math.max(0, Math.min(1, darkPixelRatio));
              const paletteIndex =
                textured && ditherPalette.length > 1
                  ? shadeSeed < darkRatio || ditherPalette.length === 2
                    ? 1
                    : 2 +
                      Math.min(
                        ditherPalette.length - 3,
                        Math.floor(
                          ((shadeSeed - darkRatio) / Math.max(0.001, 1 - darkRatio)) *
                            (ditherPalette.length - 2)
                        )
                      )
                  : 0;
              const cellColor =
                textured && hash(column, row, 57) < accentRatio
                  ? accentColor
                  : ditherPalette[paletteIndex];
              context.fillStyle = cellColor;
              if (varySquareSize) {
                const minSize = Math.max(1, Math.min(minSquareSize, spacing));
                const maxSize = Math.max(minSize, Math.min(maxSquareSize, spacing));
                const fragmentSize = minSize + (maxSize - minSize) * hash(column, row, 31);
                const breakup = Math.min(1, progress * (1.5 + hash(column, row, 41)));
                const size =
                  spacing + (fragmentSize - spacing) * breakup * breakup * (3 - 2 * breakup);
                context.fillStyle = baseColor;
                context.fillRect(
                  column * spacing + (spacing - size) / 2,
                  y + (spacing - size) / 2,
                  size,
                  size
                );
                if (textured) {
                  const accentSize = Math.min(size, fragmentSize);
                  context.fillStyle = cellColor;
                  context.fillRect(
                    column * spacing + (spacing - accentSize) / 2,
                    y + (spacing - accentSize) / 2,
                    accentSize,
                    accentSize
                  );
                }
              } else {
                context.fillRect(column * spacing, y, spacing, spacing);
              }
            }
          }
        }
        return;
      }
      const boundaries = Array.from({ length: columns }, (_, column) => {
        const edge = Math.abs((((column + 0.5) * spacing) / width) * 2 - 1);
        return (
          valleyOffset +
          0.32 * Math.max(0, vShapeIntensity) * (1 - edge) +
          valleyRoughness *
            (noise(column * 0.035, 2.3, time * 0.22) * 0.1 +
              noise(column * 0.12, 7.1, time * 0.4) * 0.045)
        );
      });
      context.clearRect(0, 0, width, height);
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const x = (column + 0.5) * spacing,
            y = (row + 0.5) * spacing;
          const edge = Math.abs((x / width) * 2 - 1),
            bottom = y / height;
          const cluster = noise(column * 0.055, row * 0.055, 3.4);
          const depth = bottom - boundaries[column];
          const inside = Math.max(0, Math.min(1, (depth + 0.035) / 0.13));
          const topFade =
            shape !== 'valley'
              ? 1
              : Math.max(
                  0,
                  Math.min(1, (bottom - fadeStart) / Math.max(0.001, fadeEnd - fadeStart))
                );
          let field = Math.max(
            0,
            Math.min(
              1,
              topFade * (0.025 + inside * (0.4 + bottom * 0.2 + edge * 0.16 + cluster * 0.3))
            )
          );
          if (shape === 'wave') {
            const nx = x / width;
            const ny = y / height;
            const phase = nx * Math.PI * 2 - time * 0.65;
            const crest = 0.7 + Math.sin(phase) * 0.12 + Math.sin(phase * 1.7 + 1.2) * 0.035;
            const undertow = 0.9 + Math.sin(phase + 1.1) * 0.08;
            field = Math.min(
              0.95,
              Math.exp(-Math.pow((ny - crest) / 0.085, 2)) * 0.8 +
                Math.exp(-Math.pow((ny - undertow) / 0.11, 2)) * 0.4
            );
          }
          if (shape === 'eye') {
            const nx = (x - width / 2) / (width * 0.42);
            const ny = (y - height / 2) / (height * 0.5);
            const lid = Math.max(0, 0.68 * (1 - nx * nx));
            const outline =
              Math.exp(-Math.pow((Math.abs(ny) - lid) / 0.14, 2)) *
              Math.exp(-Math.pow(nx / 0.95, 8));
            const radius = Math.hypot(
              (x - width / 2) / (height * 0.3),
              (y - height / 2) / (height * 0.3)
            );
            const iris = Math.exp(-Math.pow((radius - 0.85) / 0.2, 2));
            const pupil = Math.exp(-Math.pow(radius / 0.35, 4));
            const scatter = Math.exp(-nx * nx * 1.5 - ny * ny * 2) * 0.07;
            field = Math.max(
              0,
              Math.min(0.95, outline * 0.7 + iris * 0.6 + pupil * 0.8 + scatter + cluster * 0.09)
            );
          }
          if (shape === 'focus') {
            const nx = (x - width / 2) / (width * 0.45);
            const ny = (y - height / 2) / (height * 0.4);
            const radius = Math.hypot(nx, ny);
            const core = Math.exp(
              -Math.pow(Math.hypot(x - width / 2, y - height / 2) / (height * 0.16), 4)
            );
            const fieldFalloff = Math.exp(-radius * radius * 1.8);
            field = Math.max(
              0,
              Math.min(0.98, core * 0.85 + fieldFalloff * 0.34 + cluster * fieldFalloff * 0.3)
            );
          }
          if (shape === 'trace') {
            const nx = x / width;
            const ny = y / height;
            const pathY = nx < 0.3 ? 0.65 : nx < 0.58 ? 0.4 : nx < 0.78 ? 0.6 : 0.3;
            const horizontal = Math.exp(-Math.pow((ny - pathY) / 0.035, 2));
            const vertical = Math.max(
              ...[
                { x: 0.3, low: 0.4, high: 0.65 },
                { x: 0.58, low: 0.4, high: 0.6 },
                { x: 0.78, low: 0.3, high: 0.6 }
              ].map((step) =>
                ny >= step.low && ny <= step.high
                  ? Math.exp(-Math.pow((nx - step.x) / 0.012, 2))
                  : 0
              )
            );
            const envelope = Math.exp(-Math.pow((nx - 0.5) / 0.48, 8));
            const endpoint = Math.exp(
              -Math.pow(Math.hypot(x - width * 0.9, y - height * 0.3) / 14, 4)
            );
            field = Math.max(
              0,
              Math.min(
                0.98,
                envelope * (0.75 * Math.max(horizontal, vertical) + 0.09 + cluster * 0.16) +
                  endpoint
              )
            );
          }
          if (shape === 'closing') {
            const nx = x / width;
            const ny = y / height;
            const edgeDistance = Math.abs(nx * 2 - 1);
            const edgePresence = Math.max(0, Math.min(1, (edgeDistance - 0.18) / 0.72));
            const arrival = Math.max(0, Math.min(1, ny / 0.32));
            const departure = Math.max(0, Math.min(1, (1 - ny) / 0.28));
            const noiseField = Math.max(0, cluster + noise(column * 0.12, row * 0.1, time * 0.16));
            const cornerField =
              Math.exp(-Math.pow((nx - 0.08) / 0.22, 2) - Math.pow((ny - 0.46) / 0.3, 2)) *
                0.22 +
              Math.exp(-Math.pow((nx - 0.94) / 0.18, 2) - Math.pow((ny - 0.66) / 0.25, 2)) *
                0.28;
            field = Math.max(
              0,
              Math.min(
                0.95,
                arrival * departure *
                  (0.025 + edgePresence * (0.18 + noiseField * 0.75) + cornerField)
              )
            );
          }
          const seed = hash(column, row);
          const evolution = noise(column * 0.17, row * 0.17, time * 0.2 + seed * 7);
          const threshold = Math.max(0, Math.min(1, field * density));
          const visibility = Math.max(
            0,
            Math.min(1, ((threshold - seed + evolution * 0.38 + 0.1) / 0.2) * topFade)
          );
          if (visibility <= 0) continue;
          const variation = hash(column, row, 11);
          const flickerTime = time * (1.1 + variation * 1.5) + seed * 20;
          const flickerStep = Math.floor(flickerTime);
          const transition = Math.min(1, (flickerTime - flickerStep) * 5);
          const flicker =
            hash(column, row, flickerStep + 37) * (1 - transition) +
            hash(column, row, flickerStep + 38) * transition;
          const shade = Math.round(
            Math.max(
              144,
              Math.min(
                221,
                195 + (1 - bottom) * 24 + (variation - 0.5 + evolution * 0.4) * 77 * contrast
              )
            )
          );
          const minSize = Math.max(0, Math.min(minSquareSize, spacing));
          const maxSize = Math.max(minSize, Math.min(maxSquareSize, spacing));
          const size =
            minSize +
            (maxSize - minSize) * Math.max(0, Math.min(1, variation * 0.7 + visibility * 0.3));
          context.globalAlpha =
            visibility * (0.14 + flicker * 0.72) * Math.max(0, Math.min(1, maxOpacity));
          context.fillStyle =
            hash(column, row, 57) < accentRatio
              ? accentColor
              : `rgb(${Math.max(0, shade + shadeOffset) * colorScale[0]}, ${Math.max(0, shade + shadeOffset) * colorScale[1]}, ${Math.max(0, shade + shadeOffset) * colorScale[2]})`;
          context.fillRect(x - size / 2, y - size / 2, size, size);
        }
      }
      context.globalAlpha = 1;
    };

    const tick = (time: number) => {
      if (!previousTime) previousTime = time;
      elapsed += Math.min(time - previousTime, 100);
      previousTime = time;
      if (time - lastFrame >= 33) {
        draw();
        lastFrame = time;
      }
      frame = requestAnimationFrame(tick);
    };
    const updateAnimation = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      previousTime = 0;
      if (visible && !document.hidden && !motion.matches) frame = requestAnimationFrame(tick);
      else if (visible && !document.hidden) draw();
    };
    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      width = bounds.width;
      height = bounds.height;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (width && height) {
        draw();
        if (!revealScheduled) {
          revealScheduled = true;
          if (motion.matches || ditherTransition) ready = true;
          else {
            revealFrame = requestAnimationFrame(() => {
              revealFrame = requestAnimationFrame(() => {
                ready = true;
              });
            });
          }
        }
      }
    };
    const resizeObserver = new ResizeObserver(resize);
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updateAnimation();
    });
    resizeObserver.observe(canvas);
    intersectionObserver.observe(canvas);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', updateAnimation);
    motion.addEventListener('change', updateAnimation);
    resize();
    redraw = () => {
      if (visible && !document.hidden && width && height) draw();
    };

    return () => {
      redraw = undefined;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(revealFrame);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', updateAnimation);
      motion.removeEventListener('change', updateAnimation);
    };
  });
</script>

<canvas
  bind:this={canvas}
  {...restProps}
  data-slot="pixel-background"
  aria-hidden="true"
  class={cn(
    'pointer-events-none absolute inset-0 h-full w-full',
    !ditherTransition && 'motion-safe:transition-opacity motion-safe:duration-1000',
    ready ? 'opacity-100' : 'opacity-0',
    className
  )}
></canvas>
