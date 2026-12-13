// src/gfx/grime.js
//
// Procedural, texture-free surface detail for flat-coloured geometry
// (merged boxes, prisms, tunnels, ...) built on MeshStandardMaterial.
//
// Usage:
//   const mat = new THREE.MeshStandardMaterial({ color: 0x8a8a86 });
//   applyGrime(mat, { kind: 'stone', scale: 1, strength: 1 });
//
// Notes / assumptions:
//   * Everything is world-space, so merged geometry and instanced meshes
//     share one continuous pattern with no UVs required.
//   * Only material.onBeforeCompile is used: no per-frame work, no textures,
//     no extra draw calls.
//   * Normals are transformed with mat3(modelMatrix) (and mat3(instanceMatrix)),
//     i.e. uniform-scale assumption for the normal transform. Non-uniform
//     instance scaling would skew the triplanar blend weights slightly; that is
//     acceptable for grime and cheaper than an inverse-transpose.
//   * All injected GLSL symbols are prefixed 'grime_' / 'vGrime' so nothing can
//     collide with three.js chunk symbols.
//   * GLSL contract of the injection:
//       - varyings vGrimeWPos / vGrimeWNrm are DECLARED in both stages,
//         immediately after #include <common>;
//       - they are ASSIGNED only in the vertex stage, after
//         #include <project_vertex>, where 'transformed' and 'objectNormal'
//         are both in scope;
//       - the fragment stage only reads them;
//       - helper functions are injected after #include <common> and before any
//         use, so every call site sees a matching declaration.

import * as THREE from 'three';
import { addGrimeTexture } from './grimetex.js';

const KINDS = ['stone', 'timber', 'slate', 'rock', 'plaster'];

// Declared in BOTH stages, right after #include <common>.
const VARYINGS = /* glsl */ `
varying vec3 vGrimeWPos;
varying vec3 vGrimeWNrm;
`;

// Vertex stage only. Injected after #include <project_vertex>.
// Deliberately does not rely on the 'worldPosition' varying from
// <worldpos_vertex>, which three.js only emits for USE_SHADOWMAP /
// USE_TRANSMISSION; the world position is derived here from 'transformed'.
const VERT_BODY = /* glsl */ `
	// --- grime: world position / world normal for triplanar texturing ---
	vec4 grimeWP = vec4( transformed, 1.0 );
	vec3 grimeWN = objectNormal;
	#ifdef USE_INSTANCING
		grimeWP = instanceMatrix * grimeWP;
		grimeWN = mat3( instanceMatrix ) * grimeWN;
	#endif
	grimeWP = modelMatrix * grimeWP;
	vGrimeWPos = grimeWP.xyz;
	vGrimeWNrm = normalize( mat3( modelMatrix ) * grimeWN );
`;

