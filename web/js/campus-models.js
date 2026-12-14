// Photo-reference campus assets. Uses the existing Three.js instance and the existing
// placed footprints; never changes the campus directory, route graph or GPS.
import * as THREE from 'three';


const ROOT = '/models/campus-v2/';
// Nominal width/depth in local X/Z, model height; derived from the exported manifest.
const MODELS = {
  'plernfae-cafe':[19.01,11.905,7.437],
  'activity-building':[24.5,63.9,13.399], 'ict-building':[28,48,18.037],
  'building-10':[29,36,16.377], 'food-nutrition':[45,16,8.14],
  'machine-shop':[55.3,26.7,15.5], 'building-8':[54.4,26.5,14.15],
  'personnel-registration':[30,10,4.53], 'commerce':[46.6,14.6,14],
  'building-85':[37.5,14,14.22], 'general-subjects':[51,15.5,15.497],
  'home-economics':[43,15,14.02], 'ivec-central-5':[26,15.8,11.02],
  'electronics-it':[56.5,14.3,14.24], 'mech-auto':[24,37,15.777],
};
// The landmark is scenery, with no destination ID.
export function campusModelId(p) {
  if (!p || p.open || p.roofOnly || p.parking) return null;
  const ids = p.ids || [];
  if (ids.length === 2 && ids.includes('electrical-construction') && ids.includes('construction-workshop')) return 'building-8';
  return ids.length === 1 && Object.hasOwn(MODELS, ids[0]) ? ids[0] : null;
}

function distanceToRoad(x,z,roads) {
  let best=Infinity;
  for (const road of roads) {
    const path=road.path;
    if (!path || path.length<2) continue;
    for (let i=1;i<path.length;i++) {
      const [ax,az]=path[i-1], [bx,bz]=path[i];
      const dx=bx-ax,dz=bz-az;
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
      best=Math.min(best,Math.hypot(x-ax-t*dx,z-az-t*dz));
    }
  }
  return best;
}
// Exported assets are Y-up, front +Z. Match long and short axes to the original
// minimum-area rectangle. Front facing is provisional, inferred from nearby roads.
// Building 8's +X side must face its construction department pin.
export function fitCampusModel(p,box,id,roads=[]) {
  const [w,d]=MODELS[id];
  let u=box.u.slice(),v=box.v.slice(), width=2*box.a, depth=2*box.b;
  if(w<d) { [u,v]=[v,[-u[0],-u[1]]]; [width,depth]=[depth,width]; }
  const [x,z]=box.c;
  let flip=false;
  if(id==='building-8') {
    const a=p.pins?.find(q=>q.id==='electrical-construction');
    const b=p.pins?.find(q=>q.id==='construction-workshop');
    if(a&&b) flip=(b.x-a.x)*u[0]+(b.z-a.z)*u[1]<0;
  } else {
    const m=depth/2;
    flip=distanceToRoad(x-v[0]*m,z-v[1]*m,roads)<distanceToRoad(x+v[0]*m,z+v[1]*m,roads);
  }
  if(id==='ivec-central-5'||id==='personnel-registration') flip=!flip;
  // Face the walkway at the east end of Building 1.
  if(id==='plernfae-cafe') flip=v[0]<0;
  // The machine shop sign faces the inner road, independent of nearest-road ties.
  if(id==='machine-shop') flip=v[0]>0;
  if(flip) u=u.map(n=>-n);
  if(![x,z,width,depth,...u].every(Number.isFinite)||width<=0||depth<=0) return null;
  return {x,z,width,depth,rotation:-Math.atan2(u[1],u[0])};
}

