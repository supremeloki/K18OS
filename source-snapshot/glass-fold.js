/*
 * K18OS 6.1.6.0 — GlassFold background.
 *
 * A slow, dependency-free WebGL gradient made of glass panes folded over one
 * another (ported from the GradFlow shader). It is decoration only:
 *
 *  - it never receives pointer events and sits behind the whole shell;
 *  - the palette follows the active theme (data-theme on <html>);
 *  - prefers-reduced-motion freezes a single still frame;
 *  - a hidden tab stops the render loop;
 *  - without WebGL the CSS gradient fallback stays in place.
 *
 * The loop reads the live palette each frame, so switching themes never
 * rebuilds the shader program.
 */
(function () {
  'use strict';
  const VERTEX = [
    'attribute vec2 position;',
    'varying vec2 vUv;',
    'void main(){',
    '  vUv = position * 0.5 + 0.5;',
    '  gl_Position = vec4(position, 0.0, 1.0);',
    '}'
  ].join('\n');

  const FRAGMENT = [
    'precision highp float;',
    'uniform float u_time;',
    'uniform vec3 u_color1;',
    'uniform vec3 u_color2;',
    'uniform vec3 u_color3;',
    'uniform float u_scale;',
    'uniform float u_noise;',
    'uniform vec2 u_resolution;',
    'varying vec2 vUv;',
    'float grain(vec2 st){return fract(sin(dot(st, vec2(12.9898, 78.233))) * 43758.5453);}',
    'vec2 centered(vec2 uv){',
    '  vec2 p = uv - 0.5;',
    '  p.x *= u_resolution.x / max(u_resolution.y, 1.0);',
    '  return p;',
    '}',
    'mat2 rot(float a){float s=sin(a);float c=cos(a);return mat2(c,-s,s,c);}',
    'vec3 shade(vec2 uv, float time){',
    '  vec2 q = rot(0.6) * centered(uv) * 2.0 * u_scale;',
    '  float t = time * 0.6;',
    '  float pixel = 2.0 * u_scale / max(u_resolution.y, 1.0);',
    '  vec3 color = mix(u_color2, u_color2 * 0.45, clamp(length(centered(uv)) * 1.3, 0.0, 1.0));',
    '  for(int i = 0; i < 6; i++){',
    '    float fi = float(i);',
    '    float bend = mod(fi, 2.0) * 2.0 - 1.0;',
    '    float crease = (fi - 2.5) * 0.4',
    '      + 0.26 * sin(q.x * (1.05 + 0.12 * fi) + fi * 1.9 + t * (0.25 + 0.05 * fi))',
    '      + 0.1 * bend * q.x * q.x;',
    '    float s = q.y - crease;',
    '    float pane = smoothstep(-pixel, pixel, s);',
    '    float back = max(s, 0.0);',
    '    float body = exp(-back * 1.7);',
    '    float fresnel = exp(-back * 8.0);',
    '    float rim = exp(-back * 80.0);',
    '    float inner = exp(-pow((back - 0.045) / 0.014, 2.0));',
    '    float bloom = exp(-abs(s) * 20.0);',
    '    vec3 tint = mix(u_color1, u_color3, clamp(fresnel * 0.6 + 0.08 + 0.14 * sin(fi * 2.1 + q.x * 0.8 + t * 0.2), 0.0, 1.0));',
    '    vec3 light = tint * pane * (body * 0.42 + fresnel * 0.4)',
    '      + u_color3 * (pane * (rim * 0.6 + inner * 0.12) + bloom * 0.1);',
    '    color += light * (1.0 - color);',
    '  }',
    '  return clamp(color, 0.0, 1.0);',
    '}',
    'void main(){',
    '  vec3 color = shade(vUv, u_time);',
    '  if(u_noise > 0.001){',
    '    float g = grain(vUv * 200.0 + u_time * 0.1);',
    '    color *= 1.0 - u_noise * 0.4 + u_noise * g * 0.4;',
    '  }',
    '  gl_FragColor = vec4(color, 1.0);',
    '}'
  ].join('\n');

  const PALETTES = {
    turquoise: { color1: '#0f3a3a', color2: '#04090b', color3: '#5fe8dd' },
    midnight: { color1: '#142a4a', color2: '#03060d', color3: '#8cc7ff' },
    lime: { color1: '#2a3a14', color2: '#050804', color3: '#d4f78f' },
    crimson: { color1: '#3a0c14', color2: '#080405', color3: '#ff8ea3' },
    light: { color1: '#b9cfd2', color2: '#eef4f5', color3: '#ffffff' }
  };
  const DEFAULT_PALETTE = PALETTES.turquoise;

  function hexToVec3(hex) {
    const h = String(hex || '').replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const n = parseInt(full, 16) || 0;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw new Error('K18OS_GLASS_SHADER:' + gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  function paletteFor(theme) {
    return PALETTES[theme] || DEFAULT_PALETTE;
  }

  function boot() {
    if (document.querySelector('.glass-fold')) return;
    const wrap = document.createElement('div');
    wrap.className = 'glass-fold';
    wrap.setAttribute('aria-hidden', 'true');
    const canvas = document.createElement('canvas');
    canvas.className = 'glass-fold-canvas';
    const scrim = document.createElement('span');
    scrim.className = 'glass-fold-scrim';
    wrap.appendChild(canvas);
    wrap.appendChild(scrim);
    document.body.insertBefore(wrap, document.body.firstChild);

    let gl = null;
    try {
      gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    } catch { gl = null; }
    if (!gl) { document.documentElement.classList.add('glass-fold-fallback'); return; }

    let program = null;
    try {
      program = gl.createProgram();
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('K18OS_GLASS_LINK');
      gl.useProgram(program);
    } catch {
      document.documentElement.classList.add('glass-fold-fallback');
      return;
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uniform = name => gl.getUniformLocation(program, name);
    const u = {
      time: uniform('u_time'),
      color1: uniform('u_color1'),
      color2: uniform('u_color2'),
      color3: uniform('u_color3'),
      scale: uniform('u_scale'),
      noise: uniform('u_noise'),
      resolution: uniform('u_resolution')
    };

    let palette = paletteFor(document.documentElement.dataset.theme || 'turquoise');
    let scale = window.innerWidth < 760 ? 0.62 : 0.78;
    let speed = 0.22;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1 : 1.5);
      const width = Math.max(1, Math.round(window.innerWidth * dpr));
      const height = Math.max(1, Math.round(window.innerHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
    };

    let elapsed = 0;
    let last = null;
    let frame = 0;
    let running = false;
    const FRAME_INTERVAL = 1000 / 30;
    let lastPaint = 0;

    const draw = now => {
      if (last !== null) elapsed += Math.min((now - last) / 1000, 0.1) * speed;
      last = now;
      resize();
      gl.uniform1f(u.time, elapsed);
      gl.uniform3fv(u.color1, hexToVec3(palette.color1));
      gl.uniform3fv(u.color2, hexToVec3(palette.color2));
      gl.uniform3fv(u.color3, hexToVec3(palette.color3));
      gl.uniform1f(u.scale, scale);
      gl.uniform1f(u.noise, 0.06);
      gl.uniform2f(u.resolution, canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const loop = now => {
      // The gradient moves at 0.22x speed, so 30 frames a second look identical
      // to 60 while halving the main-thread and GPU cost on low-end phones.
      if (now - lastPaint >= FRAME_INTERVAL) {
        lastPaint = now;
        draw(now);
      }
      frame = requestAnimationFrame(loop);
    };

    const start = () => {
      if (running || still) return;
      running = true;
      last = null;
      lastPaint = 0;
      frame = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(frame);
      last = null;
    };

    // A still frame is painted synchronously so the backdrop is never blank. The
    // animation itself waits for the load event: running a full-screen shader
    // while the shell boots steals the main thread exactly when LCP is measured.
    draw(performance.now());
    if (still) {
      const repaint = () => { draw(performance.now()); };
      window.addEventListener('resize', repaint, { passive: true });
    } else {
      const startWhenReady = () => { start(); };
      if (document.readyState === 'complete') startWhenReady();
      else window.addEventListener('load', startWhenReady, { once: true });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
      else if (!still) start();
    });

    // Theme switches only swap colours; the shader program is reused.
    const themeObserver = new MutationObserver(() => {
      palette = paletteFor(document.documentElement.dataset.theme || 'turquoise');
      if (still) draw(performance.now());
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    window.addEventListener('resize', () => {
      scale = window.innerWidth < 760 ? 0.62 : 0.78;
      if (still) draw(performance.now());
    }, { passive: true });

    window.K18GlassFold = Object.freeze({
      refresh() { palette = paletteFor(document.documentElement.dataset.theme || 'turquoise'); draw(performance.now()); },
      palette: () => ({ ...palette })
    });
  }

  // The shader is decoration. Compiling it at DOMContentLoaded puts a WebGL
  // program build on the same thread as the first app render, exactly when LCP
  // and TBT are measured. Wait for the load event, then for an idle slice; the
  // CSS gradient fallback is already painted underneath. The timeout keeps a
  // busy tab from postponing the backdrop forever.
  const schedule = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(boot, { timeout: 1800 });
    } else {
      window.setTimeout(boot, 300);
    }
  };
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
})();
