const encoder = new TextEncoder();
const decoder = new TextDecoder();
function binary(text) {
  return Array.from(encoder.encode(text), b => String.fromCharCode(b)).join('');
}
async function asset(name) {
  const response = await fetch('https://binji.github.io/wasm-clang/' + name);
  if (!response.ok) throw Error('编译器文件加载失败，请刷新后重试');
  return response.arrayBuffer();
}
async function cpp(code, inputs) {
  importScripts('compiler.js');
  let output = '';
  const api = new API({
    readBuffer: asset,
    compileStreaming: async name => WebAssembly.compile(await asset(name)),
    hostWrite: () => {}
  });
  api.memfs.hostWrite = text => {
    if (output.length + text.length > 65536) throw Error('输出超过 64 KB，请检查循环。');
    output += text;
  };
  function stdout() {
    return decoder.decode(Uint8Array.from(output, c => c.charCodeAt(0))).replace(/\x1b\[[0-9;]*m/g,'');
  }
  await api.ready;
  postMessage({stage:'compile'});
  try {
    await api.compile({input:'lesson.cc',contents:binary(code),obj:'lesson.o'});
    await api.link('lesson.o','lesson.wasm');
  } catch(e) { return [{ok:false,out:stdout() || String(e)}]; }
  const module = await WebAssembly.compile(api.memfs.getFileContents('lesson.wasm'));
  const results = [];
  for(const input of inputs) {
    postMessage({stage:'execute'});
    output = '';
    api.memfs.setStdinStr(binary(input));
    try { await api.run(module,'lesson.wasm'); results.push({ok:true,out:stdout()}); }
    catch(e) { results.push({ok:false,out:stdout() || String(e)}); break; }
  }
  return results;
}
async function python(code,inputs) {
  importScripts('https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js');
  const py=await loadPyodide({indexURL:'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/'});
  py.globals.set('source',code);
  const results=[];
  for(const input of inputs){
    postMessage({stage:'execute'});
    py.globals.set('data',input);
    const record=py.runPython(`
import sys, io, traceback, json
class Capture(io.StringIO):
    def write(self, s):
        if self.tell()+len(s)>65536: raise RuntimeError("输出过长，请检查循环")
        return super().write(s)
old=sys.stdin,sys.stdout,sys.stderr
buf=Capture()
try:
    sys.stdin,sys.stdout,sys.stderr=io.StringIO(data),buf,buf
    exec(compile(source,'课堂.py','exec'),{'__name__':'__main__'})
    ok=True
except SystemExit as e:
    ok=e.code in (None,0)
    if not ok: buf.write(str(e))
except BaseException:
    ok=False
    buf.write(traceback.format_exc()[-4000:])
finally:
    sys.stdin,sys.stdout,sys.stderr=old
json.dumps({'ok':ok,'out':buf.getvalue()})
`);
    results.push(JSON.parse(record));
  }
  return results;
}
self.onmessage=async ({data})=>{
  try {postMessage({results:await (data.lang==='cpp'?cpp:python)(data.code,data.inputs)});}
  catch(error){postMessage({error:String(error)});}
};
