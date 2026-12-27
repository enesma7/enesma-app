import * as pdfjsLib from "./pdfjs/pdf.min.mjs";
globalThis.pdfjsLib = pdfjsLib;
const { EventBus, PDFViewer, PDFLinkService, PDFScriptingManager } = await import("./pdfjs/web/pdf_viewer.mjs");
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./pdfjs/pdf.worker.min.mjs", import.meta.url).href;
const FORMS = { cda: ["cda.pdf", "Commission_Disbursement_Authorization"], invoice: ["invoice.pdf?v=2", "General_Invoice"] };
const key = document.body.dataset.form || new URLSearchParams(location.search).get("f") || "cda";
const [file, outName] = FORMS[key] || FORMS.cda;
const container = document.getElementById("viewerContainer");
const eventBus = new EventBus();
const linkService = new PDFLinkService({ eventBus });
const scriptingManager = new PDFScriptingManager({ eventBus, sandboxBundleSrc: new URL("./pdfjs/pdf.sandbox.min.mjs", import.meta.url).href });
const viewer = new PDFViewer({ container, eventBus, linkService, scriptingManager,
  annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS, enableScripting: true });
linkService.setViewer(viewer); scriptingManager.setViewer(viewer);
eventBus.on("pagesinit", () => { viewer.currentScaleValue = "page-width"; if (key === "invoice") prefillInvoice(); });
let t; window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => viewer.currentScaleValue = "page-width", 150); });
const pdf = await pdfjsLib.getDocument({ url: new URL(file, location.href).href, standardFontDataUrl: new URL("./pdfjs/standard_fonts/", import.meta.url).href, enableXfa: false }).promise;
viewer.setDocument(pdf); linkService.setDocument(pdf, null);
window.__pdf = pdf; window.__viewer = viewer;
document.getElementById("rawLink").href = file;
function cleanInvoiceValue(v) {
  const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  if (!s || s === "undefined" || s === "null" || s === "NaN") return "";
  return s;
}
function todayInvoiceDate() {
  const d = new Date();
  return String(d.getMonth() + 1).padStart(2, "0") + "/" + String(d.getDate()).padStart(2, "0") + "/" + d.getFullYear();
}
function invoiceBackHref() {
  const raw = new URLSearchParams(location.search).get("back") || "";
  if (!raw) return "";
  try {
    const u = new URL(raw, location.origin);
    if (u.origin !== location.origin) return "";
    if (!(u.pathname === "/transactions" || u.pathname.startsWith("/transactions/"))) return "";
    if (!/^#\/t\/[A-Za-z0-9_-]+$/.test(u.hash)) return "";
    return u.pathname + u.search + u.hash;
  } catch (e) {
    return "";
  }
}
function applyInvoiceBack() {
  if (key !== "invoice") return;
  const href = invoiceBackHref();
  const back = document.getElementById("back");
  if (!back || !href) return;
  back.setAttribute("href", href);
  back.setAttribute("aria-label", "Back to Transaction");
  back.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    location.href = href;
  }, true);
}
applyInvoiceBack();
function prefillInvoice() {
  const q = new URLSearchParams(location.search);
  const escrow = cleanInvoiceValue(q.get("escrow"));
  const map = {
    property_address_1: cleanInvoiceValue(q.get("address1")),
    property_address_2: cleanInvoiceValue(q.get("address2")),
    buyer_seller_1: cleanInvoiceValue(q.get("client")),
    bill_to_name: cleanInvoiceValue(q.get("agent")),
    payment_terms: escrow ? (/^escrow\s*#/i.test(escrow) ? escrow : "Escrow #" + escrow) : "",
    invoice_date: cleanInvoiceValue(q.get("date")) || todayInvoiceDate()
  };
  const apply = () => {
    Object.keys(map).forEach((name) => {
      if (!map[name]) return;
      const el = document.querySelector('#viewer [name="' + name + '"], #viewer [data-element-id][name="' + name + '"]') || document.querySelector('[name="' + name + '"]');
      if (!el || el.value) return;
      el.value = map[name];
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  apply();
  setTimeout(apply, 400);
  setTimeout(apply, 1200);
}
async function blob() { document.activeElement?.blur?.(); await new Promise(r => setTimeout(r, 300));
  return new Blob([await pdf.saveDocument()], { type: "application/pdf" }); }
document.getElementById("dl").onclick = async () => {
  const u = URL.createObjectURL(await blob()); const a = document.createElement("a");
  a.href = u; a.download = `${outName}_filled.pdf`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000); };
document.getElementById("pr").onclick = async () => {
  const u = URL.createObjectURL(await blob()); const w = window.open(u, "_blank");
  if (!w) location.href = u; };

/* Invoice only: hand the filled PDF to the existing E-Sign new-envelope screen. */
const INTAKE_KEY = "es_new_pdf";
function bytesToB64(bytes) {
  let s = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
function viewerToast(message) {
  let el = document.getElementById("docToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "docToast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(viewerToast._t);
  viewerToast._t = setTimeout(() => el.classList.remove("show"), 2200);
}
function loadPdfLib() {
  if (globalThis.PDFLib) return Promise.resolve(globalThis.PDFLib);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = new URL("../esign/vendor/pdf-lib.min.js", import.meta.url).href;
    s.onload = () => (globalThis.PDFLib ? resolve(globalThis.PDFLib) : reject(new Error("pdf")));
    s.onerror = () => reject(new Error("pdf"));
    document.head.appendChild(s);
  });
}
async function esignBytes() {
  const raw = new Uint8Array(await (await blob()).arrayBuffer());
  try {
    const PDFLib = await loadPdfLib();
    const doc = await PDFLib.PDFDocument.load(raw);
    doc.getForm().updateFieldAppearances();
    return new Uint8Array(await doc.save());
  } catch (e) {
    return raw;
  }
}
function goEsign(url) {
  try {
    if (window.top && window.top !== window) window.top.location.href = url;
  } catch (e) { /* framed by another origin */ }
  location.href = url;
}
const esignBtn = document.getElementById("esign");
if (esignBtn) {
  esignBtn.addEventListener("click", () => {
    if (esignBtn.disabled) return;
    esignBtn.disabled = true;
    esignBytes().then((bytes) => {
      const heading = document.querySelector("header h1");
      const name = (heading && heading.textContent ? heading.textContent : "General Invoice").trim() || "General Invoice";
      localStorage.setItem(INTAKE_KEY, JSON.stringify({ name, pdf: bytesToB64(bytes), at: Date.now() }));
      goEsign(new URL("/esign/#/new", location.origin).href);
      setTimeout(() => { esignBtn.disabled = false; }, 4000);
    }).catch(() => {
      esignBtn.disabled = false;
      viewerToast("Could not open E-Sign.");
    });
  });
}
