"use strict";
const $ = id => document.getElementById(id);
const escapeText = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const money = n => (stats.currency === "HKD" ? "HK$" : "NT$") + (Math.round(n * 100) / 100).toLocaleString("zh-TW", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const key = "simple-stock-keeper.v1";
let data = { version: 1, currency: "TWD", fee: 0, items: [], bundles: [], log: [] };
let stats = calculate(data), view = "items", editing, saved = null, blocked = false;

let tag = "";

function readBackup(json) {
  const next = JSON.parse(json);
  const pending = next.pending;
  if (pending && Array.isArray(next.draft) && next.draft.length &&
      (next.draft.every(d => d.gift === true) || (next.currency === "HKD" && pending.method === "LINE Pay"))) {
    delete next.pending;
    calculate(next);
    alert("舊存檔的暫存付款資料已清除。結帳前請重新確認折扣及付款方式。");
  }
  return next;
}

function load() {
  try {
    saved = localStorage.getItem(key);
    if (saved !== null) {
      const parsed = readBackup(saved);
      stats = calculate(parsed);
      data = parsed;
    }
  } catch {
    blocked = true;
    $("raw").hidden = saved === null;
    $("warning").textContent = "無法讀取原存檔，已停止自動儲存。請備份原檔後匯入有效資料。";
  }
}

function commit(next, restore = false) {
  const result = calculate(next);
  const json = JSON.stringify(next);
  try {
    if ((!blocked || restore) && localStorage.getItem(key) !== saved) {
      alert("其他分頁已修改資料，請重新整理後再操作。");
      return;
    }
    if (!blocked || restore) {
      localStorage.setItem(key, json);
      saved = json;
      blocked = false;
      $("raw").hidden = true;
      $("warning").textContent = "";
    }
  } catch {
    blocked = true;
  }
  if (blocked) $("warning").textContent = "無法自動儲存。本次變更只在記憶體中，離開前請匯出 JSON。";
  data = next;
  stats = result;
  if (restore) tag = "";
  $("feeDialog").close();
  $("editor").close();
  render();
  return true;
}

function summary() {
  const { total, target, net, fee, revenue, soldCost, giftCost, remaining } = stats;
  const margin = revenue - soldCost;
  const metric = (label, n) => `<div>${label}<b>${money(n)}</b></div>`;
  $("feeBtn").textContent = "攤位費 " + money(fee) + " ✎";
  const diff = revenue - target;
  const percent = target ? revenue / target * 100 : 0;
  $("summary").innerHTML = `<div class="metrics">
    ${metric("總銷售額", revenue)}${metric("淨利", net)}</div>
    <div class="progress"><span>回本進度　${target ? percent.toFixed(1) + "%" : "無需回本"}</span>
    <span>${diff < 0 ? "尚差 " + money(-diff) : "超出成本 " + money(diff)}</span></div>
    <progress aria-label="回本進度" max="100" value="${Math.min(percent,100)}"></progress>
    <details ${$("summary").querySelector("details")?.open ? "open" : ""}><summary>收支明細</summary>
    <div class="metrics">${metric("總成本", target)}${metric("總製作成本", total)}${metric("剩餘庫存成本", remaining)}
    ${metric("已售商品成本", soldCost)}${metric("贈送成本", giftCost)}${metric("銷售毛利", margin)}${metric("扣除贈送後毛利", margin - giftCost)}
    ${[...new Set([...methods[stats.currency], ...stats.receipts.keys()])].map(m => metric(m,stats.receipts.get(m) ?? 0)).join("")}
    ${metric("未指定支付方式",revenue-stats.orderRevenue)}
    <div>完成訂單<b>${stats.orders} 筆</b></div>
    ${metric("平均訂單金額",stats.orders ? stats.orderRevenue/stats.orders : 0)}</div></details>`;
}

const serial = n => "#" + String(n).padStart(4,"0");
function describe(e) {
  if (e.lines) return `訂單 ${serial(e.number)}　${e.method ?? "純贈送"}　${money(e.price)}`;
  return `${e.gift ? "贈送" : "售出"} ${e.name} × ${e.qty ?? 1}${e.bundle ? " 套" : " 件"}`;
}

function product(item) {
  const s = stats.stock.get(item.id);
  const info = item.parts ? item.parts.map(p =>
    escapeText(data.items.find(a => a.id === p.id).name) + " × " + p.qty).join("、")
    : `初始 ${item.initial}　已售 ${s.sold}　贈送 ${s.gifts}`;
  const left = stats.cart.available.get(item.id).left;
  const disabled = left ? "" : "disabled";
  return `<article data-id="${item.id}">
    <div class="row"><h3>${escapeText(item.name)}</h3><button data-action="edit">編輯</button></div>
    <small>${(item.tags ?? []).map(t => "#" + escapeText(t)).join("　")}</small>
    <strong>${money(item.price)}</strong> <small>${item.parts ? "每套" : "單件"}成本 ${money(s.cost)}</small>
    <p>${info}</p><div class="row"><strong>${s.left ? (item.parts ? "可售 " + s.left + " 套" : "剩餘 " + s.left + " 件") : "已售罄"}</strong>
    可再加 ${left}</div><div class="row purchase">
    ${quantity(1,left)}
    <button data-action="gift" ${disabled}>加贈品</button><button class="primary" data-action="sale" ${disabled}>加入</button></div></article>`;
}

function render() {
  const appName = stats.currency === "HKD" ? "錢錢返埋嚟" : "出攤好累";
  $("appName").textContent = appName;
  document.title = appName + " · Simple Stock Keeper";
  $("currency").value = stats.currency;
  $("feeUnit").textContent = stats.currency;
  summary();
  $("cart").hidden = false;
  const { count, subtotal } = stats.cart;
  $("cart").disabled = !count;
  $("cart").textContent = count ? `${count} 件　${money(subtotal)}　查看訂單 →` : "新訂單 · 請加入商品";
  const last = data.log.findLast(e => e.voided === undefined);
  $("status").textContent = last ? describe(last) : "尚無交易";
  $("undo").disabled = !last;
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === view));
  const log = view === "log", bundle = view === "bundles";
  const tags = log ? [] : [...new Set(data[view].flatMap(item => item.tags ?? []))];
  if (!tags.includes(tag)) tag = "";
  $("filters").innerHTML = tags.length ? ["", ...tags].map(t =>
    `<button aria-pressed="${tag === t}" data-tag="${escapeText(t)}">${t ? "#" + escapeText(t) : "全部"}</button>`).join("") : "";
  const rows = tag ? data[view].filter(item => item.tags?.includes(tag)) : data[view];
  const type = bundle ? "套組" : "單品";
  $("count").textContent = log ? rows.length + " 筆紀錄" : rows.length + " 款" + type;
  $("add").hidden = log;
  $("add").textContent = "＋ 新增" + type;
  $("add").disabled = bundle && !data.items.length;
  $("list").className = log ? "history" : "";
  if (!rows.length) {
    const hint = log ? "確認結帳後，訂單會顯示在這裡。" : bundle ? "先建立單品，再選擇每套的組成與數量。" : "新增第一款單品，或匯入 JSON 備份。";
    $("list").innerHTML = `<div class="empty"><svg aria-hidden="true" width="72" height="72" viewBox="0 0 72 72" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M10 23l26-13 26 13v28L36 64 10 51zM10 23l26 13 26-13M36 36v28M23 16.5l26 13V40l-6 3V32.5L17 19.5" /></svg><h3>${log ? "尚無訂單" : "尚未建立" + type}</h3>${hint}</div>`;
  } else {
    $("list").innerHTML = log ? [...rows].reverse().map(historyRow).join("") : rows.map(product).join("");
  }
}

