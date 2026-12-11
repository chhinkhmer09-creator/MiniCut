import {
  CanvasBackground,
  ChromaKeyConfig,
  ClipFilters,
  ClipPlacement,
  MediaSource,
  OverlayItem,
  ShapeItem,
  TextOverlay,
  VideoEffectItem,
} from '../types/editor';
import { clamp, evaluateKeyframes } from './time';
import { drawKhmerTextOverlayToCanvas } from './khmerTypography';
import { evaluateStickerAnimation } from './stickerCatalog';
import {
  evaluateActiveEffectsStage,
  hasCanvasOverlayVideoEffects,
  renderVideoEffectsOverlayCanvas,
} from './videoEffects';
import { drawShapeItemToCanvas } from './shapeEffects';

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos; // -0.5..0.5 quad
layout(location = 1) in vec2 aUv;  // 0..1 top-left origin

uniform vec2 uCanvasSize;
uniform vec2 uCenterPx;
uniform vec2 uQuadSizePx;
uniform float uRotRad;
uniform vec2 uScale;
uniform vec4 uUvRect; // x=u0, y=v0, z=u1, w=v1
uniform float uSourceRotDeg; // 0, 90, 180, 270
uniform float uFlipTexY; // 0.0 for DOM/VideoFrame, 1.0 for FBO

out vec2 vTexUv;
out vec2 vScreenPx;

