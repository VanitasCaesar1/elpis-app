import * as THREE from 'three'

// Every surface in the film is lit by the same few things: one key light with a real size, a sky, up to six
// softboxes that glass and metal reflect, and the light of a phone's own screen. The values live here once and
// each material points at them.
export const BOXES = 6
const v3 = () => new THREE.Vector3(), many = n => Array.from({ length: n }, v3)
export const light = {
  uPass: { value: 0 }, uEye: { value: v3() }, uSeed: { value: 0 }, uFrame: { value: 0 }, uTime: { value: 0 },
  uKeyM: { value: new THREE.Matrix4() }, uKeyT: { value: null }, uKeyDir: { value: v3() }, uKeyCol: { value: v3() },
  uDomeM: { value: new THREE.Matrix4() }, uDomeT: { value: null }, uDomeDir: { value: v3() }, uDomeCol: { value: v3() },
  uBounce: { value: v3() }, uFill: { value: v3() }, uFillDir: { value: v3() }, uSoft: { value: 0.0015 }, uBias: { value: 0.012 },
  uSky: { value: v3() }, uHorizon: { value: v3() }, uGround: { value: v3() },
  uBoxes: { value: 0 }, uBoxC: { value: many(BOXES) }, uBoxU: { value: many(BOXES) }, uBoxV: { value: many(BOXES) }, uBoxN: { value: many(BOXES) }, uBoxCol: { value: many(BOXES) }, uBoxE: { value: many(BOXES) },
  uBg0: { value: v3() }, uBg1: { value: v3() }, uBg2: { value: v3() }, uPoolD: { value: many(2) }, uPoolC: { value: many(2) }, uPoolS: { value: new THREE.Vector2(1, 1) },
  uFog: { value: new THREE.Vector3(1e5, 2e5, 1) }, uSteep: { value: new THREE.Vector2(1.6, 1.3) },
  uMirT: { value: null }, uMirD: { value: null }, uMirI: { value: new THREE.Matrix4() }, uMirM: { value: new THREE.Matrix4() }, uMirP: { value: v3() }, uMirN: { value: new THREE.Vector3(0, 1, 0) }, uMirOn: { value: 0 }, uMirK: { value: 1 }, uMirS: { value: new THREE.Vector4() },
  uGlowP: { value: v3() }, uGlowN: { value: v3() }, uGlowCol: { value: v3() },
  uBeyond: { value: null }, // the next world, for a hole to show
}

