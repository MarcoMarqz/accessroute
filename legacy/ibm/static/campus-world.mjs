import {ribbon} from './scene-data.mjs';

const pathColor=kind=>['residential','service','tertiary','secondary','unclassified','living_street'].includes(kind)?'#b9c1bd':kind==='steps'?'#c6b39a':'#ece5d3';
const atHeight=(point,y)=>({...point,y});
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const normalize=v=>{const length=Math.hypot(v.x,v.y,v.z)||1;return{x:v.x/length,y:v.y/length,z:v.z/length};};

export function buildSurfaces(world) {
  const ground=[],solids=[];
  const bounds=world.bounds;
  ground.push({points:[{x:bounds.west,y:-.04,z:bounds.south},{x:bounds.east,y:-.04,z:bounds.south},{x:bounds.east,y:-.04,z:bounds.north},{x:bounds.west,y:-.04,z:bounds.north}],color:'#b4c8a4',kind:'ground'});
  for(const area of world.areas)ground.push({points:area.ring,color:area.kind==='water'?'#90bfca':'#9fbd90',kind:'ground'});
  for(const path of world.paths)for(let i=1;i<path.points.length;i++){
    const points=ribbon(path.points[i-1],path.points[i],path.width_m,.06);
    if(points)ground.push({points,color:pathColor(path.kind),kind:'ground'});
  }
  for(const building of world.buildings){
    const height=building.height_m;
    ground.push({points:building.ring.map(p=>({x:p.x+height*.3,y:.025,z:p.z+height*.16})),color:'#849d77',kind:'shadow'});
    for(const ring of [building.ring,...building.holes])for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      const side=(b.x-a.x)*.7+(b.z-a.z)*.3;
      solids.push({points:[a,b,atHeight(b,height),atHeight(a,height)],color:side>0?building.palette.wall:building.palette.shadow,kind:'wall'});
      const length=Math.hypot(b.x-a.x,b.z-a.z);
      if(length>7&&length<110){
        const columns=Math.min(8,Math.floor(length/4)),rows=Math.min(5,Math.floor(height/3.6));
        for(let row=0;row<rows;row++)for(let column=0;column<columns;column++){
          const t=(column+1)/(columns+1),half=Math.min(.8/length,.12);
          const left={x:a.x+(b.x-a.x)*(t-half),z:a.z+(b.z-a.z)*(t-half)};
          const right={x:a.x+(b.x-a.x)*(t+half),z:a.z+(b.z-a.z)*(t+half)};
          const y=1.7+row*3.4;
          if(y+1.4<height)solids.push({points:[{...left,y},{...right,y},{...right,y:y+1.4},{...left,y:y+1.4}],color:'#829b9e',kind:'window'});
        }
      }
    }
    solids.push({points:building.ring.map(p=>atHeight(p,height)),holes:building.holes.map(r=>r.map(p=>atHeight(p,height))),color:building.palette.roof,kind:'roof'});
  }
  for(const tree of world.trees){
    const p=tree.point,size=2.8,height=6;
    for(let i=0;i<6;i++){
      const angle=i*Math.PI/3,next=(i+1)*Math.PI/3;
      const a={x:p.x+Math.cos(angle)*size,y:3,z:p.z+Math.sin(angle)*size};
      const b={x:p.x+Math.cos(next)*size,y:3,z:p.z+Math.sin(next)*size};
      solids.push({points:[{x:p.x,y:height+1,z:p.z},a,b],color:i<3?'#5f8f64':'#789e69',kind:'tree'});
    }
    solids.push({points:[{x:p.x-.3,y:0,z:p.z},{x:p.x+.3,y:0,z:p.z},{x:p.x+.3,y:4,z:p.z},{x:p.x-.3,y:4,z:p.z}],color:'#927a58',kind:'tree'});
  }
  for(let i=1;i<world.route.length;i++){
    const edge=ribbon(world.route[i-1],world.route[i],3.8,.14),points=ribbon(world.route[i-1],world.route[i],1.9,.18);
    if(edge)ground.push({points:edge,color:'#f8f5e8',kind:'route'});
    if(points)ground.push({points,color:'#337cdc',kind:'route'});
  }
  // Bounds make culling cheap without incorrectly hiding long paths that cross
  // the view, or breaking concave footprints/courtyards into invented boxes.
  for(const face of [...ground,...solids]){
    face.bounds={west:Math.min(...face.points.map(p=>p.x)),east:Math.max(...face.points.map(p=>p.x)),south:Math.min(...face.points.map(p=>p.z)),north:Math.max(...face.points.map(p=>p.z))};
    face.center=face.points.reduce((c,p)=>({x:c.x+p.x/face.points.length,y:c.y+p.y/face.points.length,z:c.z+p.z/face.points.length}),{x:0,y:0,z:0});
  }
  return {ground,solids};
}

