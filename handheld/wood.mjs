// Bake the web game's carved set into small, straight-alpha handheld sprites.
// The caller supplies a page on the Xiangqi server so the same module imports,
// including the Three.js import map, work in both renderers.
export async function wood(page,theme) {
  return page.evaluate(async finish => {
    const [THREE, { RoomEnvironment }, { createTable, shadeMap }, { makeFigure }] = await Promise.all([
      import('three'), import('./RoomEnvironment.js'), import('./surfaces.js'), import('./figures.js'),
    ]);
    const rad = THREE.MathUtils.degToRad;
    const scene = new THREE.Scene();
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    const output = document.createElement('canvas');
    const context = output.getContext('2d', { willReadFrequently: true });

    // Match scene.js's soft studio, including the warm reflected rim light.
    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(room, .10);
    scene.environment = environment.texture;
    scene.environmentIntensity = .22;
    room.dispose();
    pmrem.dispose();
    function light(color, power, x, y, z) {
      const source = new THREE.DirectionalLight(color, power);
      source.position.set(x, y, z);
      scene.add(source);
    }
    light(0xfff8ee, 2.2, 8.2, 7.3, 2.1);
    light(0xfff9f3, .76, -2.7, 3.2, 7.2);
    light(0xfff9ed, .52, -6, 1.5, -4.2);

    function view(w, h, originX, originY, scaleX, scaleY, elevation, sampling) {
      output.width = w;
      output.height = h;
      context.imageSmoothingQuality = 'high';
      renderer.setSize(w * sampling, h * sampling, false);
      const camera = new THREE.OrthographicCamera(
        -originX / scaleX, (w - originX) / scaleX,
        originY / scaleY, (originY - h) / scaleY, .1, 50,
      );
      camera.position.set(0, Math.sin(elevation) * 18, Math.cos(elevation) * 18);
      camera.lookAt(0, 0, 0);
      return camera;
    }

    function sprite(camera, feather) {
      const { width: w, height: h } = output;
      renderer.render(scene, camera);
      context.clearRect(0, 0, w, h);
      context.drawImage(renderer.domElement, 0, 0, w, h);
      // Canvas readback converts WebGL's premultiplied pixels to straight RGBA.
      const { data } = context.getImageData(0, 0, w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const alpha = 4 * (y * w + x) + 3;
          if (data[alpha] === 255) continue;
          const distance = Math.min(x, y, w - x - 1, h - y - 1);
          data[alpha] *= THREE.MathUtils.smoothstep(distance, 0, feather);
        }
      }
      let binary = '';
      for (let i = 0; i < data.length; i += 16384) {
        binary += String.fromCharCode(...data.subarray(i, i + 16384));
      }
      return { w, h, rgba: btoa(binary) };
    }

    function centerFootprint(model) {
      // The horse's curved head projects past the asymmetric foot. Anchor
      // its sawn base, independent of which direction the horse is facing.
      const foot = new THREE.Box3();
      const point = new THREE.Vector3();
      model.updateMatrixWorld();
      model.traverse(mesh => {
        if (!mesh.isMesh) return;
        const vertices = mesh.geometry.attributes.position;
        for (let i = 0; i < vertices.count; i++) {
          if (vertices.getY(i) > .01) continue;
          foot.expandByPoint(point.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld));
        }
      });
      foot.getCenter(point);
      model.position.set(-point.x, 0, -point.z);
    }

    try {
      const cabinet = new THREE.Group();
      scene.add(cabinet);
      const table = createTable(cabinet);
      table.finish(finish);
      table.fitRim(false);
      table.openTrays(-.19, false);
      // The veneer is 0.003 units above the case. Put it exactly on the
      // projection plane, with 46 px per file and 45 px per rank.
      cabinet.scale.y = .32;
      cabinet.position.y = -.003 * cabinet.scale.y;
      const angle = rad(73);
      const overhead = view(450, 480, 225, 37 + 4.5 * 45, 46, 45 / Math.sin(angle), angle, 3);
      const assets = { wood: sprite(overhead, 6) };
      scene.remove(cabinet);

      // Use a slightly lower elevation to retain the silhouettes and limit
      // the projected height to a single rank, even for the tall king.
      const camera = view(62, 76, 31, 49, 44.5, 40, rad(58), 4);
      const shade = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), new THREE.MeshBasicMaterial({
        map: shadeMap(false), transparent: true, depthWrite: false, opacity: .64,
      }));
      shade.rotation.x = -Math.PI / 2;
      shade.position.y = -.002;
      scene.add(shade);
      for (const side of ['black', 'white']) {
        const sign = side === 'white' ? -1 : 1;
        for (const type of 'rheakcp') {
          const model = makeFigure(type, table.pieces[side], table.dark);
          const yaw = { h: 64, c: 30, e: 15 }[type];
          model.rotation.y = rad(yaw ? sign * yaw : -24);
          if ('kar'.includes(type)) model.scale.y = .85;
          if (type === 'h') {
            model.scale.x = model.scale.z = .9;
            centerFootprint(model);
          }
          scene.add(model);
          assets[side[0] + type] = sprite(camera, 9);
          scene.remove(model);
          model.traverse(node => node.geometry?.dispose());
        }
      }
      return Object.fromEntries(Object.entries(assets).map(([k,v])=>[finish+'_'+k,v]));
    } finally {
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  },theme);
}
