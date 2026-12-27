const assert = require("node:assert/strict");
const { calculate, transaction } = require("./stock");
const items = [
  { id:"a", name:"吊飾", initial:3, cost:60, price:150 },
  { id:"b", name:"徽章", initial:5, cost:30, price:80 }
];
const kit = { id:"k", name:"套組", price:300, parts:[{id:"a",qty:1},{id:"b",qty:2}] };
const data = { version:1, fee:100, items, bundles:[kit], log:[] };
const initial = calculate(data);
assert.equal(initial.target,430);
assert.equal(initial.stock.get("k").left,2);
data.log.push(transaction(kit,true,initial.stock));
const gifted = calculate(data);
assert.equal(gifted.stock.get("a").left,2);
assert.equal(gifted.stock.get("b").left,3);
assert.equal(gifted.revenue,0);
assert.equal(gifted.giftCost,120);
assert.equal(gifted.net,-220);
data.log.pop();
assert.deepEqual(calculate(data),initial);
data.log.push(transaction(kit,false,initial.stock));
items[0].cost = 70;
kit.parts = [{id:"a",qty:1}];
const sale = calculate(JSON.parse(JSON.stringify(data)));
assert.equal(sale.revenue,300);
assert.equal(sale.net,80);
assert.equal(sale.stock.get("b").sold,2);
assert.throws(()=>calculate({...data,fee:-1}));
assert.throws(()=>calculate({...data,items:[items[0],items[0]]}));
assert.throws(()=>calculate({...data,items:items.slice(0,1)}));
assert.throws(()=>calculate({...data,log:Array(3).fill(data.log[0])}));
assert.equal(initial.currency,"TWD");
const hk = calculate(JSON.parse(JSON.stringify({...data,currency:"HKD"})));
assert.equal(hk.currency,"HKD");
assert.equal(hk.net,sale.net);
assert.throws(()=>calculate({...data,currency:"USD"}));

const batch = {id:"c", name:"明信片", initial:3, totalCost:100, price:50};
const pair = {id:"p", name:"兩張組", parts:[{id:"c",qty:2}], price:90};
const event = {version:1, items:[batch], bundles:[pair], log:[]};
const start = calculate(event);
assert.equal(start.stock.get("c").cost,33.33);
assert.equal(start.stock.get("p").cost,66.67);
event.log.push(transaction(batch,false,start.stock));
assert.equal(calculate(event).remaining,66.67);
event.log.push(transaction(pair,true,calculate(event).stock));
const end = calculate(JSON.parse(JSON.stringify(event)));
assert.equal(end.soldCost,33.33);
assert.equal(end.giftCost,66.67);
assert.equal(end.remaining,0);
assert.equal(end.net,-50);
event.log.pop();
assert.equal(calculate(event).remaining,66.67);
batch.totalCost = 100.05;
assert.equal(calculate(event).stock.get("c").cost,33.35);
assert.equal(calculate(event).soldCost,33.33);
batch.totalCost = 1.001;
assert.throws(()=>calculate(event));
batch.totalCost = 10;
batch.initial = 0;
assert.throws(()=>calculate({...event,log:[]}));

const pos = {version:1,items,bundles:[{...kit,parts:data.log[0].parts}],log:[]};
const draft = [{id:"k",gift:false,qty:2},{id:"b",gift:true,qty:1}];
const cart = calculate({...pos,draft}).cart;
assert.equal(cart.available.get("b").left,0);
assert.equal(cart.subtotal,600);
assert.throws(()=>calculate({...pos,draft:[...draft,...draft]}));
const order = {number:1,time:1,lines:cart.lines,method:"現金",discount:50,price:550,cash:600};
const checkout = log => calculate(JSON.parse(JSON.stringify({...pos,log})));
const paid = checkout([order]);
assert.equal(paid.receipts.get("現金"),550);
assert.equal(paid.giftCost,30);
assert.equal(paid.stock.get("b").sold,4);
assert.equal(paid.orders,1);
for (const invalid of [{cash:549},{method:"其他"},{discount:601},{price:551},{lines:[]}])
  assert.throws(()=>checkout([{...order,...invalid}]));
const second = {...order,number:2,method:"LINE Pay",cash:null};
const corrected = checkout([{...order,voided:2},second]);
assert.equal(corrected.receipts.has("現金"),false);
assert.equal(corrected.receipts.get("LINE Pay"),550);
assert.equal(corrected.orders,1);
assert.deepEqual(corrected.stock,paid.stock);
const bulk = transaction(items[0],false,initial.stock,3);
assert.equal(checkout([bulk]).revenue,450);
assert.throws(()=>transaction(items[0],false,initial.stock,4));
assert.throws(()=>transaction(items[0],true,initial.stock,0));
for (const method of ["街口支付","PayMe","AlipayHK"]) {
  assert.equal(checkout([{...second,method}]).receipts.get(method),550);
}
assert.throws(()=>checkout([{...second,method:null}]));
const giftOnly = checkout([{...second,lines:[cart.lines[1]],price:0,discount:0,method:null}]);
assert.equal(giftOnly.giftCost,30);
assert.equal(giftOnly.receipts.size,0);
for (const tags of [1,[""],["重複","重複"],[null]]) {
  assert.throws(()=>calculate({...pos,items:[{...items[0],tags},items[1]]}));
}

const thirds = {...batch,initial:3,totalCost:100};
for (const voidIndex of [0,1]) {
  const state = {...event,items:[thirds],log:[]};
  function sell() {
    const line = transaction(thirds,false,calculate(state).stock);
    state.log.push({...order,number:state.log.length+1,lines:[line],discount:0,price:50});
  }
  sell(); sell(); sell();
  state.log[voidIndex].voided = 5;
  const partial = calculate(state);
  assert.equal(partial.remaining, state.log[voidIndex].lines[0].cost);
  sell();
  const final = calculate(state);
  assert.equal(final.soldCost,100);
  assert.equal(final.remaining,0);
  assert.equal(final.net,50);
}
const pending = {method:"PayMe",discount:5,cash:50};
assert.throws(()=>calculate({...pos,draft,pending}));
assert.doesNotThrow(()=>calculate({...pos,draft,pending,currency:"HKD"}));
assert.throws(()=>calculate({...pos,draft:[draft[1]],pending,currency:"HKD"}));
const broken = structuredClone(order);
broken.lines[0].parts[0].costCents++;
assert.throws(()=>checkout([broken]));
