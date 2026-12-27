"use strict";
const $ = id => document.getElementById(id);
const escapeText = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const money = n => (stats.currency === "HKD" ? "HK$" : "NT$") + (Math.round(n * 100) / 100).toLocaleString("zh-TW", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const key = "simple-stock-keeper.v1";
let data = { version: 1, currency: "TWD", fee: 0, items: [], bundles: [], log: [] };
let stats = calculate(data), view = "items", editing, saved = null, blocked = false;

function load() {
  try {
    saved = localStorage.getItem(key);
    if (saved !== null) {
      const parsed = JSON.parse(saved);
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
  $("feeDialog").close();
  $("editor").close();
  render();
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
    ${metric("已售商品成本", soldCost)}${metric("贈送成本", giftCost)}${metric("銷售毛利", margin)}${metric("扣除贈送後毛利", margin - giftCost)}</div></details>`;
}

function describe(e) {
  return `${e.gift ? "贈送" : "售出"} ${e.name} × 1${e.bundle ? " 套" : " 件"}`;
}

function product(item, i) {
  const s = stats.stock.get(item.id);
  const info = item.parts ? item.parts.map(p =>
    escapeText(data.items.find(a => a.id === p.id).name) + " × " + p.qty).join("、")
    : `初始 ${item.initial}　已售 ${s.sold}　贈送 ${s.gifts}`;
  const disabled = s.left ? "" : "disabled";
  return `<article data-index="${i}">
    <div class="row"><h3>${escapeText(item.name)}</h3><button data-action="edit">編輯</button></div>
    <strong>${money(item.price)}</strong> <small>${item.parts ? "每套" : "單件"}成本 ${money(s.cost)}</small>
    <p>${info}</p><div class="row"><strong>${s.left ? (item.parts ? "可售 " + s.left + " 套" : "剩餘 " + s.left + " 件") : "已售罄"}</strong>
    <button data-action="gift" ${disabled}>贈送</button><button class="primary" data-action="sale" ${disabled}>售出</button></div></article>`;
}

function render() {
  $("currency").value = stats.currency;
  $("feeUnit").textContent = stats.currency;
  summary();
  const last = data.log.at(-1);
  $("status").textContent = last ? describe(last) : "尚無交易";
  $("undo").disabled = !last;
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === view));
  const rows = data[view], log = view === "log", bundle = view === "bundles";
  const type = bundle ? "套組" : "單品";
  $("count").textContent = log ? rows.length + " 筆紀錄" : rows.length + " 款" + type;
  $("add").hidden = log;
  $("add").textContent = "＋ 新增" + type;
  $("add").disabled = bundle && !data.items.length;
  $("list").className = log ? "history" : "";
  if (!rows.length) {
    const hint = log ? "售出或贈送後，交易會顯示在這裡。" : bundle ? "先建立單品，再選擇每套的組成與數量。" : "新增第一款單品，或匯入 JSON 備份。";
    $("list").innerHTML = `<div class="empty"><svg aria-hidden="true" width="72" height="72" viewBox="0 0 72 72" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M10 23l26-13 26 13v28L36 64 10 51zM10 23l26 13 26-13M36 36v28M23 16.5l26 13V40l-6 3V32.5L17 19.5" /></svg><h3>${log ? "尚無操作紀錄" : "尚未建立" + type}</h3>${hint}</div>`;
  } else {
    $("list").innerHTML = log ? [...rows].reverse().map(e => `<article><small>${new Date(e.time).toLocaleString("zh-TW")}</small>
      <div class="row"><strong>${escapeText(describe(e))}</strong>${money(e.price)}</div>成本 ${money(e.cost)}</article>`).join("") : rows.map(product).join("");
  }
}

document.querySelector("nav").onclick = e => {
  if (e.target.dataset.view) {
    view = e.target.dataset.view;
    render();
  }
};
$("undo").onclick = () => commit({ ...data, log: data.log.slice(0,-1) });
$("list").onclick = e => {
  const action = e.target.dataset.action;
  if (!action) return;
  const item = data[view][e.target.closest("article").dataset.index];
  if (action === "edit") return edit(item);
  try {
    const entry = transaction(item, action === "gift", stats.stock);
    commit({ ...data, log: [...data.log, entry] });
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
  if (view === "items" && [...data.bundles, ...data.log].some(row => row.parts.some(p => p.id === editing.id))) {
    $("error").textContent = "套組或交易紀錄仍使用此單品，無法刪除。";
    return;
  }
  if (confirm("確定刪除「" + editing.name + "」？")) commit({ ...data, [view]: data[view].filter(a => a !== editing) });
};
$("form").onsubmit = e => {
  e.preventDefault();
  try {
    const row = { id: editing?.id ?? crypto.randomUUID(), name: $("name").value.trim(), price: $("price").valueAsNumber };
    check(row.name, "請輸入名稱");
    if (view === "items") {
      row.initial = $("initial").valueAsNumber;
      row.totalCost = $("totalCost").valueAsNumber;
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
      !confirm(`將全部金額（含歷史交易與攤位費）改標為 ${currency}，數字不變，不換算匯率。確定切換？`)) return;
  commit({ ...data, currency });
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
  $("clearInfo").textContent = `將刪除本工具的 ${data.items.length} 款單品、${data.bundles.length} 款套組、${data.log.length} 筆交易、攤位費及幣別設定。` +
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
    const next = JSON.parse(await file.text());
    calculate(next);
    if (confirm(`匯入 ${next.items.length} 款單品、${next.bundles.length} 款套組及 ${next.log.length} 筆紀錄，覆蓋目前全部資料？`)) commit(next, true);
  } catch { alert("匯入失敗，請檢查 JSON 格式、數量及商品關聯。"); }
};
load();
render();
