import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type CustomOrder,
  type CustomOrderReviewStatus,
  type Customer,
  type DeliveryStatus,
  type MediaAsset,
  type PackagingStatus,
} from "../db/database";
import {
  Plus,
  RefreshCw,
  X,
  Check,
  Search,
  Upload,
  CheckCircle2,
  XCircle,
  Edit3,
  Trash2,
  Sparkles,
  CreditCard,
} from "lucide-react";
import { formatTnd, logActivity, parseTndToMillimes, todayIso } from "../utils/format";
import { validateImageFile } from "../utils/lolaAssets";
import ConfirmModal from "./ConfirmModal";

export default function CustomOrdersManager() {
  const [requests, setRequests] = useState<CustomOrder[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [thumbMap, setThumbMap] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [reviewFilter, setReviewFilter] = useState<"all" | CustomOrderReviewStatus>("all");

  // Create / Edit Request modal
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<CustomOrder | null>(null);
  const [customerId, setCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [source, setSource] = useState<CustomOrder["source"]>("instagram-dm");
  const [requestedProduct, setRequestedProduct] = useState("");
  const [description, setDescription] = useState("");
  const [budget, setBudget] = useState("");
  const [preferredColors, setPreferredColors] = useState("");
  const [preferredStyle, setPreferredStyle] = useState("");
  const [requestedDeliveryDate, setRequestedDeliveryDate] = useState("");
  const [notes, setNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [newImages, setNewImages] = useState<File[]>([]);

  // Review / Approve / Reject / Fulfill modal
  const [detailOrder, setDetailOrder] = useState<CustomOrder | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [quoteInput, setQuoteInput] = useState("");
  const [agreedTotalInput, setAgreedTotalInput] = useState("");
  const [estDateInput, setEstDateInput] = useState("");
  const [estTimeInput, setEstTimeInput] = useState("");
  const [prodNotesInput, setProdNotesInput] = useState("");
  const [progressInput, setProgressInput] = useState<NonNullable<CustomOrder["progressStatus"]>>("queued");
  const [packagingInput, setPackagingInput] = useState<PackagingStatus>("not-started");
  const [deliveryInput, setDeliveryInput] = useState<DeliveryStatus>("not-scheduled");

  // Payment modal
  const [paymentTarget, setPaymentTarget] = useState<CustomOrder | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<CustomOrder | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3200);
  }

  async function refresh() {
    setLoading(true);
    try {
      const [reqs, custs] = await Promise.all([
        db.customOrders.toArray(),
        db.customers.toArray(),
      ]);
      reqs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setRequests(reqs);
      setCustomers(custs);

      const nextThumbs: Record<string, string[]> = {};
      for (const r of reqs) {
        if (r.attachmentAssetIds?.length) {
          const urls: string[] = [];
          for (const aid of r.attachmentAssetIds) {
            const asset = await db.mediaAssets.get(aid);
            if (asset) urls.push(URL.createObjectURL(asset.blob));
          }
          nextThumbs[r.id] = urls;
        }
      }
      setThumbMap((prev) => {
        Object.values(prev).flat().forEach((u) => URL.revokeObjectURL(u));
        return nextThumbs;
      });
    } catch (err) {
      console.error(err);
      setError("Could not load custom orders.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(t);
  }, []);

  function openNew() {
    setEditing(null);
    setCustomerId("");
    setCustomerName("");
    setContactInfo("");
    setSource("instagram-dm");
    setRequestedProduct("");
    setDescription("");
    setBudget("");
    setPreferredColors("");
    setPreferredStyle("");
    setRequestedDeliveryDate("");
    setNotes("");
    setInternalNotes("");
    setNewImages([]);
    setError("");
    setShowModal(true);
  }

  function openEdit(r: CustomOrder) {
    setEditing(r);
    setCustomerId(r.customerId ?? "");
    setCustomerName(r.customerName);
    setContactInfo(r.contactInfo ?? "");
    setSource(r.source);
    setRequestedProduct(r.requestedProduct);
    setDescription(r.description);
    setBudget(r.budgetMillimes !== undefined ? String(r.budgetMillimes / 1000) : "");
    setPreferredColors(r.preferredColors ?? "");
    setPreferredStyle(r.preferredStyle ?? "");
    setRequestedDeliveryDate(r.requestedDeliveryDate ?? "");
    setNotes(r.notes ?? "");
    setInternalNotes(r.internalNotes ?? "");
    setNewImages([]);
    setError("");
    setShowModal(true);
  }

  function openDetail(r: CustomOrder) {
    setDetailOrder(r);
    setRejectReason(r.rejectionReason ?? "");
    setQuoteInput(r.quotationMillimes !== undefined ? String(r.quotationMillimes / 1000) : "");
    setAgreedTotalInput(r.agreedTotalMillimes !== undefined ? String(r.agreedTotalMillimes / 1000) : r.budgetMillimes !== undefined ? String(r.budgetMillimes / 1000) : "");
    setEstDateInput(r.estimatedDeliveryDate ?? r.requestedDeliveryDate ?? "");
    setEstTimeInput(r.estimatedDeliveryTime ?? "");
    setProdNotesInput(r.productionNotes ?? "");
    setProgressInput(r.progressStatus ?? "queued");
    setPackagingInput(r.packagingStatus ?? "not-started");
    setDeliveryInput(r.deliveryStatus ?? "not-scheduled");
  }

  async function handleSaveRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!customerName.trim() || !requestedProduct.trim()) {
      setError("Customer name and requested product are required.");
      return;
    }

    for (const file of newImages) {
      const msg = validateImageFile(file);
      if (msg) {
        setError(msg);
        return;
      }
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const id = editing?.id ?? createId();
      const existingIds = editing?.attachmentAssetIds ?? [];
      const uploadedIds: string[] = [];

      for (const file of newImages) {
        const assetId = createId();
        const asset: MediaAsset = {
          id: assetId,
          ownerType: "custom-order",
          ownerId: id,
          filename: file.name,
          mimeType: file.type || "image/jpeg",
          sizeBytes: file.size,
          blob: file,
          ...now,
        };
        await db.mediaAssets.add(asset);
        uploadedIds.push(assetId);
      }

      const record: CustomOrder = {
        id,
        requestNumber: editing?.requestNumber ?? `CUST-${Math.floor(1000 + Math.random() * 9000)}`,
        customerId: customerId || undefined,
        customerName: customerName.trim(),
        contactInfo: contactInfo.trim() || undefined,
        source,
        requestedProduct: requestedProduct.trim(),
        description: description.trim(),
        budgetMillimes: budget.trim() !== "" ? parseTndToMillimes(budget) : undefined,
        preferredColors: preferredColors.trim() || undefined,
        preferredStyle: preferredStyle.trim() || undefined,
        requestedDeliveryDate: requestedDeliveryDate || undefined,
        notes: notes.trim() || undefined,
        internalNotes: internalNotes.trim() || undefined,
        attachmentAssetIds: [...existingIds, ...uploadedIds],
        reviewStatus: editing?.reviewStatus ?? "pending-review",
        rejectionReason: editing?.rejectionReason,
        quotationMillimes: editing?.quotationMillimes,
        agreedTotalMillimes: editing?.agreedTotalMillimes,
        estimatedDeliveryDate: editing?.estimatedDeliveryDate,
        estimatedDeliveryTime: editing?.estimatedDeliveryTime,
        productionNotes: editing?.productionNotes,
        paymentStatus: editing ? editing.paymentStatus : "unpaid",
        paidAmountMillimes: editing?.paidAmountMillimes ?? 0,
        progressStatus: editing?.progressStatus ?? "queued",
        packagingStatus: editing?.packagingStatus ?? "not-started",
        deliveryStatus: editing?.deliveryStatus ?? "not-scheduled",
        createdAt: editing?.createdAt ?? now.createdAt,
        updatedAt: now.updatedAt,
      };

      await db.customOrders.put(record);
      await logActivity(editing ? "update" : "create", "customOrder", `${editing ? "Updated" : "Logged"} custom request ${record.requestNumber}`, id);
      setShowModal(false);
      await refresh();
      showNotice(editing ? "Custom request updated." : "Custom order request saved.");
    } catch (err) {
      console.error(err);
      setError("Could not save custom order request.");
    } finally {
      setSaving(false);
    }
  }

  async function approveDetail() {
    if (!detailOrder) return;
    const agreed = agreedTotalInput.trim() !== "" ? parseTndToMillimes(agreedTotalInput) : undefined;
    const quote = quoteInput.trim() !== "" ? parseTndToMillimes(quoteInput) : agreed;
    await db.customOrders.update(detailOrder.id, {
      reviewStatus: "approved",
      rejectionReason: undefined,
      quotationMillimes: quote,
      agreedTotalMillimes: agreed,
      estimatedDeliveryDate: estDateInput || undefined,
      estimatedDeliveryTime: estTimeInput || undefined,
      productionNotes: prodNotesInput.trim() || undefined,
      progressStatus: progressInput,
      packagingStatus: packagingInput,
      deliveryStatus: deliveryInput,
      updatedAt: new Date().toISOString(),
    });
    await refresh();
    const updated = await db.customOrders.get(detailOrder.id);
    if (updated) setDetailOrder(updated);
    showNotice("Custom request approved & details saved.");
  }

  async function rejectDetail() {
    if (!detailOrder) return;
    if (!rejectReason.trim()) {
      setError("Enter a rejection reason to keep in request history.");
      return;
    }
    await db.customOrders.update(detailOrder.id, {
      reviewStatus: "rejected",
      rejectionReason: rejectReason.trim(),
      updatedAt: new Date().toISOString(),
    });
    await refresh();
    setDetailOrder(null);
    showNotice("Custom request rejected with reason saved.");
  }

  async function handleRecordPayment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!paymentTarget) return;
    const total = paymentTarget.agreedTotalMillimes ?? paymentTarget.quotationMillimes ?? 0;
    const amt = parseTndToMillimes(paymentAmount);
    const already = paymentTarget.paidAmountMillimes ?? 0;
    if (amt <= 0 || (total > 0 && already + amt > total)) {
      setError(`Enter a valid amount${total > 0 ? ` up to ${formatTnd(Math.max(0, total - already))}` : ""}.`);
      return;
    }
    const now = createTimestamps();
    const nextPaid = already + amt;
    await db.transaction("rw", [db.customOrders, db.transactions], async () => {
      await db.customOrders.update(paymentTarget.id, {
        paidAmountMillimes: nextPaid,
        paymentStatus: total > 0 && nextPaid >= total ? "paid" : "partial",
        updatedAt: now.updatedAt,
      });
      await db.transactions.add({
        id: createId(),
        type: "income",
        category: "Custom Orders",
        orderType: "custom",
        customOrderId: paymentTarget.id,
        description: `Custom order ${paymentTarget.requestNumber} (${paymentTarget.customerName})`,
        amountMillimes: amt,
        date: todayIso(),
        ...now,
      });
    });
    setPaymentTarget(null);
    setPaymentAmount("");
    await refresh();
    showNotice("Payment recorded and added to Finances.");
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    if (deleteTarget.attachmentAssetIds?.length) {
      await db.mediaAssets.bulkDelete(deleteTarget.attachmentAssetIds);
    }
    await db.customOrders.delete(deleteTarget.id);
    setDeleteTarget(null);
    await refresh();
    showNotice("Custom order request deleted.");
  }

  const countBy = (s: CustomOrderReviewStatus) => requests.filter((r) => r.reviewStatus === s).length;
  const filtered = requests.filter((r) => {
    if (reviewFilter !== "all" && r.reviewStatus !== reviewFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.requestNumber.toLowerCase().includes(q) ||
      r.customerName.toLowerCase().includes(q) ||
      r.requestedProduct.toLowerCase().includes(q) ||
      (r.contactInfo ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / BESPOKE REQUESTS</span>
          <h1>Custom <span className="brand-accent-script">Orders</span></h1>
          <p>Manually log Instagram DM custom requests (ready for future website intake). Review, quote, approve or reject, and track fulfillment separately from scoops.</p>
        </div>
        <div className="yarn-heading-actions">
          <button className="yarn-button yarn-button-secondary" type="button" onClick={() => void refresh()} aria-label="Refresh">
            <RefreshCw size={16} />
          </button>
          <button className="yarn-button yarn-button-primary" type="button" onClick={openNew}>
            <Plus size={16} /> Log custom request
          </button>
        </div>
      </header>

      {error && (
        <div className="yarn-error" role="alert">
          {error}
          <button type="button" onClick={() => setError("")} aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}
      {notice && <div className="inline-success" role="status"><Check size={16} /> {notice}</div>}

      <div className="loopi-kpi-grid">
        <div className="loopi-kpi-card highlight"><span>Total Requests</span><strong>{requests.length}</strong></div>
        <div className="loopi-kpi-card"><span>Pending Review</span><strong>{countBy("pending-review")}</strong></div>
        <div className="loopi-kpi-card"><span>Approved</span><strong>{countBy("approved")}</strong></div>
        <div className="loopi-kpi-card"><span>Rejected</span><strong>{countBy("rejected")}</strong></div>
      </div>

      <div className="yarn-collection-toolbar" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="yarn-search">
          <Search size={17} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer, request #, product..." />
        </div>
        <div className="filter-chips">
          {(["all", "pending-review", "approved", "rejected"] as const).map((st) => (
            <button key={st} type="button" className={`filter-chip ${reviewFilter === st ? "active" : ""}`} onClick={() => setReviewFilter(st)}>
              {st === "all" ? "All" : st === "pending-review" ? "Pending Review" : st.charAt(0).toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="yarn-empty">Loading custom requests...</div>
      ) : filtered.length === 0 ? (
        <div className="yarn-empty">
          <Sparkles size={32} />
          <h3>No custom requests yet</h3>
          <p>Log your first custom inquiry from Instagram DMs with reference images, colors, and budget.</p>
          <button className="yarn-button yarn-button-primary" type="button" onClick={openNew}>
            <Plus size={15} /> Log custom request
          </button>
        </div>
      ) : (
        <div className="yarn-list">
          {filtered.map((r) => {
            const total = r.agreedTotalMillimes ?? r.quotationMillimes ?? r.budgetMillimes;
            const thumbs = thumbMap[r.id] ?? [];
            return (
              <article className="yarn-row" key={r.id}>
                {thumbs[0] ? (
                  <img src={thumbs[0]} alt="" style={{ width: 46, height: 46, borderRadius: 12, objectFit: "cover", border: "1px solid var(--line)", flexShrink: 0 }} />
                ) : (
                  <div className="yarn-swatch" aria-hidden="true"><Sparkles size={18} style={{ margin: "10px" }} /></div>
                )}
                <div className="yarn-row-main">
                  <strong>{r.requestNumber} — {r.requestedProduct}</strong>
                  <p style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <span className={`status-badge ${r.reviewStatus === "approved" ? "good" : r.reviewStatus === "rejected" ? "danger" : "warn"}`}>
                      {r.reviewStatus === "pending-review" ? "Pending Review" : r.reviewStatus}
                    </span>
                    <span className="status-badge">{r.customerName}</span>
                    {r.reviewStatus === "approved" && (
                      <>
                        <span className="status-badge">Pack: {r.packagingStatus ?? "not-started"}</span>
                        <span className="status-badge">Delivery: {r.deliveryStatus ?? "not-scheduled"}</span>
                      </>
                    )}
                  </p>
                  <small>
                    {r.source.toUpperCase()}
                    {r.contactInfo ? ` · ${r.contactInfo}` : ""}
                    {r.preferredColors ? ` · Colors: ${r.preferredColors}` : ""}
                    {r.rejectionReason ? ` · Rejected: ${r.rejectionReason}` : ""}
                    {thumbs.length > 0 ? ` · ${thumbs.length} ref photo(s)` : ""}
                  </small>
                </div>
                <div className="yarn-row-stock">
                  <strong>{total !== undefined ? formatTnd(total) : "No quote"}</strong>
                  <small>{r.paymentStatus ? r.paymentStatus.toUpperCase() : "UNKNOWN"}</small>
                </div>
                <div className="yarn-row-actions">
                  <button type="button" onClick={() => openDetail(r)}>Review / Manage</button>
                  {r.reviewStatus === "approved" && r.paymentStatus !== "paid" && (
                    <button type="button" onClick={() => { setPaymentTarget(r); setPaymentAmount(""); }}>
                      <CreditCard size={13} /> Pay
                    </button>
                  )}
                  <button type="button" onClick={() => openEdit(r)}><Edit3 size={13} /></button>
                  <button type="button" onClick={() => setDeleteTarget(r)} aria-label="Delete request"><Trash2 size={13} /></button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowModal(false)}>
          <form className="yarn-modal" onSubmit={handleSaveRequest} onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 650 }}>
            <div className="yarn-modal-heading">
              <div><span className="yarn-eyebrow">CUSTOM ORDER REQUEST</span><h2>{editing ? "Edit request" : "New custom request"}</h2></div>
              <button type="button" onClick={() => setShowModal(false)}><X size={19} /></button>
            </div>
            <div className="yarn-form-grid">
              <label>
                Link existing customer (optional)
                <select
                  value={customerId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCustomerId(id);
                    const c = customers.find((x) => x.id === id);
                    if (c) {
                      setCustomerName(c.name);
                      setContactInfo(c.instagram || c.phone || c.email || "");
                    }
                  }}
                >
                  <option value="">Enter manually</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label>
                Source Channel
                <select value={source} onChange={(e) => setSource(e.target.value as CustomOrder["source"])}>
                  <option value="instagram-dm">Instagram DM</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="website">Website (future)</option>
                  <option value="in-person">In person</option>
                  <option value="other">Other</option>
                </select>
              </label>
            </div>
            <div className="yarn-form-grid">
              <label>Customer Name *<input value={customerName} onChange={(e) => setCustomerName(e.target.value)} required /></label>
              <label>Contact (IG handle / phone / email)<input value={contactInfo} onChange={(e) => setContactInfo(e.target.value)} placeholder="@username or +216..." /></label>
            </div>
            <label>Requested Product / Project *<input value={requestedProduct} onChange={(e) => setRequestedProduct(e.target.value)} placeholder="e.g. Custom pastel bunny plushie" required /></label>
            <label>Description<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Size, accessories, details from DM..." /></label>
            <div className="yarn-form-grid">
              <label>Customer Budget (TND)<input type="number" step="0.5" min="0" value={budget} onChange={(e) => setBudget(e.target.value)} /></label>
              <label>Requested Delivery Date<input type="date" value={requestedDeliveryDate} onChange={(e) => setRequestedDeliveryDate(e.target.value)} /></label>
            </div>
            <div className="yarn-form-grid">
              <label>Preferred Colors<input value={preferredColors} onChange={(e) => setPreferredColors(e.target.value)} placeholder="Lavender, cream..." /></label>
              <label>Preferred Style<input value={preferredStyle} onChange={(e) => setPreferredStyle(e.target.value)} placeholder="Cute, vintage, minimal..." /></label>
            </div>
            <div>
              <span style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Reference Images (JPG, PNG, WEBP)</span>
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => imageInputRef.current?.click()}>
                <Upload size={14} /> {newImages.length > 0 ? `${newImages.length} image(s) selected` : "Attach reference photos"}
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                multiple
                hidden
                onChange={(e) => setNewImages(Array.from(e.target.files ?? []))}
              />
            </div>
            <label>Customer Notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></label>
            <label>Internal Admin Notes<textarea value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} rows={2} /></label>
            <div className="yarn-modal-actions">
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" className="yarn-button yarn-button-primary" disabled={saving}>{saving ? "Saving..." : "Save request"}</button>
            </div>
          </form>
        </div>
      )}

      {/* Review / Approve / Reject Modal */}
      {detailOrder && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setDetailOrder(null)}>
          <div className="yarn-modal" onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 680 }}>
            <div className="yarn-modal-heading">
              <div><span className="yarn-eyebrow">REVIEW &amp; FULFILLMENT</span><h2>{detailOrder.requestNumber} · {detailOrder.requestedProduct}</h2></div>
              <button type="button" onClick={() => setDetailOrder(null)}><X size={19} /></button>
            </div>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>
              <strong>{detailOrder.customerName}</strong> ({detailOrder.contactInfo ?? detailOrder.source}) — {detailOrder.description || "No description"}
            </p>
            {(thumbMap[detailOrder.id]?.length ?? 0) > 0 && (
              <div className="media-thumb-grid">
                {thumbMap[detailOrder.id].map((url, idx) => (
                  <div className="media-thumb-card" key={idx}><img src={url} alt={`Reference ${idx + 1}`} /></div>
                ))}
              </div>
            )}
            <div className="yarn-form-grid">
              <label>Final Quotation (TND)<input type="number" step="0.5" min="0" value={quoteInput} onChange={(e) => setQuoteInput(e.target.value)} /></label>
              <label>Agreed Total Price (TND)<input type="number" step="0.5" min="0" value={agreedTotalInput} onChange={(e) => setAgreedTotalInput(e.target.value)} /></label>
            </div>
            <div className="yarn-form-grid">
              <label>Est. Delivery Date<input type="date" value={estDateInput} onChange={(e) => setEstDateInput(e.target.value)} /></label>
              <label>Est. Delivery Time<input type="time" value={estTimeInput} onChange={(e) => setEstTimeInput(e.target.value)} /></label>
            </div>
            <div className="yarn-form-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
              <label>
                Production Progress
                <select value={progressInput} onChange={(e) => setProgressInput(e.target.value as NonNullable<CustomOrder["progressStatus"]>)}>
                  <option value="queued">Queued</option>
                  <option value="designing">Designing</option>
                  <option value="in-production">In production</option>
                  <option value="finishing">Finishing</option>
                  <option value="ready">Ready</option>
                </select>
              </label>
              <label>
                Packaging Status
                <select value={packagingInput} onChange={(e) => setPackagingInput(e.target.value as PackagingStatus)}>
                  <option value="not-started">Not started</option>
                  <option value="in-progress">In progress</option>
                  <option value="packaged">Packaged</option>
                </select>
              </label>
              <label>
                Delivery Status
                <select value={deliveryInput} onChange={(e) => setDeliveryInput(e.target.value as DeliveryStatus)}>
                  <option value="not-scheduled">Not scheduled</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="ready-for-delivery">Ready for delivery</option>
                  <option value="out-for-delivery">Out for delivery</option>
                  <option value="delivered">Delivered</option>
                </select>
              </label>
            </div>
            <label>Production Notes<textarea value={prodNotesInput} onChange={(e) => setProdNotesInput(e.target.value)} rows={2} /></label>
            <label>Rejection Reason (if rejecting)<input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="e.g. Timeline unavailable, budget mismatch" /></label>
            <div className="yarn-modal-actions" style={{ flexWrap: "wrap" }}>
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => void rejectDetail()}><XCircle size={15} /> Reject</button>
              <button type="button" className="yarn-button yarn-button-primary" onClick={() => void approveDetail()}><CheckCircle2 size={15} /> Approve &amp; Save Details</button>
            </div>
          </div>
        </div>
      )}

      {paymentTarget && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setPaymentTarget(null)}>
          <form className="yarn-modal" onSubmit={handleRecordPayment} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div><span className="yarn-eyebrow">RECORD PAYMENT</span><h2>{paymentTarget.requestNumber}</h2></div>
              <button type="button" onClick={() => setPaymentTarget(null)}><X size={19} /></button>
            </div>
            <label>Amount (TND)<input type="number" step="0.5" min="0.1" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} required /></label>
            <div className="yarn-modal-actions">
              <button type="button" className="yarn-button yarn-button-secondary" onClick={() => setPaymentTarget(null)}>Cancel</button>
              <button type="submit" className="yarn-button yarn-button-primary">Record payment</button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <ConfirmModal
          open
          title="Delete custom request?"
          message={`Delete "${deleteTarget.requestNumber}" and its attached reference images?`}
          confirmLabel="Delete request"
          danger
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}
