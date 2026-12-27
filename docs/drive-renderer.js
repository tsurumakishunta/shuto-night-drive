'use strict';
// WebGL 2。路面を鏡面として映した低解像度の反射用画像と、運転席からの本画像を合成する。
function driveRenderer(canvas, facades) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw Error('WebGL 2 が無効です');
  const vertex = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 pos;
    layout(location=1) in vec3 tint;
    layout(location=2) in vec2 uv;
    layout(location=3) in vec2 option;
    uniform vec3 eye;
    uniform mat3 basis;
    uniform vec2 focal;
    out vec3 vPos;
    flat out vec3 vColor;
    out vec2 vUv;
    flat out vec2 tag;
    void main() {
      vec3 q=(pos-eye)*basis;
      if(option.x==5.0){
        q.xy+=uv*max(option.y,q.z*.004);
        q.z-=min(option.y*.35,.42);
      }
      gl_Position=vec4(q.xy*focal,1.0001*q.z-.23,q.z);
      vUv=uv; vColor=tint; vPos=pos; tag=option;
    }`;
  const quad = `#version 300 es
    out vec2 st;
    void main(){
      st=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(st*2.-1.,0.,1.);
    }`;
  const sky = `#version 300 es
    precision highp float;
    uniform mat3 basis;
    uniform vec2 focal;
    uniform sampler2D noiseMap;
    in vec2 st;
    out vec4 result;
    float cloud(vec2 p){
      float a=0., k=.55;
      for(int i=0;i<5;i++){
        a+=texture(noiseMap,p/512.).r*k;
        p=mat2(1.74,1.26,-1.26,1.74)*p;
        k*=.49;
      }
      return a;
    }
    void main(){
      vec3 r=normalize(basis*vec3((st*2.-1.)/focal,1.));
      float h=max(r.y,0.);
      vec2 p=r.xz/(.055+h)*1.73;
      float n=cloud(p);
      float city=clamp(.34-.55*r.z+.28*r.x,0.,1.);
      vec3 haze=mix(vec3(.29,.37,.55),vec3(.67,.385,.415),city);
      vec3 col=mix(vec3(.016,.033,.102),vec3(.086,.135,.256),exp(-3.9*h));
      col=mix(col,haze,exp(-8.3*h)*.93);
      col+=vec3(.31,.197,.226)*smoothstep(.39,.93,n)*(.3+.7*exp(-3.*h));
      col-=.052*smoothstep(.68,.96,n)*vec3(1.05,.9,.6);
      vec3 moon=normalize(vec3(.615,.327,-1.));
      float d=length(r-moon);
      col+=vec3(.33,.41,.53)*(.145*exp(-d*7.)+.45*exp(-d*47.));
      col+=vec3(1.36,1.34,1.14)*(1.-smoothstep(.017,.019,d))*(1.-.45*n);
      // 地平線より下を夜の水面で閉じ、高架や護岸の下から空が見えないようにする。
      if(r.y<0.){
        vec2 uv=r.xz/max(.002,-r.y);
        float noise=texture(noiseMap,uv*vec2(.002,.012)).g;
        float light=texture(noiseMap,vec2(r.x*.23,r.z*.23)).r;
        vec3 water=mix(vec3(.029,.055,.083),vec3(.108,.142,.199),noise);
        water+=vec3(.197,.124,.079)*smoothstep(.69,.96,light)*noise;
        col=mix(haze*.51,water,smoothstep(0.,.028,-r.y));
      }
      result=vec4(col*.5,1.);
    }`;
  const paint = `#version 300 es
    precision highp float;
    precision highp sampler2DArray;
    uniform sampler2DArray windows;
    uniform sampler2D noiseMap,letters,mirror;
    uniform vec2 invSize;
    uniform vec3 eye;
    uniform mat3 basis;
    uniform vec4 lamps[8];
    in vec3 vPos;
    flat in vec3 vColor;
    in vec2 vUv;
    flat in vec2 tag;
    out vec4 result;
    float line(float x,float w) {
      float aa=max(.0002,.58*fwidth(x));
      return 1.-smoothstep(w-aa,w+aa,abs(x));
    }
    float periodic(float x,float len) { return abs(mod(x+.5*len,len)-.5*len); }
    vec3 lamp(bool tungsten) {
      return tungsten ? vec3(1.0,.577,.269):vec3(.57,.76,1.);
    }
    float lighting(float s, bool tube) {
      float z=tube?periodic(s-1.55,8.):periodic(s-16.,32.);
      return 1./(1.+z*z*(tube?.156:.021));
    }
    vec3 facade(vec3 dir) {
      float wall=tag.y;
      // 窓の明るさと照明の色温度は棟・フロア・部屋の単位で固定する。
      vec3 tex=texture(windows,vec3(vUv,wall)).rgb;
      float lit=max(tex.r,max(tex.g,tex.b));
      float room=smoothstep(.26,.68,lit);
      float story=floor(vUv.y*16.);
      vec2 unitNo=vec2(floor(vUv.x*3.),story);
      vec2 key=floor(vColor.rg*611.)+vec2(17.*wall,321.);
      float usage=textureLod(noiseMap,(key+unitNo+.5)/512.,0.).r;
      vec3 tenant=textureLod(noiseMap,(key+vec2(0.,story)+.5)/512.,0.).rgb;
      float floorLight=.62+.65*smoothstep(.16,.72,tenant.g);
      float occupancy=.28+.81*smoothstep(.05,.35,usage);
      float glass=(wall==0.||wall==4.)?1.:(wall<=5.?.32:.09);
      vec3 indoor=tex*mix(vec3(1.09,.95,.85),vec3(.82,1.02,1.16),tenant.r);
      vec3 col=mix(tex,indoor,room*.68)*vColor;
      col*=mix(.86,1.65*floorLight*occupancy,room);
      col*=mix(.82,1.18,smoothstep(0.,49.,vPos.y));
      // ガラス越しの室内光とは別に、視線と各壁の法線で対面の街の映り込みを動かす。
      vec3 normal=normalize(cross(dFdx(vPos),dFdy(vPos)));
      vec3 ray=reflect(dir,normal);
      float cosA=abs(dot(normal,dir));
      vec3 remote=vPos+ray*(36./(.35+cosA));
      vec2 reflected=vec2((remote.x*.85+remote.z*.69)/30.,-remote.y/62.);
      vec3 city=texture(windows,vec3(reflected,4.)).rgb;
      vec3 env=mix(vec3(.146,.165,.203),vec3(.067,.082,.134),smoothstep(.01,.59,ray.y));
      float sheen=.23+.54*pow(1.-cosA,3.);
      col+=glass*(env+city*.63)*sheen*(1.-.7*room);
      // 低層階への街明かりと街路灯の回り込み。
      vec3 shade=texture(noiseMap,vPos.xz*.000115).rgb;
      col+=vec3(.079,.043,.024)*exp(-abs(vPos.y-13.)*.097)*shade.r;
      col+=vec3(.018,.024,.047)*(.51+.6*shade.b);
      return col;
    }
    // 坑口の外側だけで明るさを移行し、本坑の照明はそのまま残す。
    float cover(float s){
      float outside=max(${Drive.tunnelStart}.0-s,s-${Drive.tunnelEnd}.0);
      return 1.-smoothstep(.0,${Drive.hood}.0+2.,outside);
    }
    vec3 asphalt(float dist,vec3 dir) {
      float x=vUv.x,s=vUv.y;
      bool tube=tag.y>1.5;
      float shade=tube?0.:cover(s);
      vec3 tint=mix(lamp(tag.y>.5),lamp(true),shade);
      float pool=mix(lighting(s,tube),lighting(s,true),shade);
      float headlight=smoothstep(.24,.95,dot(basis[2],dir))*(1.-smoothstep(9.,59.,dist));
      float dx=abs(x);
      vec4 grit=texture(noiseMap,vec2(x,s)*.148);
      vec4 waves=texture(noiseMap,vec2(x*.014,s*.002));
      vec4 rough=texture(noiseMap,vec2(x,s)*.045);
      float streak=texture(noiseMap,vec2(x*.072,s*.001)).g;
      float tire=1.-smoothstep(.095,.375,abs(abs(dx-1.74)-.805));
      float blend=clamp(grit.r*.78+waves.g*.25+rough.b*.55-.26,0.,1.);
      vec3 light=vec3(.075,.11,.179)+(.106+.285*pool)*tint+vec3(.159,.19,.25)*headlight;
      vec3 base=light*(.338+.32*blend+.1*streak-.074*tire);
      // 急カーブの滑り止め舗装は、轍の部分だけ赤褐色が薄れている。
      bool skid=(s>560.&&s<728.)||(s>3472.&&s<3632.);
      if(skid) base*=mix(vec3(1.57,.63,.55),vec3(1.),tire*.6+smoothstep(3.37,3.6,dx));
      float dampness=smoothstep(.26,.71,waves.r*.49+rough.b*.28+grit.b*.23);
      vec2 uv=gl_FragCoord.xy*invSize;
      vec2 jitter=vec2((grit.r+rough.r*.6-.8)*.036,(grit.g+rough.g-.998)*.124);
      jitter+=vec2(waves.g-.5,waves.b-.5)*vec2(.003,.019);
      jitter*=.45+.96*dampness;
      vec3 sky=texture(mirror,uv+jitter).rgb*2.;
      sky+=texture(mirror,uv+jitter*-.615+vec2(.002,.014)).rgb*2.;
      sky+=texture(mirror,uv+vec2(-.002,-.014)+jitter*.31).rgb*2.;
      sky/=3.;
      float fres=.14+.86*pow(1.-abs(dir.y),6.);
      vec3 reflection=(sky*.48+sky*sky*.19)*(.32+.62*dampness+.23*tire)*fres;
      base+=reflection*(.6+grit.b*.86);
      base*=1.-.24*sin(3.14159265*shade);
      // 灯具を反射ベクトルと照合。濡れた骨材の粗さを光条のばらつきに使う。
      vec3 bounce=reflect(dir,normalize(basis[1]+basis[2]*.031));
      vec2 roughness=(grit.rg-.5)*vec2(.065,.38)+(rough.rb-.5)*vec2(.026,.15);
      for(int i=0;i<8;i++){
        vec3 l=lamps[i].xyz-vPos;
        float len=length(l);
        vec3 diff=l/len-bounce;
        vec2 offset=vec2(dot(diff,basis[0]),dot(diff,basis[1]))+roughness;
        float streak=exp(-abs(offset.x)*44.-abs(offset.y)*7.2);
        float gain=(1.-smoothstep(48.,91.,len))*smoothstep(.2,.79,dot(l/len,bounce));
        if(lamps[i].w>1.5)gain*=1.-smoothstep(17.,24.,len);
        vec3 spec=lamp(lamps[i].w>.5)+.135;
        base+=spec*streak*gain*(.33+1.15*dampness)*(.33+grit.b*1.18);
      }
      // 接地面のタイヤ跡と、横断する伸縮継ぎ手。
      float joint=periodic(s,48.);
      base=mix(base,vec3(.032,.04,.058),.75*line(joint,.049));
      base+=.12*line(joint-.063,.012);
      float dash=1.-smoothstep(2.35-min(2.,fwidth(s)),2.35+min(2.,fwidth(s)),periodic(s,12.));
      float paint=max(line(x,.078)*dash,line(dx-3.55,.084));
      // 案内板の手前から二車線の進行方向を示す。矢印の長さは約 6 m。
      float z=mod(s-35.+192.,384.)-192.;
      if(!tube && s<4000. && !(s>738.&&s<1280.)){
        float a=abs(dx-1.765);
        float shaft=line(a,.102)*line(z+1.,2.05);
        float tip=line(z+3.29*a-2.04,.83)*line(a,.65);
        float arrow=max(shaft,tip)*(1.-smoothstep(50.,82.,dist));
        paint=max(paint,arrow*.91);
      }
      if(skid)paint=max(paint,line(dx-3.16,.09)*line(periodic(s,4.),.94)*.77);
      if(s>2630.&&s<2670.)paint=max(paint,line(dx-3.22,.073)*dash);
      vec3 porcelain=vec3(.56,.616,.68)+tint*(.42*pool+.13)+headlight*.38;
      base=mix(base,porcelain*(.77+.36*grit.g),paint*.97);
      float stud=line(periodic(s-3.,12.),.058)*max(line(x-.16,.034),line(dx-3.8,.044));
      base+=vec3(1.3,1.25,.91)*stud;
      return base*(1.-.54*smoothstep(3.59,4.26,dx));
    }
    void main(){
      vec3 delta=vPos-eye;
      float dist=length(delta);
      vec3 dir=delta/dist;
      float kind=tag.x;
      vec3 color=vColor;
      if(kind==5.) {
        vec2 v=vUv;
        float r=length(v);
        float a=.164*exp(-4.51*r)+.38*exp(-18.*r)+.82*exp(-82.*r);
        a+=.102*exp(-abs(v.y)*75.-abs(v.x)*3.5);
        a+=.048*exp(-abs(v.x)*90.-abs(v.y)*5.);
        a*=1.-smoothstep(.79,1.,r);
        result=vec4(a*color*exp(-dist*.00295)*.64,1.);return;
      } else if(kind==3.) {
        color=facade(dir);
      } else if(kind==4.){
        color=gl_FrontFacing ? texture(letters,vUv).rgb*color : vec3(.074,.10,.16);
      } else if(kind==2.){
        color=asphalt(dist,dir);
      } else if(kind==1.){
        float s=vUv.x, y=vUv.y;
        vec3 lampColor=lamp(tag.y>.5)*lighting(s,tag.y>1.5);
        if(tag.y<1.5)lampColor=mix(lampColor,lamp(true)*lighting(s,true),cover(s));
        float n=texture(noiseMap,vUv*vec2(.072,.112)).r;
        float grime=texture(noiseMap,vec2(s*.019,y*.0014)).r;
        float seams=line(periodic(s,4.),.025);
        float wash=smoothstep(.3,.9,dot(dir,basis[2]))*(1.-smoothstep(12.,55.,dist));
        color*=(vec3(.27,.36,.5)+lampColor*(.6+.66*y)+wash*vec3(.36,.43,.49))
             *(.76+.33*n+.19*grime-.42*seams)*(.47+.53*smoothstep(.05,.79,y));
        color+=lampColor*.24*smoothstep(.75,1.02,y);
      } else if(kind==7.) {
        float s=vUv.x;
        float tile=max(line(periodic(s,tag.y>1.5?2.:.6),.005),line(periodic(vUv.y,.33),.006));
        float light=lighting(s,true);
        color=(vec3(.16,.196,.23)+lamp(true)*(.39+light*.38))*(1.-.4*tile);
        color*=tag.y>1.5?.27:tag.y>.5?.56:.7+.06*vUv.y;
        color+=vec3(.12,.084,.052)*texture(noiseMap,vUv*.065).r;
      } else if(kind==8.) {
        float s=vUv.x,y=vUv.y;
        float plaster=texture(noiseMap,vUv*.019).r;
        float streak=texture(noiseMap,vUv*vec2(.0041,.00018)).g;
        float joints=tag.y< -1.5 ? line(periodic(y,.175),.027):
          max(line(periodic(y,1.85),.015),line(periodic(s,1.8),.012));
        color*=vec3(.54,.64,.8)*(.58+.34*plaster+.26*streak-.35*joints);
      } else if(kind==11.) {
        // ひさしの内側。明るい面取りと奥の影、白色灯とナトリウム灯の照り返し。
        float depth=vUv.x;
        float y=vUv.y;
        float wall=tag.y==1.?smoothstep(.78,4.75,y):tag.y==2.?1.:tag.y==3.?.22:.13;
        float nearLight=exp(-abs(depth-2.)*.61);
        float farLight=exp(-abs(depth-8.)*.54);
        float reflected=smoothstep(5.,12.,depth);
        float joint=max(line(periodic(depth,2.),.025),line(periodic(y,1.12),.015));
        float pin=line(length(mod(vUv+.28,.56)-.28),.019);
        float grain=texture(noiseMap,vUv*.039).g;
        float drip=texture(noiseMap,vUv*vec2(.008,.00035)).r;
        float contact=smoothstep(.77,1.6,y);
        float wash=smoothstep(.4,.93,dot(dir,basis[2]))*(1.-smoothstep(6.,28.,dist));
        vec3 light=vec3(.23,.28,.36)+vec3(.24,.26,.31)*wash;
        light+=vec3(.57,.79,1.)*nearLight*wall;
        light+=vec3(1.,.59,.27)*(farLight*wall+reflected*(.4+.43*wall));
        if(tag.y==1.)light*=.64+.36*contact;
        color*=light*(.67+.29*grain+.34*drip-.44*joint-.46*pin);
      } else if(kind==10.) {
        // コンクリートの打継ぎ、型枠の穴、降雨による筋。高さは橋側の断面を基準にする。
        vec2 p=vec2(vPos.x*.79+vPos.z*.61,vPos.y);
        float stains=texture(noiseMap,p*vec2(.0067,.00042)).r;
        float aggregate=texture(noiseMap,p*.033).g;
        float seam=max(line(periodic(vUv.x+.2,1.82),.011),line(periodic(vUv.y,.91),.012));
        float pin=line(length(mod(vUv+.225,.455)-.2275),.025);
        float shadow=1.-smoothstep(.0,1.5,vUv.y);
        float exposure=.79+.21*aggregate+.31*stains-.27*seam-.42*pin-.33*shadow;
        color*=vec3(.54,.64,.78)*exposure;
        if(tag.y>.5){
          float x=abs(vUv.x-7.5)-5.1;
          float beam=exp(-.35*x*x-.29*abs(vUv.y-3.8));
          color+=vec3(.27,.37,.47)*beam*exposure;
        }else if(vUv.y<7.){
          float top=abs(vUv.y-3.7);
          color+=vec3(.157,.13,.08)*exp(-.31*top*top)*exposure;
        }
      } else if(kind==9.) {
        float lines=max(line(periodic(vUv.x,.12),.006),line(periodic(vUv.y,.21),.007));
        if(lines<.38)discard;
        color=vec3(.165,.208,.27);
      } else if(kind==0.) {
        color*=vec3(.59,.68,.81);
      }
      float fog=1.-exp(-dist*(kind==6.?.0018:kind==3.?.00122:.00156));
      vec3 mist=mix(vec3(.148,.229,.359),vec3(.31,.217,.303),.5-.45*dir.z);
      color=mix(color,mist,fog);
      result=vec4(color*.5,1.);
    }`;
  const bright = `#version 300 es
    precision highp float;
    uniform sampler2D image;
    in vec2 st;
    out vec4 result;
    void main(){
      vec3 x=texture(image,st).rgb*2.;
      float strength=smoothstep(.47,.98,max(x.r,max(x.g,x.b)));
      result=vec4(x*strength*.52,1.);
    }`;
  const output = `#version 300 es
    precision highp float;
    uniform sampler2D image,soft;
    uniform vec2 invSize;
    in vec2 st;
    out vec4 result;
    vec3 blur(float level) {
      vec2 d=invSize*exp2(level)*1.48;
      return .25*(textureLod(soft,st+d,level).rgb+textureLod(soft,st-d,level).rgb+
        textureLod(soft,st+vec2(d.x,-d.y),level).rgb+textureLod(soft,st+vec2(-d.x,d.y),level).rgb);
    }
    void main(){
      vec3 color=texture(image,st).rgb*2.;
      color+=.3*blur(1.15)+.37*blur(2.7)+.53*blur(4.55);
      vec2 xy=st-.5;
      color=pow(max(vec3(0.),color*1.024-.014),vec3(1.09,1.071,1.03));
      color*=1.02-.81*dot(xy,xy);
      color+=.009*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5);
      result=vec4(color,1.);
    }`;
  const objects = [],
    buffers = [];
  function resource(kind, list = objects) {
    const obj = gl['create' + kind]();
    list.push(() => gl['delete' + kind](obj));
    return obj;
  }
  function shader(type, text) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(v, f) {
    const p = resource('Program');
    const parts = [shader(gl.VERTEX_SHADER, v), shader(gl.FRAGMENT_SHADER, f)];
    for (const s of parts) gl.attachShader(p, s);
    gl.linkProgram(p);
    for (const s of parts) gl.deleteShader(s);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name;
      u[name] = gl.getUniformLocation(p, name);
    }
    const units = { noiseMap: 0, windows: 1, letters: 2, mirror: 3, image: 4, soft: 5 };
    for (const name in units) if (u[name]) gl.uniform1i(u[name], units[name]);
    return { p, u };
  }
  const scene = program(vertex, paint),
    back = program(quad, sky),
    highlight = program(quad, bright),
    composite = program(quad, output);
  const tex2 = gl.TEXTURE_2D,
    arr = gl.TEXTURE_2D_ARRAY,
    fb = gl.FRAMEBUFFER,
    rb = gl.RENDERBUFFER;
  const anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
  function bind(n, tex, type = tex2) {
    gl.activeTexture(gl.TEXTURE0 + n);
    gl.bindTexture(type, tex);
  }
  function filter(type, tile, mip) {
    gl.texParameteri(type, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(type, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(type, side, tile ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    if (mip) gl.generateMipmap(type);
    if (anisotropic && tile) gl.texParameterf(type, anisotropic.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }
  function upload() {
    const maps = driveTextures(facades);
    bind(0, resource('Texture'));
    gl.texImage2D(tex2, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, maps.noise);
    filter(tex2, true, true);
    bind(1, resource('Texture'), arr);
    const { width, height } = maps.facades[0];
    gl.texImage3D(arr, 0, gl.RGBA8, width, height, maps.facades.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    maps.facades.forEach((tex, i) =>
      gl.texSubImage3D(arr, 0, 0, 0, i, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, tex)
    );
    filter(arr, true, true);
    bind(2, resource('Texture'));
    gl.texImage2D(tex2, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maps.signs);
    filter(tex2, false, true);
    return driveWorld(maps.atlas).map(({ v, i, groups }) => {
      const vao = resource('VertexArray');
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, resource('Buffer'));
      gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, resource('Buffer'));
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW);
      let offset = 0;
      [3, 3, 2, 2].forEach((size, k) => {
        gl.enableVertexAttribArray(k);
        gl.vertexAttribPointer(k, size, gl.FLOAT, false, 40, offset);
        offset += size * 4;
      });
      gl.bindVertexArray(null);
      return { vao, groups };
    });
  }
  const data = upload();
  function target(w, h, depth, samples = 0, mip = false) {
    const f = resource('Framebuffer', buffers);
    gl.bindFramebuffer(fb, f);
    function attachment(what, format) {
      const buffer = resource('Renderbuffer', buffers);
      gl.bindRenderbuffer(rb, buffer);
      gl.renderbufferStorageMultisample(rb, samples, format, w, h);
      gl.framebufferRenderbuffer(fb, what, rb, buffer);
    }
    let tex;
    if (samples) attachment(gl.COLOR_ATTACHMENT0, gl.RGBA8);
    else {
      tex = resource('Texture', buffers);
      bind(4, tex);
      gl.texImage2D(tex2, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      filter(tex2, false, mip);
      gl.framebufferTexture2D(fb, gl.COLOR_ATTACHMENT0, tex2, tex, 0);
    }
    if (depth) attachment(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24);
    if (gl.checkFramebufferStatus(fb) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('夜景用バッファを作成できませんでした');
    return { f, w, h, tex };
  }
  let screen, msaa, reflected, light, projection;
  const sampleCount = Math.min(gl.getParameter(gl.MAX_SAMPLES), 4);
  function resize(w, h, scale) {
    const width = Math.max(2, Math.round(w * scale)),
      height = Math.max(2, Math.round(h * scale));
    if (screen?.w === width && screen.h === height) return;
    while (buffers.length) buffers.pop()();
    canvas.width = width;
    canvas.height = height;
    screen = target(width, height, !sampleCount);
    msaa = sampleCount ? target(width, height, true, sampleCount) : screen;
    reflected = target(width >> 1, height >> 1, true);
    light = target(width >> 1, height >> 1, false, 0, true);
    const f = 1 / clamp((0.98 * h) / w, 0.49, 1.12);
    projection = [(f * h) / w, f];
  }
  const { add, sub, mul, unit, dot } = Drive;
  function useTarget(t) {
    gl.bindFramebuffer(fb, t.f);
    gl.viewport(0, 0, t.w, t.h);
  }
  function uniforms(program, axes) {
    gl.useProgram(program.p);
    gl.uniformMatrix3fv(program.u.basis, false, axes);
    gl.uniform2fv(program.u.focal, projection);
  }
  const lamps = new Float32Array(32);
  function nearestLights(d) {
    // 道路上の次の4対。目の前を通り過ぎた灯具は反射方向の外にある。
    let start = 2 * Math.floor(d / 2),
      pair = 0;
    for (let i = 0; pair < 4; i += 2) {
      const s = Drive.wrap(start + i),
        under = Drive.tunnel(s);
      if (under ? s % 8 !== 0 : s % 32 !== 16) continue;
      const t = Drive.path(s);
      for (const side of [-1, 1]) {
        const p = under ? Drive.point(t, 3.7 * side, 5.61, 1.4) : Drive.point(t, 2.79 * side, 8.01);
        const n = pair * 8 + (side + 1) * 2;
        lamps.set(p, n);
        lamps[n + 3] = under ? 2 : Drive.sodium(s) ? 1 : 0;
      }
      pair++;
    }
  }
  function draw(cam) {
    nearestLights(cam.s);
    const { eye, front, right, top } = cam;
    // 反射面も縦断勾配とカントに沿わせる。
    const normal = unit(add(top, mul(front, 0.031)));
    const reflect = (v) => sub(v, mul(normal, 2 * dot(normal, v)));
    const mirroredEye = sub(eye, mul(normal, 2 * 1.285));
    const normalAxes = [...right, ...top, ...front],
      reverseAxes = [...reflect(right), ...reflect(top), ...reflect(front)];
    for (const b of data) {
      for (const group of b.groups) {
        const d = sub(group.p, eye),
          r = group.radius,
          z = dot(d, front);
        group.visible =
          z > -r && z < group.reach + r && Math.abs(dot(d, right)) < z / projection[0] + 2.3 * r;
      }
    }
    function renderBatch(i) {
      const { vao, groups } = data[i];
      gl.bindVertexArray(vao);
      let first = 0,
        count = 0;
      for (const group of groups) {
        if (!group.visible) continue;
        if (count && group.first !== first + count) {
          gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
          count = 0;
        }
        if (!count) first = group.first;
        count += group.count;
      }
      if (count) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
    }
    for (const flip of [true, false]) {
      const axes = flip ? reverseAxes : normalAxes;
      const target = flip ? reflected : msaa;
      useTarget(target);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(null);
      uniforms(back, axes);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      uniforms(scene, axes);
      gl.uniform3fv(scene.u.eye, flip ? mirroredEye : eye);
      gl.uniform2f(scene.u.invSize, 1 / target.w, 1 / target.h);
      if (!flip) gl.uniform4fv(scene.u['lamps[0]'], lamps);
      bind(3, flip ? null : reflected.tex);
      if (!flip) renderBatch(1);
      renderBatch(0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      renderBatch(2);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    const { w, h } = screen;
    if (msaa !== screen) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa.f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, screen.f);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    useTarget(light);
    bind(4, screen.tex);
    gl.useProgram(highlight.p);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(fb, null);
    gl.viewport(0, 0, w, h);
    bind(5, light.tex);
    gl.generateMipmap(tex2);
    gl.useProgram(composite.p);
    gl.uniform2f(composite.u.invSize, 1 / w, 1 / h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function dispose() {
    gl.useProgram(null);
    for (const clear of [...buffers, ...objects]) clear();
  }
  return { resize, draw, dispose };
}