// Injected into the fragment stage after #include <common>, i.e. before any
// use. Uniforms, hashes, noise and pattern helpers only.
const HELPERS = /* glsl */ `
uniform float uGrimeScale;
uniform float uGrimeStrength;

float grime_hash11( float p ) {
	p = fract( p * 0.1031 );
	p *= p + 33.33;
	p *= p + p;
	return fract( p );
}

float grime_hash21( vec2 p ) {
	vec3 p3 = fract( vec3( p.x, p.y, p.x ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}

float grime_hash31( vec3 p ) {
	p = fract( p * 0.1031 );
	p += dot( p, p.yzx + 33.33 );
	return fract( ( p.x + p.y ) * p.z );
}

// hash -> vec3, for cheap per-cell colour tinting
vec3 grime_hash32( vec2 p ) {
	return vec3(
		grime_hash21( p + vec2( 17.13 ) ),
		grime_hash21( p + vec2( 41.77 ) ),
		grime_hash21( p + vec2( 73.41 ) )
	);
}

// 2D value noise (smoothstep interpolation)
float grime_vnoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	float a = grime_hash21( i );
	float b = grime_hash21( i + vec2( 1.0, 0.0 ) );
	float c = grime_hash21( i + vec2( 0.0, 1.0 ) );
	float d = grime_hash21( i + vec2( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

// 3D value noise (used for anisotropic / stretched grain)
float grime_vnoise3( vec3 p ) {
	vec3 i = floor( p );
	vec3 f = fract( p );
	vec3 u = f * f * ( 3.0 - 2.0 * f );
	float n000 = grime_hash31( i );
	float n100 = grime_hash31( i + vec3( 1.0, 0.0, 0.0 ) );
	float n010 = grime_hash31( i + vec3( 0.0, 1.0, 0.0 ) );
	float n110 = grime_hash31( i + vec3( 1.0, 1.0, 0.0 ) );
	float n001 = grime_hash31( i + vec3( 0.0, 0.0, 1.0 ) );
	float n101 = grime_hash31( i + vec3( 1.0, 0.0, 1.0 ) );
	float n011 = grime_hash31( i + vec3( 0.0, 1.0, 1.0 ) );
	float n111 = grime_hash31( i + vec3( 1.0, 1.0, 1.0 ) );
	float nx00 = mix( n000, n100, u.x );
	float nx10 = mix( n010, n110, u.x );
	float nx01 = mix( n001, n101, u.x );
	float nx11 = mix( n011, n111, u.x );
	float nxy0 = mix( nx00, nx10, u.y );
	float nxy1 = mix( nx01, nx11, u.y );
	return mix( nxy0, nxy1, u.z );
}

// 4-octave fbm
float grime_fbm( vec2 p ) {
	float sum = 0.0;
	float amp = 0.5;
	float norm = 0.0;
	for ( int k = 0; k < 4; k ++ ) {
		sum += amp * grime_vnoise( p );
		norm += amp;
		p *= 2.02;
		amp *= 0.5;
	}
	return sum / norm;
}

// 4-octave fbm, 3D. Always called with an explicit vec3 argument.
float grime_fbm3( vec3 p ) {
	float sum = 0.0;
	float amp = 0.5;
	float norm = 0.0;
	for ( int k = 0; k < 4; k ++ ) {
		sum += amp * grime_vnoise3( p );
		norm += amp;
		p *= 2.02;
		amp *= 0.5;
	}
	return sum / norm;
}

// 4-octave ridged noise (crack / crevice ridges)
float grime_ridged( vec2 p ) {
	float sum = 0.0;
	float amp = 0.5;
	float norm = 0.0;
	for ( int k = 0; k < 4; k ++ ) {
		float n = grime_vnoise( p );
		n = 1.0 - abs( n * 2.0 - 1.0 );
		n *= n;
		sum += amp * n;
		norm += amp;
		p *= 2.03;
		amp *= 0.5;
	}
	return sum / norm;
}

// Triplanar blend weights from |world normal|^4.
vec3 grime_weights( vec3 n ) {
	vec3 w = pow( abs( normalize( n ) ), vec3( 4.0 ) );
	return w / max( w.x + w.y + w.z, 0.0001 );
}

// Triplanar fbm. 'seed' decorrelates the three projections.
float grime_triplanar_fbm( vec3 wpos, vec3 wnrm, float sc, float seed ) {
	vec3 w = grime_weights( wnrm );
	vec3 p = wpos * sc + vec3( seed );
	float sx = grime_fbm( p.yz );
	float sy = grime_fbm( p.xz );
	float sz = grime_fbm( p.xy );
	return sx * w.x + sy * w.y + sz * w.z;
}

// Triplanar fbm stretched along world Y (grain / water streaks running
// up and down a surface). 'stretch' < 1 elongates features along Y.
// The 3D noise is sampled on each projection plane with a constant third
// component, so the three projections stay decorrelated while the argument
// type still matches grime_fbm3( vec3 ).
float grime_triplanar_grain( vec3 wpos, vec3 wnrm, float sc, float stretch, float seed ) {
	vec3 w = grime_weights( wnrm );
	vec3 p = wpos * sc + vec3( seed );
	vec3 q = vec3( p.x, p.y * stretch, p.z );
	float sx = grime_fbm3( vec3( q.y, q.z, 0.0 ) );
	float sy = grime_fbm3( vec3( q.x, q.z, 7.0 ) );
	float sz = grime_fbm3( vec3( q.x, q.y, 13.0 ) );
	return sx * w.x + sy * w.y + sz * w.z;
}

// Triplanar ridged noise (rock cracks).
float grime_triplanar_ridged( vec3 wpos, vec3 wnrm, float sc, float seed ) {
	vec3 w = grime_weights( wnrm );
	vec3 p = wpos * sc + vec3( seed );
	float sx = grime_ridged( p.yz );
	float sy = grime_ridged( p.xz );
	float sz = grime_ridged( p.xy );
	return sx * w.x + sy * w.y + sz * w.z;
}

// Ashlar / plank / slate course layout in a horizontal world plane.
// uvw = (horizontal distance along the wall, world y), both already scaled.
// rowH, blockW and mortar are all in the same (scaled) pattern space.
// Returns: x = row index, y = block index, z = mortar mask (1 = in mortar),
//          w = soft edge shading (0 at mortar, 1 in block interior).
vec4 grime_courses( vec2 uvw, float rowH, float blockW, float mortar, float stagger ) {
	float row = floor( uvw.y / rowH );
	float off = ( stagger > 0.5 && mod( abs( row ), 2.0 ) > 0.5 ) ? blockW * 0.5 : 0.0;
	float u = uvw.x + off;
	float col = floor( u / blockW );

	float fy = abs( fract( uvw.y / rowH ) - 0.5 ) * 2.0; // 1 mid-row, 0 at row seam
	float fx = abs( fract( u / blockW ) - 0.5 ) * 2.0;   // 1 mid-block, 0 at block seam

	float dy = ( 1.0 - fy ) * rowH;   // pattern units to nearest horizontal seam
	float dx = ( 1.0 - fx ) * blockW; // pattern units to nearest vertical seam
	float d = min( dy, dx );

	float mortarMask = 1.0 - smoothstep( mortar * 0.55, mortar, d );
	float edge = smoothstep( 0.0, mortar * 3.5, d );
	return vec4( row, col, mortarMask, edge );
}

// Horizontal coordinate of the wall plane, chosen by the dominant normal axis,
// so courses run continuously around corners without UVs.
float grime_hcoord( vec3 wpos, vec3 wnrm ) {
	vec3 a = abs( normalize( wnrm ) );
	return ( a.x >= a.z ) ? wpos.z : wpos.x;
}
`;

