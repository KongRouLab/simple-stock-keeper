"use strict";

function check(ok, message = "資料格式、數值或關聯有誤") {
  if (!ok) throw new Error(message);
}

function amount(n) {
  check(Number.isSafeInteger(n) && n >= 0, "金額與數量須為有效的非負整數");
  return n;
}

function cents(value) {
  const n = amount(Math.round(value * 100));
  check(value === n / 100, "成本最多可輸入兩位小數");
  return n;
}

// Round the cumulative cost so the last item accounts for every cent.
function allocated(s, qty) {
  if (!s.initial) return 0;
  const numerator = BigInt(s.totalCents) * BigInt(qty);
  return Number((numerator + BigInt(Math.floor(s.initial / 2))) / BigInt(s.initial));
}

function unitCost(total, initial) {
  check(amount(initial) > 0 || total === 0, "有製作成本時，初始數量須大於零");
  return allocated({ initial, totalCents: cents(total) }, 1) / 100;
}

function partsOf(item) {
  return item.parts ?? [{ id: item.id, qty: 1 }];
}

function nextCost(s, qty) {
  return Math.max(0, allocated(s, s.initial - s.left + qty) - s.spent);
}

function transaction(item, gift, stock, qty = 1) {
  check(amount(qty) > 0, "數量須為正整數");
  const parts = partsOf(item).map(p => ({ id: p.id, qty: amount(p.qty * qty) }));
  return {
    time: Date.now(), name: item.name, gift, bundle: !!item.parts,
    qty, unit: item.price, price: gift ? 0 : amount(item.price * qty),
    cost: parts.reduce((sum, p) => {
      const s = stock.get(p.id);
      check(s.left >= p.qty, "庫存不足，請調整數量");
      p.costCents = nextCost(s, p.qty);
      return sum + p.costCents;
    }, 0) / 100,
    parts
  };
}

const methods = { TWD:["現金","LINE Pay","街口支付"], HKD:["現金","PayMe","AlipayHK"] };
const allMethods = new Set(Object.values(methods).flat());

function basket(data, stock) {
  const draft = data.draft === undefined ? [] : data.draft;
  check(Array.isArray(draft));
  if (data.pending !== undefined) {
    const { method, discount, cash } = data.pending;
    check(draft.some(d => d.gift === false) && methods[data.currency ?? "TWD"].includes(method), "暫存付款方式與地區或訂單不符");
    amount(discount);
    if (cash !== null) amount(cash);
  }
  const products = new Map([...data.items, ...data.bundles].map(item => [item.id, item]));
  const available = new Map(stock);
  let subtotal = 0, count = 0;
  const lines = draft.map(({ id, gift, qty }) => {
    check(products.has(id) && typeof gift === "boolean" && amount(qty) > 0, "請先調整未結帳訂單");
    const line = transaction(products.get(id), gift, available, qty);
    for (const p of line.parts) {
      const s = available.get(p.id);
      available.set(p.id, { ...s, left: s.left - p.qty, spent: s.spent + p.costCents });
    }
    subtotal = amount(subtotal + line.price);
    count = amount(count + qty);
    return line;
  });
  for (const b of data.bundles) {
    let left = Infinity;
    for (const p of b.parts) left = Math.min(left, Math.floor(available.get(p.id).left / p.qty));
    available.set(b.id, { left });
  }
  return { lines, subtotal, count, available };
}

function payment(order, subtotal) {
  check(allMethods.has(order.method) || (order.method === null && order.lines.every(l => l.gift)));
  check(amount(order.discount) <= subtotal, "折扣不可超過小計");
  const due = subtotal - order.discount;
  check(order.method === "現金" ? amount(order.cash) >= due : order.cash === null, "請確認實收金額");
  return due;
}

