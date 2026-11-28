import * as THREE from './three.module.js';

// Every visible brush mark is placed in 3D, with a repeatable seed.
const $ = (id:string) => document.getElementById(id)!;
let seed=1889;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296};
const range=(a:number,b:number)=>a+(b-a)*rnd();
const canvas=$('world') as HTMLCanvasElement;
let renderer:any;
try {renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});} catch { $('loading').innerHTML='<p>这片星空需要 WebGL 支持</p><small>请用开启硬件加速的 Chrome 或 Edge 打开。</small>';throw new Error('WebGL unavailable');}
renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.setSize(innerWidth,innerHeight);renderer.outputColorSpace=THREE.SRGBColorSpace;
const scene=new THREE.Scene();scene.background=new THREE.Color('#092342');scene.fog=new THREE.FogExp2('#0b2644',.0018);
const camera=new THREE.PerspectiveCamera(53,innerWidth/innerHeight,.1,600);camera.position.set(0,28,104);
scene.add(new THREE.HemisphereLight('#b8d9ef','#192329',2.1));const light=new THREE.DirectionalLight('#ffe4a7',2.2);light.position.set(55,90,40);scene.add(light);
const clock=new THREE.Clock();let time=0,paused=matchMedia('(prefers-reduced-motion: reduce)').matches,mode='overview',tourTime=0,yaw=0,pitch=.01,orbitYaw=0,orbitPitch=0,distance=104;
type Mark={p:number[];s:number[];a:number;c:any;k:number};
const marks:Mark[]=[];const palette=['#143e75','#1b5094','#2665a0','#3979af','#609abc','#82acbf','#a4bcbf','#c3cbb5'];
const color=(p:string[])=>new THREE.Color(p[Math.floor(rnd()*p.length)]);
function mark(x:number,y:number,z:number,l:number,w:number,a:number,c:any,k=0){const sky=k>0&&k<3.5;marks.push({p:[x,y,z],s:[l*(sky?1.35:1.1),w*(sky?2.4:1.8)],a,c,k});}
// A deep, brush-filled sky rather than a flat background image.
const mobile=innerWidth<700, skyCount=mobile?25000:48000;
for(let i=0;i<skyCount;i++){
 const x=range(-145,145),y=range(15,139),z=range(-162,-105);
 const cx=x+17,cy=y-70,d=Math.hypot(cx,cy),cx2=x-42,cy2=y-65,d2=Math.hypot(cx2,cy2);
 let a=.12+.24*Math.sin(x*.045+y*.065);
 if(d<36)a=Math.atan2(cy,cx)+Math.PI/2+.18;else if(d2<23)a=Math.atan2(cy2,cx2)+Math.PI/2-.23;
 let c=color(palette.slice(0,d<30?8:6));
 mark(x,y,z,range(.8,2.7),range(.13,.38),a,c,1);
}
// Two curling rivers of paint, broken into individual impasto dashes.
function spiral(cx:number,cy:number,r:number,arms:number,z:number){
 for(let band=0;band<arms;band++)for(let j=0;j<260;j++){
  const t=j/260,theta=t*Math.PI*3.25+band*.034,rr=2+t*r+band*.37;
  const x=cx+Math.cos(theta)*rr*1.34,y=cy+Math.sin(theta)*rr*.76;
  mark(x,y,z+Math.sin(theta)*5+range(-2,2),range(.8,2),range(.14,.34),Math.atan2(Math.cos(theta)*.76,-Math.sin(theta)*1.34),color(['#4c87af','#68a0bd','#95b7c8','#c9d4c0','#d5d6b2','#356796']),2);
 }
}
spiral(-21,68,20,32,-104);spiral(38,60,13,22,-111);
for(let band=0;band<22;band++)for(let j=0;j<240;j++){
 const x=-120+j,y=43+Math.sin(x*.031)*10+band*.52;
 mark(x,y,-102+Math.sin(x*.04)*6,range(1,2.3),range(.14,.32),Math.atan(.31*Math.cos(x*.031)),color(['#568daf','#88adbd','#aac5c9','#c8d2b6','#3b70a4']),2);
}
const stars=[[-85,98,3],[-52,110,2.8],[-16,108,3.3],[24,109,2.3],[65,101,2.7],[-90,62,3.6],[-59,74,2.4],[5,89,3.4],[44,89,2.1],[81,62,2.4],[89,118,5.4]];
function star(cx:number,cy:number,r:number,z:number,moon=false){
 for(let i=0;i<1100;i++){
  const a=range(0,Math.PI*2),rr=r*Math.sqrt(rnd())*(moon?2.0:2.6),warm=rr<r;
  if(moon&&warm&&Math.hypot(rr*Math.cos(a)-r*.47,rr*Math.sin(a)+r*.23)<r*.8)continue;
  mark(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr,z+range(-1,1),range(.35,1.05),range(.14,.34),a+Math.PI/2,color(warm?['#ffecaf','#ffe596','#f5d76e','#e7b853']:['#cbce9a','#97b6b7','#5e96b4','#356e9e']),3);
 }
 const tex=document.createElement('canvas');tex.width=tex.height=64;const c=tex.getContext('2d')!,g=c.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,220,125,.2)');g.addColorStop(1,'rgba(255,220,125,0)');c.fillStyle=g;c.fillRect(0,0,64,64);
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(tex),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));sprite.position.set(cx,cy,z+2);sprite.scale.set(r*7,r*7,1);scene.add(sprite);
}
stars.forEach((s,i)=>star(s[0],s[1],s[2],-99,i===10));
function groundHeight(x:number,z:number){return -1.5+2*Math.sin(x*.035+z*.025)+1.2*Math.cos(z*.064)+Math.max(0,-z-40)*.09;}
const groundGeo=new THREE.PlaneGeometry(320,230,95,70);groundGeo.rotateX(-Math.PI/2);const gp=groundGeo.attributes.position;
for(let i=0;i<gp.count;i++)gp.setY(i,groundHeight(gp.getX(i),gp.getZ(i)-50));groundGeo.translate(0,0,-50);groundGeo.computeVertexNormals();
scene.add(new THREE.Mesh(groundGeo,new THREE.MeshStandardMaterial({color:'#152f42',roughness:1,flatShading:true})));
// Mountain ridges and contours use the same 3D marks as the sky.
for(let layer=0;layer<3;layer++){
 const z=-65-layer*15;
 const ridge=(x:number)=>8+layer*3+10*Math.exp(-Math.pow((x-40+layer*20)/36,2))+4*Math.sin(x*.055+layer);
 const points=[new THREE.Vector2(-160,-3)];for(let x=-160;x<=160;x+=2)points.push(new THREE.Vector2(x,ridge(x)));points.push(new THREE.Vector2(160,-3));
 const mesh=new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(points)),new THREE.MeshBasicMaterial({color:['#163a56','#204d68','#2c6180'][layer],side:THREE.DoubleSide}));mesh.position.z=z;scene.add(mesh);
 for(let i=0;i<7000;i++){const x=range(-160,160),y=range(0,ridge(x)),dy=(ridge(x+.2)-ridge(x-.2))/.4;mark(x,y,z+range(.2,1.5),range(.7,1.8),range(.1,.25),Math.atan(dy)*.8,color(['#163451','#254967','#345d79','#42748a','#668e98']));}
}
for(let i=0;i<18000;i++){const x=range(-120,120),z=range(-62,55);mark(x,groundHeight(x,z)+.15,z,range(.5,1.7),range(.1,.23),range(-.1,.25),color(['#1d3d4a','#214657','#356072','#5c7473','#4b644e']),4);}
function paintTexture(base:string,roof=false){const cv=document.createElement('canvas');cv.width=cv.height=128;const ctx=cv.getContext('2d')!;ctx.fillStyle=base;ctx.fillRect(0,0,128,128);for(let i=0;i<700;i++){ctx.fillStyle=roof?['#314b62','#63716d','#192e45','#898975'][i%4]:['#82928e','#b2b6a0','#476880','#cccbaf'][i%4];ctx.globalAlpha=range(.1,.4);ctx.fillRect(range(0,128),range(0,128),range(1,4),range(3,13));}const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;return t;}
const wallMaterials=['#78908e','#637f90','#a0a69b','#4f7188'].map(c=>new THREE.MeshStandardMaterial({map:paintTexture(c),roughness:1}));const roofMat=new THREE.MeshStandardMaterial({map:paintTexture('#233e55',true),roughness:1});
const litWindow=new THREE.MeshBasicMaterial({color:'#dfbd6f'}),darkWindow=new THREE.MeshBasicMaterial({color:'#132f46'});
const village=new THREE.Group();scene.add(village);
function house(x:number,z:number,w:number,h:number,d:number,church=false){
 const g=new THREE.Group(),base=groundHeight(x,z);g.position.set(x,base,z);g.rotation.y=range(-.14,.14);
 const body=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),wallMaterials[Math.floor(rnd()*4)]);body.position.y=h/2;g.add(body);
 const shape=new THREE.Shape();shape.moveTo(-w*.58,0);shape.lineTo(w*.58,0);shape.lineTo(0,h*.58);shape.closePath();const geo=new THREE.ExtrudeGeometry(shape,{depth:d*1.18,bevelEnabled:false});geo.translate(0,h,-d*.59);g.add(new THREE.Mesh(geo,roofMat));
 const rows=church?2:1;for(let row=0;row<rows;row++)for(let col=0;col<2;col++){const win=new THREE.Mesh(new THREE.PlaneGeometry(w*.14,h*.23),rnd()>.32?litWindow:darkWindow);win.position.set((col-.5)*w*.45,h*(.35+row*.3),d/2+.03);g.add(win);}
 if(church){const tower=new THREE.Mesh(new THREE.BoxGeometry(w*.35,h*1.8,d*.55),wallMaterials[2]);tower.position.set(0,h*1.1,d*.08);g.add(tower);const spire=new THREE.Mesh(new THREE.ConeGeometry(w*.37,h*1.4,4),roofMat);spire.rotation.y=Math.PI/4;spire.position.set(0,h*2.6,d*.08);g.add(spire);}
 village.add(g);
}
for(let row=0;row<7;row++)for(let col=0;col<13;col++){if(rnd()<.17)continue;const x=-47+col*7.2+range(-1.5,1.5),z=-41+row*7+range(-2,2);if(Math.abs(x-5)<6&&z>-14&&z<1)continue;house(x,z,range(3.1,5.2),range(2.4,4.8),range(3,5.2));}house(5,-7,5.2,8,7,true);
// The foreground cypress is a tapered, volumetric flame of dark paint.
function cypress(x:number,z:number,height:number,width:number){
 const base=groundHeight(x,z);for(let i=0;i<12500;i++){
  const t=rnd(),a=range(0,Math.PI*2),r=width*Math.pow(1-t,.7)*(1+.2*Math.sin(t*28))*Math.sqrt(rnd());
  const xx=x+Math.cos(a)*r+Math.sin(t*10)*width*.15,yy=base+t*height,zz=z+Math.sin(a)*r;
  mark(xx,yy,zz,range(.6,2.4),range(.14,.32),Math.PI/2+range(-.22,.22),color(['#071f2a','#0c2931','#102f35','#244037','#3a4937','#4e5940','#204653']));
 }
}
cypress(-38,7,58,5.4);cypress(-31,10,34,3);cypress(-44,12,31,3.2);
// A single instanced draw call holds the individual 3D paint strokes.
const geo=new THREE.InstancedBufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3));geo.setIndex([0,1,2,0,2,3]);
const positions:number[]=[],sizes:number[]=[],angles:number[]=[],colors:number[]=[],kinds:number[]=[];
marks.forEach(m=>{positions.push(...m.p);sizes.push(...m.s);angles.push(m.a);colors.push(m.c.r,m.c.g,m.c.b);kinds.push(m.k);});
geo.setAttribute('offset',new THREE.InstancedBufferAttribute(new Float32Array(positions),3));geo.setAttribute('size',new THREE.InstancedBufferAttribute(new Float32Array(sizes),2));geo.setAttribute('angle',new THREE.InstancedBufferAttribute(new Float32Array(angles),1));geo.setAttribute('paint',new THREE.InstancedBufferAttribute(new Float32Array(colors),3));geo.setAttribute('kind',new THREE.InstancedBufferAttribute(new Float32Array(kinds),1));geo.instanceCount=marks.length;
const material=new THREE.ShaderMaterial({uniforms:{time:{value:0}},vertexShader:`attribute vec3 offset;attribute vec2 size;attribute float angle;attribute vec3 paint;attribute float kind;uniform float time;varying vec2 vPaintUv;varying vec3 col;varying float depth;
void main(){vec3 p=offset;float a=angle;if(kind>0.5&&kind<3.5){p.x+=sin(time*.12+offset.y*.11)*.38;p.y+=cos(time*.1+offset.x*.07)*.22;a+=sin(time*.18+offset.x*.09)*.022;}vec2 q=position.xy*size;vec2 r=vec2(cos(a)*q.x-sin(a)*q.y,sin(a)*q.x+cos(a)*q.y);if(kind>3.5){p.x+=r.x;p.z+=r.y;}else{p.xy+=r;}vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;vPaintUv=position.xy+.5;col=paint;depth=-mv.z;}`,fragmentShader:`varying vec2 vPaintUv;varying vec3 col;varying float depth;void main(){float n=fract(sin(dot(vPaintUv,vec2(91.7,241.3)))*43758.54);float edge=abs(vPaintUv.y-.5);if(edge>.48-.04*sin(vPaintUv.x*29.))discard;vec3 c=col*(.90+.15*n+.08*sin(vPaintUv.y*25.));float fog=1.-exp(-.0000018*depth*depth);c=mix(c,vec3(.043,.149,.267),fog*.4);gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>}`,side:THREE.DoubleSide});
const brushField=new THREE.Mesh(geo,material);brushField.frustumCulled=false;scene.add(brushField);
const tourPath=new THREE.CatmullRomCurve3([new THREE.Vector3(0,28,104),new THREE.Vector3(15,19,42),new THREE.Vector3(22,27,2),new THREE.Vector3(6,46,-49),new THREE.Vector3(-15,64,-88),new THREE.Vector3(-38,73,-121),new THREE.Vector3(12,84,-127),new THREE.Vector3(43,73,-92),new THREE.Vector3(30,43,-20),new THREE.Vector3(0,28,104)],false,'catmullrom',.35);
const lookPath=new THREE.CatmullRomCurve3([new THREE.Vector3(0,36,-50),new THREE.Vector3(5,29,-38),new THREE.Vector3(-12,53,-90),new THREE.Vector3(-20,68,-120),new THREE.Vector3(-26,72,-155),new THREE.Vector3(4,89,-157),new THREE.Vector3(67,98,-130),new THREE.Vector3(55,74,-139),new THREE.Vector3(1,20,-48),new THREE.Vector3(0,36,-50)]);
const keys=new Set<string>();let last=performance.now(),frames=0,fps=60,toastTimer:any;
function toast(t:string){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3500);}
function setMode(next:string){
 mode=next;keys.clear();document.body.classList.toggle('exploring',next!=='overview');document.body.classList.toggle('tour',next==='tour');document.body.classList.toggle('free',next==='free');
 document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>{const active=b.dataset.mode===next;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
 if(next==='overview'){distance=104;orbitYaw=orbitPitch=0;$('hint').innerHTML='拖动环顾 <i>·</i> 滚轮靠近';$('scene-name').textContent='星夜全景';$('chapter').textContent='01 / 03';}
 if(next==='tour'){tourTime=0;if(paused)togglePause();$('hint').textContent='跟随星光，穿过层层笔触';}
 if(next==='free'){const e=new THREE.Euler().setFromQuaternion(camera.quaternion,'YXZ');yaw=e.y;pitch=e.x;$('hint').textContent=innerWidth<700?'拖动环顾 · 方向键移动':'拖动环顾 · WASD 移动 · Q/E 升降 · Shift 加速';$('scene-name').textContent='你的星夜';$('chapter').textContent='自由探索';canvas.focus({preventScroll:true});}
}
function togglePause(){paused=!paused;document.body.classList.toggle('paused',paused);$('pause').setAttribute('aria-pressed',String(paused));$('pause').innerHTML=paused?'▷ <span>继续</span>':'Ⅱ <span>暂停</span>';}
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode!));$('enter').onclick=()=>setMode('tour');$('home').onclick=e=>{e.preventDefault();setMode('overview');};$('pause').onclick=togglePause;
if(paused){paused=false;togglePause();}
const dialog=$('about-dialog') as HTMLDialogElement;$('about').onclick=()=>dialog.showModal();dialog.querySelector('button')!.onclick=()=>dialog.close();dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}};
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('当前浏览器不支持全屏，仍可正常探索。');}};
$('capture').onclick=()=>{renderer.render(scene,camera);const a=document.createElement('a');a.href=canvas.toDataURL('image/png');a.download='走进星月夜.png';a.click();toast('已保存这一刻的星空');};
let audio:any=null,gain:any=null,soundOn=false;
$('sound').onclick=async()=>{try{if(!audio){audio=new AudioContext();gain=audio.createGain();gain.gain.value=0;gain.connect(audio.destination);[130.81,196,261.63,293.66,392].forEach((freq,i)=>{const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=freq;o.type='sine';g.gain.value=.045/(i+1);o.connect(g);g.connect(gain);o.start();});}await audio.resume();soundOn=!soundOn;gain.gain.setTargetAtTime(soundOn?.55:0,audio.currentTime,.6);$('sound').setAttribute('aria-pressed',String(soundOn));$('sound').innerHTML=soundOn?'♫ <span>声音开启</span>':'♫ <span>声音关闭</span>';}catch{toast('环境音暂时无法开启。');}};
window.addEventListener('keydown',e=>{if(dialog.open)return;const k=e.key.toLowerCase();if(['w','a','s','d','q','e','shift','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){e.preventDefault();keys.add(k);}if(e.code==='Space'&&e.target===canvas){e.preventDefault();togglePause();}if(e.key==='Escape')setMode('overview');});window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>keys.clear());
document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(b=>{b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(b.dataset.key!);};b.onpointerup=b.onpointercancel=()=>keys.delete(b.dataset.key!);b.onlostpointercapture=()=>keys.delete(b.dataset.key!);});
const pointers=new Map<number,{x:number,y:number}>();let pinch=0;
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){const a=[...pointers.values()];pinch=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);}};
canvas.onpointermove=e=>{const old=pointers.get(e.pointerId);if(!old)return;const dx=e.clientX-old.x,dy=e.clientY-old.y;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){const a=[...pointers.values()],n=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);dolly((pinch-n)*.15);pinch=n;return;}if(mode==='tour')setMode('free');if(mode==='free'){yaw-=dx*.003;pitch=Math.max(-1.3,Math.min(1.3,pitch-dy*.003));}else{orbitYaw=Math.max(-.65,Math.min(.65,orbitYaw-dx*.002));orbitPitch=Math.max(-.3,Math.min(.35,orbitPitch+dy*.002));}};
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
function dolly(delta:number){if(mode==='tour')setMode('free');if(mode==='overview')distance=Math.max(38,Math.min(155,distance+delta));else{const f=new THREE.Vector3();camera.getWorldDirection(f);camera.position.addScaledVector(f,-delta);clampPosition();}}
canvas.addEventListener('wheel',e=>{e.preventDefault();dolly(e.deltaY*.05);},{passive:false});
function clampPosition(){camera.position.x=Math.max(-120,Math.min(120,camera.position.x));camera.position.z=Math.max(-157,Math.min(145,camera.position.z));camera.position.y=Math.max(groundHeight(camera.position.x,camera.position.z)+3,Math.min(135,camera.position.y));}
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
let visible=true;document.addEventListener('visibilitychange',()=>{visible=!document.hidden;keys.clear();clock.getDelta();});
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.05);if(!visible)return;if(!paused){time+=dt;material.uniforms.time.value=time;}
 if(mode==='overview'){
  const desired=new THREE.Vector3(Math.sin(orbitYaw)*distance,28+orbitPitch*distance,Math.cos(orbitYaw)*distance);camera.position.lerp(desired,1-Math.exp(-dt*5));camera.lookAt(0,36,-55);
 }else if(mode==='tour'){
  if(!paused)tourTime+=dt;const t=(tourTime%72)/72;camera.position.copy(tourPath.getPoint(t));camera.lookAt(lookPath.getPoint(t));$('progress').style.width=`${t*100}%`;
  const index=t<.3?0:t<.72?1:2;$('scene-name').textContent=['越过沉睡的村庄','在旋涡深处','追随月光'][index];$('chapter').textContent=`0${index+1} / 03`;
 }else{
  camera.quaternion.setFromEuler(new THREE.Euler(pitch,yaw,0,'YXZ'));const f=new THREE.Vector3(),r=new THREE.Vector3();camera.getWorldDirection(f);r.crossVectors(f,camera.up).normalize();let speed=(keys.has('shift')?24:10)*dt;
  if(!paused){if(keys.has('w')||keys.has('arrowup'))camera.position.addScaledVector(f,speed);if(keys.has('s')||keys.has('arrowdown'))camera.position.addScaledVector(f,-speed);if(keys.has('a')||keys.has('arrowleft'))camera.position.addScaledVector(r,-speed);if(keys.has('d')||keys.has('arrowright'))camera.position.addScaledVector(r,speed);if(keys.has('e'))camera.position.y+=speed;if(keys.has('q'))camera.position.y-=speed;clampPosition();}
 }
 renderer.render(scene,camera);frames++;if(performance.now()-last>1500){fps=Math.round(frames*1000/(performance.now()-last));frames=0;last=performance.now();}
}
camera.lookAt(0,36,-55);renderer.render(scene,camera);requestAnimationFrame(()=>{$('loading').style.opacity='0';setTimeout(()=>$('loading').remove(),900);});animate();
(window as any).__starry={get state(){return{mode,paused,marks:marks.length,fps,position:camera.position.toArray(),time,tourTime,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles}},setMode};
