// A video frame is evidence for a suggestion, never a calibrated probability.
export function createFrameStability({motionLimit=8,required=2}={}) {
  let previous=null,steady=0;
  return {
    reset(){previous=null;steady=0;},
    observe(pixels,ready=true){
      const gray=new Uint8Array(pixels.length/4);
      for(let i=0,j=0;i<pixels.length;i+=4,j++)gray[j]=(pixels[i]*77+pixels[i+1]*150+pixels[i+2]*29)>>8;
      let motion=Infinity;
      if(previous?.length===gray.length){
        let sum=0;for(let i=0;i<gray.length;i++)sum+=Math.abs(gray[i]-previous[i]);
        motion=sum/gray.length;
      }
      previous=gray;
      steady=ready&&motion<=motionLimit?steady+1:0;
      return {stable:steady>=required,motion,steady};
    }
  };
}

export function createTemporalConsensus({required=3}={}) {
  let observations=[];
  return {
    reset(){observations=[];},
    observe(result){
      const top=result.matches[0]?.code||'';
      observations.push({top,result});
      if(observations.length>required)observations.shift();
      const stable=observations.length===required&&observations.every(row=>row.top===top);
      // Repeated views stabilize the UI; they do not upgrade an ambiguous match.
      const conservative=stable&&result.matches.length&&observations.some(row=>row.result.state==='ambiguous')
        ?{...result,state:'ambiguous'}:result;
      return {stable,count:observations.length,result:stable?conservative:null};
    }
  };
}

// Schedule after the previous task completes. Rapid pause/resume cannot overlap
// inference, and isCurrent() invalidates an unfinished result immediately.
export function createSequentialLoop(run,{interval=550,schedule=setTimeout,cancel=clearTimeout,onError=()=>{}}={}) {
  let active=false,busy=false,timer=null,version=0;
  const arm=delay=>{if(active&&!busy&&timer===null)timer=schedule(tick,delay);};
  async function tick(){
    timer=null;if(!active||busy)return;
    busy=true;const current=version;
    try{await run(()=>active&&version===current);}
    catch(error){if(active&&version===current){active=false;version++;onError(error);}}
    finally{busy=false;arm(interval);}
  }
  return {
    start(){if(active)return;active=true;version++;arm(0);},
    pause(){active=false;version++;if(timer!==null){cancel(timer);timer=null;}},
    get active(){return active;},
    get busy(){return busy;}
  };
}