export function paintWorld(context,{world,surfaces,eye,target,position,width,height}){
  const forward=normalize({x:target.x-eye.x,y:target.y-eye.y,z:target.z-eye.z});
  const right=normalize({x:-forward.z,y:0,z:forward.x});
  const up={x:-right.z*forward.y,y:right.z*forward.x-right.x*forward.z,z:right.x*forward.y};
  const focal=height/(2*Math.tan(55*Math.PI/360));
  function cameraPoint(p){const relative={x:p.x-eye.x,y:p.y-eye.y,z:p.z-eye.z};return{x:dot(relative,right),y:dot(relative,up),z:dot(relative,forward)};}
  function clip(points){
    const output=[];
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],aIn=a.z>=.5,bIn=b.z>=.5;
      if(aIn)output.push(a);
      if(aIn!==bIn){const t=(.5-a.z)/(b.z-a.z);output.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:.5});}
    }
    return output;
  }
  const screen=p=>({x:width/2+p.x*focal/p.z,y:height/2-p.y*focal/p.z});
  const sky=context.createLinearGradient(0,0,0,height);sky.addColorStop(0,'#b8d6eb');sky.addColorStop(.65,'#e0e8d7');sky.addColorStop(1,'#c9d5b5');context.fillStyle=sky;context.fillRect(0,0,width,height);
  function visible(face,radius){
    const b=face.bounds;return Math.hypot(Math.max(b.west-eye.x,0,eye.x-b.east),Math.max(b.south-eye.z,0,eye.z-b.north))<radius;
  }
  function draw(face){
    const rings=[face.points,...(face.holes||[])].map(r=>clip(r.map(cameraPoint))).filter(r=>r.length>=3);
    if(!rings.length)return;
    context.beginPath();
    for(const ring of rings){ring.map(screen).forEach((p,i)=>i?context.lineTo(p.x,p.y):context.moveTo(p.x,p.y));context.closePath();}
    context.fillStyle=face.color;context.fill('evenodd');
    if(face.kind==='wall'||face.kind==='roof'){context.strokeStyle='#5a625426';context.lineWidth=.6;context.stroke();}
  }
  for(const face of surfaces.ground)if(visible(face,350))draw(face);
  const faces=surfaces.solids.filter(face=>visible(face,220)&&!(face.kind==='window'&&Math.hypot(face.center.x-eye.x,face.center.z-eye.z)>100));
  faces.sort((a,b)=>cameraPoint(b.center).z-cameraPoint(a.center).z||((a.kind==='window'?1:0)-(b.kind==='window'?1:0)));
  for(const face of faces)draw(face);
  // Route position is intentionally easy to find, including near a building.
  const marker=cameraPoint({...position,y:.7});
  if(marker.z>.5){const p=screen(marker);context.beginPath();context.arc(p.x,p.y,Math.max(5,Math.min(13,focal/marker.z)),0,Math.PI*2);context.fillStyle='#f7bc46';context.fill();context.strokeStyle='#fff';context.lineWidth=2;context.stroke();}
  // Keep a few nearby building labels; avoid filling the scene with text.
  const labels=world.buildings.filter(b=>b.name).map(b=>({building:b,center:b.ring.reduce((sum,p)=>({x:sum.x+p.x/b.ring.length,z:sum.z+p.z/b.ring.length}),{x:0,z:0})})).filter(b=>Math.hypot(b.center.x-eye.x,b.center.z-eye.z)<110).sort((a,b)=>Math.hypot(a.center.x-eye.x,a.center.z-eye.z)-Math.hypot(b.center.x-eye.x,b.center.z-eye.z)).slice(0,3);
  context.font='500 12px Lexend, sans-serif';context.textAlign='center';
  for(const {building,center} of labels){const cam=cameraPoint({...center,y:building.height_m+2});if(cam.z<8)continue;const p=screen(cam);if(p.x<50||p.x>width-50||p.y<20||p.y>height-35)continue;const text=building.name.length>25?building.name.slice(0,24)+'…':building.name;const w=context.measureText(text).width+14;context.fillStyle='#f8f7efed';context.fillRect(p.x-w/2,p.y-16,w,23);context.fillStyle='#33483c';context.fillText(text,p.x,p.y);}
}

