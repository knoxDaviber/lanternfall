import*as a from"three";import{EffectComposer as C}from"three/addons/postprocessing/EffectComposer.js";import{RenderPass as E}from"three/addons/postprocessing/RenderPass.js";import{UnrealBloomPass as $}from"three/addons/postprocessing/UnrealBloomPass.js";import{ShaderPass as U}from"three/addons/postprocessing/ShaderPass.js";import{OutputPass as _}from"three/addons/postprocessing/OutputPass.js";const w=329482,L=.04,P=1.5,g=[.192,.008,.006],h=[.348,.451,.685],v=[.0015,.0025,.005],G={name:"grade",uniforms:{tDiffuse:{value:null},time:{value:0},oil01:{value:1},hurt01:{value:0},flash01:{value:0},burst01:{value:0},gutter01:{value:0},grain:{value:1},resolution:{value:new a.Vector2(1,1)}},vertexShader:`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,fragmentShader:`
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float oil01;
    uniform float hurt01;
    uniform float flash01;
    uniform float burst01;
    uniform float gutter01;
    uniform float grain;
    uniform vec2 resolution;

    varying vec2 vUv;

    // Dave Hoskins style hash, good enough for film grain.
    float hash21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      float aspect = resolution.x / max(resolution.y, 1.0);
      vec2 q = vUv - 0.5;
      q.x *= aspect;
      // d ~ 0 at centre, ~1 at the left/right edges, larger in the corners.
      float d = length(q) * 2.0;

      // (6) tiny chromatic offset, strongest at the edges.
      float ca = 0.0004 * smoothstep(0.0, 1.0, d);
      vec2 dir = normalize(q + vec2(1e-6));
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + dir * ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - dir * ca).b;

      // (1) vignette: the hole closes in and goes cold as the oil runs out.
      float oil = clamp(oil01, 0.0, 1.0);
      float inner = mix(0.2, 1.2, oil);
      float outer = mix(0.95, 2.6, oil);
      float vig = 1.0 - smoothstep(inner, outer, d);
      float dark = 1.0 - vig;
      col = col * vig + vec3(${v[0].toFixed(4)}, ${v[1].toFixed(4)}, ${v[2].toFixed(4)}) * dark * dark;

      // (2) guttering: everything outside the centre loses its colour.
      float gut = clamp(gutter01, 0.0, 1.0);
      if (gut > 0.0) {
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float amount = gut * smoothstep(0.15, 1.05, d) * 0.6;
        col = mix(col, vec3(lum), amount);
      }

      // (3) hurt: oxblood pulse creeping in from the edges.
      float hurt = clamp(hurt01, 0.0, 1.0);
      if (hurt > 0.0) {
        float pulse = 0.62 + 0.38 * sin(time * 9.0);
        float edge = smoothstep(0.45, 1.15, d);
        col += vec3(${g[0].toFixed(4)}, ${g[1].toFixed(4)}, ${g[2].toFixed(4)}) * edge * hurt * pulse * 0.8 * max(vig, 0.2); // claude: edges only, and never a solid red fill where the vignette is black
      }

      // (4) lightning: cold blue-white lift, a little stronger out in the dark.
      // the flare: what is there is lit warm, and a little light lies over all of it
      col += (col * 2.2 + vec3(0.20, 0.105, 0.03)) * clamp(burst01, 0.0, 1.0);
      float flash = clamp(flash01, 0.0, 1.0);
      if (flash > 0.0) {
        col += vec3(${h[0].toFixed(4)}, ${h[1].toFixed(4)}, ${h[2].toFixed(4)}) * flash * (0.30 + 0.35 * dark);
      }

      // (5) film grain.
      float n = hash21(gl_FragCoord.xy + vec2(fract(time) * 311.7, fract(time * 1.37) * 173.3)) - 0.5;
      col *= 1.0 + n * 0.35 * grain; col += vec3(n) * 0.0025 * grain; // claude: multiplicative grain; additive grain lit up the blacks

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `};function I(l){const t=new a.WebGLRenderer({canvas:l,antialias:!1,powerPreference:"high-performance"});t.setPixelRatio(Math.min(window.devicePixelRatio||1,P)),t.outputColorSpace=a.SRGBColorSpace,t.toneMapping=a.ACESFilmicToneMapping,t.toneMappingExposure=1,t.shadowMap.enabled=!1;const i=new a.Scene;i.background=new a.Color(w),i.fog=new a.FogExp2(w,L);const d=new a.HemisphereLight(3819104,0,.06);i.add(d);const s=new a.PerspectiveCamera(70,1,.05,120);i.add(s);const r=new C(t);r.setPixelRatio(t.getPixelRatio());const y=new E(i,s);r.addPass(y);const u=new $(new a.Vector2(1,1),.8,.3,.8);let m=1,p=P;const R=u.setSize.bind(u);u.setSize=(e,o)=>R(Math.round(e*m),Math.round(o*m)),r.addPass(u);const x=new U(G);r.addPass(x);const S=new _;r.addPass(S);const n=x.uniforms;let b=0;function f(e){const o=Math.max(1,l.clientWidth||l.width||1),c=Math.max(1,l.clientHeight||l.height||1);t.setPixelRatio(e||Math.min(window.devicePixelRatio||1,p)),t.setSize(o,c,!1),r.setPixelRatio(t.getPixelRatio()),r.setSize(o,c),s.aspect=o/c,s.updateProjectionMatrix(),n.resolution.value.set(o*t.getPixelRatio(),c*t.getPixelRatio())}function F(e){p=e.maxRatio,u.enabled=e.bloom>0,m=e.bloom||1,f()}function M(e){e&&(typeof e.oil01=="number"&&(n.oil01.value=e.oil01),typeof e.hurt01=="number"&&(n.hurt01.value=e.hurt01),typeof e.flash01=="number"&&(n.flash01.value=e.flash01),typeof e.burst01=="number"&&(n.burst01.value=e.burst01),typeof e.gutter01=="number"&&(n.gutter01.value=e.gutter01),typeof e.grain=="number"&&(n.grain.value=e.grain))}function D(e,o){d.color.set(e),d.intensity=o}function k(e,o){typeof e=="number"&&(i.fog.density=e),o!=null&&(i.fog.color.set(o),i.background&&i.background.isColor&&i.background.set(o))}function z(e){b+=typeof e=="number"?e:0,n.time.value=b,r.render(typeof e=="number"?e:0)}const O=()=>f();return window.addEventListener("resize",O),f(),{renderer:t,scene:i,camera:s,composer:r,setPost:M,setQuality:F,setFog:k,setAmbient:D,resize:f,render:z}}var H=I;export{I as createStage,H as default};
