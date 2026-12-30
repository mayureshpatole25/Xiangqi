import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  #include <packing>
  varying vec2 vUv;
  uniform sampler2D image;
  uniform sampler2D distances;
  uniform vec2 clipPlanes;
  uniform float focusDistance;
  uniform float aperture;
  uniform vec2 texel;
  uniform vec2 disc[16];

  float defocus(vec2 uv) {
    float depth = texture2D(distances, uv).r;
    float z = -perspectiveDepthToViewZ(depth, clipPlanes.x, clipPlanes.y);
    return smoothstep(0.48, 2.4, abs(z - focusDistance));
  }

  void main() {
    vec4 color = texture2D(image, vUv);
    float coc = defocus(vUv);
    float radius = coc * aperture;
    if (radius > 0.25) {
      // Rotate a fixed aperture pattern per pixel to break up repeated
      // highlights. No time component, so a paused frame stays still.
      float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      float angle = noise * 6.2831853;
      vec2 r = vec2(cos(angle), sin(angle));
      mat2 rotation = mat2(r.x, r.y, -r.y, r.x);
      vec4 sum = color;
      float total = 1.0;
      for (int i = 0; i < 16; ++i) {
        vec2 p = rotation * disc[i];
        vec2 uv = vUv + p * radius * texel;
        // A sharp sword or helmet must not bleed into the far field.
        float weight = smoothstep(0.0, coc * 0.65, defocus(uv));
        weight *= 1.0 - 0.28 * dot(p, p);
        sum += texture2D(image, uv) * weight;
        total += weight;
      }
      color = mix(color, sum / total, smoothstep(0.25, 1.0, radius));
    }

    // Filter in premultiplied linear light. Apply the scene's exposure
    // and output transform once to the unassociated color, then composite.
    gl_FragColor = vec4(color.rgb / max(color.a, 0.00001), color.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <premultiplied_alpha_fragment>
  }
`;

function createPass(renderer) {
  const gl = renderer.getContext();
  const hdr = renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float');
  const samples = format => gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) ?? [];
  const depthSamples = samples(gl.DEPTH_COMPONENT24);
  const count = samples(hdr ? gl.RGBA16F : gl.RGBA8).find(n => n <= 4 && depthSamples.includes(n));
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    depthTexture: new THREE.DepthTexture(1, 1),
    samples: count ?? 0,
    storeMultisampledDepthBuffer: false,
    storeMultisampledColorBuffer: false,
  });
  const disc = Array.from({ length: 16 }, (_, i) => {
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    return new THREE.Vector2(Math.cos(angle), Math.sin(angle)).multiplyScalar(Math.sqrt((i + .75) / 16));
  });
  const uniforms = {
    image: { value: target.texture },
    distances: { value: target.depthTexture },
    clipPlanes: { value: new THREE.Vector2() },
    focusDistance: { value: 0 },
    aperture: { value: 0 },
    texel: { value: new THREE.Vector2() },
    disc: { value: disc },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    premultipliedAlpha: renderer.getContextAttributes().premultipliedAlpha,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  const triangle = new THREE.Mesh(geometry, material);
  triangle.frustumCulled = false;
  const screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();

  return function render(scene, camera, focusDistance, push) {
    renderer.getDrawingBufferSize(size);
    const scale = Math.min(1, 1300 / Math.max(size.x, size.y));
    const w = Math.max(1, Math.round(size.x * scale));
    const h = Math.max(1, Math.round(size.y * scale));
    target.setSize(w, h);
    uniforms.clipPlanes.value.set(camera.near, camera.far);
    uniforms.focusDistance.value = focusDistance;
    uniforms.texel.value.set(1 / w, 1 / h);
    uniforms.aperture.value = .013 * Math.min(w, h) * Math.min(1, push);

    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(previous);
    }
    renderer.render(triangle, screen);
  };
}

export function createLens(renderer) {
  let pass;
  return function render(scene, camera, focusDistance, push) {
    if (!(push > 0)) return renderer.render(scene, camera);
    pass ??= createPass(renderer);
    pass(scene, camera, focusDistance, push);
  };
}