// Fragment stage only. Injected after #include <color_fragment>, where
// 'diffuseColor' has already been initialised. Reads the varyings, never
// writes them.
const FRAG_BODY = /* glsl */ `
	// ================= grime =================
	{
		float gSc = max( uGrimeScale, 0.001 );
		float gStr = clamp( uGrimeStrength, 0.0, 1.0 );

		vec3 gP = vGrimeWPos;
		vec3 gN = vGrimeWNrm;
		float gH = grime_hcoord( gP, gN );

		float gMul = 1.0;   // brightness multiplier

		#if GRIME_KIND == 0
		// ---- stone: ashlar courses, mortar, per-block tint, grime, streaks ----
		{
			// pattern space is world * gSc, so a feature of L metres is L * gSc
			// pattern units wide.
			float rowH = 0.32 * gSc;   // 32 cm courses
			float rowIdx = floor( gP.y / 0.32 );
			float bw = 0.55 * gSc + 0.25 * gSc * grime_hash11( rowIdx * 1.37 + 4.2 );
			vec4 c = grime_courses( vec2( gH * gSc, gP.y * gSc ), rowH, bw, 0.03 * gSc, 1.0 );

			float bh = grime_hash21( vec2( c.x, c.y ) + vec2( 3.1 ) );
			float blockVar = mix( 0.8, 1.1, bh );

			float grime = grime_triplanar_fbm( gP, gN, gSc * 1.7, 11.0 );
			float grimeMul = mix( 0.75, 1.0, grime );

			// vertical water streaks, strongest toward the base of the wall
			float streak = grime_triplanar_grain( gP, gN, gSc * 2.5, 0.12, 27.0 );
			streak = smoothstep( 0.35, 0.85, streak );
			float below = clamp( ( 1.2 - gP.y ) / 1.2, 0.0, 1.0 );
			float streakDark = 1.0 - 0.25 * below * streak;

			gMul = blockVar * grimeMul * streakDark;
			gMul *= mix( 1.0, 0.55 / 0.85, c.z ); // mortar lines ~x0.55 of stone
		}
		#elif GRIME_KIND == 1
		// ---- timber: horizontal planks, grain, per-plank tint ----
		{
			float plankH = 0.18 * gSc;
			// blockW huge => effectively no vertical seams; only plank gaps.
			vec4 c = grime_courses( vec2( gH * gSc, gP.y * gSc ), plankH, 10000.0 * gSc, 0.008 * gSc, 0.0 );

			float ph = grime_hash11( c.x * 2.71 + 0.9 );
			vec3 tint = grime_hash32( vec2( c.x, 5.0 ) );
			float plankTint = mix( 0.85, 1.12, ph );
			vec3 tintMul = vec3(
				mix( 1.0, tint.r, 0.10 ),
				mix( 1.0, tint.g, 0.08 ),
				mix( 1.0, tint.b, 0.06 )
			);

			// grain streaks stretched along the plank (world Y stretch)
			float grain = grime_triplanar_grain( gP, gN, gSc * 6.0, 0.10, 3.0 );
			grain = mix( 0.88, 1.08, grain );

			gMul = plankTint * grain;
			gMul *= mix( 1.0, 0.8, c.z ); // faint: the sampled timber has its own gaps
			diffuseColor.rgb *= mix( vec3( 1.0 ), tintMul, gStr );
		}
		#elif GRIME_KIND == 2
		// ---- slate: overlapping staggered rows, thin dark lines ----
		{
			float rowH = 0.22 * gSc;
			float bw = 0.30 * gSc;
			vec4 c = grime_courses( vec2( gH * gSc, gP.y * gSc ), rowH, bw, 0.010 * gSc, 1.0 );

			float sh = grime_hash21( vec2( c.x, c.y ) + vec2( 9.4 ) );
			float slateVar = mix( 0.88, 1.08, sh );

			float mottle = grime_triplanar_fbm( gP, gN, gSc * 3.0, 61.0 );
			float mottleMul = mix( 0.92, 1.05, mottle );

			gMul = slateVar * mottleMul;
			gMul *= mix( 1.0, 0.5, c.z );
		}
		#elif GRIME_KIND == 3
		// ---- rock: large fbm + fine ridged cracks, darkened crevices ----
		{
			float big = grime_triplanar_fbm( gP, gN, gSc * ( 1.0 / 0.6 ), 5.0 );
			float fine = grime_triplanar_fbm( gP, gN, gSc * ( 1.0 / 0.08 ), 23.0 );
			float cracks = grime_triplanar_ridged( gP, gN, gSc * ( 1.0 / 0.14 ), 47.0 );

			float bigMul = mix( 0.72, 1.12, big );
			float fineMul = mix( 0.90, 1.06, fine );
			// ridged noise peaks at crack lines: darken where it is high
			float crackMask = smoothstep( 0.55, 0.95, cracks );

			gMul = bigMul * fineMul * mix( 1.0, 0.55, crackMask );
		}
		#else
		// ---- plaster: soft blotchy stains, a few cracks, darker near ground ----
		{
			float blotch = grime_triplanar_fbm( gP, gN, gSc * 1.3, 13.0 );
			float stain = smoothstep( 0.40, 0.78, blotch );
			float stainMul = mix( 1.0, 0.78, stain );

			float cracks = grime_triplanar_ridged( gP, gN, gSc * 2.2, 89.0 );
			float crackMask = smoothstep( 0.72, 0.96, cracks );

			float ground = clamp( ( 0.9 - gP.y ) / 0.9, 0.0, 1.0 );
			float groundMul = mix( 1.0, 0.80, ground * ground );

			gMul = stainMul * mix( 1.0, 0.60, crackMask ) * groundMul;
		}
		#endif

		gMul = clamp( gMul, 0.0, 4.0 );
		diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( gMul ), gStr );
	}
`;

