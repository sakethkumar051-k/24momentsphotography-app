// Execute real screen functions with deterministic hooks and native/network boundaries.
// This exercises action/listener behavior; it does not replace native layout/device QA.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function screenHarness(relativePath, overrides = {}, exports = []) {
  let slots = [], cursor = 0, effects = [], tree;
  const nodes = (type, props, ...children) => ({ type, props: { ...props, children } });
  const hooks = {
    createElement: nodes,
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useEffect(effect, deps) { const i = cursor++; const prev = slots[i]; if (!prev || !deps || deps.some((value, index) => value !== prev.deps?.[index])) { effects.push(() => { prev?.cleanup?.(); slots[i] = { deps, cleanup: effect() }; }); } },
    useMemo(fn, deps) { const i = cursor++; const prev = slots[i]; if (!prev || deps.some((value, index) => value !== prev.deps[index])) slots[i] = { deps, value: fn() }; return slots[i].value; },
    useCallback(fn, deps) { return hooks.useMemo(() => fn, deps); },
    createContext(value) { return { value, Provider: 'ContextProvider' }; },
    useContext(context) { return context.value; },
  };
  const components = new Proxy({}, { get: (_, name) => name === '__esModule' ? false : String(name) });
  const constants = { COLORS: {}, FONTS: {}, TYPE: {}, RADIUS: {}, SERVICE_TYPE_LABELS: {}, ASYNC_STORAGE_KEYS: { activeWorkLogId:'activeLog',activeBookingId:'activeJob' }, formatPrice: amount => `₹${amount / 100}`, formatDate: String, formatTime: String };
  const native = new Proxy({ StyleSheet: { create: x => x }, Dimensions: { get: () => ({ width: 390, height: 844 }) }, Platform: { OS: 'ios', select: options => options.ios }, Alert: { alert() {} }, Linking: { openURL: async () => {} } }, { get: (target, name) => target[name] ?? String(name) });
  const requireStub = id => {
    if (Object.hasOwn(overrides, id)) return overrides[id];
    if (id === 'react') return hooks;
    if (id === 'react-native') return native;
    if (id.includes('constants')) return constants;
    if (id === '@expo/vector-icons') return { Ionicons:'Ionicons' };
    if (id === 'react-native-safe-area-context') return { SafeAreaView:'SafeAreaView', useSafeAreaInsets: () => ({ bottom:0, top:0 }) };
    if (id === 'expo-router') return { useRouter: () => ({ back() {} }), useLocalSearchParams: () => ({ id:'booking',weddingId:'wedding',eventId:'event' }) };
    if (id.endsWith('/log')) return { log:{ warn() {}, info() {} } };
    if (id.endsWith('/firebase')) return { db:{} };
    if (id.endsWith('/layout')) return { useScreenLayout: () => ({pad:16,tabClear:80}) };
    if (id.endsWith('/workflow')) {
      const mod = {exports:{}};
      new Function('module','exports',ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../lib/workflow.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(mod,mod.exports);
      return mod.exports;
    }
    return components;
  };
  const source = fs.readFileSync(path.resolve(__dirname, relativePath),'utf8') + (exports.length ? `\nexport { ${exports.join(', ')} };` : '');
  const output = ts.transpileModule(source, { compilerOptions: { module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true } }).outputText;
  const mod = { exports:{} };
  new Function('require','module','exports','React',output)(requireStub,mod,mod.exports,hooks);
  return {
    render(props = {}, name = 'default') { cursor = 0; tree = mod.exports[name](props); const pending=effects; effects=[]; for (const effect of pending) effect(); return tree; },
    find(predicate) { const found=[]; const visit=node => { if (!node || typeof node !== 'object') return; if (Array.isArray(node)) return node.forEach(visit); if (predicate(node)) found.push(node); visit(node.props?.children); }; visit(tree); return found; },
    text() { const collect=node => typeof node === 'string' || typeof node === 'number' ? String(node) : Array.isArray(node) ? node.map(collect).join(' ') : node?.props ? collect(node.props.children) : ''; return collect(tree); },
  };
}
module.exports = { screenHarness };
