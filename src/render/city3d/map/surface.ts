/**
 * One material for the whole city. A photograph of each surface sits in one stacked texture (assets/streets), and every
 * corner says which one it wants, so brick, tarmac, glass and grass are still a single draw call to a square.
 */
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, Vector2 } from 'three';
import SHEET from '../../../../assets/streets/surfaces.jpg';

/** The order they are stacked in; the last three have no photograph. */
export const SURFACE = { brick: 0, stock: 1, concrete: 2, tarmac: 3, slabs: 4, grass: 5, tiles: 6, render: 7, plain: 8, glass: 9, lit: 10 } as const;
export type Surface = keyof typeof SURFACE;
/** Metres one copy of the photograph covers. */
export const COVERS: Record<Surface, number> = { brick: 1.15, stock: 1.5, concrete: 4, tarmac: 5, slabs: 2.5, grass: 5, tiles: 2.6, render: 4, plain: 1, glass: 1, lit: 1 };
const SIDE = 512; const DEEP = 8;

export interface Surfaces { material: MeshStandardMaterial; dispose: () => void }
export function surfaces(wet: boolean): Surfaces {
  const data = new Uint8Array(SIDE * SIDE * 4 * DEEP).fill(128);
  const tex = new DataArrayTexture(data, SIDE, SIDE, DEEP);
  tex.format = RGBAFormat; tex.wrapS = tex.wrapT = RepeatWrapping; tex.minFilter = LinearMipmapLinearFilter; tex.magFilter = LinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = SIDE; c.height = SIDE * DEEP; const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0); data.set(g.getImageData(0, 0, SIDE, SIDE * DEEP).data); tex.needsUpdate = true; c.width = c.height = 1;
  };
  img.src = SHEET;
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, envMapIntensity: 0.55 });
  material.onBeforeCompile = (s) => {
    s.uniforms.skins = { value: tex }; s.uniforms.wetness = { value: new Vector2(wet ? 1 : 0, 0) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 skin; varying vec3 vSkin; varying float vY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = skin; vY = position.y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray skins; uniform vec2 wetness; varying vec3 vSkin; varying float vY;')
      // A second, slower reading of the same photograph breaks up the repeat; walls are darker for their bottom metre, where rain and road spray splash.
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat kind = floor(vSkin.z + 0.5); if (kind < 7.5) { vec3 grain = texture(skins, vec3(vSkin.xy, kind)).rgb * 2.0; float slow = dot(texture(skins, vec3(vSkin.xy * 0.137, kind), 4.5).rgb, vec3(0.667)); diffuseColor.rgb *= grain * mix(1.0, slow, 0.45); } if (kind < 2.5 || (kind > 5.5 && kind < 7.5)) diffuseColor.rgb *= mix(0.8, 1.0, smoothstep(-0.1, 1.2, vY));')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (kind > 8.5 && kind < 9.5) roughnessFactor = 0.12; else if (wetness.x > 0.5 && (kind == 3.0 || kind == 4.0)) { roughnessFactor = 0.42; diffuseColor.rgb *= 0.62; }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (kind > 9.5) totalEmissiveRadiance += diffuseColor.rgb * 0.9;');
  };
  return { material, dispose: () => { tex.dispose(); material.dispose(); } };
}
