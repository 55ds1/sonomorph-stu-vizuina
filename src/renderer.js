import { makeGeometry, compose, palettes, STRANDS, STEPS } from './geometry.js';

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const bgVertex = 'attribute vec2 position; void main(){ gl_Position=vec4(position,0.,1.); }';
const bgFragment = `precision mediump float;
uniform vec2 size; uniform vec3 base,accent; uniform sampler2D art;
uniform float hasArt, imageAspect;
void main(){
 vec2 uv=gl_FragCoord.xy/size, p=uv-.5;
 float bloom=exp(-3.8*dot(p*vec2(1.35,1.),p*vec2(1.35,1.)));
 vec3 col=base*(.3+.77*bloom)+accent*.052*bloom;
 vec2 coord=p*vec2(min(1.,size.x/size.y/imageAspect),min(1.,imageAspect*size.y/size.x))+.5;
 col=mix(col,texture2D(art,coord).rgb*.48+col*.55,hasArt);
 gl_FragColor=vec4(col,1.);
}`;
const vertex = `attribute vec4 point; attribute vec2 normal; attribute float side; uniform vec2 size;
uniform vec3 cold,warm,hot; uniform float width, strength;
varying vec3 color; varying float edge;
void main(){
 float scale=min(size.x*.365,size.y*.365);
 vec2 pos=(point.xy*scale+normal*width)/size*2.;
 gl_Position=vec4(pos,0.,1.);
 color=mix(mix(cold,warm,smoothstep(.0,.62,point.z)),hot,smoothstep(.48,1.,point.z))*point.w*strength;
 edge=side;
}`;
const lineFragment = `precision mediump float; varying vec3 color; varying float edge;
void main(){ float alpha=1.-smoothstep(.05,1.,abs(edge)); gl_FragColor=vec4(color*alpha,1.); }`;

function program(gl, vs, fs) {
  const result = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const shader = gl.createShader(type); gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(result, shader); gl.deleteShader(shader);
  }
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(result));
  return result;
}

function gpu(gl) {
  const bg = program(gl, bgVertex, bgFragment), lines = program(gl, vertex, lineFragment);
  const locs = (p, keys) => Object.fromEntries(keys.split(' ').map(k => [k, gl.getUniformLocation(p,k)]));
  const bgU = locs(bg,'size base accent hasArt imageAspect art'), lineU = locs(lines,'size cold warm hot width strength');
  const attr = (p, key) => gl.getAttribLocation(p, key);
  const pos = attr(bg,'position'), point = attr(lines,'point'), normal = attr(lines,'normal'), side = attr(lines,'side');
  const quad = gl.createBuffer(), mesh = gl.createBuffer(), indices = gl.createBuffer();
  const count = STEPS + 1, data = new Float32Array(STRANDS * count * 14);
  const elements = [];
  for (let r = 0; r < STRANDS; r++) {
    const start = r * count * 2;
    if (r) elements.push(start - 1, start);
    for (let k = 0; k < count * 2; k++) elements.push(start + k);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(elements),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,quad);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh); gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);
  const texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,texture);
  for (const parameter of [gl.TEXTURE_MAG_FILTER,gl.TEXTURE_MIN_FILTER]) gl.texParameteri(gl.TEXTURE_2D,parameter,gl.LINEAR);
  for (const parameter of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,parameter,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));
  let art = null;
  return {
    setImage(img) {
      if (img) {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
      }
      art = img;
    },
    draw(points, rows, palette, w, h) {
      gl.viewport(0,0,w,h); gl.disable(gl.BLEND); gl.useProgram(bg);
      gl.bindBuffer(gl.ARRAY_BUFFER,quad); gl.enableVertexAttribArray(pos); gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
      gl.uniform2f(bgU.size,w,h); gl.uniform3fv(bgU.base,rgb(palette.base)); gl.uniform3fv(bgU.accent,rgb(palette.colors[0]));
      gl.uniform1f(bgU.hasArt,art ? 1 : 0); gl.uniform1f(bgU.imageAspect,art ? art.width/art.height : 1);
      gl.drawArrays(gl.TRIANGLES,0,3); gl.disableVertexAttribArray(pos);
      let v = 0;
      for (let row = 0; row < rows; row++) {
        const start = row * count;
        for (let k = 0; k <= STEPS; k++) {
          const i = (start + k) * 4, a = (start + Math.max(0,k-1)) * 4, b = (start + Math.min(STEPS,k+1)) * 4;
          const dx = points[b] - points[a], dy = points[b + 1] - points[a + 1];
          const inv = 1 / (Math.hypot(dx,dy) || 1);
          for (let s = -1; s <= 1; s += 2) {
            data[v++] = points[i]; data[v++] = points[i+1]; data[v++] = points[i+2]; data[v++] = points[i+3];
            data[v++] = -dy * inv * s; data[v++] = dx * inv * s; data[v++] = s;
          }
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh); gl.bufferSubData(gl.ARRAY_BUFFER,0,data.subarray(0,v));
      gl.useProgram(lines);
      for (const [a,n,offset] of [[point,4,0],[normal,2,16],[side,1,24]]) {
        gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a,n,gl.FLOAT,false,28,offset);
      }
      gl.uniform2f(lineU.size,w,h);
      for (const [i,key] of ['cold','warm','hot'].entries()) gl.uniform3fv(lineU[key],rgb(palette.colors[i]));
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE);
      const pixels = Math.min(w,h) / 600;
      for (const [width,strength] of [[4.2,0.055],[1.15,0.88]]) {
        gl.uniform1f(lineU.width,Math.max(0.8,width*pixels)); gl.uniform1f(lineU.strength,strength);
        gl.drawElements(gl.TRIANGLE_STRIP,rows*(2*count+2)-2,gl.UNSIGNED_SHORT,0);
      }
      for (const a of [point,normal,side]) gl.disableVertexAttribArray(a);
    },
    dispose() {
      for (const b of [quad,mesh,indices]) gl.deleteBuffer(b);
      gl.deleteProgram(bg); gl.deleteProgram(lines); gl.deleteTexture(texture);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  };
}