export const LIGHT = /* glsl */`
#define PI 3.14159265
uniform int uPass, uBoxes; uniform vec3 uEye; uniform float uSeed, uFrame, uTime, uSoft, uBias, uMirOn, uMirK;
uniform mat4 uKeyM, uDomeM, uMirM, uMirI; uniform highp sampler2DShadow uKeyT, uDomeT; uniform sampler2D uMirT, uMirD;
uniform vec3 uKeyDir, uKeyCol, uDomeDir, uDomeCol, uBounce, uFill, uFillDir, uSky, uHorizon, uGround;
uniform vec3 uBoxC[${BOXES}], uBoxU[${BOXES}], uBoxV[${BOXES}], uBoxN[${BOXES}], uBoxCol[${BOXES}], uBoxE[${BOXES}];
uniform vec3 uBg0, uBg1, uBg2, uPoolD[2], uPoolC[2], uFog, uMirP, uMirN, uGlowP, uGlowN, uGlowCol; uniform vec2 uPoolS, uSteep; uniform vec4 uMirS;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 hash2(vec2 p){ return vec2(hash(p),hash(p+71.7)); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }
float box2(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }

struct Skin { vec3 P, N, albedo, emit, f0; float rough, metal, coat, coatRough, alpha, mirror, mirrorRough, flat_, shine, occ, fog, dim; vec3 warp; };

vec3 backdrop(vec3 d){
  vec3 c = d.y<0. ? mix(uBg1,uBg0,smoothstep(0.,1.,-d.y*uSteep.x)) : mix(uBg1,uBg2,smoothstep(0.,1.,d.y*uSteep.y));
  for(int i=0;i<2;i++){ float a=max(0.,dot(d,uPoolD[i])); c+=uPoolC[i]*exp((a-1.)*(i==0?uPoolS.x:uPoolS.y)); }
  return c;
}
// What a surface sees when it looks along R: a sky and the softboxes, their edges as soft as the surface is rough.
vec3 studio(vec3 P, vec3 R, float rough, bool all){
  float y=R.y, w=.08+rough*.9;
  vec3 c=mix(uGround,uHorizon,smoothstep(-w-.25,w*.35,y));
  c=mix(c,uSky,smoothstep(-w*.2,.55+w,y));
  for(int i=0;i<uBoxes;i++){
    if(!all&&uBoxE[i].z>.5) continue;
    float k=dot(R,uBoxN[i]); if(k>=-1e-4) continue;
    float t=dot(uBoxC[i]-P,uBoxN[i])/k; if(t<=0.) continue;
    vec3 q=P+R*t-uBoxC[i]; vec2 u=vec2(dot(q,uBoxU[i])/dot(uBoxU[i],uBoxU[i]),dot(q,uBoxV[i])/dot(uBoxV[i],uBoxV[i]));
    vec2 s=uBoxE[i].x+vec2(rough*t*1.1)/vec2(length(uBoxU[i]),length(uBoxV[i]));
    vec2 a=smoothstep(1.+s,1.-min(s,vec2(1.)),abs(u))/(1.+.55*max(vec2(0.),s-.5));
    float g=mix(1.,uBoxE[i].y,clamp(dot(u,u)*.6,0.,1.));
    c+=uBoxCol[i]*a.x*a.y*g;
  }
  return c;
}
const vec2 TAPS[4]=vec2[4](vec2(-.94,-.2),vec2(.35,-.9),vec2(.2,.95),vec2(.85,.3));
float seen(highp sampler2DShadow T, mat4 M, vec3 P, vec3 N, float wide){
  vec3 q=(M*vec4(P+N*uBias,1.)).xyz*.5+.5; if(any(greaterThan(abs(q-.5),vec3(.5)))) return 1.;
  float a=fract(hash(gl_FragCoord.xy+uFrame*7.3)+uSeed*.61803399)*6.2832; mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a)); float s=0.;
  for(int i=0;i<4;i++) s+=texture(T,vec3(q.xy+r*TAPS[i]*wide,q.z));
  return s*.25;
}
vec3 mirrored(vec3 P, float rough, vec3 other){
  vec4 q=uMirM*vec4(P,1.); vec2 u=q.xy/q.w*.5+.5;
  if(rough>0.){
    // How far the mirrored thing is from the mirror says how soft it is: sharp where it touches.
    float z=texture2D(uMirD,u).r, h=uMirS.w; if(z<1.){ vec4 w=uMirI*vec4(vec3(u,z)*2.-1.,1.); h=max(0.,dot(w.xyz/w.w-uMirP,uMirN)); }
    vec2 x=fract(hash2(gl_FragCoord.xy+uFrame*5.7)+uSeed*vec2(.75487767,.56984029)), j=mix(sqrt(2.*x)-1.,1.-sqrt(2.-2.*x),step(.5,x));
    u+=j*rough*(h+.02)*uMirS.xy/q.w;
  }
  vec4 m=texture2D(uMirT,u); return m.rgb*uMirK+other*(1.-min(m.a,1.));
}
vec3 lit(Skin s, vec3 V){
  vec3 N=s.N; float nv=clamp(dot(N,V),0.,1.); vec3 R=reflect(-V,N);
  float key=max(0.,dot(N,uKeyDir)), dome=max(0.,dot(N,uDomeDir));
  vec3 E=uBounce*(.5-.5*N.y)+uFill*max(0.,.5+.5*dot(N,uFillDir));
  float sun=1.; if(key>0.){ sun=seen(uKeyT,uKeyM,s.P,N,uSoft); E+=uKeyCol*key*sun; }
  float open=1.;
  if(dome>0.){ open=seen(uDomeT,uDomeM,s.P,N,uSoft*2.); E+=uDomeCol*dome*open; }
  vec3 L=uGlowP-s.P; float d2=dot(L,L); L/=sqrt(d2+1e-5);
  E+=uGlowCol*max(0.,dot(N,L))*max(0.,dot(-L,uGlowN))/(d2+.15);
  vec3 f0=mix(s.f0,s.albedo,s.metal);
  float f=pow(1.-nv,5.); vec3 F=f0+(max(vec3(1.-s.rough),f0)-f0)*f;
  bool all=s.mirror<=0.; vec3 see=studio(s.P,R,s.rough,all);
  if(!all&&uMirOn>0.&&uPass==0) see=mix(see,mirrored(s.P+s.warp,s.mirrorRough,see),s.mirror);
  vec3 c=s.albedo*(1.-s.metal)*(1.-F)*E*s.occ+see*F*s.shine*s.occ;
  if(s.coat>0.){ float fc=.04+.96*f; vec3 g=studio(s.P,R,s.coatRough,all);
    if(!all&&uMirOn>0.&&uPass==0) g=mix(g,mirrored(s.P+s.warp,s.mirrorRough,g),s.mirror);
    c=c*(1.-fc*s.coat)+g*fc*s.coat; }
  // A lit screen still darkens a little where something stands over it.
  return c+s.emit*(1.-s.dim*(1.-(.45*sun+.55*(dome>0.?open:1.))));
}
`