document.querySelector("nav").onclick = e => {
  if (e.target.dataset.view) {
    tag = "";
    view = e.target.dataset.view;
    render();
  }
};
function historyRow(e) {
  const time = t => new Date(t).toLocaleString("zh-TW");
  const head = `<article><small>${time(e.time)}</small>`;
  if (!e.lines) return head + `<div class="row"><strong>${escapeText(describe(e))}</strong>${money(e.price)}</div>成本 ${money(e.cost)}</article>`;
  const voided = e.voided !== undefined;
  return head + `<details><summary>${voided ? "已作廢 " : ""}${describe(e)}</summary>
    ${e.lines.map(l => `<p>${escapeText(describe(l))}　單價 ${money(l.unit)}<br>小計 ${money(l.price)}　成本 ${money(l.cost)}</p>`).join("")}
    <p>折扣 ${money(e.discount)}　應收 ${money(e.price)}
    ${e.cash === null ? "" : `<br>實收 ${money(e.cash)}　找零 ${money(e.cash-e.price)}`}</p>
    ${voided ? "作廢於 " + time(e.voided) : `<button data-void="${e.number}">作廢訂單</button>`}
    </details></article>`;
}

function quantity(value, max) {
  return `<div class="quantity">
    <button aria-label="減少數量" data-step="-1" ${value <= 1 ? "disabled" : ""}>−</button>
    <input aria-label="數量" type="number" inputmode="numeric" required min="1" max="${max}" value="${value}" ${max ? "" : "disabled"}>
    <button aria-label="增加數量" data-step="1" ${value >= max ? "disabled" : ""}>＋</button></div>`;
}