void main() {
  vec2 local = aPos * uQuadSizePx * uScale;
  float c = cos(uRotRad);
  float s = sin(uRotRad);
  vec2 rotated = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 screenPx = uCenterPx + rotated;
  vScreenPx = screenPx;

  vec2 ndc = vec2(
    (screenPx.x / uCanvasSize.x) * 2.0 - 1.0,
    1.0 - (screenPx.y / uCanvasSize.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);

  vec2 dispUv = mix(uUvRect.xy, uUvRect.zw, aUv);
  vec2 srcUv = dispUv;
  if (uSourceRotDeg > 80.0 && uSourceRotDeg < 100.0) {
    srcUv = vec2(dispUv.y, 1.0 - dispUv.x);
  } else if (uSourceRotDeg > 170.0 && uSourceRotDeg < 190.0) {
    srcUv = vec2(1.0 - dispUv.x, 1.0 - dispUv.y);
  } else if (uSourceRotDeg > 260.0 && uSourceRotDeg < 280.0) {
    srcUv = vec2(1.0 - dispUv.y, dispUv.x);
  }
  if (uFlipTexY > 0.5) {
    srcUv.y = 1.0 - srcUv.y;
  }
  vTexUv = srcUv;
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform vec2 uCanvasSize;
uniform float uAlpha;
uniform float uWipeMaxX;
uniform float uGlitchPx;

// Color grading
uniform float uBrightness;
uniform float uContrast;
uniform float uSaturation;
uniform float uSepia;
uniform float uGrayscale;
uniform float uHueRad;
uniform float uSharpness;
uniform float uVignette;

// Chroma key
uniform float uChromaEnabled;
uniform vec3 uChromaColor;
uniform float uChromaSim;
uniform float uChromaSmooth;

// Effect tint overlay
uniform float uEffectBrightness;
uniform float uEffectHueRad;
uniform float uEffectSaturation;

in vec2 vTexUv;
in vec2 vScreenPx;
out vec4 outColor;

vec3 applyHueRotate(vec3 col, float angle) {
  float cosA = cos(angle);
  float sinA = sin(angle);
  mat3 m = mat3(
    vec3(0.213 + cosA * 0.787 - sinA * 0.213, 0.213 - cosA * 0.213 + sinA * 0.143, 0.213 - cosA * 0.213 - sinA * 0.787),
    vec3(0.715 - cosA * 0.715 - sinA * 0.715, 0.715 + cosA * 0.285 + sinA * 0.140, 0.715 - cosA * 0.715 + sinA * 0.715),
    vec3(0.072 - cosA * 0.072 + sinA * 0.928, 0.072 - cosA * 0.072 - sinA * 0.283, 0.072 + cosA * 0.928 + sinA * 0.072)
  );
  return clamp(m * col, 0.0, 1.0);
}

void main() {
  if (vScreenPx.x > uWipeMaxX) {
    discard;
  }

  vec4 samp = texture(uTex, vTexUv);

  if (uGlitchPx > 0.5) {
    float shift = uGlitchPx * uTexelSize.x;
    float r = texture(uTex, clamp(vTexUv + vec2(shift, 0.0), 0.0, 1.0)).r;
    float b = texture(uTex, clamp(vTexUv - vec2(shift, 0.0), 0.0, 1.0)).b;
    samp.r = r;
    samp.b = b;
  }

  vec3 rgb = samp.rgb;

  if (uSharpness > 0.001) {
    vec3 n = texture(uTex, clamp(vTexUv + vec2(0.0, -uTexelSize.y), 0.0, 1.0)).rgb;
    vec3 s = texture(uTex, clamp(vTexUv + vec2(0.0, uTexelSize.y), 0.0, 1.0)).rgb;
    vec3 e = texture(uTex, clamp(vTexUv + vec2(uTexelSize.x, 0.0), 0.0, 1.0)).rgb;
    vec3 w = texture(uTex, clamp(vTexUv + vec2(-uTexelSize.x, 0.0), 0.0, 1.0)).rgb;
    vec3 blur = (n + s + e + w) * 0.25;
    rgb = clamp(rgb + (rgb - blur) * uSharpness, 0.0, 1.0);
  }

  // Brightness & contrast
  rgb *= uBrightness * uEffectBrightness;
  rgb = (rgb - 0.5) * uContrast + 0.5;

  // Saturation
  float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = mix(vec3(luma), rgb, uSaturation * uEffectSaturation);

  // Grayscale
  if (uGrayscale > 0.001) {
    float g = dot(rgb, vec3(0.299, 0.587, 0.114));
    rgb = mix(rgb, vec3(g), uGrayscale);
  }

  // Sepia
  if (uSepia > 0.001) {
    vec3 sep = vec3(
      dot(rgb, vec3(0.393, 0.769, 0.189)),
      dot(rgb, vec3(0.349, 0.686, 0.168)),
      dot(rgb, vec3(0.272, 0.534, 0.131))
    );
    rgb = mix(rgb, sep, uSepia);
  }

  // Hue rotate
  float totalHue = uHueRad + uEffectHueRad;
  if (abs(totalHue) > 0.001) {
    rgb = applyHueRotate(rgb, totalHue);
  }

  float alpha = samp.a * uAlpha;

  if (uChromaEnabled > 0.5) {
    float dist = distance(rgb, uChromaColor);
    float simNorm = uChromaSim;
    float smoothNorm = uChromaSmooth;
    if (dist < simNorm) {
      alpha = 0.0;
    } else if (dist < simNorm + smoothNorm) {
      alpha *= (dist - simNorm) / max(0.0001, smoothNorm);
    }
  }

  if (uVignette > 0.001) {
    vec2 center = uCanvasSize * 0.5;
    float d = length(vScreenPx - center) / (max(uCanvasSize.x, uCanvasSize.y) * 0.72);
    float vig = smoothstep(0.35, 1.0, d) * uVignette;
    rgb *= (1.0 - vig);
  }

  outColor = vec4(clamp(rgb, 0.0, 1.0), clamp(alpha, 0.0, 1.0));
}
`;

const BLUR_FRAG_SRC = `#version 300 es
precision highp float;

uniform sampler2D uTex;
uniform vec2 uDir; // texel step * radius
uniform float uDim;

in vec2 vTexUv;
out vec4 outColor;

void main() {
  vec4 c = texture(uTex, vTexUv) * 0.227027;
  c += texture(uTex, clamp(vTexUv + uDir * 1.3846, 0.0, 1.0)) * 0.316216;
  c += texture(uTex, clamp(vTexUv - uDir * 1.3846, 0.0, 1.0)) * 0.316216;
  c += texture(uTex, clamp(vTexUv + uDir * 3.2308, 0.0, 1.0)) * 0.070270;
  c += texture(uTex, clamp(vTexUv - uDir * 3.2308, 0.0, 1.0)) * 0.070270;
  outColor = vec4(c.rgb * uDim, 1.0);
}
`;

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      (parseInt(clean[0] + clean[0], 16) || 0) / 255,
      (parseInt(clean[1] + clean[1], 16) || 255) / 255,
      (parseInt(clean[2] + clean[2], 16) || 0) / 255,
    ];
  }
  return [
    (parseInt(clean.slice(0, 2), 16) || 0) / 255,
    (parseInt(clean.slice(2, 4), 16) || 255) / 255,
    (parseInt(clean.slice(4, 6), 16) || 0) / 255,
  ];
}

function parseColorRgba(color: string): [number, number, number, number] {
  const clean = (color || '#050709').trim();
  if (clean.startsWith('#')) {
    const [r, g, b] = hexToRgbNorm(clean);
    return [r, g, b, 1];
  }
  return [0.02, 0.03, 0.04, 1];
}

function resolveFilterParams(filters: ClipFilters) {
  let brightness = 1 + (filters.brightness + filters.exposure * 0.65) / 100;
  let contrast = 1 + filters.contrast / 100;
  let saturation = 1 + filters.saturation / 100;
  let sepia = 0;
  let hueDeg = 0;
  let grayscale = 0;

  switch (filters.preset) {
    case 'warm':
      sepia += 0.24;
      saturation *= 1.15;
      brightness *= 1.03;
      break;
    case 'cool':
      hueDeg += -12;
      saturation *= 0.94;
      contrast *= 1.06;
      break;
    case 'bw':
      grayscale = 1;
      contrast *= 1.14;
      break;
    case 'vintage':
      sepia += 0.42;
      contrast *= 0.92;
      brightness *= 0.96;
      saturation *= 0.82;
      break;
    case 'vivid':
      saturation *= 1.42;
      contrast *= 1.16;
      break;
    case 'none':
    default:
      break;
  }

  brightness = clamp(brightness, 0.25, 2.5);
  contrast = clamp(contrast, 0.25, 2.5);
  saturation = clamp(saturation, 0, 3);
  if (filters.sharpness > 20) {
    contrast *= 1 + (filters.sharpness - 20) * 0.002;
  }
  const sharpness = filters.sharpness > 10 ? (filters.sharpness / 100) * 0.65 : 0;
  const vignette = filters.vignette > 0 ? (filters.vignette / 100) * 0.78 : 0;

  return {
    brightness,
    contrast,
    saturation,
    sepia: clamp(sepia, 0, 1),
    grayscale: clamp(grayscale, 0, 1),
    hueRad: (hueDeg * Math.PI) / 180,
    sharpness,
    vignette,
  };
}

function compileProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram | null {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vs || !fs) return null;

  gl.shaderSource(vs, vertSrc);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  gl.shaderSource(fs, fragSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export function detectWebGl2GpuRenderer(): { supported: boolean; gpuRenderer?: string } {
  if (typeof document === 'undefined') return { supported: false };
  try {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 4;
    const gl = c.getContext('webgl2', { powerPreference: 'high-performance' });
    if (!gl) return { supported: false };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    c.width = 1;
    c.height = 1;
    return { supported: true, gpuRenderer: renderer || undefined };
  } catch {
    return { supported: false };
  }
}

interface StaticLayerCacheEntry {
  sig: string;
  tex: WebGLTexture;
  w: number;
  h: number;
}

export class TurboGlRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  readonly width: number;
  readonly height: number;
  readonly gpuRenderer?: string;

  private clipProgram: WebGLProgram;
  private blurProgram: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;

  private mainMediaTex: WebGLTexture;
  private overlayLayerTex: WebGLTexture;
  private overlayLayerCanvas: HTMLCanvasElement;
  private overlayLayerCtx: CanvasRenderingContext2D;

  private blurW: number;
  private blurH: number;
  private blurTexA: WebGLTexture;
  private blurTexB: WebGLTexture;
  private blurFboA: WebGLFramebuffer;
  private blurFboB: WebGLFramebuffer;

  private staticTexCache = new Map<string, StaticLayerCacheEntry>();
  private readonly MAX_STATIC_TEX = 24;

  // Cached uniform locations for clipProgram
  private uClip: Record<string, WebGLUniformLocation | null>;
  private uBlur: Record<string, WebGLUniformLocation | null>;
  private disposed = false;

  private constructor(
    canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    width: number,
    height: number,
    clipProgram: WebGLProgram,
    blurProgram: WebGLProgram,
    gpuRenderer?: string,
  ) {
    this.canvas = canvas;
    this.gl = gl;
    this.width = width;
    this.height = height;
    this.clipProgram = clipProgram;
    this.blurProgram = blurProgram;
    this.gpuRenderer = gpuRenderer;

    const vao = gl.createVertexArray()!;
    const vbo = gl.createBuffer()!;
    this.vao = vao;
    this.vbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    // Triangle strip quad: pos(x,y), uv(u,v)
    const verts = new Float32Array([
      -0.5, -0.5, 0, 0,
      0.5, -0.5, 1, 0,
      -0.5, 0.5, 0, 1,
      0.5, 0.5, 1, 1,
    ]);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    this.mainMediaTex = this.createConfiguredTex();
    this.overlayLayerTex = this.createConfiguredTex();
    this.overlayLayerCanvas = document.createElement('canvas');
    this.overlayLayerCanvas.width = width;
    this.overlayLayerCanvas.height = height;
    this.overlayLayerCtx = this.overlayLayerCanvas.getContext('2d')!;

    this.blurW = Math.max(48, Math.round(width / 12));
    this.blurH = Math.max(48, Math.round(height / 12));
    this.blurTexA = this.createRenderTex(this.blurW, this.blurH);
    this.blurTexB = this.createRenderTex(this.blurW, this.blurH);
    this.blurFboA = this.createFbo(this.blurTexA);
    this.blurFboB = this.createFbo(this.blurTexB);

    const loc = (p: WebGLProgram, name: string) => gl.getUniformLocation(p, name);
    this.uClip = {
      uTex: loc(clipProgram, 'uTex'),
      uTexelSize: loc(clipProgram, 'uTexelSize'),
      uCanvasSize: loc(clipProgram, 'uCanvasSize'),
      uCenterPx: loc(clipProgram, 'uCenterPx'),
      uQuadSizePx: loc(clipProgram, 'uQuadSizePx'),
      uRotRad: loc(clipProgram, 'uRotRad'),
      uScale: loc(clipProgram, 'uScale'),
      uUvRect: loc(clipProgram, 'uUvRect'),
      uSourceRotDeg: loc(clipProgram, 'uSourceRotDeg'),
      uFlipTexY: loc(clipProgram, 'uFlipTexY'),
      uAlpha: loc(clipProgram, 'uAlpha'),
      uWipeMaxX: loc(clipProgram, 'uWipeMaxX'),
      uGlitchPx: loc(clipProgram, 'uGlitchPx'),
      uBrightness: loc(clipProgram, 'uBrightness'),
      uContrast: loc(clipProgram, 'uContrast'),
      uSaturation: loc(clipProgram, 'uSaturation'),
      uSepia: loc(clipProgram, 'uSepia'),
      uGrayscale: loc(clipProgram, 'uGrayscale'),
      uHueRad: loc(clipProgram, 'uHueRad'),
      uSharpness: loc(clipProgram, 'uSharpness'),
      uVignette: loc(clipProgram, 'uVignette'),
      uChromaEnabled: loc(clipProgram, 'uChromaEnabled'),
      uChromaColor: loc(clipProgram, 'uChromaColor'),
      uChromaSim: loc(clipProgram, 'uChromaSim'),
      uChromaSmooth: loc(clipProgram, 'uChromaSmooth'),
      uEffectBrightness: loc(clipProgram, 'uEffectBrightness'),
      uEffectHueRad: loc(clipProgram, 'uEffectHueRad'),
      uEffectSaturation: loc(clipProgram, 'uEffectSaturation'),
    };
    this.uBlur = {
      uTex: loc(blurProgram, 'uTex'),
      uCanvasSize: loc(blurProgram, 'uCanvasSize'),
      uCenterPx: loc(blurProgram, 'uCenterPx'),
      uQuadSizePx: loc(blurProgram, 'uQuadSizePx'),
      uRotRad: loc(blurProgram, 'uRotRad'),
      uScale: loc(blurProgram, 'uScale'),
      uUvRect: loc(blurProgram, 'uUvRect'),
      uSourceRotDeg: loc(blurProgram, 'uSourceRotDeg'),
      uFlipTexY: loc(blurProgram, 'uFlipTexY'),
      uDir: loc(blurProgram, 'uDir'),
      uDim: loc(blurProgram, 'uDim'),
    };
  }

  static create(width: number, height: number): TurboGlRenderer | null {
    if (typeof document === 'undefined') return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      if (!gl) return null;

      const clipProg = compileProgram(gl, VERT_SRC, FRAG_SRC);
      const blurProg = compileProgram(gl, VERT_SRC, BLUR_FRAG_SRC);
      if (!clipProg || !blurProg) {
        if (clipProg) gl.deleteProgram(clipProg);
        if (blurProg) gl.deleteProgram(blurProg);
        return null;
      }

      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const gpuRenderer = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
        : String(gl.getParameter(gl.RENDERER) || '');

      return new TurboGlRenderer(
        canvas,
        gl,
        width,
        height,
        clipProg,
        blurProg,
        gpuRenderer || undefined,
      );
    } catch {
      return null;
    }
  }

  private createConfiguredTex(): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  private createRenderTex(w: number, h: number): WebGLTexture {
    const gl = this.gl;
    const tex = this.createConfiguredTex();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  private createFbo(tex: WebGLTexture): WebGLFramebuffer {
    const gl = this.gl;
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return fbo;
  }

  private uploadSourceTexture(
    tex: WebGLTexture,
    source: TexImageSource,
  ) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  private resetClipUniformsNeutral(
    texW: number,
    texH: number,
    canvasW: number,
    canvasH: number,
  ) {
    const gl = this.gl;
    const u = this.uClip;
    gl.uniform1i(u.uTex, 0);
    gl.uniform2f(u.uTexelSize, 1 / Math.max(1, texW), 1 / Math.max(1, texH));
    gl.uniform2f(u.uCanvasSize, canvasW, canvasH);
    gl.uniform1f(u.uSourceRotDeg, 0);
    gl.uniform1f(u.uFlipTexY, 0);
    gl.uniform1f(u.uAlpha, 1);
    gl.uniform1f(u.uWipeMaxX, canvasW + 10);
    gl.uniform1f(u.uGlitchPx, 0);
    gl.uniform1f(u.uBrightness, 1);
    gl.uniform1f(u.uContrast, 1);
    gl.uniform1f(u.uSaturation, 1);
    gl.uniform1f(u.uSepia, 0);
    gl.uniform1f(u.uGrayscale, 0);
    gl.uniform1f(u.uHueRad, 0);
    gl.uniform1f(u.uSharpness, 0);
    gl.uniform1f(u.uVignette, 0);
    gl.uniform1f(u.uChromaEnabled, 0);
    gl.uniform3f(u.uChromaColor, 0, 1, 0);
    gl.uniform1f(u.uChromaSim, 0.35);
    gl.uniform1f(u.uChromaSmooth, 0.15);
    gl.uniform1f(u.uEffectBrightness, 1);
    gl.uniform1f(u.uEffectHueRad, 0);
    gl.uniform1f(u.uEffectSaturation, 1);
  }

  private getStaticOverlayTexture(
    key: string,
    sig: string,
    drawFn: () => { canvas: HTMLCanvasElement; w: number; h: number } | null,
  ): StaticLayerCacheEntry | null {
    const existing = this.staticTexCache.get(key);
    if (existing && existing.sig === sig) {
      this.staticTexCache.delete(key);
      this.staticTexCache.set(key, existing);
      return existing;
    }

    const rendered = drawFn();
    if (!rendered || rendered.w <= 0 || rendered.h <= 0) return null;

    if (existing) {
      this.gl.deleteTexture(existing.tex);
      this.staticTexCache.delete(key);
    }
    while (this.staticTexCache.size >= this.MAX_STATIC_TEX) {
      const oldestKey = this.staticTexCache.keys().next().value;
      if (!oldestKey) break;
      const old = this.staticTexCache.get(oldestKey);
      if (old) this.gl.deleteTexture(old.tex);
      this.staticTexCache.delete(oldestKey);
    }

    const tex = this.createConfiguredTex();
    this.uploadSourceTexture(tex, rendered.canvas);
    const entry: StaticLayerCacheEntry = { sig, tex, w: rendered.w, h: rendered.h };
    this.staticTexCache.set(key, entry);
    return entry;
  }

  /**
   * Composites one full export frame on GPU.
   * Returns false if caller should fall back to Canvas2D (e.g. context lost or complex optical frame effects).
   */
  renderFrame(options: {
    mainMedia: {
      source: TexImageSource;
      width: number;
      height: number;
      rotationDeg: number;
    } | null;
    placement: ClipPlacement | null;
    t: number;
    background: CanvasBackground;
    activeOverlays: OverlayItem[];
    activeShapes: ShapeItem[];
    activeTexts: TextOverlay[];
    activeEffects: VideoEffectItem[];
    sources: Record<string, MediaSource>;
    stickerImages: Map<string, HTMLImageElement | HTMLCanvasElement>;
    shapeMaskImages: Map<string, HTMLImageElement>;
    getMediaOverlayDrawable: (sourceId: string) => {
      source: TexImageSource;
      w: number;
      h: number;
      rotDeg: number;
    } | null;
    getImageElement: (sourceId: string) => HTMLImageElement | null;
  }): boolean {
    if (this.disposed || this.gl.isContextLost()) return false;

    const {
      mainMedia,
      placement,
      t,
      background,
      activeOverlays,
      activeShapes,
      activeTexts,
      activeEffects,
      sources,
      stickerImages,
      getMediaOverlayDrawable,
      getImageElement,
    } = options;

    const gl = this.gl;
    const width = this.width;
    const height = this.height;
    const scaleFactor = width / 1080;

    // Complex frame-wide optical Canvas2D shaders or blur filters fall back cleanly
    const effStage = evaluateActiveEffectsStage(activeEffects, t);
    if (
      effStage.opticalEffects.length > 0 ||
      effStage.blurPx > 0.2 ||
      effStage.backdropBlurPx > 0
    ) {
      return false;
    }

    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const [bgR, bgG, bgB, bgA] = parseColorRgba(background.color || '#050709');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clearColor(bgR, bgG, bgB, bgA);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (mainMedia && placement) {
      const { clip } = placement;
      const localT = t - placement.timelineStart;

      let tx = (effStage.txPct / 100) * width;
      const ty = (effStage.tyPct / 100) * height;
      let scale = effStage.scaleMult;
      let alpha = effStage.opacityMult;
      let wipeProgress =
        effStage.wipeInsetRightPct > 0
          ? clamp(1 - effStage.wipeInsetRightPct / 100, 0.05, 1)
          : 1;

      if (clip.transitionIn !== 'none' && localT < clip.transitionDuration) {
        const p = clamp(localT / Math.max(0.05, clip.transitionDuration), 0, 1);
        if (clip.transitionIn === 'fade') alpha *= p;
        else if (clip.transitionIn === 'slide') tx += (1 - p) * width * 0.25;
        else if (clip.transitionIn === 'zoom') scale *= 0.8 + 0.2 * p;
        else if (clip.transitionIn === 'wipe') wipeProgress = Math.min(wipeProgress, p);
      }

      const kf = evaluateKeyframes(clip.keyframes, localT, {
        x: clip.x ?? 0.5,
        y: clip.y ?? 0.5,
        scale: clip.scale ?? 1,
        rotation: clip.rotation ?? 0,
        opacity: 1,
      });

      let glitchPx = 0;
      let effectBlur = 0;
      let effectFilterSat = 1;
      let effectFilterContrast = 1;
      if (clip.effect === 'blur') {
        effectBlur = 1;
      } else if (clip.effect === 'zoomPulse') {
        scale *= 1 + Math.sin(localT * 4) * 0.045;
      } else if (clip.effect === 'glitch') {
        glitchPx = Math.sin(localT * 36) > 0.6 ? 12 : 0;
        effectFilterSat = 1.5;
        effectFilterContrast = 1.15;
      }

      const cropLeft = clamp(clip.cropLeft ?? 0, 0, 0.45);
      const cropRight = clamp(clip.cropRight ?? 0, 0, 0.45);
      const cropTop = clamp(clip.cropTop ?? 0, 0, 0.45);
      const cropBottom = clamp(clip.cropBottom ?? 0, 0, 0.45);

      const dispW =
        mainMedia.rotationDeg === 90 || mainMedia.rotationDeg === 270
          ? mainMedia.height
          : mainMedia.width;
      const dispH =
        mainMedia.rotationDeg === 90 || mainMedia.rotationDeg === 270
          ? mainMedia.width
          : mainMedia.height;

      const swFrac = Math.max(0.1, 1 - cropLeft - cropRight);
      const shFrac = Math.max(0.1, 1 - cropTop - cropBottom);
      const swSrc = Math.max(2, dispW * swFrac);
      const shSrc = Math.max(2, dispH * shFrac);

      const fitScale = Math.min(width / swSrc, height / shSrc);
      const drawW = swSrc * fitScale;
      const drawH = shSrc * fitScale;

      const finalAlpha = clamp(alpha * kf.opacity, 0, 1);
      const finalRotDeg = kf.rotation + effStage.rotateDeg;
      const flipH =
        (clip.effect === 'mirror' || clip.flipX ? -1 : 1) *
        (clip.effect === 'mirror' && clip.flipX ? -1 : 1) *
        (effStage.flipX ? -1 : 1);
      const flipV = clip.flipY ? -1 : 1;
      const sx = flipH * scale * kf.scale;
      const sy = flipV * scale * kf.scale;

      // Upload main frame ONCE to GPU texture
      this.uploadSourceTexture(this.mainMediaTex, mainMedia.source);

      const isGuaranteedOpaqueSource =
        placement.source.kind === 'video' ||
        placement.source.file.type === 'image/jpeg' ||
        /\.(jpe?g|bmp)$/i.test(placement.source.name);

      let coversCanvasOpaquely = false;
      if (
        isGuaranteedOpaqueSource &&
        effectBlur === 0 &&
        finalAlpha >= 0.999 &&
        wipeProgress >= 0.999 &&
        glitchPx === 0 &&
        Math.abs(((finalRotDeg % 180) + 180) % 180) < 0.05
      ) {
        const cx = kf.x * width + tx;
        const cy = kf.y * height + ty;
        const halfW = (drawW * Math.abs(sx)) / 2;
        const halfH = (drawH * Math.abs(sy)) / 2;
        if (
          cx - halfW <= 0.5 &&
          cx + halfW >= width - 0.5 &&
          cy - halfH <= 0.5 &&
          cy + halfH >= height - 0.5
        ) {
          coversCanvasOpaquely = true;
        }
      }

      // Multi-pass low-res GPU background blur when foreground doesn't cover canvas
      if (!coversCanvasOpaquely && background.mode === 'blur') {
        const coverScale = Math.max(this.blurW / Math.max(1, dispW), this.blurH / Math.max(1, dispH));
        const cw = dispW * coverScale;
        const ch = dispH * coverScale;

        // Pass 1: downsample + clear FBO A with source texture
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFboA);
        gl.viewport(0, 0, this.blurW, this.blurH);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(this.clipProgram);
        this.resetClipUniformsNeutral(mainMedia.width, mainMedia.height, this.blurW, this.blurH);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.mainMediaTex);
        gl.uniform2f(this.uClip.uCenterPx, this.blurW * 0.5, this.blurH * 0.5);
        gl.uniform2f(this.uClip.uQuadSizePx, cw, ch);
        gl.uniform1f(this.uClip.uRotRad, 0);
        gl.uniform2f(this.uClip.uScale, 1, 1);
        gl.uniform4f(this.uClip.uUvRect, 0, 0, 1, 1);
        gl.uniform1f(this.uClip.uSourceRotDeg, mainMedia.rotationDeg);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // Pass 2: Horizontal blur into FBO B
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFboB);
        gl.viewport(0, 0, this.blurW, this.blurH);
        gl.useProgram(this.blurProgram);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.blurTexA);
        gl.uniform1i(this.uBlur.uTex, 0);
        gl.uniform2f(this.uBlur.uCanvasSize, this.blurW, this.blurH);
        gl.uniform2f(this.uBlur.uCenterPx, this.blurW * 0.5, this.blurH * 0.5);
        gl.uniform2f(this.uBlur.uQuadSizePx, this.blurW, this.blurH);
        gl.uniform1f(this.uBlur.uRotRad, 0);
        gl.uniform2f(this.uBlur.uScale, 1, 1);
        gl.uniform4f(this.uBlur.uUvRect, 0, 0, 1, 1);
        gl.uniform1f(this.uBlur.uSourceRotDeg, 0);
        gl.uniform1f(this.uBlur.uFlipTexY, 1);
        gl.uniform2f(this.uBlur.uDir, 1.5 / this.blurW, 0);
        gl.uniform1f(this.uBlur.uDim, 1.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // Pass 3: Vertical blur + dim directly onto main output framebuffer
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.blurTexB);
        gl.uniform2f(this.uBlur.uCanvasSize, width, height);
        gl.uniform2f(this.uBlur.uCenterPx, width * 0.5, height * 0.5);
        gl.uniform2f(this.uBlur.uQuadSizePx, width, height);
        gl.uniform2f(this.uBlur.uDir, 0, 1.5 / this.blurH);
        gl.uniform1f(this.uBlur.uDim, 0.55);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      // Draw foreground main clip in 1 GPU shader pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.clipProgram);
      this.resetClipUniformsNeutral(mainMedia.width, mainMedia.height, width, height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.mainMediaTex);

      const fParams = resolveFilterParams(clip.filters);
      gl.uniform2f(this.uClip.uCenterPx, kf.x * width + tx + glitchPx, kf.y * height + ty);
      gl.uniform2f(this.uClip.uQuadSizePx, drawW, drawH);
      gl.uniform1f(this.uClip.uRotRad, (finalRotDeg * Math.PI) / 180);
      gl.uniform2f(this.uClip.uScale, sx, sy);
      gl.uniform4f(this.uClip.uUvRect, cropLeft, cropTop, 1 - cropRight, 1 - cropBottom);
      gl.uniform1f(this.uClip.uSourceRotDeg, mainMedia.rotationDeg);
      gl.uniform1f(this.uClip.uAlpha, finalAlpha);
      gl.uniform1f(this.uClip.uWipeMaxX, wipeProgress < 1 ? width * wipeProgress : width + 10);
      gl.uniform1f(this.uClip.uGlitchPx, glitchPx);

      gl.uniform1f(this.uClip.uBrightness, fParams.brightness);
      gl.uniform1f(
        this.uClip.uContrast,
        fParams.contrast * effectFilterContrast * effStage.colorContrast,
      );
      gl.uniform1f(this.uClip.uSaturation, fParams.saturation * effectFilterSat);
      gl.uniform1f(
        this.uClip.uSepia,
        clamp(fParams.sepia + effStage.colorSepia, 0, 1),
      );
      gl.uniform1f(
        this.uClip.uGrayscale,
        clamp(fParams.grayscale + effStage.colorGrayscale, 0, 1),
      );
      gl.uniform1f(this.uClip.uHueRad, fParams.hueRad);
      gl.uniform1f(this.uClip.uSharpness, fParams.sharpness);
      gl.uniform1f(this.uClip.uVignette, fParams.vignette);

      // Apply full evaluated stage color/brightness/saturation/hue grading across all stacked active effects
      gl.uniform1f(this.uClip.uEffectBrightness, effStage.colorBrightness);
      gl.uniform1f(
        this.uClip.uEffectHueRad,
        (effStage.colorHueDeg * Math.PI) / 180,
      );
      gl.uniform1f(this.uClip.uEffectSaturation, effStage.colorSaturate);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // Composite full-stage procedural video effect overlays (rain, lens-flare, neon-grid, film-grain, fireworks, etc.) above foreground clip and beneath Overlays/Shapes/Texts
    if (hasCanvasOverlayVideoEffects(activeEffects)) {
      this.overlayLayerCtx.clearRect(0, 0, width, height);
      renderVideoEffectsOverlayCanvas(
        this.overlayLayerCtx,
        width,
        height,
        activeEffects,
        t,
        scaleFactor,
      );
      this.uploadSourceTexture(this.overlayLayerTex, this.overlayLayerCanvas);
      gl.useProgram(this.clipProgram);
      this.resetClipUniformsNeutral(width, height, width, height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.overlayLayerTex);
      gl.uniform2f(this.uClip.uCenterPx, width * 0.5, height * 0.5);
      gl.uniform2f(this.uClip.uQuadSizePx, width, height);
      gl.uniform1f(this.uClip.uRotRad, 0);
      gl.uniform2f(this.uClip.uScale, 1, 1);
      gl.uniform4f(this.uClip.uUvRect, 0, 0, 1, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // Overlays, Shapes, Texts (GPU cached textures + Canvas2D dynamic batch)
    const dynamicOverlays: OverlayItem[] = [];
    for (const ov of activeOverlays) {
      const canFastGpuQuad =
        ov.blendMode === 'normal' &&
        !ov.strokeEnabled &&
        !ov.shadowEnabled;

      if (!canFastGpuQuad) {
        dynamicOverlays.push(ov);
        continue;
      }

      const localT = Math.max(0, t - ov.startTime);
      const kf = evaluateKeyframes(ov.keyframes, localT, {
        x: ov.x,
        y: ov.y,
        scale: ov.scale,
        rotation: ov.rotation,
        opacity: ov.opacity,
      });
      const anim = evaluateStickerAnimation(ov, localT, scaleFactor);

      let drawable: TexImageSource | null = null;
      let dw = 240 * scaleFactor;
      let dh = 240 * scaleFactor;
      let srcW = 240;
      let srcH = 240;
      let rotDeg = 0;

      if (ov.kind === 'sticker') {
        const stImg = ov.customStickerUrl
          ? stickerImages.get(`url:${ov.customStickerUrl}`)
          : ov.stickerId
            ? stickerImages.get(ov.stickerId)
            : undefined;
        if (stImg) {
          drawable = stImg;
          srcW =
            stImg instanceof HTMLImageElement ? stImg.naturalWidth || 240 : stImg.width;
          srcH =
            stImg instanceof HTMLImageElement ? stImg.naturalHeight || 240 : stImg.height;
        }
      } else if (ov.sourceId) {
        const src = sources[ov.sourceId];
        if (src?.kind === 'image') {
          const img = getImageElement(src.id);
          if (img) {
            const fit = Math.min(
              (width * 0.42) / Math.max(1, img.naturalWidth),
              (height * 0.42) / Math.max(1, img.naturalHeight),
            );
            dw = img.naturalWidth * fit;
            dh = img.naturalHeight * fit;
            srcW = img.naturalWidth;
            srcH = img.naturalHeight;
            drawable = img;
          }
        } else if (src?.kind === 'video') {
          const d = getMediaOverlayDrawable(src.id);
          if (d) {
            const lw = d.rotDeg === 90 || d.rotDeg === 270 ? d.h : d.w;
            const lh = d.rotDeg === 90 || d.rotDeg === 270 ? d.w : d.h;
            const fit = Math.min((width * 0.42) / Math.max(1, lw), (height * 0.42) / Math.max(1, lh));
            dw = lw * fit;
            dh = lh * fit;
            srcW = d.w;
            srcH = d.h;
            rotDeg = d.rotDeg;
            drawable = d.source;
          }
        }
      }

      if (drawable) {
        this.uploadSourceTexture(this.mainMediaTex, drawable);
        gl.useProgram(this.clipProgram);
        this.resetClipUniformsNeutral(srcW, srcH, width, height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.mainMediaTex);
        gl.uniform2f(
          this.uClip.uCenterPx,
          kf.x * width + anim.offsetX,
          kf.y * height + anim.offsetY,
        );
        gl.uniform2f(this.uClip.uQuadSizePx, dw, dh);
        gl.uniform1f(
          this.uClip.uRotRad,
          ((kf.rotation + anim.rotationOffset) * Math.PI) / 180,
        );
        gl.uniform2f(
          this.uClip.uScale,
          kf.scale * anim.scale * (ov.flipX ? -1 : 1),
          kf.scale * anim.scale,
        );
        gl.uniform4f(this.uClip.uUvRect, 0, 0, 1, 1);
        gl.uniform1f(this.uClip.uSourceRotDeg, rotDeg);
        gl.uniform1f(this.uClip.uAlpha, clamp(kf.opacity * anim.opacity, 0, 1));
        gl.uniform1f(this.uClip.uBrightness, anim.brightnessBoost);

        if (ov.chromaKey.enabled) {
          const [cr, cg, cb] = hexToRgbNorm(ov.chromaKey.color);
          const sim = (clamp(ov.chromaKey.similarity, 1, 100) / 100) * 0.9;
          const smooth = Math.max(0.02, (clamp(ov.chromaKey.smoothness, 0, 100) / 100) * 0.45);
          gl.uniform1f(this.uClip.uChromaEnabled, 1);
          gl.uniform3f(this.uClip.uChromaColor, cr, cg, cb);
          gl.uniform1f(this.uClip.uChromaSim, sim);
          gl.uniform1f(this.uClip.uChromaSmooth, smooth);
        }

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    // Static Texts cached as full-stage GPU textures (when animation === 'none' & no keyframes)
    const dynamicTexts: TextOverlay[] = [];
    for (const tx of activeTexts) {
      const isStaticText =
        tx.animation === 'none' && !(tx.keyframes && tx.keyframes.length > 0);
      if (!isStaticText) {
        dynamicTexts.push(tx);
        continue;
      }

      const sig = `${width}x${height}|${tx.text}|${tx.x}|${tx.y}|${tx.scale}|${tx.rotation}|${tx.fontFamily}|${tx.fontSize}|${tx.fontWeight}|${tx.color}|${tx.strokeColor}|${tx.strokeWidth}|${tx.bgEnabled}|${tx.bgColor}|${tx.opacity}|${tx.subtitleStyleId}|${tx.gradientEnabled}|${tx.gradientFrom}|${tx.gradientTo}`;
      const cached = this.getStaticOverlayTexture(`txt:${tx.id}`, sig, () => {
        this.overlayLayerCtx.clearRect(0, 0, width, height);
        drawKhmerTextOverlayToCanvas(this.overlayLayerCtx, tx, {
          width,
          height,
          scaleFactor,
          localT: 0,
          x: tx.x,
          y: tx.y,
          scale: tx.scale,
          rotation: tx.rotation,
          kfOpacity: 1,
        });
        return { canvas: this.overlayLayerCanvas, w: width, h: height };
      });

      if (cached) {
        gl.useProgram(this.clipProgram);
        this.resetClipUniformsNeutral(cached.w, cached.h, width, height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, cached.tex);
        gl.uniform2f(this.uClip.uCenterPx, width * 0.5, height * 0.5);
        gl.uniform2f(this.uClip.uQuadSizePx, width, height);
        gl.uniform1f(this.uClip.uRotRad, 0);
        gl.uniform2f(this.uClip.uScale, 1, 1);
        gl.uniform4f(this.uClip.uUvRect, 0, 0, 1, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    // Dynamic overlays / animated texts / shapes rendered cleanly once into overlayLayerCanvas and composited on GPU
    if (dynamicOverlays.length > 0 || activeShapes.length > 0 || dynamicTexts.length > 0) {
      this.overlayLayerCtx.clearRect(0, 0, width, height);

      for (const ov of dynamicOverlays) {
        const localT = Math.max(0, t - ov.startTime);
        const kf = evaluateKeyframes(ov.keyframes, localT, {
          x: ov.x,
          y: ov.y,
          scale: ov.scale,
          rotation: ov.rotation,
          opacity: ov.opacity,
        });
        const anim = evaluateStickerAnimation(ov, localT, scaleFactor);
        let drawable: CanvasImageSource | null = null;
        let dw = 240 * scaleFactor;
        let dh = 240 * scaleFactor;
        if (ov.kind === 'sticker') {
          drawable =
            (ov.customStickerUrl
              ? stickerImages.get(`url:${ov.customStickerUrl}`)
              : ov.stickerId
                ? stickerImages.get(ov.stickerId)
                : undefined) || null;
        } else if (ov.sourceId && sources[ov.sourceId]?.kind === 'image') {
          const img = getImageElement(ov.sourceId);
          if (img) {
            const fit = Math.min(
              (width * 0.42) / Math.max(1, img.naturalWidth),
              (height * 0.42) / Math.max(1, img.naturalHeight),
            );
            dw = img.naturalWidth * fit;
            dh = img.naturalHeight * fit;
            drawable = img;
          }
        } else if (ov.sourceId && sources[ov.sourceId]?.kind === 'video') {
          const d = getMediaOverlayDrawable(ov.sourceId);
          if (d) {
            const lw = d.rotDeg === 90 || d.rotDeg === 270 ? d.h : d.w;
            const lh = d.rotDeg === 90 || d.rotDeg === 270 ? d.w : d.h;
            const fit = Math.min((width * 0.42) / Math.max(1, lw), (height * 0.42) / Math.max(1, lh));
            dw = lw * fit;
            dh = lh * fit;
            drawable = d.source as CanvasImageSource;
          }
        }
        if (drawable) {
          this.overlayLayerCtx.save();
          this.overlayLayerCtx.globalAlpha = clamp(kf.opacity * anim.opacity, 0, 1);
          this.overlayLayerCtx.translate(
            kf.x * width + anim.offsetX,
            kf.y * height + anim.offsetY,
          );
          this.overlayLayerCtx.rotate(
            ((kf.rotation + anim.rotationOffset) * Math.PI) / 180,
          );
          this.overlayLayerCtx.scale(
            kf.scale * anim.scale * (ov.flipX ? -1 : 1),
            kf.scale * anim.scale,
          );
          if (ov.shadowEnabled) {
            this.overlayLayerCtx.shadowColor = ov.shadowColor || 'rgba(0,0,0,0.75)';
            this.overlayLayerCtx.shadowBlur = Math.max(2, (ov.shadowBlur ?? 12) * scaleFactor);
            this.overlayLayerCtx.shadowOffsetY = 3 * scaleFactor;
          }
          this.overlayLayerCtx.drawImage(drawable, -dw / 2, -dh / 2, dw, dh);
          this.overlayLayerCtx.restore();
        }
      }

      for (const sh of activeShapes) {
        const maskImage =
          (sh.shapeMaskSourceId ? getImageElement(sh.shapeMaskSourceId) : null) ||
          (sh.shapeMaskUrl ? options.shapeMaskImages.get(sh.shapeMaskUrl) : null) ||
          null;
        drawShapeItemToCanvas(this.overlayLayerCtx, sh, {
          width,
          height,
          scaleFactor,
          t,
          maskImage:
            maskImage &&
            (!(maskImage instanceof HTMLImageElement) ||
              (maskImage.complete && maskImage.naturalWidth > 0))
              ? maskImage
              : null,
        });
      }

      for (const tx of dynamicTexts) {
        const localT = Math.max(0, t - tx.startTime);
        const kf = evaluateKeyframes(tx.keyframes, localT, {
          x: tx.x,
          y: tx.y,
          scale: tx.scale,
          rotation: tx.rotation,
          opacity: 1,
        });
        drawKhmerTextOverlayToCanvas(this.overlayLayerCtx, tx, {
          width,
          height,
          scaleFactor,
          localT,
          x: kf.x,
          y: kf.y,
          scale: kf.scale,
          rotation: kf.rotation,
          kfOpacity: kf.opacity,
        });
      }

      this.uploadSourceTexture(this.overlayLayerTex, this.overlayLayerCanvas);
      gl.useProgram(this.clipProgram);
      this.resetClipUniformsNeutral(width, height, width, height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.overlayLayerTex);
      gl.uniform2f(this.uClip.uCenterPx, width * 0.5, height * 0.5);
      gl.uniform2f(this.uClip.uQuadSizePx, width, height);
      gl.uniform1f(this.uClip.uRotRad, 0);
      gl.uniform2f(this.uClip.uScale, 1, 1);
      gl.uniform4f(this.uClip.uUvRect, 0, 0, 1, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    gl.bindVertexArray(null);
    return true;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    this.staticTexCache.forEach((entry) => gl.deleteTexture(entry.tex));
    this.staticTexCache.clear();
    gl.deleteTexture(this.mainMediaTex);
    gl.deleteTexture(this.overlayLayerTex);
    gl.deleteTexture(this.blurTexA);
    gl.deleteTexture(this.blurTexB);
    gl.deleteFramebuffer(this.blurFboA);
    gl.deleteFramebuffer(this.blurFboB);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.clipProgram);
    gl.deleteProgram(this.blurProgram);
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    this.canvas.width = 1;
    this.canvas.height = 1;
    this.overlayLayerCanvas.width = 1;
    this.overlayLayerCanvas.height = 1;
  }
}