function software(ctx) {
  let art = null;
  return {
    setImage(img) { art = img; },
    draw(points, rows, palette, w, h) {
      const s = Math.min(w,h)*0.365;
      ctx.globalCompositeOperation='source-over'; ctx.fillStyle=palette.base; ctx.fillRect(0,0,w,h);
      if (art) {
        const zoom=Math.max(w/art.width,h/art.height);
        ctx.globalAlpha=0.46; ctx.drawImage(art,(w-art.width*zoom)/2,(h-art.height*zoom)/2,art.width*zoom,art.height*zoom); ctx.globalAlpha=1;
      }
      const ramp=ctx.createLinearGradient(w/2-s,h/2+s,w/2+s,h/2-s);
      palette.colors.forEach((color,i)=>ramp.addColorStop(i/2,color));
      ctx.strokeStyle=ramp; ctx.globalCompositeOperation='lighter';
      ctx.lineWidth=Math.max(0.5, Math.min(w,h)/690);
      for (let r=0;r<rows;r++) {
        ctx.globalAlpha=0.46+0.22*Math.sin(Math.PI*r/rows); ctx.beginPath();
        let i=r*(STEPS+1)*4;
        ctx.moveTo(w/2+points[i]*s,h/2-points[i+1]*s);
        for (let k=1;k<=STEPS;k++) { i+=4; ctx.lineTo(w/2+points[i]*s,h/2-points[i+1]*s); }
        ctx.stroke();
      }
      ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over';
    },
    dispose() {}
  };
}

export function createRenderer(canvas, { softwareOnly = false } = {}) {
  const gl = !softwareOnly && canvas.getContext('webgl',{ alpha:false, antialias:true, depth:false, preserveDrawingBuffer:true });
  const engine = gl ? gpu(gl) : software(canvas.getContext('2d'));
  const points = makeGeometry();
  return {
    kind: gl ? 'WebGL' : 'Canvas 2D',
    setImage: engine.setImage,
    dispose: engine.dispose,
    draw(frame, settings) {
      const rows=compose(points,frame,settings);
      engine.draw(points,rows,palettes[settings.palette],canvas.width,canvas.height);
    }
  };
}