// Fragment stage only. Injected after #include <roughnessmap_fragment>, where
// 'roughnessFactor' has already been initialised.
const ROUGH_BODY = /* glsl */ `
	// ================= grime roughness =================
	{
		float gSc = max( uGrimeScale, 0.001 );
		float gStr = clamp( uGrimeStrength, 0.0, 1.0 );
		float gH = grime_hcoord( vGrimeWPos, vGrimeWNrm );
		float gAdd = 0.0;

		#if GRIME_KIND == 0
		{
			float rowH = 0.32 * gSc;
			float rowIdx = floor( vGrimeWPos.y / 0.32 );
			float bw = 0.55 * gSc + 0.25 * gSc * grime_hash11( rowIdx * 1.37 + 4.2 );
			vec4 c = grime_courses( vec2( gH * gSc, vGrimeWPos.y * gSc ), rowH, bw, 0.03 * gSc, 1.0 );
			gAdd = 0.1 * c.z;
		}
		#elif GRIME_KIND == 1
		{
			float plankH = 0.18 * gSc;
			vec4 c = grime_courses( vec2( gH * gSc, vGrimeWPos.y * gSc ), plankH, 10000.0 * gSc, 0.008 * gSc, 0.0 );
			gAdd = 0.1 * c.z;
		}
		#elif GRIME_KIND == 2
		{
			float rowH = 0.22 * gSc;
			float bw = 0.30 * gSc;
			vec4 c = grime_courses( vec2( gH * gSc, vGrimeWPos.y * gSc ), rowH, bw, 0.010 * gSc, 1.0 );
			gAdd = 0.1 * c.z;
		}
		#elif GRIME_KIND == 3
		{
			float cracks = grime_triplanar_ridged( vGrimeWPos, vGrimeWNrm, gSc * ( 1.0 / 0.14 ), 47.0 );
			gAdd = 0.1 * smoothstep( 0.55, 0.95, cracks );
		}
		#else
		{
			float cracks = grime_triplanar_ridged( vGrimeWPos, vGrimeWNrm, gSc * 2.2, 89.0 );
			float ground = clamp( ( 0.9 - vGrimeWPos.y ) / 0.9, 0.0, 1.0 );
			gAdd = 0.1 * smoothstep( 0.72, 0.96, cracks ) + 0.04 * ground;
		}
		#endif

		roughnessFactor = clamp( roughnessFactor + gAdd * gStr, 0.0, 1.0 );
	}
`;

