/**
 * The full screen's ground: the sleeve as paint.
 *
 * The record's own colours, in the record's own proportions, folded through each other over the whole
 * window, with the sleeve hung in front. Every record gives another painting, and none of it is chosen
 * here: a sleeve in black and white paints in silver.
 *
 * The music stirs it. It flows slowly while the room plays, further the louder it is, and the low notes
 * lift the light on its folds. Paused, it comes to a stand where it is. What a speaker plays by itself
 * cannot be read, so there it only flows. Nothing on it can be counted or read off: it is no instrument.
 *
 * Drawn small and laid over the window: there is no edge in it that would need the dots. Without WebGL
 * there is the dark page, and the light round the sleeve.
 */
import { useEffect, useRef } from 'react';
import { spectrumGeometry, toHeight, useAnalysis } from '@/state/useAnalysis';

/** How long it takes to leave; `.cx-painting` in `app.css` has the same length. */
export const PAINTING_OUT_MS = 700;

/** One record's paint flows into the next over this long. */
const TURN_MS = 2600;
const FRAME_MS = 1000 / 30;
/** The longest side it is drawn at. */
const MOST_PX = 960;
/** What is kept of the sleeve: its colours and where they lie, none of its lines. */
const PAINT_PX = 40;
/** Where a band of loud music gets to; the stream's own top, 0 dB, is never reached. */
const FULL_DB = -24;
/** The lowest bands of the stream: the bass and the drum. */
const LOW_BANDS = 12;

const VERTEX = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }';

const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time, mixed, low;
uniform sampler2D was, now;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) {
  float sum = 0.0, part = 0.55;
  for (int i = 0; i < 4; i++) { sum += part * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; part *= 0.42; }
  return sum;
}
/* Past its edge the sleeve is mirrored, so there is no seam. */
vec2 fold(vec2 p) { return 1.0 - abs(mod(p, 2.0) - 1.0); }

