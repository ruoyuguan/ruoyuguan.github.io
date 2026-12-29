// All transfer functions below are for optical artwork. Only the white dwarf
// point pass and the HTML/SVG markers have quantitative positions.
const uniforms = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform vec3 rightV, upV, backV, eye;
uniform vec2 pixels, targetPixels;
uniform float focal;
uniform int style;
uniform sampler2D plane;
uniform sampler3D volume;
uniform int steps;
uniform float quality;
uniform float lod;
const vec3 gold=vec3(1.,.69,.38);
const vec3 pearl=vec3(.98,.91,.77);
const vec3 ice=vec3(.62,.80,1.);
const float PI=3.14159265;
float sq(float x){return x*x;}
float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);
}
float turb(vec3 p){return textureLod(volume,p,0.).r*2.-1.;}
vec2 field(vec2 p,float level){
 vec2 e=textureLod(plane,p/38.+.5,level).rg;
 return e*e*vec2(6.,5.);
}
`;
const quad = `#version 300 es
layout(location=0) in vec2 corner;
void main(){gl_Position=vec4(corner,0.,1.);}`;
const light =
  uniforms +
  `
out vec4 frag;
vec3 art(vec3 D, float noise, vec2 fc) {
 vec3 signD=vec3(D.x<0.?-1.:1.,D.y<0.?-1.:1.,D.z<0.?-1.:1.);
 vec3 inv=signD/max(abs(D),vec3(1e-5));
 vec3 t1=(-vec3(19.,19.,2.65)-eye)*inv;
 vec3 t2=( vec3(19.,19.,2.65)-eye)*inv;
 vec3 nearV=min(t1,t2);vec3 farV=max(t1,t2);
 float tn=max(0.,max(max(nearV.x,nearV.y),nearV.z));
 float tf=min(min(farV.x,farV.y),farV.z);
 if(tn>=tf)return vec3(0.);
 // Quadratic sampling around the optical midplane. This integrates a 3D
 // distribution even when seen along the plane, not stacked disc sprites.
 float tm=mix((tn+tf)*.5,clamp(-eye.z*inv.z,tn,tf),smoothstep(0.,.105,abs(D.z)));
 float q1=sqrt(tm-tn),q2=sqrt(tf-tm);
 float dq=(q1+q2)/float(steps);
 float j=(noise-.5)*.84;
 vec3 L=vec3(0.);
 float T=1.;
 float k0=tn;
 for(int i=0;i<100;i++) {
   if(i>=steps||T<.004)break;
   float q=(float(i)+.5+j)*dq-q1;
   float k=tm+q*abs(q);
   float b=(float(i)+1.)*dq-q1;
   float k1=tm+b*abs(b);
   float ds=k1-k0;k0=k1;
   vec3 p=eye+D*k;
   float r=length(p.xy);
   if(r>18.65)continue;
   float lodHere=max(0.,log2(max(k,.01)*38.737/focal)+lod);
   vec2 F=field(p.xy,lodHere);
   float z=abs(p.z);
   float n=turb(p*.184+vec3(0.,.76,.12));
   float m=z<.68?turb(p*.78+vec3(0,.5,.1)):0.;
   float v=z<.58?turb(p*1.71):0.;
   float tilt=.088*n+.041*m;
   float zh=abs(p.z-tilt);
   float dust=F.g*exp(-sq(zh/.156))*exp(1.72*n+1.40*m+1.13*v)*12.25;
   float clumps=F.r*exp(-zh/.185)*exp(1.18*n+1.1*m+.97*v);
   vec2 bar=mat2(-.891,-.454,.454,-.891)*p.xy;
   float B=exp(-length(vec3(bar.x*.40,bar.y*1.34,p.z*2.3))*1.15)*(1.-smoothstep(3.65,5.18,abs(bar.x)));
   float lightBar=exp(-length(vec3(bar.x*.21,bar.y*1.68,p.z*3.73))*1.1)*exp(.37*n+.27*m)*(1.-smoothstep(3.2,5.44,abs(bar.x)));
   float bulge=exp(-length(vec3(p.xy,p.z*1.9))*1.51);
   vec3 source=vec3(1.,.413,.115)*(.87*clumps+1.13*B+1.7*bulge+.70*lightBar);
   float ember=exp(-abs(n-.43)*4.9)*smoothstep(-.34,.42,v);
   source+=vec3(1.,.32,.05)*(ember*.97*clumps);
   float cold=smoothstep(2.,10.,r);
   source+=vec3(.39,.65,1.)*(clumps*cold*(.23+.85*smoothstep(.19,.8,-m))+.042*exp(-r*.17-z*1.83));
   source+=vec3(1.,.75,.49)*(.077*clumps*clumps+3.6*exp(-length(vec3(p.xy,p.z*2.2))*6.));
   float optical=dust*ds;
   float trans=exp(-optical);
   float fraction=(optical<.001?1.-optical*.5:(1.-trans)/optical);
   L+=T*source*ds*fraction;
   T*=trans;
 }
 L*=mix(1.,.56,pow(1.-abs(D.z),3.));
 vec3 light=max(vec3(.0),L*1.97);
 vec3 c=.99*(vec3(1.)-exp(-pow(light,vec3(.89))));
 return max(vec3(0.),(c-.028)*1.06);
}
float hatch(float u,float width){
 float delta=fwidth(u);
 return (1.-smoothstep(.0,max(.0001,delta*.78+width),abs(fract(u+.5)-.5)))*(1.-smoothstep(.45,1.,delta));
}
vec3 chart(vec3 D) {
 float t=-eye.z/(abs(D.z)<.0001?.0001:D.z);
 vec2 p=eye.xy+D.xy*t;
 float r=length(p);
 float ring=hatch(r/5.,.001);
 float grid=max(hatch(p.x/5.,.001),hatch(p.y/5.,.001));
 float spoke=hatch(atan(p.y,p.x)/PI*6.,.0002);
 vec2 f=field(p,.0);
 float groove=hatch(r*4.2,.022);
 float major=hatch(r*.39,.01);
 float angle=atan(p.y,p.x);
 float light=.25+.75*pow(abs(cos(angle*2.+.74)),8.);
 float bands=.003+.118*groove+.14*major;
 float feather=1.-smoothstep(14.,17.,r);
 float swell=exp(-r*.104);
 if(t<0.||r>19.)return vec3(0.);
 if(style==0)return vec3(.45,.65,.84)*(.22*ring+.088*grid+.04*spoke+.02*swell)* (1.-smoothstep(14.,19.,r));
 return gold*(.056*light+bands)*feather+pearl*light*groove*.12*feather
    +vec3(.8,.57,.34)*(.045+.31*groove+.06*major)*min(f.x*1.35,2.);
}
void main(){
 vec2 fc=gl_FragCoord.xy,xy=(fc/targetPixels-.5)*pixels;
 vec3 D=normalize(rightV*xy.x+upV*xy.y-backV*focal);
 float n=hash(fc);
 vec3 c=style==1?art(D,n,fc):chart(D);
 vec3 bg=vec3(.014,.022,.033)+vec3(.014,.020,.029)*exp(-length(xy/pixels)*3.);
 c+=bg+(n-.5)*(.019+.078*c);
 frag=vec4(c,1.);
}
`;
const starsV =
  uniforms +
  `
