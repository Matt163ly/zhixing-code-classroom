function runInBrowser(request, status) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker('./engine/run.js');
    let timer;
    function stop(){clearTimeout(timer);worker.terminate();}
    function phase(message,limit){
      status.textContent=message;
      clearTimeout(timer);
      timer=setTimeout(()=>{stop();reject(Error('等待超时。首次加载请检查网络，运行时请检查循环。'));},limit);
    }
    phase('正在加载浏览器运行环境，首次打开可能需要一些时间…',120000);
    worker.onerror=event=>{stop();reject(Error(event.message||'浏览器未能启动运行环境'));};
    worker.onmessage=({data})=>{
      if(data.stage==='compile')return phase('正在编译 C++…',60000);
      if(data.stage==='execute')return phase('正在运行…',7000);
      stop();
      if(data.error)reject(Error(data.error));else resolve(data.results);
    };
    worker.postMessage(request);
  });
}
