import * as THREE from 'three';
import { clamp, lerp } from './util.js';
const VS = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 v;\n' + fs, uniforms: u, depthTest: false, depthWrite: false });
export class Renderer {
  constructor(canvas, lite) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.autoClear = true; r.setClearColor(0x000000);
    this.scale = 1; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.quad);
    const hf = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }; this.main = new THREE.WebGLRenderTarget(4, 4, { ...hf, samples: lite ? 0 : 4 }); this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.b = [1, 2, 3].map(() => [new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false }), new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false })]);
    this.down = pass('uniform sampler2D t; uniform vec2 px; uniform float th; void main(){ vec3 c=vec3(0.); for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++) c+=min(texture2D(t,v+px*vec2(i,j)).rgb,vec3(14.)); c/=9.; float l=max(c.r,max(c.g,c.b)); c*=smoothstep(th,th+1.2,l+.0001); gl_FragColor=vec4(c,1.); }', { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: .7 } });
    this.blur = pass('uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=texture2D(t,v).rgb*.227; c+=(texture2D(t,v+d*1.385).rgb+texture2D(t,v-d*1.385).rgb)*.316; c+=(texture2D(t,v+d*3.23).rgb+texture2D(t,v-d*3.23).rgb)*.0703; gl_FragColor=vec4(c,1.); }', { t: { value: null }, d: { value: new THREE.Vector2() } });
    this.u = { t: { value: null }, dp: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, time: { value: 0 }, asp: { value: 1 }, iPV: { value: new THREE.Matrix4() }, camP: { value: new THREE.Vector3() }, gamma: { value: 1 }, fear: { value: 0 }, nar: { value: 0 }, fade: { value: 0 }, fcol: { value: new THREE.Vector3() }, hurt: { value: 0 }, pingP: { value: new THREE.Vector3() }, pingR: { value: -1 }, pingA: { value: 0 }, wet: { value: 0 }, grain: { value: 1 }, slit: { value: 0 }, tint: { value: new THREE.Vector3(1, 1, 1) } };
    this.comp = pass(`uniform sampler2D t,dp,b0,b1,b2; uniform float time,asp,gamma,fear,nar,fade,hurt,pingR,pingA,wet,grain,slit; uniform mat4 iPV; uniform vec3 camP,pingP,fcol,tint;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
vec3 wp(vec2 u){ float d=texture2D(dp,u).r; vec4 q=iPV*vec4(vec3(u,d)*2.-1.,1.); return q.xyz/q.w; }
void main(){ vec2 c=v-.5; float r2=dot(c*vec2(asp,1.)*.8,c*vec2(asp,1.)*.8);
 vec2 u=v; float w=nar*.6+wet; u+=vec2(n(v*4.+time*.35)-.5,n(v*4.-time*.3+9.)-.5)*.022*w*smoothstep(0.,.25,r2+.08*w); u+=c*r2*-.05*(1.+fear);
 float ca=(.0012+.006*fear*fear+.010*hurt+.004*nar)*(r2*5.+.15); vec2 dir=c;
 vec3 col=vec3(texture2D(t,u+dir*ca).r,texture2D(t,u).g,texture2D(t,u-dir*ca).b);
 col+=texture2D(b0,u).rgb*.10+texture2D(b1,u).rgb*.12+texture2D(b2,u).rgb*.16;
 if(pingA>.001){ vec3 p=wp(u); float dd=texture2D(dp,u).r; if(dd<.99999){ float d=distance(p,pingP); vec2 e=vec2(.0014,.0014*asp); vec3 a=wp(u+vec2(e.x,0.))-wp(u-vec2(e.x,0.)),b=wp(u+vec2(0.,e.y))-wp(u-vec2(0.,e.y)); vec3 nn=normalize(cross(a,b)+1e-7); vec3 a2=wp(u+e)-p; float ed=clamp(length(a2)/(distance(p,camP)*.012)-1.,0.,1.);
   float ring=smoothstep(2.2,0.,abs(d-pingR))*step(d,pingR+.4)+smoothstep(.22,0.,abs(d-pingR))*1.6; float tr=step(d,pingR)*exp(-(pingR-d)*.13); vec3 g=abs(fract(p*2.)-.5); vec3 an=abs(nn); float gl=an.y>.6?min(g.x,g.z):an.x>.6?min(g.y,g.z):min(g.x,g.y); float grid=smoothstep(.035,.0,gl)*.6+ed*1.1;
   col+=vec3(.10,.95,.72)*(ring*.35+grid*(tr*.42+ring*.6))*pingA; } }
 col*=tint; float vig=1.-smoothstep(.12,.95,r2*(1.25+.9*fear+hurt)); col*=mix(.12,1.,vig);
 if(slit>.001){ float y=fract(v.y*9.+.5); float in1=step(.30,v.y)*step(v.y,.80); float s=smoothstep(.30,.36,y)*smoothstep(.76,.70,y)*in1*smoothstep(.10,.13,v.x)*smoothstep(.90,.87,v.x); col*=mix(1.,s,slit); col+=slit*(1.-s)*vec3(.0035,.004,.0038)*(.6+n(v*vec2(400.,60.))*.8); }
 col=aces(col*1.15); float l=dot(col,vec3(.3,.59,.11)); col=mix(vec3(l),col,.86-.35*fear*.6); col=mix(col,col*vec3(.90,1.03,1.0)+vec3(.0,.0035,.004),1.-smoothstep(0.,.4,l));
 col=pow(max(col,0.),vec3(1./(2.2*gamma))); float g=h(gl_FragCoord.xy+fract(time*7.13)*517.)-.5; col+=g*(.030+.045*fear+.03*nar)*grain*(1.-l*.6); col=mix(col,vec3(.35,.01,.0)*(1.-vig*.6),hurt*.55); col=mix(col,fcol,fade); gl_FragColor=vec4(col,1.); }`, this.u);
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() { const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, 1.5) * this.scale; this.r.setPixelRatio(1); this.r.setSize(Math.max(2, Math.round(w * d)), Math.max(2, Math.round(h * d)), false); const W = Math.max(8, Math.round(w * d)), H = Math.max(8, Math.round(h * d)); this.main.setSize(W, H); this.b.forEach((p, i) => p.forEach(t => t.setSize(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1))))); this.u.asp.value = w / h; this.aspect = w / h; }
  blit(m, to) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.sc, this.cam); }
  render(scene, cam, t) {
    const r = this.r, U = this.u; if (Math.abs(cam.aspect - this.aspect) > .001) { cam.aspect = this.aspect; cam.updateProjectionMatrix(); } r.setRenderTarget(this.main); r.render(scene, cam);
    let src = this.main.texture, w = this.main.width, h = this.main.height; this.b.forEach(([a, b], i) => { this.down.uniforms.t.value = src; this.down.uniforms.px.value.set(1 / w, 1 / h); this.down.uniforms.th.value = i ? -2 : .55; this.blit(this.down, a); w = a.width; h = a.height; this.blur.uniforms.t.value = a.texture; this.blur.uniforms.d.value.set(1 / w, 0); this.blit(this.blur, b); this.blur.uniforms.t.value = b.texture; this.blur.uniforms.d.value.set(0, 1 / h); this.blit(this.blur, a); src = a.texture; });
    U.t.value = this.main.texture; U.dp.value = this.main.depthTexture; U.b0.value = this.b[0][0].texture; U.b1.value = this.b[1][0].texture; U.b2.value = this.b[2][0].texture; U.time.value = t % 1000; U.iPV.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); U.camP.value.setFromMatrixPosition(cam.matrixWorld); this.blit(this.comp, null);
  }
}