// This deliberately narrow parser handles only the generated uncompressed GLB 2.0
// collection (flat mesh nodes, indexed triangles, PNG/JPEG base color textures).
// Unsupported or invalid files fail safely to the existing procedural buildings.
export function parseCampusGLB(buffer) {
  const dv=new DataView(buffer);
  if(buffer.byteLength<28 || dv.getUint32(0,true)!==0x46546c67 || dv.getUint32(4,true)!==2 || dv.getUint32(8,true)!==buffer.byteLength) throw Error('Invalid GLB header');
  const n=dv.getUint32(12,true), binStart=28+n;
  if(binStart>buffer.byteLength || dv.getUint32(16,true)!==0x4e4f534a || dv.getUint32(24+n,true)!==0x004e4942 || binStart+dv.getUint32(20+n,true)>buffer.byteLength) throw Error('Invalid GLB chunks');
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n)));
  if(doc.extensionsRequired?.length || doc.buffers?.length!==1 || doc.buffers[0].uri || doc.nodes?.some(v=>v.matrix||v.rotation||v.translation||v.scale)) throw Error('Unsupported GLB layout');
  const binLength=dv.getUint32(20+n,true);
  function view(i){
    const v=doc.bufferViews[i];const offset=v?.byteOffset||0;
    if(!v||v.buffer!==0||offset<0||v.byteLength<0||offset+v.byteLength>binLength)throw Error('Invalid buffer view');
    return {v,offset:binStart+offset};
  }
  function accessor(i){
    const a=doc.accessors[i];if(!a||a.sparse||a.normalized)throw Error('Unsupported accessor');
    const {v,offset}=view(a.bufferView),size={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
    const Type={5125:Uint32Array,5123:Uint16Array,5121:Uint8Array,5126:Float32Array}[a.componentType];
    if(!size||!Type||!Number.isSafeInteger(a.count)||a.count<0||v.byteStride&&v.byteStride!==size*Type.BYTES_PER_ELEMENT)throw Error('Unsupported accessor type');
    const start=a.byteOffset||0,bytes=a.count*size*Type.BYTES_PER_ELEMENT;
    if(start<0||start+bytes>v.byteLength)throw Error('Accessor out of bounds');
    return {data:new Type(buffer.slice(offset+start,offset+start+bytes)),size};
  }
  function imageBlob(i){const img=doc.images[i];if(!img||img.uri||!['image/png','image/jpeg'].includes(img.mimeType))throw Error('Unsupported image');const {v,offset}=view(img.bufferView);return new Blob([new Uint8Array(buffer,offset,v.byteLength)],{type:img.mimeType});}
  return {doc,accessor,imageBlob};
}

function disposeModel(group){
  const geometries=new Set(), materials=new Set(), textures=new Set();
  group.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of (Array.isArray(o.material)?o.material:[o.material])) if(m)materials.add(m);});
  for(const m of materials){if(m.map)textures.add(m.map);m.dispose();}
  for(const t of textures)t.dispose(); for(const g of geometries)g.dispose();group.removeFromParent();
}

async function loadModel(id,signal){
  const response=await fetch(ROOT+id+'.glb'+(id.startsWith('campus-landmark')?'?v=jade1':''),{signal,cache:'force-cache'});
  if(!response.ok)throw Error('Asset HTTP '+response.status);
  const {doc,accessor,imageBlob}=parseCampusGLB(await response.arrayBuffer());
  const group=new THREE.Group(), mats=[], textures=[];
  try{
    for(const def of doc.textures||[]){
      if(signal.aborted)throw Error('Cancelled');
      const url=URL.createObjectURL(imageBlob(def.source));
      try{
        const t=await new THREE.TextureLoader().loadAsync(url);
        t.colorSpace=THREE.SRGBColorSpace;t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=2;t.needsUpdate=true;textures.push(t);
      }finally{URL.revokeObjectURL(url);}
    }
    for(const def of doc.materials||[]){
      const p=def.pbrMetallicRoughness||{},f=p.baseColorFactor||[1,1,1,1];
      const m=new THREE.MeshStandardMaterial({color:new THREE.Color().setRGB(f[0],f[1],f[2]),map:p.baseColorTexture?textures[p.baseColorTexture.index]:null,roughness:p.roughnessFactor??1,metalness:p.metallicFactor??0,side:def.doubleSided?THREE.DoubleSide:THREE.FrontSide});
      m.userData.baseColor=m.color.clone();mats.push(m);
    }
    for(const def of doc.meshes||[]) for(const p of def.primitives||[]){
      if(p.mode!==undefined&&p.mode!==4)throw Error('Unsupported primitive');
      const material=mats[p.material];if(!material)throw Error('Missing material');
      const g=new THREE.BufferGeometry();
      try{
        for(const [key,name] of [['POSITION','position'],['NORMAL','normal'],['TEXCOORD_0','uv'],['COLOR_0','color']]){
          if(p.attributes[key]===undefined)continue;
          const a=accessor(p.attributes[key]);g.setAttribute(name,new THREE.BufferAttribute(a.data,a.size));
        }
        if(!g.attributes.position)throw Error('Missing vertices');
        if(p.indices!==undefined){const a=accessor(p.indices);g.setIndex(new THREE.BufferAttribute(a.data,1));}
        if(g.attributes.color)material.vertexColors=true;
        if(!g.attributes.normal)g.computeVertexNormals();
        g.computeBoundingBox();g.computeBoundingSphere();
        const mesh=new THREE.Mesh(g,material);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
      }catch(e){g.dispose();throw e;}
    }
    if(!group.children.length)throw Error('Empty GLB');
    if(signal.aborted)throw Error('Cancelled');
    return group;
  }catch(e){disposeModel(group);for(const m of mats)m.dispose();for(const t of textures)t.dispose();throw e;}
}

