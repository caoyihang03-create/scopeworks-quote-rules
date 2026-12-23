/**
 * Pure, deterministic quote evaluation. Minor-unit money is exact.
 * Catalog errors are configuration errors; invalid requests never yield prices.
 */
const ID = /^[a-z][a-z0-9_-]{0,63}$/;
const MAX_ITEMS = 1000;
const MAX = BigInt(Number.MAX_SAFE_INTEGER);
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min = 0) => Number.isSafeInteger(v) && v >= min;
const own = (o, k) => Object.hasOwn(o, k);
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const fail = message => { throw new TypeError(message); };

function ids(values, label) {
  if (!Array.isArray(values) || values.length > MAX_ITEMS) fail(label + ' must be a bounded array');
  const seen = new Set();
  for (const value of values) {
    if (typeof value !== 'string' || !ID.test(value) || seen.has(value)) fail(label + ': invalid or duplicate ID');
    seen.add(value);
  }
  return [...seen].sort(compare);
}

function product(raw, label, isOption) {
  if (!isObject(raw) || !int(raw.unitMinor)) fail(label + ': unitMinor must be a nonnegative safe integer');
  const tiers = raw.tiers ?? [];
  if (!Array.isArray(tiers) || tiers.length > MAX_ITEMS) fail(label + ': invalid tiers');
  let last = 1;
  const compiled = tiers.map(t => {
    if (!isObject(t) || !int(t.minQty,2) || t.minQty <= last || !int(t.unitMinor)) fail(label + ': tiers must have increasing minQty >= 2 and nonnegative integer unitMinor');
    last = t.minQty;
    return Object.freeze({minQty:t.minQty,unitMinor:t.unitMinor});
  });
  return Object.freeze({
    unitMinor:raw.unitMinor, tiers:Object.freeze(compiled),
    requires:Object.freeze(isOption ? ids(raw.requires ?? [],label+'.requires') : []),
    excludes:Object.freeze(isOption ? ids(raw.excludes ?? [],label+'.excludes') : []),
    maxQty:isOption ? (raw.maxQty ?? 1) : undefined
  });
}

/** Compile immutable catalog; reject invalid references and dependency cycles. */
export function compileCatalog(raw) {
  if (!isObject(raw) || typeof raw.currency !== 'string' || !/^[A-Z]{3}$/.test(raw.currency) ||
    typeof raw.version !== 'string' || !raw.version.trim() || !isObject(raw.options)) fail('Catalog requires currency, version, base and options');
  const keys = Object.keys(raw.options).sort(compare);
  if (keys.length > MAX_ITEMS) fail('Too many options');
  const options = Object.create(null);
  for (const id of keys) {
    if (!ID.test(id) || id === 'base') fail('Invalid or reserved option ID: '+id);
    const p = product(raw.options[id],id,true);
    if (!int(p.maxQty,1)) fail(id+': invalid maxQty');
    options[id] = p;
  }
  for (const id of keys) for (const target of [...options[id].requires,...options[id].excludes]) {
    if (!own(options,target)) fail(id+': unknown option '+target);
    if (id === target) fail(id+': self dependency or incompatibility');
  }
  const states = new Map();
  const visit = (id,path) => {
    if (states.get(id) === 1) fail('Dependency cycle: '+[...path,id].join(' -> '));
    if (states.get(id) === 2) return;
    states.set(id,1);
    for (const dep of options[id].requires) visit(dep,[...path,id]);
    states.set(id,2);
  };
  for(const id of keys) visit(id,[]);
  // Detect impossible configurations even if the current request never selects them.
  for(const id of keys) {
    const closure = new Set();
    const collect = k => { if(closure.has(k)) return; closure.add(k); options[k].requires.forEach(collect); };
    collect(id);
    for (const k of closure) for (const x of options[k].excludes) {
      if(closure.has(x)) fail(id+': required closure contains incompatible options '+k+' and '+x);
    }
  }
  return Object.freeze({version:raw.version,currency:raw.currency,base:product(raw.base,'base',false),options:Object.freeze(options)});
}

function line(id, product, qty) {
  let tier = {minQty:1,unitMinor:product.unitMinor};
  for(const t of product.tiers) if (t.minQty <= qty) tier=t;
  const exact = BigInt(qty)*BigInt(tier.unitMinor);
  if(exact>MAX) fail('Line amount exceeds safe integer: '+id);
  return {id,quantity:qty,unitMinor:tier.unitMinor,tierMinQty:tier.minQty,totalMinor:Number(exact)};
}
function invalid(errors) { return {ok:false,errors}; }

/** Requires compiled catalog. Missing required options are NOT auto-added. */
export function quote(catalog, request) {
  if(!isObject(request) || !int(request.quantity,1) || !isObject(request.options ?? {})) return invalid([{code:'INVALID_REQUEST'}]);
  const selected = request.options ?? {};
  const errors = [];
  const keys = Object.keys(selected).sort(compare);
  if(keys.length > MAX_ITEMS) return invalid([{code:'TOO_MANY_OPTIONS'}]);
  for(const id of keys) {
    if(!own(catalog.options,id)) errors.push({code:'UNKNOWN_OPTION',option:id});
    else if(!int(selected[id],1) || selected[id] > catalog.options[id].maxQty) errors.push({code:'INVALID_OPTION_QUANTITY',option:id,maxQty:catalog.options[id].maxQty});
  }
  if(errors.length) return invalid(errors);
  const pairs=new Set();
  for(const id of keys) {
    const p=catalog.options[id];
    for (const r of p.requires) if (!own(selected,r)) errors.push({code:'REQUIRED_OPTION',option:id,required:r});
    for (const x of p.excludes) if(own(selected,x)) {
      const pair=[id,x].sort(compare);
      const key=pair.join('/');
      if(!pairs.has(key)) { pairs.add(key); errors.push({code:'INCOMPATIBLE_OPTIONS',options:pair}); }
    }
  }
  if(errors.length) return invalid(errors);
  try {
    const lines=[line('base',catalog.base,request.quantity)];
    for (const id of keys) {
      const qty=BigInt(request.quantity)*BigInt(selected[id]);
      if(qty>MAX) fail('Quantity exceeds safe integer: '+id);
      lines.push(line(id,catalog.options[id],Number(qty)));
    }
    const total=lines.reduce((acc,l)=>acc+BigInt(l.totalMinor),0n);
    if(total>MAX) fail('Quote total exceeds safe integer');
    return {ok:true,catalogVersion:catalog.version,currency:catalog.currency,productQuantity:request.quantity,
      lines,totalMinor:Number(total),pricingPolicy:'all-units-tier; no tax, shipping or rounding'};
  } catch(err) {
    return invalid([{code:'ARITHMETIC_OVERFLOW',detail:err.message}]);
  }
}

