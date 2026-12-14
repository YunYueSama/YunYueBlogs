// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile. Adapted for browser workers on 2026-12-14. See ../index.html.
const PARTICLE_COUNT = 150;

const VERTEX_SHADER = `
attribute float a_index;
uniform vec2 u_resolution;
uniform float u_time;
varying float v_color_type;
varying float v_intensity_base;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void main() {
  float seed = a_index * 123.456;

  float speed_rand = hash2(vec2(seed, 1.1));
  float size_rand = hash2(vec2(seed, 2.2));
  float y_rand = hash2(vec2(seed, 3.3));
  float x_rand = hash2(vec2(seed, 4.4));
  float blink_rand = hash2(vec2(seed, 5.5));
  float color_type_rand = hash2(vec2(seed, 6.6));

  float aspect = u_resolution.x / u_resolution.y;
  float speed = 0.008 + speed_rand * 0.024;
  float size = 0.0006 + 0.0032 * pow(size_rand, 3.8);

  float y = -0.45 + y_rand * 0.9;

  float margin = 0.05;
  float width = aspect + margin * 2.0;
  float x = fract(x_rand + u_time * speed);
  x = x * width - (aspect * 0.5 + margin);

  float wave = sin(u_time * 0.3 + y_rand * 6.283) * 0.005;

  float ndc_x = x / (aspect * 0.5);
  float ndc_y = (y + wave) / 0.5;

  gl_Position = vec4(ndc_x, ndc_y, 0.0, 1.0);

  // Point size in pixels.
  float pointSize = size * u_resolution.y * 3.5;
  gl_PointSize = max(2.0, pointSize);

  float blink = 0.3 + 0.7 * sin(u_time * (1.0 + blink_rand * 2.5) + x_rand * 6.283);
  v_intensity_base = blink;
  v_color_type = color_type_rand;
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
uniform vec3 u_particle_color;
uniform vec3 u_particle_accent_color;

varying float v_color_type;
varying float v_intensity_base;

void main() {
  vec2 pc = gl_PointCoord - 0.5;
  float dist = length(pc);

  float alpha = smoothstep(0.5, 0.1, dist) * v_intensity_base;
  if (alpha < 0.01) discard;

  vec3 baseColor = v_color_type > 0.90 ? u_particle_accent_color : u_particle_color;

  // Pre-multiplied alpha blending
  gl_FragColor = vec4(baseColor * alpha, alpha);
}
`;


// SoraBackground.tsx shaders with native WebGL instead of twgl.
export function createStars(canvas) {
  const gl = canvas.getContext('webgl', {antialias:false, alpha:false, powerPreference:'low-power'});
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX_SHADER],[gl.FRAGMENT_SHADER,FRAGMENT_SHADER]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,text);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Star shader unavailable');
  canvas.addEventListener('webglcontextlost', () => postMessage({failed:true}));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({length:PARTICLE_COUNT}, (_,i)=>i), gl.STATIC_DRAW);
  const index = gl.getAttribLocation(program,'a_index');
  gl.enableVertexAttribArray(index);
  gl.vertexAttribPointer(index, 1, gl.FLOAT, false, 0, 0);
  const uniform = name => gl.getUniformLocation(program, name);
  const resolution = uniform('u_resolution'), clock = uniform('u_time');
  gl.uniform3f(uniform('u_particle_color'),.96,.98,1);
  gl.uniform3f(uniform('u_particle_accent_color'),.63,.8,1);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return time => {
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(resolution, canvas.width, canvas.height);
    gl.uniform1f(clock,time);
    gl.drawArrays(gl.POINTS,0,PARTICLE_COUNT);
  };
}