// Rebuild from snapshots so editing a bundle never changes an earlier sale.
function calculate(data) {
  check(data.version === 1 && [data.items, data.bundles, data.log].every(Array.isArray));
  const stock = new Map(), ids = new Set();
  let total = 0, revenue = 0, soldCost = 0, giftCost = 0, remaining = 0;
  function validateName(row) {
    check(typeof row.name === "string" && row.name.trim() && row.name.length <= 80);
    amount(row.price);
  }
  function validateParts(parts) {
    check(Array.isArray(parts) && parts.length);
    const used = new Set();
    for (const p of parts) {
      check(stock.get(p.id)?.sold !== undefined && !used.has(p.id), "組成商品重複或不存在，請確認套組及交易紀錄");
      used.add(p.id);
      check(amount(p.qty) > 0);
    }
  }
  for (const row of [...data.items, ...data.bundles]) {
    validateName(row);
    if ("tags" in row) {
      check(Array.isArray(row.tags) && row.tags.every(t => typeof t === "string" && t.trim() === t && t && !/[,，、]/.test(t)), "標籤格式有誤");
      check(new Set(row.tags).size === row.tags.length);
    }
    check(typeof row.id === "string" && /^[\w-]{1,80}$/.test(row.id) && !ids.has(row.id));
    ids.add(row.id);
  }
  for (const item of data.items) {
    check(!("parts" in item));
    const initial = amount(item.initial);
    check(("totalCost" in item) !== ("cost" in item));
    const batch = "totalCost" in item ? item.totalCost : initial * amount(item.cost);
    const totalCents = cents(batch);
    total = amount(total + totalCents);
    stock.set(item.id, { initial, totalCents, cost: unitCost(batch, initial), left: initial, spent: 0, sold: 0, gifts: 0 });
  }
  let lastOrder = 0, orders = 0, orderRevenue = 0;
  const receipts = new Map();
  for (const record of data.log) {
    check(amount(record.time) <= 8640000000000000);
    const order = "lines" in record;
    if (order) {
      check(Array.isArray(record.lines) && record.lines.length && amount(record.number) > lastOrder);
      lastOrder = record.number;
      if ("voided" in record) check(amount(record.voided) <= 8640000000000000);
    } else check(!("voided" in record) && !("number" in record));
    let subtotal = 0;
    for (const entry of order ? record.lines : [record]) {
      validateName(entry);
      validateParts(entry.parts);
      check(typeof entry.gift === "boolean" && (!entry.gift || entry.price === 0));
      const legacy = !order && !("qty" in entry) && !("unit" in entry);
      const qty = legacy ? 1 : amount(entry.qty);
      check(qty > 0 && typeof entry.bundle === "boolean");
      if (!legacy) {
        amount(entry.unit);
        check(entry.price === (entry.gift ? 0 : entry.unit * qty));
      }
      check(entry.bundle ? entry.parts.every(p => p.qty % qty === 0) :
        entry.parts.length === 1 && entry.parts[0].qty === qty);
      subtotal = amount(subtotal + entry.price);
      const cost = cents(entry.cost);
      const split = entry.parts.some(p => "costCents" in p);
      if (split) check(entry.parts.reduce((sum,p) => amount(sum + amount(p.costCents)), 0) === cost);
      if ("voided" in record) continue;
      if (entry.gift) giftCost = amount(giftCost + cost);
      else soldCost = amount(soldCost + cost);
      let unassigned = cost;
      for (const p of entry.parts) {
        const s = stock.get(p.id);
        // 舊套組只有總成本，按原順序估算各項，最後一項承接差額。
        const share = split ? p.costCents : p === entry.parts.at(-1) ? unassigned : Math.min(unassigned, nextCost(s, p.qty));
        unassigned -= share;
        s.spent = amount(s.spent + share);
        s.left -= p.qty;
        check(s.left >= 0, "庫存不足，初始數量不可低於已售與贈送總數");
        s[entry.gift ? "gifts" : "sold"] += p.qty;
      }
    }
    if (order) {
      check(record.price === payment(record, subtotal));
      if ("voided" in record) continue;
      orders++;
      orderRevenue += record.price;
      if (record.method) receipts.set(record.method, (receipts.get(record.method) ?? 0) + record.price);
    }
    revenue = amount(revenue + record.price);
  }
  for (const s of stock.values()) remaining += Math.max(0, s.totalCents - s.spent);
  for (const bundle of data.bundles) {
    validateParts(bundle.parts);
    let left = Infinity, cost = 0;
    for (const p of bundle.parts) {
      const s = stock.get(p.id);
      left = Math.min(left, Math.floor(s.left / p.qty));
      cost = amount(cost + allocated(s, p.qty));
    }
    stock.set(bundle.id, { left, cost: cost / 100 });
  }
  const currency = data.currency === undefined ? "TWD" : data.currency;
  check(currency === "TWD" || currency === "HKD", "不支援此幣別");
  const fee = amount(data.fee === undefined ? 0 : data.fee);
  const net = (cents(revenue) - amount(soldCost + giftCost + cents(fee))) / 100;
  const target = amount(total + cents(fee)) / 100;
  total /= 100;
  remaining /= 100;
  soldCost /= 100;
  giftCost /= 100;
  return { cart: basket(data, stock), lastOrder, orders, receipts, orderRevenue, stock, currency, total, fee, net, target, revenue, soldCost, giftCost, remaining };
}

if (typeof module !== "undefined") module.exports = { calculate, transaction, payment };