void main() {
  vec2 uv = gl_FragCoord.xy / size;
  vec2 p = (gl_FragCoord.xy - 0.5 * size) / size.y * 0.85;

  vec2 q = vec2(cloud(p + vec2(0.0, time)), cloud(p + vec2(5.2, 1.3 - time * 0.8)));
  vec2 r = vec2(cloud(p + 1.9 * q + vec2(1.7 + time * 0.6, 9.2)), cloud(p + 1.9 * q + vec2(8.3, 2.8 - time * 0.5)));
  float height = cloud(p * 0.9 + 2.1 * r);

  vec2 at = fold(vec2(0.5) + p * 0.28 + (r - 0.5) * 1.6);
  vec3 paint = mix(texture2D(was, at).rgb, texture2D(now, at).rgb, mixed);

  float grey = dot(paint, vec3(0.299, 0.587, 0.114));
  paint = max(mix(vec3(grey), paint, 1.3), 0.0);
  /* A white sleeve may not blind the room: the brighter, the more is taken off. */
  paint *= 0.5 / (1.0 + 1.3 * grey);

  /* The folds catch a light from above on the left. */
  float shade = smoothstep(0.2, 0.8, height);
  paint *= 0.5 + 0.62 * shade;
  float ridge = smoothstep(0.52, 0.72, height) * smoothstep(0.35, 0.65, q.y);
  paint += (paint + 0.018) * ridge * (0.1 + 0.3 * low);

  /* Darker to the edges, and under the words. */
  float away = length((uv - vec2(0.36, 0.52)) * vec2(1.0, 0.95));
  paint *= mix(1.0, 0.42, smoothstep(0.2, 0.9, away));

  paint += vec3(0.030, 0.030, 0.036);
  paint += (hash(gl_FragCoord.xy + fract(time) * 61.0) - 0.5) / 160.0;
  gl_FragColor = vec4(paint, 1.0);
}`;

function programOf(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  if (!program) {
    return null;
  }
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) {
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** The sleeve brought down in halves, so every part of it counts in what is left. */
function paintOf(image: HTMLImageElement): HTMLCanvasElement | null {
  let from: HTMLImageElement | HTMLCanvasElement = image;
  for (const side of [320, 160, 80, PAINT_PX]) {
    const next = document.createElement('canvas');
    next.width = side;
    next.height = side;
    const pen = next.getContext('2d');
    if (!pen) {
      return null;
    }
    pen.fillStyle = '#0a0a0c';
    pen.fillRect(0, 0, side, side);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(from, 0, 0, side, side);
    from = next;
  }
  const last = from as HTMLCanvasElement;
  light(last);
  return last;
}

/** How bright the lightest fifth of a sleeve is brought, of 1, and how far a dark one is lifted for it. */
const BRIGHT = 0.72;
const MOST_LIFT = 2.6;

/** A dark sleeve is lifted until its own light parts show; its blacks stay black. */
function light(canvas: HTMLCanvasElement): void {
  const pen = canvas.getContext('2d')!;
  const picture = pen.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = picture;
  const greys: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    greys.push((0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!) / 255);
  }
  greys.sort((a, b) => a - b);
  const lift = Math.min(MOST_LIFT, Math.max(1, BRIGHT / Math.max(0.01, greys[Math.floor(greys.length * 0.8)]!)));
  for (let i = 0; i < data.length; i += 4) {
    /* No channel runs into its end before the others: that would change the colour. */
    const own = Math.min(lift, 255 / Math.max(1, data[i]!, data[i + 1]!, data[i + 2]!));
    for (let c = i; c < i + 3; c += 1) {
      data[c] = data[c]! * own;
    }
  }
  pen.putImageData(picture, 0, 0);
}

type Stir = { playing: boolean; level: number; low: number };

/** Sets the painting up in `holder`; what it gives back takes a new sleeve, or clears it all away. */
function paintIn(holder: HTMLElement, stir: { current: Stir }): { wear: (url: string) => void; stop: () => void } | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  const program = gl && programOf(gl);
  if (!gl || !program) {
    return null;
  }
  holder.appendChild(canvas);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
  const spots = { size: at('size'), time: at('time'), mixed: at('mixed'), low: at('low'), was: at('was'), now: at('now') };

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let was: WebGLTexture | null = null;
  let now: WebGLTexture | null = null;
  let turnedAt = 0;
  /* Not the same painting every evening. */
  let time = Math.random() * 40;
  let speed = 0;
  let low = 0;
  let last = 0;
  let frame = 0;
  let asked = 0;
  let stopped = false;
  let stale = true;

  const fit = (): void => {
    const { clientWidth, clientHeight } = holder;
    const scale = Math.min(1, MOST_PX / Math.max(clientWidth, clientHeight, 1));
    canvas.width = Math.max(1, Math.round(clientWidth * scale));
    canvas.height = Math.max(1, Math.round(clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    stale = true;
  };
  const watch = new ResizeObserver(fit);
  watch.observe(holder);
  fit();

  const draw = (stamp: number): void => {
    frame = requestAnimationFrame(draw);
    if (!now || stamp - last < FRAME_MS - 2) {
      return;
    }
    /* A window that was away does not leap ahead. */
    const passed = Math.min(100, stamp - last) / 1000;
    last = stamp;
    const { playing, level, low: bass } = stir.current;
    const want = playing && !calm ? 0.014 + 0.03 * level : 0;
    speed += (want - speed) * Math.min(1, passed * 1.6);
    const lift = playing && !calm ? bass : 0;
    /* Up with the note, and down slower than it dies. */
    low += (lift - low) * Math.min(1, passed * (lift > low ? 9 : 2.2));
    const mixed = Math.min(1, (stamp - turnedAt) / TURN_MS);
    if (!stale && speed < 0.0004 && low < 0.004 && mixed === 1) {
      return;
    }
    time += speed * passed;
    stale = mixed < 1;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, was ?? now);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, now);
    gl.uniform1i(spots.was, 0);
    gl.uniform1i(spots.now, 1);
    gl.uniform2f(spots.size, canvas.width, canvas.height);
    gl.uniform1f(spots.time, time);
    gl.uniform1f(spots.mixed, mixed * mixed * (3 - 2 * mixed));
    gl.uniform1f(spots.low, low);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    holder.dataset.on = '';
  };
  frame = requestAnimationFrame(draw);

  return {
    wear: (url) => {
      const ask = ++asked;
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        const paint = stopped || ask !== asked ? null : paintOf(image);
        const texture = paint && gl.createTexture();
        if (!paint || !texture) {
          return;
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, paint);
        for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) {
          gl.texParameteri(gl.TEXTURE_2D, name, value);
        }
        gl.deleteTexture(was);
        was = now;
        now = texture;
        /* The first one is there at once: the whole painting fades in with it. */
        turnedAt = was ? performance.now() : -TURN_MS;
        stale = true;
      };
      image.src = url;
    },
    stop: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      watch.disconnect();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      delete holder.dataset.on;
    },
  };
}

export function Painting({
  zoneId,
  cover,
  playing,
  heard,
  rate,
  leaving,
}: {
  zoneId: number;
  /** The address of the sleeve, small. */
  cover: string;
  playing: boolean;
  /** Whether what plays is a stream of ours, so its sound can be read. */
  heard: boolean;
  rate: number;
  leaving: boolean;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const painting = useRef<ReturnType<typeof paintIn>>(null);
  const { bins } = useAnalysis(zoneId, playing && heard && !leaving, rate);
  const full = 1 - FULL_DB / spectrumGeometry().floorDb;
  const mean = (bands: number[]): number =>
    bands.length ? bands.reduce((sum, band) => sum + Math.min(1, toHeight(band) / full), 0) / bands.length : 0;
  const stir = useRef<Stir>({ playing, level: 0, low: 0 });
  stir.current = { playing, level: mean([...bins]), low: mean([...bins].slice(0, LOW_BANDS)) ** 2 };

  useEffect(() => {
    if (!holder.current) {
      return undefined;
    }
    const made = paintIn(holder.current, stir);
    painting.current = made;
    return () => {
      painting.current = null;
      made?.stop();
    };
  }, []);

  useEffect(() => painting.current?.wear(cover), [cover]);

  return <div className="cx-painting" ref={holder} data-leaving={leaving || undefined} aria-hidden="true" />;
}
