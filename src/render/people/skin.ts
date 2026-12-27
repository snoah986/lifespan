/**
 * What people are made of, as light sees it. There are no photographs here: pores, freckles, stubble, denim and knitting
 * are worked out for each point from where it sits on the resting body, so they never slide, stretch or need loading.
 */
import { CanvasTexture, Color, CustomBlending, DoubleSide, LinearMipmapLinearFilter, MeshStandardMaterial, OneFactor, RepeatWrapping, ShaderChunk, SRGBColorSpace, Vector4, ZeroFactor, type Material } from 'three';
import { rolls } from './hair';
import type { PersonSpec } from './spec';
import type { Weave } from './garments';

const NOISE = /* glsl */ `
float h31(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float blob(vec3 p, vec3 c, vec3 r){ vec3 d = (p-c)/r; return exp(-dot(d,d)); }
vec3 tilt(vec3 n, vec3 v, float h){ vec3 x = dFdx(v), y = dFdy(v); vec3 a = cross(y,n), b = cross(n,x); float d = dot(x,a); vec3 g = sign(d)*(dFdx(h)*a + dFdy(h)*b); return normalize(abs(d)*n - g); }
`;
const PASS = '#include <common>\nattribute vec3 rest; attribute vec4 mask; varying vec3 vRest; varying vec4 vMask;';
/** Light goes a little way into skin and comes out redder, so the edge of a shadow on a face is warm and soft. */
const SOFT = (skin: string): string => `float raw = dot( geometryNormal, directLight.direction ); float dotNL = saturate( raw ); ${skin}`;
const LIGHTS = ShaderChunk.lights_physical_pars_fragment;
const HOOK = /float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);\s*vec3 irradiance = dotNL \* directLight\.color;/;
const GLOSS = 'directSpecular += irradiance * specularBRDF';
/** The engine's own light sum with our first lines, and shine only from lights that are in front of the surface. */
export function relit(code: string, gloss: boolean): string {
  if (!HOOK.test(LIGHTS) || !LIGHTS.includes(GLOSS)) throw new Error('three.js has changed how it adds up light: see people/skin.ts');
  return LIGHTS.replace(HOOK, code).replace(GLOSS, gloss ? 'directSpecular += dotNL * directLight.color * specularBRDF' : 'directSpecular += 0.0 * specularBRDF');
}
const light = (code: string, gloss: boolean) => (s: string): string => s.replace('#include <lights_physical_pars_fragment>', relit(code, gloss));

