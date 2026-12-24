import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  db,
  createId,
  createTimestamps,
  type Customer,
  type Order,
} from "../db/database";
import {
  Users,
  Plus,
  RefreshCw,
  X,
  ShoppingBag,
} from "lucide-react";

export default function CustomersOrders() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"customers" | "orders">("customers");
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showOrderModal, setShowOrderModal] = useState(false);

  // Customer form
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [instagram, setInstagram] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");

  // Order form
  const [orderCustomerId, setOrderCustomerId] = useState("");
  const [orderTotal, setOrderTotal] = useState("45");
  const [orderNotes, setOrderNotes] = useState("");

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);
    try {
      const [custs, ords] = await Promise.all([
        db.customers.toArray(),
        db.orders.toArray(),
      ]);
      setCustomers(custs);
      setOrders(ords);
      if (custs.length > 0 && !orderCustomerId) {
        setOrderCustomerId(custs[0].id);
      }
    } catch (err) {
      console.error(err);
      setError("Could not load customers and orders.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh(false);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSaveCustomer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("Customer name is required.");
      return;
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const newCust: Customer = {
        id: createId(),
        name: name.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        instagram: instagram.trim() || undefined,
        address: address.trim() || undefined,
        notes: notes.trim() || undefined,
        ...now,
      };
      await db.customers.add(newCust);
      setName("");
      setPhone("");
      setEmail("");
      setInstagram("");
      setAddress("");
      setNotes("");
      setShowCustomerModal(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not save customer.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveOrder(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const total = Math.round(Number(orderTotal) * 1000);
    if (!Number.isFinite(total) || total < 0) {
      setError("Enter a valid order total.");
      return;
    }

    setSaving(true);
    try {
      const now = createTimestamps();
      const orderNumber = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
      const newOrder: Order = {
        id: createId(),
        orderNumber,
        customerId: orderCustomerId || undefined,
        status: "confirmed",
        orderDate: new Date().toISOString().slice(0, 10),
        totalMillimes: total,
        notes: orderNotes.trim() || undefined,
        ...now,
      };

      await db.transaction("rw", [db.orders, db.transactions], async () => {
        await db.orders.add(newOrder);
        await db.transactions.add({
          id: createId(),
          type: "income",
          category: "Custom Orders",
          description: `Custom Order ${orderNumber}`,
          amountMillimes: total,
          date: new Date().toISOString().slice(0, 10),
          orderId: newOrder.id,
          notes: orderNotes.trim() || undefined,
          ...now,
        });
      });

      setOrderTotal("45");
      setOrderNotes("");
      setShowOrderModal(false);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not create order.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="yarn-inventory">
      <header className="yarn-heading">
        <div>
          <span className="yarn-eyebrow">LOOPI STUDIO / CRM</span>
          <h1>Orders & customers</h1>
          <p>Manage customer relationships, contact info, and custom orders.</p>
        </div>

        <div className="yarn-heading-actions">
          <button
            className="yarn-button yarn-button-secondary"
            onClick={() => void refresh()}
            type="button"
            title="Refresh"
          >
            <RefreshCw size={16} />
          </button>

          {tab === "customers" ? (
            <button
              className="yarn-button yarn-button-primary"
              onClick={() => setShowCustomerModal(true)}
              type="button"
            >
              <Plus size={17} /> Add customer
            </button>
          ) : (
            <button
              className="yarn-button yarn-button-primary"
              onClick={() => setShowOrderModal(true)}
              disabled={customers.length === 0}
              type="button"
            >
              <Plus size={17} /> New custom order
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="yarn-error" role="alert">
          {error}
          <button onClick={() => setError("")} type="button" aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="yarn-tabs">
        <button
          className={tab === "customers" ? "active" : ""}
          onClick={() => setTab("customers")}
          type="button"
        >
          <Users size={16} /> Customers ({customers.length})
        </button>
        <button
          className={tab === "orders" ? "active" : ""}
          onClick={() => setTab("orders")}
          type="button"
        >
          <ShoppingBag size={16} /> Custom Orders ({orders.length})
        </button>
      </div>

      {loading ? (
        <div className="yarn-empty">Loading records...</div>
      ) : tab === "customers" ? (
        customers.length === 0 ? (
          <div className="yarn-empty">
            <Users size={32} />
            <h3>No customers yet</h3>
            <p>Add your first customer to track their orders and preferences.</p>
            <button
              className="yarn-button yarn-button-primary"
              onClick={() => setShowCustomerModal(true)}
              type="button"
            >
              <Plus size={16} /> Add customer
            </button>
          </div>
        ) : (
          <div className="yarn-list">
            {customers.map((c) => (
              <article className="yarn-row" key={c.id}>
                <div className="yarn-swatch" aria-hidden="true">
                  <Users size={18} style={{ margin: "10px" }} />
                </div>
                <div className="yarn-row-main">
                  <strong>{c.name}</strong>
                  <p>
                    {c.phone ? `Phone: ${c.phone}` : ""}
                    {c.email ? ` · Email: ${c.email}` : ""}
                    {c.instagram ? ` · IG: ${c.instagram}` : ""}
                  </p>
                  <small>{c.address ? `Address: ${c.address}` : "No address recorded"}</small>
                </div>
              </article>
            ))}
          </div>
        )
      ) : (
        orders.length === 0 ? (
          <div className="yarn-empty">
            <ShoppingBag size={32} />
            <h3>No custom orders recorded</h3>
            <p>Create a custom order for direct client commissions.</p>
          </div>
        ) : (
          <div className="yarn-list">
            {orders.map((o) => {
              const cust = customers.find((c) => c.id === o.customerId);
              return (
                <article className="yarn-row" key={o.id}>
                  <div className="yarn-swatch" aria-hidden="true">
                    <ShoppingBag size={18} style={{ margin: "10px" }} />
                  </div>
                  <div className="yarn-row-main">
                    <strong>{o.orderNumber} — {cust ? cust.name : "Customer"}</strong>
                    <p>Status: <span style={{ textTransform: "uppercase", fontWeight: 700 }}>{o.status}</span></p>
                    <small>Date: {o.orderDate} {o.notes ? `· Notes: ${o.notes}` : ""}</small>
                  </div>
                  <div className="yarn-row-stock">
                    <strong>{o.totalMillimes / 1000} TND</strong>
                    <small>Order total</small>
                  </div>
                </article>
              );
            })}
          </div>
        )
      )}

      {showCustomerModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowCustomerModal(false)}>
          <form className="yarn-modal" onSubmit={handleSaveCustomer} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">CUSTOMERS</span>
                <h2>Add new customer</h2>
              </div>
              <button type="button" onClick={() => setShowCustomerModal(false)}>
                <X size={19} />
              </button>
            </div>

            <label>
              Full Name *
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sarra Ben Ali" required />
            </label>
            <div className="yarn-form-grid">
              <label>
                Phone
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+216 ..." />
              </label>
              <label>
                Instagram Handle
                <input value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@..." />
              </label>
            </div>
            <label>
              Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="sarra@example.com" />
            </label>
            <label>
              Delivery Address
              <textarea value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Delivery address..." rows={2} />
            </label>
            <label>
              Notes
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Client preferences..." rows={2} />
            </label>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowCustomerModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">{saving ? "Saving..." : "Save customer"}</button>
            </div>
          </form>
        </div>
      )}

      {showOrderModal && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowOrderModal(false)}>
          <form className="yarn-modal" onSubmit={handleSaveOrder} onMouseDown={(e) => e.stopPropagation()}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">ORDERS</span>
                <h2>Create custom order</h2>
              </div>
              <button type="button" onClick={() => setShowOrderModal(false)}>
                <X size={19} />
              </button>
            </div>

            <label>
              Customer *
              <select value={orderCustomerId} onChange={(e) => setOrderCustomerId(e.target.value)} required>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label>
              Order Total (TND) *
              <input type="number" min="0" step="1" value={orderTotal} onChange={(e) => setOrderTotal(e.target.value)} required />
            </label>
            <label>
              Order Notes / Commission Details
              <textarea value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} placeholder="Custom commission specifications..." rows={3} />
            </label>

            <div className="yarn-modal-actions">
              <button className="yarn-button yarn-button-secondary" type="button" onClick={() => setShowOrderModal(false)}>Cancel</button>
              <button className="yarn-button yarn-button-primary" disabled={saving} type="submit">{saving ? "Saving..." : "Create order"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
