// 時間帯プリセットと、雲つきの空 (キューブマップに 1 度だけ描く)
import * as THREE from 'three';
import { NOISE } from './common.js';

const col = (r, g, b, k = 1) => new THREE.Color(r * k, g * k, b * k);
const dir = (el, az) => { const e = el * Math.PI / 180, a = az * Math.PI / 180; return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };

export const TIMES = {
  day: { sun: dir(41, 165), sunCol: col(1, .93, .82, 4.6), zen: col(.15, .28, .54), hor: col(.66, .74, .83), glow: col(1, .9, .7, .5), cloud: col(1, 1, 1, 1.25), shade: col(.48, .53, .60), cover: .5, fog: col(.60, .68, .76), fogSun: col(.5, .4, .25), dens: .0012, env: 1.45, lit: .3, glowK: .55, lamp: 0, sign: .35, exp: .9, head: 0, disc: 90, wet: .30 },
  dusk: { sun: dir(9, 231), sunCol: col(1, .52, .22, 6.2), zen: col(.085, .16, .36), hor: col(.95, .47, .22), glow: col(1.0, .42, .12, 2.6), cloud: col(1.5, .66, .34, 1.15), shade: col(.20, .19, .30), cover: .56, fog: col(.42, .29, .27), fogSun: col(.95, .40, .13), dens: .0019, env: 1.7, lit: .5, glowK: 1.25, lamp: 62, sign: 1.0, exp: 1.0, head: 260, disc: 160, wet: .52 },
  night: { sun: dir(38, 130), sunCol: col(.35, .5, .9, .22), zen: col(.006, .010, .026), hor: col(.052, .044, .062), glow: col(.05, .07, .12, .3), cloud: col(.05, .048, .06), shade: col(.022, .021, .03), cover: .5, fog: col(.034, .030, .042), fogSun: col(0, 0, 0), dens: .0028, env: 1.6, lit: .62, glowK: 1.15, lamp: 88, sign: 1.15, exp: 1.45, head: 420, disc: 4, wet: .62 },
};

export function makeSky(renderer, size) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const u = { sun: { value: new THREE.Vector3() }, zen: { value: null }, hor: { value: null }, glow: { value: null }, cloud: { value: null }, shade: { value: null }, fog: { value: null }, cover: { value: 0 }, disc: { value: 0 }, star: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: u,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: NOISE + /* glsl */`
varying vec3 d; uniform vec3 sun,zen,hor,glow,cloud,shade,fog; uniform float cover,disc,star;
float den(vec2 p){ float a=fbm(p*.55),b=fbm(p*1.7+a*1.6); float c=fbm(p*6.+b*2.); return smoothstep(cover,cover+.34,a*.62+b*.36+c*.12); }
void main(){ vec3 v=normalize(d); float y=max(v.y,0.), m=max(dot(v,sun),0.);
  vec3 c=mix(hor,zen,1.-exp(-y*4.2)); c+=glow*(pow(m,7.)*.32+pow(m,60.)*.6)*exp(-y*1.5);
  if(star>0.&&y>.05){ vec2 q=v.xz/(1.+v.y)*430.; float h=h21(floor(q)); c+=star*step(.9965,h)*smoothstep(.5,.0,length(fract(q)-.5))*.22*fract(h*3000.); }
  float dv=0.;
  if(v.y>.015){ vec2 p=v.xz/(v.y+.09)*1.05+vec2(3.1,7.7); dv=den(p);
    vec2 l=normalize(sun.xz+1e-4)*.13; float sh=0.; for(int i=1;i<5;i++) sh+=den(p+l*float(i)); sh*=.25;
    vec3 k=mix(cloud,shade,clamp(sh*.8+dv*.38,0.,1.)); k+=glow*pow(m,5.)*.7*(1.-dv*.8);
    float a=dv*smoothstep(.015,.16,v.y); k=mix(hor*.9,k,smoothstep(.0,.3,v.y)); c=mix(c,k,a*.92); dv=a; }
  c+=disc*vec3(1.,.72,.42)*smoothstep(.99965,.99985,dot(v,sun))*(1.-dv*.85);
  c=mix(fog+glow*pow(m,6.)*.35,c,smoothstep(-.02,.07,v.y));
  gl_FragColor=vec4(c,1.); }`,
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat));
  const cam = new THREE.CubeCamera(.1, 50, rt);
  return {
    texture: rt.texture,
    render(t) {
      u.sun.value.copy(t.sun);
      for (const k of ['zen', 'hor', 'glow', 'cloud', 'shade', 'fog']) u[k].value = t[k];
      u.cover.value = t.cover; u.disc.value = t.disc; u.star.value = t === TIMES.night ? 1 : 0;
      cam.update(renderer, scene);
    },
  };
}