export function skinMaterial(spec: PersonSpec): Material {
  const m = new MeshStandardMaterial({ color: spec.skin, roughness: 0.52, metalness: 0 });
  const dark = new Color(spec.skin).getHSL({ h: 0, s: 0, l: 0 }).l < 0.3 ? 1 : 0;
  const u = {
    lipC: { value: new Color(spec.lip) }, hairC: { value: new Color(spec.hairColour) }, browC: { value: new Color(spec.browColour) },
    who: { value: new Vector4(spec.lines, spec.freckles ? 1 : 0, spec.beard === 'full' ? 0.75 : spec.beard === 'stubble' ? 0.62 : spec.sex === 'male' && spec.age > 17 ? 0.2 : 0, dark) },
    tone: { value: new Vector4(spec.age < 13 ? 1.3 : 1, spec.hair === 'bald' ? 0.28 : spec.hair === 'wisps' ? 0.25 : 0.86, spec.beard === 'moustache' ? 1 : 0, spec.seed % 97) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', PASS).replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vMask = mask;');
    s.fragmentShader = light(SOFT('vec3 irradiance = saturate( ( raw + vec3( .34, .13, .07 ) ) / vec3( 1.34, 1.13, 1.07 ) ) * directLight.color; '), true)(s.fragmentShader)
      .replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying vec4 vMask; uniform vec3 lipC, hairC, browC; uniform vec4 who, tone;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 r = vRest; vec3 a = vec3(abs(r.x), r.yz); float face = smoothstep(5.9, 6.2, r.y) * step(a.x, 1.3);
        float slow = vn(r*3.1+tone.w), mid = vn(r*9.+tone.w), fine = vn(r*31.);
        vec3 base = diffuseColor.rgb;
        base *= 1. + (slow-.5)*.13 + (mid-.5)*.09 + (fine-.5)*.06;
        vec3 flush = base * mix(vec3(1.1,.76,.7), vec3(1.02,.84,.8), who.w);
        float red = blob(a, vec3(.5,6.92,1.3), vec3(.26,.24,.4))*.75 + blob(r, vec3(0.,6.88,1.68), vec3(.17,.15,.2))*.7 + smoothstep(.76,.92,a.x)*step(r.z,1.)*face*.6 + blob(r, vec3(0.,6.32,1.45), vec3(.2,.13,.3))*.4;
        red += (1.-face)*(smoothstep(.5,.75,mid)*.1);
        base = mix(base, flush, clamp(red*tone.x*(.55+.6*slow), 0., 1.)*face + red*(1.-face)*.4);
        // Round the eyes the skin is thin.
        float lid = blob(a, vec3(.31,7.3,1.3), vec3(.2,.13,.35)), under = blob(a, vec3(.3,7.12,1.36), vec3(.17,.065,.3));
        base = mix(base, base*vec3(.86,.72,.72), clamp(lid*.55 + under*(.35+.4*who.x), 0., .8)*face);
        base = mix(base, base*vec3(.62,.5,.48), blob(a, vec3(.085,6.79,1.52), vec3(.05,.035,.09))*face);
        base *= 1. - .28*blob(r, vec3(0.,6.02,.95), vec3(.7,.2,.6));
        if (who.y > .5) { vec3 c = floor(r*26.); float f = h31(c); vec3 q = fract(r*26.)-.5; float spot = step(.72,f)*smoothstep(.42,.12,length(q + (vec3(h31(c+3.),h31(c+7.),h31(c+11.))-.5)*.4)); base = mix(base, base*vec3(.74,.56,.44), spot*.6*(blob(a,vec3(.35,6.95,1.5),vec3(.4,.26,.5))+.25*(1.-face))); }
        if (who.x > .45) { float f = vn(r*7.+3.); base = mix(base, base*vec3(.8,.68,.58), smoothstep(.7,.8,f)*(who.x-.4)*.8); }
        float lip = smoothstep(.3,.62,vMask.x);
        vec3 lc = lipC * (1. + (vn(r*vec3(46.,7.,7.))-.5)*.22); base = mix(base, lc, lip*.86);
        base *= 1. - .55*lip*exp(-pow((r.y-6.612-.018*cos(r.x*14.))/.011, 2.));
        // Hair that has only just come through the skin.
        float grain = smoothstep(.25,.75,vn(r*70.));
        float shave = vMask.z*who.z; base = mix(base, mix(browC*.55, base*.62, .45), shave*(.55+.45*grain));
        if (tone.z > .5) base = mix(base, browC*.6, vMask.w*.6);
        base = mix(base, hairC*.42, smoothstep(.0,.55,vMask.y)*tone.y);
        base = mix(base, browC*.8, .38*smoothstep(.045,.01,abs(r.y-(7.485+.06*sin(clamp((a.x-.1)/.36,0.,1.)*1.57)-.42*pow(max(0.,a.x-.42),1.25))))*smoothstep(.09,.17,a.x)*(1.-smoothstep(.46,.6,a.x))*step(.7,r.z));
        diffuseColor.rgb = base;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float oil = blob(r, vec3(0.,7.75,1.5), vec3(.45,.3,.5)) + blob(r, vec3(0.,7.0,1.7), vec3(.14,.4,.3)); roughnessFactor = mix(.6, .43, clamp(oil,0.,1.)*face); roughnessFactor = mix(roughnessFactor, .34, lip); roughnessFactor += .1*(fine-.5) + .25*shave;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float px = length(fwidth(r)); float near = smoothstep(.02, .004, px);
        float h = near * ( -.0016*smoothstep(.55,.9,vn(r*62.)) - .0009*smoothstep(.4,.9,vn(r*115.)) ) + (vn(r*22.)-.5)*.0022*smoothstep(.05,.01,px);
        h -= lip*near*.0025*smoothstep(.5,.8,vn(r*vec3(52.,6.,6.)));
        // A life written on a forehead.
        float wob = (vn(r*vec3(5.,3.,5.))-.5)*.09;
        float brow = 0.; for (int i = 0; i < 4; i++) { float y = 7.74 + float(i)*.105 + wob - a.x*a.x*.12; brow += exp(-pow((r.y-y)/.017,2.)); }
        float crow = 0.; for (int i = 0; i < 4; i++) { float t = float(i)-1.5; float y = 7.27 + t*.055 + (a.x-.5)*t*.32 + wob*.3; crow += exp(-pow((r.y-y)/.012,2.))*smoothstep(.49,.54,a.x)*(1.-smoothstep(.56,.68,a.x)); }
        float sag = exp(-pow((r.y-7.10+.12*(a.x-.3)*(a.x-.3)*6.)/.012,2.))*smoothstep(.12,.2,a.x)*(1.-smoothstep(.42,.52,a.x));
        float neck = 0.; for (int i = 0; i < 3; i++) neck += exp(-pow((r.y-5.85+float(i)*.2+wob+a.x*a.x*.2)/.016,2.));
        h -= .0065*who.x*( brow*(1.-smoothstep(.35,.62,a.x))*step(.9,r.z) + crow*step(.6,r.z) + sag*step(1.,r.z)*.8 + neck*(1.-smoothstep(.4,.8,a.x))*step(.1,r.z)*.8 ) * smoothstep(.06,.015,px);
        normal = tilt(normal, -vViewPosition, h*.1);`);
  };
  m.customProgramCacheKey = () => 'people-skin';
  return m;
}

const WEAVES: Record<Weave, string> = {
  jersey: 'float th = sin(q.x*150.)*sin(q.y*150.); h += th*.0016; tone = .97+.05*th;',
  denim: 'float th = sin((q.x+q.y*1.6)*95.); float white = vn(q*vec3(60.,14.,60.)); h += th*.002; tone = .9 + .1*th + .22*(white-.5); worn = smoothstep(.35,.8,vn(q*1.1))*.25;',
  knit: 'float cx = q.x*24.; float col = abs(fract(cx)-.5)*2.; float th = sin((q.y*26. + col*.9)*6.283)*.5+.5; h += (sqrt(max(0.,1.-col*col))*.8 + th*.45)*.012; tone = .72 + .22*(1.-col*col) + .14*th;',
  wool: 'float th = vn(q*vec3(58.,58.,58.)); h += (th-.5)*.005; tone = .9 + .2*(th-.5) + .08*(vn(q*17.)-.5);',
  cotton: 'float th = sin(q.x*210.)*.5+sin(q.y*210.)*.5; h += th*.0008; tone = .985+.02*th;',
  leather: 'float th = vn(q*40.); h += (th-.5)*.003; tone = .95+.1*(th-.5);',
  rubber: '', metal: 'float th = step(.5, fract(q.y*16.)); h += th*.006; tone = .6+.5*th;',
};
export function clothMaterial(weave: Weave, colour: string, creases: number): Material {
  const m = new MeshStandardMaterial({ color: colour, roughness: weave === 'leather' ? 0.38 : weave === 'rubber' ? 0.6 : weave === 'metal' ? 0.35 : weave === 'cotton' ? 0.8 : 0.95, metalness: weave === 'metal' ? 0.6 : 0, side: DoubleSide, vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.deep = { value: creases };
    s.vertexShader = s.vertexShader.replace('#include <common>', PASS).replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vMask = mask;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying vec4 vMask; uniform float deep;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Which way the threads run and where it bends: vMask.x is how much of an arm this is, vMask.y is 1 on a skirt.
        vec3 r = vRest, aa = vec3(abs(r.x), r.yz); float px = length(fwidth(r)); float h = 0., tone = 1., worn = 0.;
        float along, across, bend0;
        if (vMask.x > .5) { vec3 v = aa - vec3(1.68,5.25,.15), D = vec3(.631,-.672,.386); along = dot(v,D); vec3 B = normalize(cross(D, vec3(0.,0.,1.))), C = cross(D,B); across = atan(dot(v,B),dot(v,C))*.45; bend0 = exp(-pow((along-2.35)/.6,2.)) + smoothstep(3.0,4.1,along)*.8 + exp(-pow(along/.55,2.))*.35; }
        else if (r.y < .1 && vMask.y < .5) { vec3 v = aa - vec3(1.1,.49,.12); along = -v.y; across = atan(v.x - along*.14, v.z)*.7; bend0 = exp(-pow((along-4.25)/.75,2.))*.75 + smoothstep(6.6,7.9,along) + exp(-pow((along-.5)/.7,2.))*.6; }
        else { along = r.y; across = atan(r.x, r.z-.3)*1.6; bend0 = smoothstep(2.9,1.,r.y)*.55*(1.-vMask.y) + exp(-pow((aa.x-1.45)/.5,2.)-pow((r.y-4.5)/.8,2.))*.5; }
        vec3 q = vec3(across, along, 0.); { ${WEAVES[weave]} }
        float near = smoothstep(.05, .008, px); h *= near; tone = mix(1., tone, near);
        float bend = clamp(bend0,0.,1.)*deep;
        vec3 w = r*vec3(1.1,.8,1.1); float warp = vn(w*1.7)*1.6;
        float a1 = abs(fract(along*1.25 + warp)-.5)*2., a2 = abs(fract(along*2.3 - warp*1.3 + r.z*.4)-.5)*2.;
        float fold = (1.-pow(a1,1.4))*.6*smoothstep(.25,.75,vn(w*1.3+4.)) + (1.-pow(a2,1.3))*.35*smoothstep(.35,.8,vn(w*2.1+9.));
        float big = vn(r*vec3(1.5,.7,1.5)+7.);
        float crease = fold*bend*.09 + (big-.5)*.10*deep; h += crease;
        diffuseColor.rgb *= tone; diffuseColor.rgb *= 1. - .30*bend*(1.-fold)*.6; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.35+.03, worn);
        if (!gl_FrontFacing) diffuseColor.rgb *= .45;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = tilt(normal, -vViewPosition, h*.1);');
  };
  m.customProgramCacheKey = () => `people-cloth-${weave}`;
  return m;
}

let strands: CanvasTexture | undefined;
/** Four locks side by side, each a few dozen hairs that thin out towards the tips. */
function locks(): CanvasTexture {
  if (strands) return strands;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!; const roll = rolls(91);
  for (let k = 0; k < 4; k++) for (let i = 0; i < 46; i++) {
    const x = k * 128 + 10 + roll() * 108; const end = 256 * (0.62 + roll() * 0.38); const v = Math.round(150 + roll() * 105); const bow = (roll() - 0.5) * 16; const wide = 1.6 + roll() * 2.6;
    g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(x - wide, 0); g.quadraticCurveTo(x - wide * 0.7 + bow, end * 0.6, x + bow * 0.6, end); g.quadraticCurveTo(x + wide * 0.7 + bow, end * 0.6, x + wide, 0); g.fill();
  }
  strands = new CanvasTexture(c); strands.flipY = false; strands.colorSpace = SRGBColorSpace; strands.wrapS = RepeatWrapping; strands.minFilter = LinearMipmapLinearFilter; strands.anisotropy = 4;
  return strands;
}
/** Shines along the strand, the way hair does, rather than in a spot. */
export function hairMaterial(colour: string, coarse: boolean): Material {
  const m = new MeshStandardMaterial({ color: colour, map: locks(), alphaTest: 0.32, side: DoubleSide, roughness: 1, envMapIntensity: 0.6 }); m.alphaToCoverage = true;
  // Coverage is written into the canvas's own see-through channel unless it is told not to be.
  m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = ZeroFactor; m.blendSrcAlpha = ZeroFactor; m.blendDstAlpha = OneFactor;
  m.onBeforeCompile = (s) => {
    s.uniforms.shine = { value: coarse ? 0.16 : 0.55 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 dir; attribute vec2 shade; varying vec3 vDir; varying vec2 vShade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade; vec3 along3 = dir;\n#ifdef USE_SKINNING\n\talong3 = ( skinMatrix * vec4( along3, 0.0 ) ).xyz;\n#endif\n\tvDir = normalMatrix * along3;');
    s.fragmentShader = light(`float raw = dot( geometryNormal, directLight.direction ); float dotNL = saturate( raw ); vec3 T = normalize( vDir ); vec3 H = normalize( directLight.direction + geometryViewDir );
      float th = dot( T, H ) + .06; float th2 = dot( T, H ) - .1; float s1 = pow( max( 0., 1. - th * th ), 60. ), s2 = pow( max( 0., 1. - th2 * th2 ), 14. ); float lit = smoothstep( -.25, .5, raw );
      reflectedLight.directSpecular += directLight.color * lit * shine * ( s1 * .16 + s2 * .5 * material.diffuseColor );
      vec3 irradiance = saturate( ( raw + .35 ) / 1.35 ) * directLight.color;`, false)(s.fragmentShader)
      .replace('#include <common>', '#include <common>\nvarying vec3 vDir; varying vec2 vShade; uniform float shine;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vShade.x * mix( .55, 1.12, smoothstep( 0., .6, vShade.y ) );')
      .replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;').replace('#include <normal_fragment_begin>', ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;'));
  };
  m.customProgramCacheKey = () => 'people-hair';
  return m;
}
export function eyeMaterial(colour: string, age: number): Material {
  const m = new MeshStandardMaterial({ color: '#d9d2ca', roughness: 0.16, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.iris = { value: new Color(colour) }; s.uniforms.old = { value: Math.max(0, (age - 55) / 45) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBall = normalize( position );');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBall; uniform vec3 iris; uniform float old;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 b = normalize(vBall); float rr = length(b.xy)/.46, an = atan(b.y,b.x);
        vec3 white = diffuseColor.rgb*mix(vec3(1.),vec3(.95,.9,.8),old); white = mix(white, white*vec3(1.,.72,.68), smoothstep(.55,1.,abs(b.x))*.55); white = mix(white, white*vec3(1.,.6,.55), smoothstep(.62,.68,vn(vec3(b.xy*vec2(9.,22.),b.z)))*smoothstep(.5,.9,abs(b.x))*.5);
        float ray = vn(vec3(cos(an)*13., sin(an)*13., rr*1.6)); vec3 ic = iris*(.75+ray*.95)*mix(1.5,.8,smoothstep(.3,.95,rr)); ic = mix(ic, iris*vec3(1.7,1.25,.7), (1.-smoothstep(.36,.56,rr))*.35);
        ic *= 1.-.75*smoothstep(.8,1.,rr); ic = mix(vec3(.008), ic, smoothstep(.36,.41,rr));
        vec3 e = b.z > 0. ? mix(ic, white, smoothstep(.95,1.06,rr)) : white;
        // The lid and the lashes keep the light off the top of it.
        e *= mix(1., .42, smoothstep(.02,.52,b.y)) * mix(1.,.72,smoothstep(.2,.5,-b.y)); diffuseColor.rgb = e;`)
      // A window, somewhere, in every eye.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (b.z > 0.) totalEmissiveRadiance += vec3(.85)*smoothstep(.075,.045,length((b.xy-vec2(.15,.17))*vec2(1.,.85))) + vec3(.1)*smoothstep(.16,.05,length(b.xy-vec2(-.17,-.16)));');
  };
  m.customProgramCacheKey = () => 'people-eye';
  return m;
}