const COMMON_INCLUDE = '#include <common>';
const PROJECT_VERTEX_INCLUDE = '#include <project_vertex>';
const COLOR_FRAGMENT_INCLUDE = '#include <color_fragment>';
const ROUGHNESS_FRAGMENT_INCLUDE = '#include <roughnessmap_fragment>';

/**
 * @param {THREE.MeshStandardMaterial} material
 * @param {{kind?: 'stone'|'timber'|'slate'|'rock'|'plaster', scale?: number, strength?: number}} [opts]
 * @returns {THREE.MeshStandardMaterial} the same material (for chaining)
 */
export function applyGrime(material, opts = {}) {
	if (!material || !material.isMaterial) {
		throw new Error('applyGrime: expected a THREE.Material');
	}

	const kind = KINDS.includes(opts.kind) ? opts.kind : 'stone';
	const kindIndex = KINDS.indexOf(kind);
	const scale = Number.isFinite(opts.scale) ? Math.max(opts.scale, 0.001) : 1;
	const strength = Number.isFinite(opts.strength)
		? Math.min(Math.max(opts.strength, 0), 1)
		: 1;

	material.userData.grime = { kind, scale, strength };

	material.onBeforeCompile = (shader) => {
		shader.uniforms.uGrimeScale = { value: scale };
		shader.uniforms.uGrimeStrength = { value: strength };

		const defines = `#define GRIME_KIND ${kindIndex}\n`;

		// --- vertex: declare varyings after <common>, assign after <project_vertex> ---
		shader.vertexShader = shader.vertexShader.replace(
			COMMON_INCLUDE,
			COMMON_INCLUDE + '\n' + defines + VARYINGS
		);
		shader.vertexShader = shader.vertexShader.replace(
			PROJECT_VERTEX_INCLUDE,
			PROJECT_VERTEX_INCLUDE + '\n' + VERT_BODY
		);

		// --- fragment: declare varyings + helpers after <common> (never assign),
		//     pattern after <color_fragment>, roughness after <roughnessmap_fragment> ---
		shader.fragmentShader = shader.fragmentShader.replace(
			COMMON_INCLUDE,
			COMMON_INCLUDE + '\n' + defines + VARYINGS + HELPERS
		);
		shader.fragmentShader = shader.fragmentShader.replace(
			COLOR_FRAGMENT_INCLUDE,
			COLOR_FRAGMENT_INCLUDE + '\n' + FRAG_BODY
		);
		shader.fragmentShader = shader.fragmentShader.replace(
			ROUGHNESS_FRAGMENT_INCLUDE,
			ROUGHNESS_FRAGMENT_INCLUDE + '\n' + ROUGH_BODY
		);
		addGrimeTexture(shader, kind); // sampled detail on top of the procedural pattern
	};

	// One program per kind; scale/strength live in uniforms so materials of the
	// same kind (even shared across many meshes) keep compiling separately and
	// safely.
	material.customProgramCacheKey = () => 'grime-' + kind;

	material.needsUpdate = true;
	return material;
}

export default applyGrime;
