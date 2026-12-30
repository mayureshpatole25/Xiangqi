import * as THREE from 'three';

const V = (...v) => new THREE.Vector3(...v);
const {smoothstep, lerp} = THREE.MathUtils;
const between = (lo,hi) => lerp(lo,hi,Math.random());

// Break the actual sculpture into clusters of nearby faces. Work on a
// clone in board coordinates so the original can reappear in its tray.
function fracture(model, yaw) {
  const copy = model.clone();
  copy.rotation.y = yaw;
  copy.updateMatrixWorld();
  const chunks = new Map();
  const normalMatrix = new THREE.Matrix3();
  const vertices = [V(),V(),V()], normal = V();
  copy.traverse(node => {
    if (!node.isMesh) return;
    const {index,attributes:{position,uv,normal:n}} = node.geometry;
    const count = index ? index.count : position.count;
    normalMatrix.getNormalMatrix(node.matrixWorld);
    for (let start=0;start<count;start+=3) {
      for (let i=0;i<3;i++) vertices[i].fromBufferAttribute(position,index ? index.getX(start+i) : start+i).applyMatrix4(node.matrixWorld);
      const [a,b,c] = vertices;
      const key = Math.floor((a.x+b.x+c.x)*1.7)+100*Math.floor((a.z+b.z+c.z)*1.7)+
        10000*Math.floor((a.y+b.y+c.y)*1.8);
      if (!chunks.has(key)) chunks.set(key,{pos:[],norm:[],coords:[],materials:new Map()});
      const block = chunks.get(key);
      block.materials.set(node.material,(block.materials.get(node.material)||0)+1);
      for (let i=0;i<3;i++) {
        const k = index ? index.getX(start+i) : start+i;
        const p = vertices[i];
        block.pos.push(p.x,p.y,p.z);
        normal.fromBufferAttribute(n,k).applyMatrix3(normalMatrix).normalize();
        block.norm.push(normal.x,normal.y,normal.z);
        block.coords.push(uv?.getX(k) || 0,uv?.getY(k) || 0);
      }
    }
  });
  const result = [];
  for (const {pos,norm,coords,materials} of chunks.values()) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2));
    geometry.computeBoundingBox();
    const center = geometry.boundingBox.getCenter(V());
    geometry.center();
    const mat = [...materials.entries()].sort((a,b)=>b[1]-a[1])[0][0];
    const mesh = new THREE.Mesh(geometry,mat);
    result.push({mesh,center,spin:V(between(-9,9),between(-9,9),between(-9,9))});
  }
  return result;
}

function spriteMap(smoke) {
  const canvas = document.createElement('canvas');
  const n = canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  for (let i=0;i<(smoke?100:1);i++) {
    const angle = Math.random()*Math.PI*2;
    const r = smoke ? Math.random()*41 : 0;
    const x = 64+Math.cos(angle)*r, y = 64+Math.sin(angle)*r;
    const s = smoke ? between(7,25) : 64;
    const g = ctx.createRadialGradient(x,y,0,x,y,s);
    g.addColorStop(0,smoke?'#ffffff59':'#ffffffff');
    g.addColorStop(.36,smoke?'#dedede32':'#ffcf8650');
    g.addColorStop(1,'#ffffff00');
    ctx.fillStyle=g;
    ctx.fillRect(x-s,y-s,2*s,2*s);
  }
  return new THREE.CanvasTexture(canvas);
}