function step(button) {
  const input = button.parentElement.querySelector("input");
  input.stepUp(Number(button.dataset.step));
  return input;
}

$("list").oninput = e => {
  const input = e.target;
  const row = input.closest("article");
  input.previousElementSibling.disabled = input.valueAsNumber <= 1;
  input.nextElementSibling.disabled = input.valueAsNumber >= Number(input.max);
  row.querySelectorAll(".purchase>button").forEach(b => b.disabled = !input.validity.valid);
};
$("filters").onclick = e => {
  if (e.target.dataset.tag === undefined) return;
  tag = e.target.dataset.tag;
  render();
};

function undo(record) {
  if (!record || record.voided !== undefined) return;
  if (record.lines && !confirm(`作廢${describe(record)}？將還原庫存與統計，退款須自行處理。`)) return;
  const log = record.lines ? data.log.map(e => e === record ? {...e, voided: Date.now()} : e)
    : data.log.filter(e => e !== record);
  commit({...data, log});
}
$("undo").onclick = () => undo(data.log.findLast(e => e.voided === undefined));
$("list").onclick = e => {
  const button = e.target;
  if (button.dataset.void) return undo(data.log.find(r => r.number === Number(button.dataset.void)));
  if (button.dataset.step) return step(button).dispatchEvent(new Event("input", {bubbles:true}));
  const action = button.dataset.action;
  if (!action) return;
  const row = button.closest("article");
  const item = data[view].find(item => item.id === row.dataset.id);
  if (action === "edit") return edit(item);
  const qty = row.querySelector("input").valueAsNumber, gift = action === "gift";
  try {
    const draft = [...(data.draft ?? [])];
    const i = draft.findIndex(d => d.id === item.id && d.gift === gift);
    if (i < 0) draft.push({id:item.id, gift, qty});
    else draft[i] = {...draft[i], qty:draft[i].qty + qty};
    commit({...data, draft});
  } catch (err) { alert(err.message); }
};

let method = "現金";
function previewPayment() {
  const gift = stats.cart.lines.every(l => l.gift);
  const cash = !gift && method === "現金";
  $("methods").hidden = $("discount").parentElement.hidden = gift;
  if (gift) {
    $("discount").value = 0;
    $("tender").value = "";
  }
  for (const b of $("methods").children) b.setAttribute("aria-pressed",b.textContent === method);
  $("exact").hidden = $("received").hidden = $("tender").disabled = !cash;
  const due = stats.cart.subtotal - $("discount").valueAsNumber;
  const valid = $("discount").validity.valid;
  $("due").textContent = valid ? "應收 " + money(due) : "請確認折扣金額";
  $("tender").min = valid ? due : 0;
  $("exact").disabled = !valid;
  $("finish").disabled = !valid || (cash && !$("tender").validity.valid);
  $("change").textContent = gift ? "純贈送，無須收款" : !cash ? `請先確認 ${method} 已收款` :
    $("finish").disabled ? "請輸入足額現金" : "找零 " + money($("tender").valueAsNumber - due);
}
$("exact").onclick = () => {
  $("tender").value = $("tender").min;
  savePayment();
};
$("methods").onclick = e => {
  if (e.target.tagName !== "BUTTON") return;
  method = e.target.textContent;
  savePayment();
};
function savePayment() {
  previewPayment();
  const discount = $("discount").valueAsNumber, cash = $("tender").valueAsNumber;
  if (![discount,cash].every(n => Number.isNaN(n) || (Number.isSafeInteger(n) && n >= 0))) return;
  commit({...data, pending:{method, discount:discount || 0, cash:Number.isNaN(cash) ? null : cash}});
}
$("pay").oninput = savePayment;

