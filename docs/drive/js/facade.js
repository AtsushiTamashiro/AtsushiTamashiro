// ビル外壁: 窓の奥行き・室内の視差・ガラスの歪みまで 1 枚の面で描くマテリアル
import { std, NOISE } from './common.js';
import { LAYER } from './textures.js';

export const facadeMaterial = () => std({ vertexColors: true, roughness: 1, metalness: 1 }, {
  vPars: 'attribute vec4 aF, aS; varying vec4 vF; flat varying vec4 vS; varying vec3 vNw;',
  vMain: 'vF=aF; vS=aS; vNw=normal;',
  fPars: NOISE + /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uTex; uniform float uLit,uGlow; varying vec4 vF; flat varying vec4 vS; varying vec3 vNw;
vec3 gAlb,gEmi,gNrm; float gRgh,gMet;
float bx(vec2 q,vec4 r,vec2 w){ vec2 a=clamp((q-r.xy)/w+.5,0.,1.),b=clamp((r.zw-q)/w+.5,0.,1.); return a.x*a.y*b.x*b.y; }
vec3 room(vec2 p,vec3 rd,vec3 sz,float id,float shop,out float lum){
  vec3 rp=vec3(p,0.), t3=vec3((rd.x>0.?sz.x-rp.x:-rp.x)/(abs(rd.x)<1e-4?1e-4:rd.x),(rd.y>0.?sz.y-rp.y:-rp.y)/(abs(rd.y)<1e-4?1e-4:rd.y),sz.z/max(rd.z,1e-3));
  float t=min(t3.x,min(t3.y,t3.z)); vec3 h=rp+rd*t; vec3 wall=mix(vec3(.62,.57,.5),vec3(.5,.55,.58),h11(id+3.)); vec3 c;
  lum=1.;
  if(t==t3.y){ if(rd.y>0.){ vec2 g=abs(fract(h.xz/vec2(1.8,1.6))-.5); c=vec3(.7); lum=1.+3.*step(g.x,.34)*step(g.y,.1);} else c=vec3(.26,.21,.17); }
  else if(shop>.5){ float hx=t==t3.z?h.x:h.z+7., k=h11(id*3.3); // 店内: 棚 / 喫茶 / 衣料
    if(k<.42){ vec2 s=vec2(hx/.2,h.y/.42),i=floor(s),g=fract(s); vec3 o=.2+.6*vec3(h21(i+id),h21(i+id+4.),h21(i+id+8.)); o=mix(o,vec3(dot(o,vec3(.33))),.45); c=h.y<2.3?mix(vec3(.16,.13,.1),o*.75,step(.12,g.x)*step(.14,g.y)*step(g.y,.5+.42*h21(i))):wall*.8; }
    else if(k<.74){ c=h.y<1.15?vec3(.15,.075,.035)*(.75+.35*step(.08,fract(hx*3.))):vec3(.55,.40,.24); vec2 f=abs(vec2(fract(hx*.55)-.5,(h.y-1.85)*.55)); if(f.x<.19&&f.y<.2) c=f.x<.16&&f.y<.165?.12+.45*vec3(h21(vec2(floor(hx*.55),id)),.35,.25):vec3(.07); }
    else { float i=floor(hx/.11); c=h.y>.7&&h.y<1.75&&h21(vec2(floor(hx/1.4),id))<.7?(.14+.6*vec3(h21(vec2(i,id)),h21(vec2(i,id+2.)),h21(vec2(i,id+5.))))*(.6+.5*sin(hx*57.)):wall*.85; }
    if(t!=t3.z) c*=.8; }
  else if(t==t3.z){ c=wall; float b=h21(floor(vec2(h.x*1.1,1.))+id), top=.9+b*1.3;
   { c=h.y<top?mix(vec3(.16,.12,.09),vec3(.42,.36,.3),h21(vec2(floor(h.x*1.1),id))):c; vec2 pq=abs(vec2(fract(h.x*.45)-.5,(h.y-1.75)*.5)); if(pq.x<.16&&pq.y<.17) c=.2+.5*vec3(h11(id),h11(id+1.),h11(id+2.)); } }
  else c=wall*.82;
  lum*=mix(1.,.45,clamp(h.z/sz.z,0.,1.))*(.75+.25*h.y/sz.y);
  if(shop>.5){ // 手前の客とテーブルの影
    vec2 a=(p+rd.xy/max(rd.z,.01)*1.5); float i=floor(a.x/1.25); if(h21(vec2(i,id+11.))<.42&&a.x>.2&&a.x<sz.x-.2){ vec2 g=vec2(a.x-(i+.5)*1.25,a.y); float hh=1.5+.22*h21(vec2(i,id)); vec3 o=(.02+.09*h21(vec2(i,id+4.)))*mix(vec3(.8,.85,1.),vec3(1.,.8,.65),h21(vec2(i,id+1.)));
      if(length((g-vec2(0.,hh))*vec2(1.25,1.))<.13) { c=vec3(.07,.045,.035); lum=.7; } else if(g.y<hh-.13&&abs(g.x)<mix(.13,.24,smoothstep(hh-.13,hh-.32,g.y))*mix(.75,1.,step(.8,g.y))) { c=o; lum=.7; } }
    else if(h21(vec2(i,id+12.))<.4&&abs(a.y-.72)<.03) { c=vec3(.2,.1,.05); lum=.8; } }
  return c; }
void facade(){
  vec2 p=vF.xy, fw=max(fwidth(p),vec2(1e-3)); float W=vF.z,H=vF.w, seed=vS.x, st=vS.y, fh=abs(vS.w); bool hs=st>3.5&&st<4.5;
  vec3 Nn=normalize(vNw),T=normalize(cross(vec3(0,1,0),Nn)); vec3 V=normalize(vWV); vec3 rd=vec3(dot(V,T),V.y,max(-dot(V,Nn),.02));
  float gh=hs?.42:(vS.w<0.?.4:(st<.5?5.:4.2)); bool shop=p.y<gh&&vS.w>0.&&!hs; vec2 q,cell,sz; vec4 r; float dep; 
  if(shop){ float n=max(1.,floor(W/5.)); sz=vec2(W/n,gh); cell=vec2(clamp(floor(p.x/sz.x),0.,n-1.),-1.); q=vec2(p.x-cell.x*sz.x,p.y); r=vec4(.22,h21(cell+seed)<.25?.75:.12,sz.x-.22,gh-1.02); dep=.32; }
  else { float mg=st<.5?.0:(hs?.35:.7), n=max(1.,floor((W-2.*mg)/vS.z)); sz=vec2((W-2.*mg)/n,fh); float yy=p.y-gh; cell=vec2(floor((p.x-mg)/sz.x),floor(yy/fh)); q=vec2(p.x-mg-cell.x*sz.x,yy-cell.y*fh);
    if(st<.5){ r=vec4(.035,.55,sz.x-.035,fh-.03); dep=.06; }
    else if(st<1.5){ float k=.22+.1*h11(seed); r=vec4(sz.x*k,.85,sz.x*(1.-k),fh-.55); dep=.22; }
    else if(st<2.5){ r=vec4(.35,.08,sz.x-.35,2.15); dep=.16; }
    else if(hs){ float k=h21(cell*3.1+seed*5.), w=min(sz.x-.5,k<.45?1.75:(k<.7?.8:0.)); float cx=sz.x*(.35+.3*h21(cell+seed)); bool door=cell.y<.5&&k<.3; r=vec4(cx-w*.5,door?.12:(k<.45?.85:1.15),cx+w*.5,2.0); if(k>=.7) r=vec4(9.,9.,-9.,-9.); r.x=max(r.x,.12); r.z=min(r.z,sz.x-.12); dep=.09; }
    else { r=vec4(.0,.95,sz.x,fh-.5); dep=.18; }
    if(cell.x<0.||cell.x>=n||p.y<gh||W<2.1||st>4.5||yy>floor((H-gh-(hs?0.:1.)+.3)/fh)*fh) r=vec4(9.,9.,-9.,-9.); }
  float id=h21(cell*1.7+seed*13.7);
  // 外壁
  float lay=hs?5.:st<.5?${LAYER.concrete}.:(st<1.5?(h11(seed*3.1)<.5?${LAYER.tile}.:(h11(seed*3.7)<.2?${LAYER.brick}.:${LAYER.stucco}.)):(st<2.5?${LAYER.stucco}.:(h11(seed*5.3)<.5?${LAYER.tile}.:${LAYER.concrete}.)));
  float sc=lay==2.?1.2:(lay==3.?1.7:(lay==1.?3.6:2.4)); vec4 tx=texture(uTex,vec3(p/sc,lay));
  float grime=fbm(vec2(p.x*1.3,p.y*.12)+seed*7.), under=shop?0.:smoothstep(.9,.0,abs(q.y-r.y+.45))*step(q.y,r.y)*step(r.x,q.x)*step(q.x,r.z);
  if(vColor.r>1.){ grime=mix(grime,.85,.75); under*=.3; } // 塗りたての白壁
  gAlb=vColor*tx.b*mix(.72,1.12,grime)*(1.-.28*under*fbm(p*vec2(7.,.5)))*mix(.72,1.,smoothstep(0.,1.6,p.y))*mix(.75,1.,smoothstep(0.,3.,H-p.y+grime));
  if(hs){ if(h11(seed*7.7)<.6){ float sd=fract(p.y/.31); gAlb*=mix(.78,1.,smoothstep(0.,.10+fw.y*3.,sd)); } if(p.y<gh) gAlb=vec3(.36,.35,.33)*tx.b; }
  vec2 tn=(tx.rg*2.-1.)*exp(-max(fw.x,fw.y)*8.); gNrm=normalize(Nn+T*tn.x*.9+vec3(0,1,0)*tn.y*.9); gRgh=tx.a; gMet=0.; gEmi=vec3(0);
  if(st<.5&&!shop){ gAlb=vColor*.35; gRgh=.22; gMet=.35; gNrm=Nn; }
  float op=bx(q,r,fw); if(op<=0.) return;
  float far=smoothstep(.35,1.1,max(fw.x/sz.x,fw.y/sz.y)*2.);
  vec2 q2=q+rd.xy/rd.z*dep; float gl=mix(bx(q2,r,fw),1.,far);
  vec3 rev=vColor*.55*tx.b*mix(.6,1.,smoothstep(r.w,r.w-.9,q.y));
  // 枠
  vec2 e=min(q2-r.xy,r.zw-q2); float fr=1.-smoothstep(.045,.045+fw.x,min(e.x,e.y)); float mid=(r.x+r.z)*.5;
  if(st>.5||shop) fr=max(fr,1.-smoothstep(.028,.028+fw.x,abs(q2.x-mid))); if(shop) fr=max(fr,1.-smoothstep(.03,.03+fw.y,abs(q2.y-2.35)));
  if(shop&&h11(id*91.)<.12){ fr=1.; }
  fr*=1.-far;
  vec3 frc=h11(seed*9.)<(hs?.3:.5)?vec3(.05):vec3(.42,.41,.39);
  if(shop&&h11(id*91.)<.12) frc=mix(vec3(.30,.31,.30),vec3(.34,.30,.24),h11(id*5.))*(.62+.38*smoothstep(.0,.35,fract(q2.y*9.)));
  float lum; vec3 rm=room(q2-vec2(0.,.0),rd,vec3(sz.x,sz.y,shop?5.:4.2),id*77.,shop?1.:0.,lum);
  float lit=step(h11(id*37.+.5),shop?min(uLit*1.6,.92):(!hs&&(st<.5||st>2.5)?mix(uLit,step(h21(vec2(cell.y,seed)),uLit),.6):uLit*.85));
  vec3 lc=mix(vec3(1.,.80,.56),vec3(.90,.96,1.),step(!hs&&(st<.5||st>2.5)?.25:.55,h11(id*51.))); if(shop) lc=mix(vec3(1.,.86,.66),vec3(.96,.98,1.),step(.35,h11(id*51.)));
  float cu=h11(id*17.), cov=0.; vec3 cc=mix(vec3(.75,.7,.6),vec3(.5,.55,.6),h11(id*23.));
  float hh=(r.w-q2.y)/(r.w-r.y);
  if(!shop){ if(cu<.35) cov=step(hh,.25+cu*2.); else if(cu<.7) cov=step(min(q2.x-r.x,r.z-q2.x)/(r.z-r.x),.08+(cu-.35)); 
    if(!hs&&(st<.5||st>2.5)){ cc*=.75+.25*step(.35,fract(q2.y*14.))*(1.-far); } else cc*=.8+.2*sin(q2.x*42.+sin(q2.x*9.)*2.)*(1.-far); }
  vec3 inn=mix(rm*lum,cc*.62,cov*.92);
  float ge=(shop?1.15:.8)*uGlow*lit;
  vec3 gn=normalize(Nn+T*((h11(id*61.)-.5)*.03+(vn(p*1.3+seed)-.5)*.022)+vec3(0,1,0)*((h11(id*67.)-.5)*.02+(vn(p*1.1-seed)-.5)*.022));
  vec3 A=mix(inn*.10,vec3(.42,.5,.52),st<.5&&!shop?.42:.16); vec3 E=inn*lc*ge; float R=.075,M=st<.5&&!shop?.62:.34; 
  A=mix(A,frc,fr); E*=1.-fr; R=mix(R,.4,fr); M=mix(M,.3,fr);
  vec3 n2=normalize(mix(gn,Nn,fr));
  A=mix(rev,A,gl); E*=gl; R=mix(.9,R,gl); M*=gl;
  gAlb=mix(gAlb,A,op); gEmi=E*op; gRgh=mix(gRgh,R,op); gMet=mix(gMet,M,op); gNrm=normalize(mix(gNrm,n2,op)); 
}`,
  before: { opaque_fragment: 'outgoingLight=min(outgoingLight,vec3(9.));' },
  after: {
    color_fragment: 'facade(); diffuseColor.rgb=gAlb;',
    roughnessmap_fragment: 'roughnessFactor=gRgh;',
    metalnessmap_fragment: 'metalnessFactor=gMet;',
    normal_fragment_maps: 'normal=normalize((viewMatrix*vec4(gNrm,0.)).xyz);',
    emissivemap_fragment: 'totalEmissiveRadiance+=gEmi;',
  },
});