export function createImpact(scene) {
  const light = new THREE.PointLight(0xffb56d,0,2.8,1.6);
  const dust = spriteMap(true);
  const spark = spriteMap(false);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({map:spark,blending:THREE.AdditiveBlending,depthWrite:false}));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.085,20,16),
    new THREE.MeshStandardMaterial({color:0x432114,metalness:.85,roughness:.24,emissive:0x631707}));
  const streaks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),new THREE.MeshBasicMaterial({
    color:0xffc579, blending:THREE.AdditiveBlending, transparent:true, depthWrite:false,
  }),48);
  streaks.frustumCulled = false;
  const temp = new THREE.Object3D();
  const puffs = Array.from({length:18},()=>new THREE.Sprite(new THREE.SpriteMaterial({map:dust,
    color:Math.random()<.55?0x8d9aa5:0xc6cad0,depthWrite:false,transparent:true})));

  function prepare(model,origin,axis,yaw) {
    const cloud = new THREE.Group();
    scene.add(cloud);
    cloud.position.copy(origin);
    const debris = fracture(model,yaw);
    const sideways = V(axis.z,0,-axis.x);
    const drift = () => axis.clone().multiplyScalar(between(.38,2.54)).addScaledVector(sideways,between(-1.6,1.6));
    for (const f of debris) {
      f.velocity = drift().addScaledVector(f.center,1.9);
      f.velocity.y = between(-.25,2.14);
      f.floor = between(.012,.067);
      f.land = (f.velocity.y+Math.sqrt(f.velocity.y**2+18*Math.max(0,f.center.y-f.floor)))/9;
      cloud.add(f.mesh);
    }
    const embers = Array.from({length:48},()=>{
      const velocity = drift().multiplyScalar(2);
      velocity.y=between(-1.6,3.6);
      return velocity;
    });
    const smoke = puffs.map((sprite,i)=>{
      const velocity = drift().multiplyScalar(.48);
      velocity.y = between(.18,1.47);
      return {sprite,velocity,birth:i<4?0:between(0,.14),scale:between(.62,1.4)};
    });
    cloud.add(...puffs,glow,ball,streaks);
    cloud.visible = false;
    const contact = V(0,.68,0).addScaledVector(axis,-.15);
    function animate(ms,flight,range) {
      const time = ms/1000;
      const firing = time<0 && flight>=0;
      const explosion = time>=0;
      cloud.visible = explosion || firing;
      if (!cloud.visible) return;
      const muzzle = V(0,.78,0).addScaledVector(axis,.43-range);
      ball.visible = firing;
      if (firing) {
        ball.position.copy(muzzle).lerp(contact,flight);
        ball.position.y += 4*flight*(1-flight)*1.1;
      }
      const flash = firing ? Math.exp(-flight*9) : Math.exp(-time*19);
      glow.position.copy(firing ? muzzle : contact);
      glow.scale.setScalar(.22+flash*1.32);
      glow.material.opacity = flash;
      light.intensity = flash * 4.7;
      light.position.copy(glow.position).add(origin).addScaledVector(axis,firing ? .18 : -.2);
      for (const f of debris) {
        f.mesh.visible = explosion;
        if (!explosion) continue;
        const t = Math.min(f.land,time);
        f.mesh.position.copy(f.center).addScaledVector(f.velocity,t);
        f.mesh.position.y -= 4.5*t*t;
        if (time>t) {
          f.mesh.position.addScaledVector(f.velocity,.085*(1-Math.exp(-7*(time-t))));
          f.mesh.position.y = f.floor;
        }
        f.mesh.rotation.set(f.spin.x*t,f.spin.y*t,f.spin.z*t);
        f.mesh.scale.setScalar(1-smoothstep(time,.52,.88));
      }
      for (const {sprite,velocity,birth,scale} of smoke) {
        const t = (firing?flight*.26:time)-birth;
        sprite.visible = t>=0 && t<.78;
        if (!sprite.visible) continue;
        sprite.position.copy(firing ? muzzle : contact).addScaledVector(velocity,t);
        sprite.material.rotation = velocity.x + t*velocity.z;
        sprite.scale.setScalar((.25+Math.sqrt(t)*1.66)*scale);
        sprite.material.opacity = (firing ? .23 : .27)*(1-smoothstep(t,.035,.78));
      }
      streaks.visible = explosion && time<.51;
      if (streaks.visible) {
        for(let i=0;i<embers.length;i++) {
          const velocity=embers[i];
          temp.position.copy(contact).addScaledVector(velocity,time);
          temp.position.y-=5*time*time;
          temp.scale.set(.005,.005,temp.position.y>0 ? .042 : 0);
          temp.lookAt(temp.position.clone().add(velocity).add(V(0,-10*time,0)));
          temp.updateMatrix();
          streaks.setMatrixAt(i,temp.matrix);
        }
        streaks.material.opacity = 1-smoothstep(time,.072,.51);
        streaks.instanceMatrix.needsUpdate=true;
      }
    }
    return {animate, dispose(){
      light.intensity=0;
      scene.remove(cloud);
      cloud.clear();
      for (const f of debris) f.mesh.geometry.dispose();
    }};
  }
  return {light,prepare};
}