function showLines() {
  const {lines, subtotal, available} = stats.cart;
  $("orderTitle").textContent = `訂單 ${serial(stats.lastOrder+1)} · 小計 ${money(subtotal)}`;
  $("lines").innerHTML = lines.map((l,i) => `<div data-index="${i}">
    ${escapeText(describe(l))}　${money(l.price)}
    <div class="row">${quantity(l.qty,l.qty+available.get(data.draft[i].id).left)}<button>移除</button></div></div>`).join("");
  $("discount").max = subtotal;
  previewPayment();
}
$("cart").onclick = () => {
  const options = methods[stats.currency];
  $("methods").innerHTML = options.map(m => `<button type="button">${m}</button>`).join("");
  method = data.pending?.method ?? "現金";
  $("discount").value = data.pending?.discount ?? 0;
  $("tender").value = data.pending?.cash ?? "";
  showLines();
  $("checkout").showModal();
};
$("back").onclick = () => $("checkout").close();
$("discard").onclick = () => {
  if (confirm("取消整筆未結帳訂單？") && commit({...data,pending:undefined,draft:[]})) $("checkout").close();
};
$("lines").onclick = e => {
  if (e.target.tagName !== "BUTTON") return;
  if (e.target.dataset.step) changeLine(step(e.target));
  else changeLine(e.target);
};
$("lines").onchange = e => changeLine(e.target);
function changeLine(target) {
  const draft = [...data.draft];
  const i = target.closest("[data-index]").dataset.index;
  if (target.tagName === "BUTTON") draft.splice(i,1);
  else draft[i] = {...draft[i],qty:target.valueAsNumber};
  try {
    if (commit({...data,draft,pending:draft.some(d => !d.gift) ? data.pending : undefined}) && !draft.length) return $("checkout").close();
  } catch (err) { alert(err.message); }
  showLines();
}
$("pay").onsubmit = e => {
  e.preventDefault();
  if (!$("checkout").open || !stats.cart.count) return;
  try {
    const order = {number:stats.lastOrder+1, time:Date.now(), lines:stats.cart.lines,
      method:stats.cart.lines.every(l => l.gift) ? null : method, discount:$("discount").valueAsNumber, cash:!$("tender").disabled ? $("tender").valueAsNumber : null};
    order.price = payment(order,stats.cart.subtotal);
    if (commit({...data,pending:undefined,draft:[],log:[...data.log,order]})) $("checkout").close();
  } catch (err) { alert(err.message); }
};