export function addWorldToThree(THREE,scene,world,surfaces){
  function shapeFor(ring,holes=[]){
    const shape=new THREE.Shape(ring.map(p=>new THREE.Vector2(p.x,-p.z)));
    for(const hole of holes)shape.holes.push(new THREE.Path(hole.map(p=>new THREE.Vector2(p.x,-p.z))));
    return shape;
  }
  const flatBatches=new Map();
  function flat(ring,color,y){
    if(ring.length<3)return;
    const geometry=new THREE.ShapeGeometry(shapeFor(ring));geometry.rotateX(-Math.PI/2);geometry.translate(0,y,0);
    const positions=geometry.getAttribute('position'),index=geometry.getIndex();
    if(!flatBatches.has(color))flatBatches.set(color,[]);
    const target=flatBatches.get(color);
    for(let i=0;i<(index?index.count:positions.count);i++){const j=index?index.getX(i):i;target.push(positions.getX(j),positions.getY(j),positions.getZ(j));}
    geometry.dispose();
  }
  const b=world.bounds;flat([{x:b.west,z:b.south},{x:b.east,z:b.south},{x:b.east,z:b.north},{x:b.west,z:b.north}],'#b4c8a4',-.04);
  for(const area of world.areas)flat(area.ring,area.kind==='water'?'#90bfca':'#9fbd90',.01);
  for(const path of world.paths)for(let i=1;i<path.points.length;i++){const points=ribbon(path.points[i-1],path.points[i],path.width_m);if(points)flat(points,pathColor(path.kind),.06);}
  for(const building of world.buildings){
    flat(building.ring.map(p=>({x:p.x+building.height_m*.3,z:p.z+building.height_m*.16})),'#849d77',.025);
    const geometry=new THREE.ExtrudeGeometry(shapeFor(building.ring,building.holes),{depth:building.height_m,bevelEnabled:false,steps:1});
    geometry.rotateX(-Math.PI/2);
    const mesh=new THREE.Mesh(geometry,[new THREE.MeshLambertMaterial({color:building.palette.roof}),new THREE.MeshLambertMaterial({color:building.palette.wall})]);
    mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);
  }
  const panes=[];
  for(const face of surfaces.solids.filter(f=>f.kind==='window'))for(const i of [0,1,2,0,2,3]){const p=face.points[i];panes.push(p.x,p.y,p.z);}
  if(panes.length){
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(panes,3));geometry.computeVertexNormals();
    scene.add(new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color:'#829b9e',side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})));
  }
  const trunkGeometry=new THREE.CylinderGeometry(.35,.5,3,5),canopyGeometry=new THREE.ConeGeometry(3,5,6);
  const trunkMaterial=new THREE.MeshLambertMaterial({color:'#927a58'}),canopyMaterial=new THREE.MeshLambertMaterial({color:'#709761',flatShading:true});
  for(const tree of world.trees){const trunk=new THREE.Mesh(trunkGeometry,trunkMaterial);trunk.position.set(tree.point.x,1.5,tree.point.z);const canopy=new THREE.Mesh(canopyGeometry,canopyMaterial);canopy.position.set(tree.point.x,4.8,tree.point.z);scene.add(trunk,canopy);}
  for(let i=1;i<world.route.length;i++){const a=world.route[i-1],b=world.route[i];const edge=ribbon(a,b,3.8),path=ribbon(a,b,1.9);if(edge)flat(edge,'#f8f5e8',.14);if(path)flat(path,'#337cdc',.18);}
  // Share ground geometry/materials rather than one draw call per sidewalk segment.
  for(const [color,positions] of flatBatches){
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.computeVertexNormals();
    const mesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color,side:THREE.DoubleSide}));mesh.receiveShadow=true;scene.add(mesh);
  }
}
