import type { WebGLRenderer } from 'three';

/** Mission-only diagnostics. Timings are observations, not a frame-rate guarantee. */
export function createGraphicsDiagnostics(renderer: WebGLRenderer, root: HTMLElement, quality: string) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as any;
  const gpuName = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'Unavailable (browser privacy settings)';
  const vendor = debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : 'Unavailable';
  const version = gl.getParameter(gl.VERSION);
  const initialShadow = renderer.shadowMap.enabled;
  const toggle = document.createElement('button');toggle.type='button';toggle.className='mp-diag-toggle';toggle.textContent='GRAPHICS';toggle.setAttribute('aria-expanded','false');
  const panel = document.createElement('section');panel.className='mp-diagnostics';panel.hidden=true;panel.setAttribute('aria-label','Graphics diagnostics');
  const heading=document.createElement('strong');heading.textContent='GRAPHICS DIAGNOSTICS';
  const details=document.createElement('pre');
  const shadow=document.createElement('button');shadow.type='button';shadow.className='mp-diag-shadow';
  const resetShadow=()=>{shadow.textContent=renderer.shadowMap.enabled?'SHADOWS: ON':'SHADOWS: OFF';};
  resetShadow();panel.append(heading,details,shadow);root.append(toggle,panel);
  toggle.addEventListener('click',()=>{panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));last=performance.now();count=0;});
  shadow.addEventListener('click',()=>{renderer.shadowMap.enabled=!renderer.shadowMap.enabled;renderer.shadowMap.needsUpdate=true;resetShadow();});
  let query: WebGLQuery | null = null, active=false, gpuMs:number|null=null, updateMs=0, renderMs=0, start=0, last=performance.now(), count=0;
  function beginUpdate(){if(!panel.hidden) start=performance.now();}
  function endUpdate(){if(!panel.hidden) updateMs=performance.now()-start;}
  function beginRender(){
    if(panel.hidden)return;start=performance.now();
    if(timer && !query && !gl.isContextLost()){
      try {query=gl.createQuery();if(query){gl.beginQuery(timer.TIME_ELAPSED_EXT,query);active=true;}} catch {if(query)gl.deleteQuery(query);query=null;active=false;}
    }
  }
  function endRender(){
    if(panel.hidden)return;
    if(active){gl.endQuery(timer.TIME_ELAPSED_EXT);active=false;}
    renderMs=performance.now()-start;
    if(query && gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
      if(!gl.getParameter(timer.GPU_DISJOINT_EXT)) gpuMs=gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6;else gpuMs=null;
      gl.deleteQuery(query);query=null;
    }
    count++;const now=performance.now();if(now-last<500)return;
    const frame=(now-last)/count, info=renderer.info;
    details.textContent=`Renderer: ${gpuName}\nVendor: ${vendor}\n${version}\nMission quality: ${root.dataset.graphicsPreset || quality}\nResolution: ${gl.drawingBufferWidth} × ${gl.drawingBufferHeight}\nFPS: ${(1000/frame).toFixed(1)}  |  frame: ${frame.toFixed(1)} ms\nDraw calls: ${info.render.calls}  |  triangles: ${info.render.triangles}\nGeometries: ${info.memory.geometries}  |  textures: ${info.memory.textures}\nCPU update: ${updateMs.toFixed(2)} ms  |  CPU render submit: ${renderMs.toFixed(2)} ms\nGPU: ${gpuMs===null?'unavailable / pending':gpuMs.toFixed(2)+' ms'}\nPost-processing: ${['high','ultra'].includes(root.dataset.graphicsPreset || '') ? 'mission grade' : 'off'}\nCounts include renderer-resident city assets; calls include scheduled shadows.`;
    last=now;count=0;
  }
  function dispose(){if(active){try{gl.endQuery(timer.TIME_ELAPSED_EXT);}catch{}active=false;}if(query){gl.deleteQuery(query);query=null;}renderer.shadowMap.enabled=initialShadow;renderer.shadowMap.needsUpdate=true;toggle.remove();panel.remove();}
  return {beginUpdate,endUpdate,beginRender,endRender,dispose};
}