export function cancelCampusModels(scene){
  scene.campusModelsAbort?.abort();
  if(scene.landmark){disposeModel(scene.landmark);scene.landmark=null;}
  for(const visual of scene.visuals||[]) if(visual.detailModel){disposeModel(visual.detailModel);visual.detailModel=null;}
}

export function paintDetailedModel(visual,active,dim,glow,night){
  visual.detailModel?.traverse(o=>{if(!o.isMesh)return;const m=o.material;m.color.copy(m.userData.baseColor);if(night)m.color.lerp(night,.28);if(dim)m.color.multiplyScalar(.86);m.emissive.copy(active?glow:new THREE.Color(0));m.emissiveIntensity=active ? .055 : 0;});
}

export function shrineFit(project) {
  // Centre of the roundabout in campusFootprints. Face the gate approach.
  const [x,z] = project(13.41979985,100.01043075);
  return {x,z,width:8.8,depth:6.5,rotation:Math.PI+.27};
}

export function loadCampusModels(scene,orientedBox,roads=[]){
  const controller=new AbortController();scene.campusModelsAbort=controller;
  const signal=controller.signal;
  const jobs=[];
  for(const visual of scene.visuals){
    const id=campusModelId(visual.placed);if(!id)continue;
    const fit=fitCampusModel(visual.placed,orientedBox(visual.placed.poly),id,roads);if(!fit)continue;
    // Labels are created synchronously by map3d.js, so reserve the taller of the
    // original and replacement roofs. Do not change the actual lat/lng or route nodes.
    visual.placed.anchor.y=Math.max(visual.placed.anchor.y,MODELS[id][2]+.2);
    jobs.push({visual,id,fit});
  }
  jobs.unshift({id:'campus-landmark',fit:shrineFit(scene.project)});
  let next=0;
  async function worker(){
    while(next<jobs.length&&!signal.aborted){
      const {visual,id,fit}=jobs[next++];
      let model;
      try{
        model=await loadModel(id,signal);
        if(signal.aborted||(visual&&!scene.visuals.includes(visual))){disposeModel(model);continue;}
        const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
        if(![size.x,size.y,size.z].every(n=>Number.isFinite(n)&&n>.01))throw Error('Bad model dimensions');
        // Fit the entire mesh, including overhangs and stairs, inside the old envelope.
        // Keep the modeled elevation, not the generic floor-count estimate.
        const wrapper=new THREE.Group();wrapper.position.set(fit.x,.16,fit.z);wrapper.rotation.y=fit.rotation;
        wrapper.scale.set(fit.width/size.x,1,fit.depth/size.z);
        model.position.set(-center.x,-box.min.y,-center.z);wrapper.add(model);
        if(!visual){
          wrapper.position.y=.12;
          wrapper.userData.overview=model;
          wrapper.userData.request=async()=>{
            try {
              const detail=await loadModel('campus-landmark-detail',signal);
              if(signal.aborted||scene.landmark!==wrapper){disposeModel(detail);return;}
              detail.position.copy(model.position);
              detail.visible=false;
              wrapper.add(detail);
              wrapper.userData.detail=detail;
              scene.invalidate();
            } catch(e) {
              if(!signal.aborted)console.warn('[campus-model] using overview shrine',e);
            }
          };
          scene.landmark=wrapper;
          scene.buildingGroup.add(wrapper);
          scene.renderer.shadowMap.needsUpdate=true;
          scene.invalidate();
          continue;
        }
        wrapper.traverse(o=>{if(o.isMesh)o.userData.ids=visual.placed.ids;});
        // Remove only this building's existing procedural geometry (and its local
        // decorative fallback). The route, ground, and all other buildings stay intact.
        for(const child of [...visual.mesh.children]){
          child.traverse(o=>{if(o.isInstancedMesh)o.dispose();o.geometry?.dispose();for(const m of (Array.isArray(o.material)?o.material:[o.material]))m?.dispose();});
          child.removeFromParent();
        }
        visual.mesh.add(wrapper);visual.detailModel=wrapper;visual.edges=[];
        visual.placed.anchor.y = size.y + wrapper.position.y;
        if(scene.renderer.shadowMap.enabled)scene.renderer.shadowMap.needsUpdate=true;
        scene.paintSelection();scene.invalidate();
      }catch(e){if(model&&!visual?.detailModel)disposeModel(model);if(!signal.aborted)console.warn('[campus-model] failed to load '+id,e);}
    }
  }
  // Concurrent downloads are bounded; map controls never wait for the assets.
  return Promise.all(Array.from({length:Math.min(3,jobs.length)},worker));
}