layout(location=0) in vec4 pos;
layout(location=1) in vec2 lum;
out vec3 col;
out float glow;
out float radius;
uniform int category;
void main(){
 vec3 vec=category==0?pos.xyz:pos.xyz-eye;
 float d=-dot(vec,backV);
 gl_Position=vec4(dot(vec,rightV)*2.*focal/pixels.x,dot(vec,upV)*2.*focal/pixels.y,0,d);
 col=vec3(0);glow=0.;radius=1.;gl_PointSize=1.;
 if(d<=.025||any(greaterThan(abs(gl_Position.xy),vec2(d*1.1))))return;
 float size=.0;
 if(category==2){
   col=mix(ice,pearl,.3);
   float fade=smoothstep(.2,2.,d);
   col*=fade*(.32+lum.x*.32);
   size=clamp(1.7*sqrt(32./d),1.5,5.5);
 }else{
   col=mix(mix(vec3(.5,.72,1.),vec3(1.,.95,.82),smoothstep(.1,.38,lum.y)),vec3(1.,.57,.19),smoothstep(.45,1.,lum.y));
   float k=lum.x;
   float mag=category==0?1.:clamp(pow(32./d,.54),.6,3.);
   float visible=1.;
   if(category==1){
     float m=clamp(-eye.z/(vec.z+.00001),0.,1.);
     vec3 p=eye+m*vec;
     float z=max(0.,abs(p.z)-.02);
     float absorption=field(p.xy,0.).g*exp(-sq(z/.17));
     float depth=1./max(.092,abs(vec.z/length(vec)));
     visible=mix(1.,.092,1.-exp(-absorption*1.42*depth))*smoothstep(.12,1.,d);
     visible*=mix(.32,1.,smoothstep(.3,4.5,length(pos.xy)));
     visible*=mix(.11,1.,smoothstep(.014,.19,abs(vec.z/length(vec))));
   }
   glow=smoothstep(category==1?.951:.993,1.,k);
   size=mag*(.89+.92*k+glow*(category==1?1.35:2.));
   col*=visible*(.122+.77*k*k+1.39*glow);
   if(category==0){
     col*=style==1?1.21:.43;
     size*=mix(1.46,1.55,k);
   }
   if(style==2&&category==1)col*=.64;
 }
 radius=max(1.24,size*quality);
 gl_PointSize=ceil(radius*mix(1.25,7.,glow));
 radius=gl_PointSize/radius;
}
`;
const starsF = `#version 300 es
precision highp float;
in vec3 col;
in float radius;
in float glow;
out vec4 frag;
void main(){
 vec2 q=(gl_PointCoord-.5)*radius;
 float r=length(q);
 float center=exp(-9.*r*r);
 float bloom=glow*.46*exp(-1.65*r);
 frag=vec4(col*(center+bloom),1.);
}`;

const N = 1472,
  atlasLength = 2 * N * N;
export function renderer(canvas, field, clouds) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    powerPreference: 'low-power',
    alpha: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });
  if (!gl || gl.isContextLost()) throw Error('WebGL 2 unavailable');
  const disposers = [];
  function own(type) {
    const x = gl['create' + type]();
    if (!x) throw Error(type + ' allocation failed');
    disposers.push(() => gl['delete' + type](x));
    return x;
  }
  function dispose() {
    for (const f of disposers.splice(0).reverse()) f();
  }
  function program(vert, frag) {
    const p = own('Program');
    const shaders = [vert, frag].map((code, i) => {
      const sh = gl.createShader(i === 0 ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER);
      gl.shaderSource(sh, code);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
      return sh;
    });
    gl.linkProgram(p);
    const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
    const errors = ok ? '' : shaders.map((s) => gl.getShaderInfoLog(s)).join() + gl.getProgramInfoLog(p);
    shaders.forEach((sh) => gl.deleteShader(sh));
    if (!ok) throw Error(errors);
    const keys = [
      'rightV',
      'upV',
      'backV',
      'eye',
      'pixels',
      'targetPixels',
      'focal',
      'style',
      'category',
      'steps',
      'volume',
      'plane',
      'quality',
      'lod',
    ];
    return { p, ...Object.fromEntries(keys.map((k) => [k, gl.getUniformLocation(p, k)])) };
  }
  function texture(target, index) {
    gl.activeTexture(gl.TEXTURE0 + index);
    gl.bindTexture(target, own('Texture'));
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, index ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (!index) {
      gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(target, 0, gl.RG8, N, N, 0, gl.RG, gl.UNSIGNED_BYTE, field.subarray(0, atlasLength));
      gl.generateMipmap(target);
    } else
      gl.texImage3D(
        target,
        0,
        gl.R8,
        64,
        64,
        64,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        field.subarray(atlasLength),
      );
  }
  function vao(items) {
    const v = own('VertexArray');
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, own('Buffer'));
    gl.bufferData(gl.ARRAY_BUFFER, items, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.bindVertexArray(null);
    return { v, n: items.length / 6 };
  }
  try {
    const bg = program(quad, light),
      stars = program(starsV, starsF);
    texture(gl.TEXTURE_2D, 0);
    texture(gl.TEXTURE_3D, 1);
    const sets = [clouds.far, clouds.disk, clouds.white].map(vao);
    // Keep vertex attribute zero enabled even for the fullscreen triangle.
    const screen = own('VertexArray');
    gl.bindVertexArray(screen);
    gl.bindBuffer(gl.ARRAY_BUFFER, own('Buffer'));
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);
    if (gl.getError() !== gl.NO_ERROR) throw Error('Could not prepare the star field');
    const draw = (c, style = 1, ratio = 1, steps = 48, sample = 1) => {
      const w = Math.max(1, Math.round(c.w * ratio)),
        h = Math.max(1, Math.round(c.h * ratio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      function set(u) {
        gl.useProgram(u.p);
        for (const [key, v] of [
          ['rightV', c.right],
          ['upV', c.up],
          ['backV', c.dir],
          ['eye', c.eye],
        ])
          gl.uniform3fv(u[key], v);
        // CSS accepts fractional viewport dimensions. Keep the logical camera
        // exact even when the backing framebuffer is rounded to whole pixels.
        gl.uniform2f(u.pixels, c.w * ratio, c.h * ratio);
        gl.uniform1f(u.focal, c.focal * ratio);
        gl.uniform2f(u.targetPixels, w, h);
        gl.uniform1i(u.style, style);
        gl.uniform1i(u.steps, steps);
        gl.uniform1i(u.plane, 0);
        gl.uniform1i(u.volume, 1);
        gl.uniform1f(u.lod, -0.32);
        gl.uniform1f(u.quality, ratio);
      }
      set(bg);
      gl.bindVertexArray(screen);
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      set(stars);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE);
      for (const i of style === 0 ? [2] : [0, 1]) {
        const { v, n } = sets[i];
        gl.bindVertexArray(v);
        gl.uniform1i(stars.category, i);
        gl.drawArrays(gl.POINTS, 0, Math.round(n * (i ? sample : 1)));
      }
      gl.bindVertexArray(null);
    };
    return { draw, dispose };
  } catch (e) {
    dispose();
    throw e;
  }
}