function edit(item) {
  editing = item;
  const bundle = view === "bundles";
  $("title").textContent = (item ? "編輯" : "新增") + (bundle ? "套組" : "單品");
  $("remove").hidden = !item;
  $("error").textContent = "";
  const field = (label, id, value) => `<label>${label}<input id="${id}" type="number" inputmode="${id === "totalCost" ? "decimal" : "numeric"}" min="0" step="${id === "totalCost" ? "0.01" : "1"}" required value="${value ?? ""}"></label>`;
  $("fields").innerHTML = `<label>名稱<input id="name" required maxlength="80" value="${escapeText(item?.name ?? "")}"></label>
    <label>標籤（以逗號分隔）<input id="tags" placeholder="角色、系列" value="${escapeText(item?.tags?.join("、") ?? tag)}"></label>
    ${field("售價（" + stats.currency + "）", "price", item?.price)}` + (bundle ?
    "<h3>每套用量（0 表示不加入）</h3>" + data.items.map((a,i) =>
      field(escapeText(a.name), "qty"+i, item?.parts.find(p => p.id === a.id)?.qty ?? 0)).join("")
    : field("此品項總成本（" + stats.currency + "）", "totalCost", item && stats.stock.get(item.id).totalCents / 100)
      + field("初始數量", "initial", item?.initial)
      + '<p>單件成本 <output id="unit" for="totalCost initial"></output></p>');
  if (!bundle) {
    const preview = () => {
      const total = $("totalCost").valueAsNumber;
      const initial = $("initial").valueAsNumber;
      $("unit").textContent = "—";
      if (!initial || !Number.isFinite(total)) return;
      try { $("unit").textContent = money(unitCost(total, initial)); }
      catch (err) { $("unit").textContent = err.message; }
    };
    $("totalCost").oninput = $("initial").oninput = preview;
    preview();
  }
  $("editor").showModal();
}
$("add").onclick = () => edit();
$("cancel").onclick = () => $("editor").close();
$("remove").onclick = () => {
  if (view === "items" && [...data.bundles, ...data.log.flatMap(e => e.lines ?? [e])].some(row => row.parts.some(p => p.id === editing.id))) {
    $("error").textContent = "套組或交易紀錄仍使用此單品，無法刪除。";
    return;
  }
  if (data.draft?.some(d => d.id === editing.id)) { $("error").textContent = "請先移除訂單中的商品"; return; }
  if (confirm("確定刪除「" + editing.name + "」？")) commit({ ...data, [view]: data[view].filter(a => a !== editing) });
};
$("form").onsubmit = e => {
  e.preventDefault();
  try {
    const row = { id: editing?.id ?? crypto.randomUUID(), name: $("name").value.trim(), price: $("price").valueAsNumber };
    row.tags = [...new Set($("tags").value.split(/[,，、]/).map(t => t.trim()).filter(Boolean))];
    check(row.name, "請輸入名稱");
    if (view === "items") {
      row.initial = $("initial").valueAsNumber;
      row.totalCost = $("totalCost").valueAsNumber;
      if (editing) {
        const { spent, totalCents } = stats.stock.get(row.id);
        const next = cents(row.totalCost);
        check(next === totalCents || next >= spent, "總成本不可低於已分攤成本 " + money(spent / 100));
      }
    } else {
      row.parts = data.items.map((a,i) => ({ id: a.id, qty: $("qty"+i).valueAsNumber })).filter(p => p.qty);
      check(row.parts.length, "請至少加入一款單品");
    }
    const rows = data[view];
    commit({ ...data, [view]: editing ? rows.map(a => a === editing ? row : a) : [...rows, row] });
  } catch (err) { $("error").textContent = err.message; }
};

$("currency").onchange = e => {
  const currency = e.target.value;
  e.target.value = stats.currency;
  if ((data.items.length || stats.fee) &&
      !confirm(`將全部金額（含歷史交易與攤位費）改標為 ${currency}，數字不變，不換算匯率。未結帳的折扣及付款欄位會重設。確定切換？`)) return;
  commit({ ...data, currency, pending:undefined });
};
$("feeBtn").onclick = () => {
  $("fee").value = stats.fee;
  $("feeError").textContent = "";
  $("feeDialog").showModal();
  $("fee").select();
};
$("feeCancel").onclick = () => $("feeDialog").close();
$("feeForm").onsubmit = e => {
  e.preventDefault();
  try { commit({ ...data, fee: $("fee").valueAsNumber }); }
  catch (err) { $("feeError").textContent = err.message; }
};

$("raw").onclick = () => download(saved, "damaged");
$("exportBtn").onclick = () => download(JSON.stringify(data, null, 2), "stock");
$("clearBtn").onclick = () => {
  $("clearInfo").textContent = `將刪除本工具的 ${data.items.length} 款單品、${data.bundles.length} 款套組、${data.log.length} 筆交易（含訂單與作廢紀錄）、未結帳訂單、攤位費及幣別設定。` +
    (blocked ? "也會刪除原存檔及尚未儲存的變更。" : "");
  $("clearDialog").showModal();
};
$("backup").onclick = $("exportBtn").onclick;
$("keep").onclick = () => $("clearDialog").close();
$("erase").onclick = () => {
  try {
    if (localStorage.getItem(key) !== saved) {
      alert("其他分頁已變更存檔，未清除資料。請重新整理後再試。");
      return;
    }
    localStorage.removeItem(key);
  } catch {
    alert("無法清除本機資料，請檢查瀏覽器的儲存權限。");
    return;
  }
  location.reload();
};

function download(content, prefix) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  link.download = prefix + "-" + Date.now() + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
};
$("importBtn").onclick = () => $("file").click();
$("file").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const next = readBackup(await file.text());
    calculate(next);
    if (confirm(`匯入 ${next.items.length} 款單品、${next.bundles.length} 款套組及 ${next.log.length} 筆紀錄，覆蓋目前全部資料？`)) commit(next, true);
  } catch { alert("匯入失敗，請檢查 JSON 格式、數量及商品關聯。"); }
};
load();
render();