const VERT = /* glsl */`
varying vec3 vP, vN, vO, vON; varying vec2 vUv;
#ifdef USE_INSTANCING
flat varying int vId;
#endif
HEAD
void main(){
  vec3 p=position, n=normal; vUv=uv;
  mat4 M=modelMatrix;
  #ifdef USE_INSTANCING
  M=modelMatrix*instanceMatrix; vId=gl_InstanceID;
  #endif
  BODY
  vO=p; vON=n; vec4 w=M*vec4(p,1.); vP=w.xyz; vN=normalize(transpose(inverse(mat3(M)))*n);
  AFTER
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`

const FRAG = /* glsl */`
varying vec3 vP, vN, vO, vON; varying vec2 vUv;
#ifdef USE_INSTANCING
flat varying int vId;
#endif
${LIGHT}
uniform float uGone;
HEAD
void main(){
  if(uGone>0.&&fract(hash(gl_FragCoord.xy*.731+uFrame*3.7)+uSeed*.61803399)<uGone) discard;
  Skin s; s.P=vP; s.N=normalize(vN); s.albedo=vec3(.5); s.emit=vec3(0.); s.f0=vec3(.04); s.rough=.5; s.metal=0.; s.coat=0.; s.coatRough=.02; s.alpha=1.; s.mirror=0.; s.mirrorRough=0.; s.flat_=0.; s.shine=1.; s.occ=1.; s.fog=1.; s.dim=0.; s.warp=vec3(0.);
  vec3 V=normalize(uEye-vP);
  BODY
  if(s.alpha<CUT) discard;
  if(uPass==1){ if(s.alpha<.5) discard; gl_FragColor=vec4(0.); return; }
  if(uPass==2&&dot(vP-uMirP,uMirN)<0.) discard;
  if(dot(s.N,V)<0.&&TWO) s.N=-s.N;
  vec3 c=s.flat_>.5?s.emit:lit(s,V);
  float far=length(uEye-vP); c=mix(c,backdrop(-V),smoothstep(uFog.x,uFog.y,far)*uFog.z*s.fog);
  c=min(c,vec3(24.));
  gl_FragColor=BLEND?vec4(c*s.alpha,ADDED?0.:s.alpha):vec4(c,1.);
}`

/** A surface. `skin` is GLSL that fills in `s`; `move` is GLSL that may change `p` and `n` in the object's own space, `after` changes `vP`/`vN` in the world. */
export function surface({ skin = '', move = '', after = '', vertHead = '', fragHead = '', uniforms = {}, two = false, blend = false, cut = 0.003, depthWrite, add = false, defines = {} }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...light, uGone: { value: 0 }, ...uniforms }, defines,
    vertexShader: VERT.replace('HEAD', () => vertHead).replace('BODY', () => `{ ${move} }`).replace('AFTER', () => after),
    fragmentShader: FRAG.replace('HEAD', () => fragHead).replace('BODY', () => `{ ${skin}\n }`).replace('CUT', cut).replace('TWO', two ? 'true' : 'false').replaceAll('BLEND', blend ? 'true' : 'false').replace('ADDED', add ? 'true' : 'false'),
    side: two ? THREE.DoubleSide : THREE.FrontSide,
    transparent: blend, depthWrite: depthWrite ?? !blend,
    ...(blend ? { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor } : {}),
  })
}

export const hex = (h, gain = 1) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r * gain, c.g * gain, c.b * gain) } // sRGB in, linear out
export const glsl = v => `vec3(${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)})`
