// The Gaussian impulse in WAVE adapts SPLAT_FRAG from Wellspring.
// See WELLSPRING-LICENSE.txt and credits.html for source and modifications.
const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 xy = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = xy;
  gl_Position = vec4(xy * 2.0 - 1.0, 0.0, 1.0);
}`;

const WAVE = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 state;
uniform sampler2D field;
uniform vec2 texel, point;
uniform float aspect, strength;
void main() {
  vec2 old = texture(field, uv).rg;
  float neighbors = texture(field, uv - vec2(texel.x, 0)).r
    + texture(field, uv + vec2(texel.x, 0)).r
    + texture(field, uv - vec2(0, texel.y)).r
    + texture(field, uv + vec2(0, texel.y)).r;
  float height = (2.0 * old.r - old.g + .24 * (neighbors - 4.0 * old.r)) * .974;
  vec2 d = uv - point;
  d.x *= aspect;
  float splat = exp(-dot(d, d) / .00015) * strength;
  state = vec4(height + splat, old.r, 0., 1.);
}`;

const DISPLAY = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D field, photograph;
uniform vec2 texel, cover, origin, refraction;
uniform vec3 mistNear, mistFar;
void main() {
  vec2 slope = vec2(
    texture(field, uv + vec2(texel.x, 0)).r - texture(field, uv - vec2(texel.x, 0)).r,
    texture(field, uv + vec2(0, texel.y)).r - texture(field, uv - vec2(0, texel.y)).r
  );
  vec2 imageUV = (uv + slope * refraction) * cover + origin;
  vec3 scene = texture(photograph, imageUV).rgb;
  // Bruno Simon's Fog.js viewport radial TSL mix, translated to GLSL.
  float radialDistance = length(uv - vec2(.68, .53));
  float mistBlend = smoothstep(.05, .74, radialDistance);
  vec3 mist = mix(mistNear, mistFar, mistBlend);
  float crest = max(0., dot(slope, vec2(.2, -.8)));
  color = vec4(mix(scene, mist, clamp(crest * .65, 0., .13)), 1.);
}`;

const canvas = document.querySelector("#ripple");
const hero = document.querySelector(".hero");
const still = document.querySelector(".hero-still");
const control = document.querySelector("#wake");
const motion = matchMedia("(prefers-reduced-motion: reduce)");

function createSurface() {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
  if (!gl || !gl.getExtension("EXT_color_buffer_float")) return null;
  const resources = [];

  function resource(name, ...args) {
    const item = gl["create" + name](...args);
    resources.push(() => gl["delete" + name](item));
    return item;
  }

  function release() {
    for (const remove of resources.splice(0).reverse()) remove();
  }

  function program(fragment, names) {
    const linked = resource("Program");
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = resource("Shader", type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(linked, shader);
    }
    gl.linkProgram(linked);
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(linked));
    return { linked, uniforms: Object.fromEntries(names.map(name => [name, gl.getUniformLocation(linked, name)])) };
  }

  function texture(filter) {
    const value = resource("Texture");
    gl.bindTexture(gl.TEXTURE_2D, value);
    for (const param of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, param, filter);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    return value;
  }

  try {
    const wave = program(WAVE, ["field", "texel", "point", "aspect", "strength"]);
    const display = program(DISPLAY, ["field", "photograph", "texel", "cover", "origin", "refraction", "mistNear", "mistFar"]);
    const photo = texture(gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, still);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

    const palette = getComputedStyle(hero);
    const colorFromCSS = name => palette.getPropertyValue(name).trim().slice(1).match(/../g)
      .map(channel => Number.parseInt(channel, 16) / 255);
    const mistNear = colorFromCSS("--mist-near");
    const mistFar = colorFromCSS("--mist-far");

    const small = matchMedia("(max-width: 740px)");
    const grid = small.matches ? 104 : 176;
    const texel = 1 / grid;
    const fields = [0, 1].map(() => {
      const image = texture(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, grid, grid, 0, gl.RGBA, gl.HALF_FLOAT, null);
      const target = resource("Framebuffer");
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("Wave buffer unavailable");
      return { image, target };
    });

    let fieldIndex = 0;
    let aspect = 1;
    let center = .5;
    let cover = [1, 1];
    let animation = 0;
    let deadline = 0;
    let lastStep = 0;
    let lastPointer = 0;
    let impulse = [0, 0, 0];
    let inView = false;

    function bind(unit, value) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, value);
    }

    function resize() {
      const { clientWidth: width, clientHeight: height } = hero;
      if (!width || !height) return;
      const ratio = Math.min(devicePixelRatio, small.matches ? 1 : 1.5, 1850 / width);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      aspect = width / height;
      const sourceAspect = still.naturalWidth / still.naturalHeight;
      cover = [Math.min(1, aspect / sourceAspect), Math.min(1, sourceAspect / aspect)];
      center = Number(getComputedStyle(hero).getPropertyValue("--ocean-x"));
    }

    function render(now) {
      animation = 0;
      if (!inView || document.hidden || motion.matches || now >= deadline) {
        canvas.hidden = true;
        return;
      }

      if (!lastStep || now - lastStep >= 15) {
        const current = fields[fieldIndex];
        const next = fields[1 - fieldIndex];
        const waveU = wave.uniforms;
        gl.bindFramebuffer(gl.FRAMEBUFFER, next.target);
        gl.viewport(0, 0, grid, grid);
        gl.useProgram(wave.linked);
        bind(0, current.image);
        gl.uniform1i(waveU.field, 0);
        gl.uniform2f(waveU.texel, texel, texel);
        gl.uniform2f(waveU.point, impulse[0], impulse[1]);
        gl.uniform1f(waveU.aspect, Math.max(.65, aspect));
        gl.uniform1f(waveU.strength, impulse[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        fieldIndex = 1 - fieldIndex;
        impulse = [0, 0, 0];
        lastStep = now;
      }

      const displayU = display.uniforms;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(display.linked);
      bind(0, fields[fieldIndex].image);
      bind(1, photo);
      gl.uniform1i(displayU.field, 0);
      gl.uniform1i(displayU.photograph, 1);
      gl.uniform2f(displayU.texel, texel, texel);
      gl.uniform2f(displayU.cover, ...cover);
      gl.uniform2f(displayU.origin, (1 - cover[0]) * center, (1 - cover[1]) * .5);
      gl.uniform2f(displayU.refraction, .028 / Math.max(aspect, 1), .028);
      gl.uniform3f(displayU.mistNear, ...mistNear);
      gl.uniform3f(displayU.mistFar, ...mistFar);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.hidden = false;
      animation = requestAnimationFrame(render);
    }

    function stop() {
      cancelAnimationFrame(animation);
      animation = 0;
      canvas.hidden = true;
      impulse = [0, 0, 0];
    }

    function splash(x, y, strength) {
      if (!inView || document.hidden || motion.matches) return;
      impulse = [x, y, strength];
      deadline = performance.now() + 2400;
      if (!animation) animation = requestAnimationFrame(render);
    }

    function pointer(event) {
      if (event.pointerType !== "mouse" || event.target.closest("a, button")) return;
      const now = performance.now();
      if (now - lastPointer < 140) return;
      const rect = hero.getBoundingClientRect();
      const y = 1 - (event.clientY - rect.top) / rect.height;
      if (y > .58) return;
      lastPointer = now;
      splash((event.clientX - rect.left) / rect.width, y, .11);
    }

    const events = new AbortController();
    const options = { signal: events.signal };
    const sizeObserver = new ResizeObserver(resize);
    const viewObserver = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (!inView) stop();
    });
    hero.addEventListener("pointermove", pointer, options);
    control.addEventListener("click", () => splash(.67, .34, .61), options);
    document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); }, options);
    motion.addEventListener("change", () => { control.hidden = motion.matches; if (motion.matches) stop(); }, options);
    function dispose() {
      stop();
      events.abort();
      sizeObserver.disconnect();
      viewObserver.disconnect();
      release();
      control.hidden = true;
    }
    window.addEventListener("pagehide", event => { if (!event.persisted) dispose(); else stop(); }, options);
    canvas.addEventListener("webglcontextlost", dispose, options);
    resize();
    sizeObserver.observe(hero);
    viewObserver.observe(hero);
    return true;
  } catch (error) {
    console.debug("Ocean rendering unavailable:", error);
    release();
    return null;
  }
}

if (!motion.matches) {
  try {
    await still.decode();
    if (createSurface()) control.hidden = false;
  } catch {
    // The static image and all navigation remain available.
  }
}

