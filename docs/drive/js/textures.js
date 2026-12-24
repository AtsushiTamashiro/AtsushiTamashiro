// 質感を GPU で焼き込む。1 レイヤー = RG:法線 B:明度 A:粗さ
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { NOISE } from './common.js';

export const LAYER = { asphalt: 0, concrete: 1, tile: 2, brick: 3, paver: 4, stucco: 5 };

export function bakeTextures(renderer, size) {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, 6, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const mat = new THREE.ShaderMaterial({
    uniforms: { L: { value: 0 }, S: { value: size } },
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: NOISE + /* glsl */`
varying vec2 v; uniform int L; uniform float S;
float pn(vec2 p,float per){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  #define H(o) h21(mod(i+o,per)+per*.37)
  return mix(mix(H(vec2(0)),H(vec2(1,0)),f.x),mix(H(vec2(0,1)),H(vec2(1,1)),f.x),f.y);}
float pf(vec2 u,float per){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*pn(u*per,per);per*=2.;a*=.5;}return s;}
vec3 vor(vec2 u,float per){vec2 p=u*per,i=floor(p),f=fract(p);float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),c=mod(i+g,per),o=h22(c+3.7);
    float d=length(g+o-f);if(d<a){b=a;a=d;id=h21(c+9.1);}else if(d<b)b=d;}return vec3(a,b,id);}
// x:高さ y:明度 z:粗さ
vec3 surf(vec2 u){
  if(L==0){ vec3 a=vor(u,170.),b=vor(u+.31,85.); float st=smoothstep(.05,.45,a.y-a.x), g=pf(u,6.);
    float big=smoothstep(.3,.6,b.y-b.x)*step(.55,b.z);
    return vec3(st*.6+big*.5+g*.3,(.62+.5*(a.z-.5)*st+.35*big*(b.z-.4))*(.75+.5*g),.86-.1*big); }
  if(L==1){ float g=pf(u,3.),f=pf(u+.5,24.); vec2 q=fract(u*vec2(2.,4.)); float e=min(min(q.x,1.-q.x)*2.,min(q.y,1.-q.y));
    float ln=smoothstep(.0,.012,e); vec2 h=abs(fract(u*vec2(4.,4.))-.5); float hole=smoothstep(.02,.03,length(h*vec2(1.,1.)));
    float pore=smoothstep(.12,.2,vor(u,60.).x);
    return vec3(ln*.5+hole*.4+f*.25+pore*.1,(.72+.45*(g-.5)+.2*(f-.5))*mix(.62,1.,ln)*mix(.5,1.,hole),.85); }
  if(L==2){ vec2 t=u*vec2(12.,24.),i=floor(t),q=fract(t); vec2 e=min(q,1.-q)*vec2(.1,.05); float m=smoothstep(.0025,.006,min(e.x,e.y)); float r=h21(i+2.);
    return vec3(m+.05*pf(u,30.)+.12*r*m,mix(.55,.86+.22*(r-.5),m)*(.9+.2*pf(u,4.)),mix(.9,.34+.15*r,m)); }
  if(L==3){ vec2 t=u*vec2(8.,24.); t.x+=.5*mod(floor(t.y),2.); vec2 i=floor(t),q=fract(t); i.x=mod(i.x,8.); vec2 e=min(q,1.-q)*vec2(.21,.07);
    float m=smoothstep(.003,.009,min(e.x,e.y)+.004*(pf(u,40.)-.5)); float r=h21(i+5.);
    return vec3(m*.8+.3*pf(u,60.),mix(.95,.62+.5*(r-.5)+.4*(pf(u,40.)-.5),m),.88); }
  if(L==4){ vec2 t=u*vec2(8.,16.); t.x+=.5*mod(floor(t.y),2.); vec2 i=floor(t),q=fract(t); i.x=mod(i.x,8.); vec2 e=min(q,1.-q)*vec2(.3,.15);
    float m=smoothstep(.004,.014,min(e.x,e.y)); float r=h21(i+8.);
    return vec3(m+.25*pf(u,70.),mix(.4,.72+.28*(r-.5)+.3*(pf(u,50.)-.5),m)*(.8+.4*pf(u,3.)),.82); }
  float f=pf(u,48.),g=pf(u,4.); return vec3(f*.9,.82+.25*(g-.5)+.12*(f-.5),.9);
}
void main(){ float e=1./S; vec3 c=surf(v); float k=L==0?1.6:L==5?1.:2.2;
  vec2 d=vec2(c.x-surf(v+vec2(e,0)).x,c.x-surf(v+vec2(0,e)).x)*k*S/1024.;
  vec3 n=normalize(vec3(d,1.));
  gl_FragColor=vec4(n.xy*.5+.5,clamp(c.y,0.,1.),c.z); }`,
  });
  const q = new FullScreenQuad(mat);
  for (let i = 0; i < 6; i++) { mat.uniforms.L.value = i; renderer.setRenderTarget(rt, i); q.render(renderer); }
  renderer.setRenderTarget(null);
  mat.dispose(); q.dispose();
  return rt.texture;
}
