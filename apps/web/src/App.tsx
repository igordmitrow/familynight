import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Camera,
  Check,
  Clock3,
  Coffee,
  Download,
  Heart,
  History,
  Image,
  LockKeyhole,
  MapPin,
  Menu as MenuIcon,
  Play,
  Sparkles,
  Utensils,
  Users,
  X,
} from "lucide-react";

type Tab =
  | "mission"
  | "gallery"
  | "menu"
  | "program"
  | "reservation"
  | "orders";
type GuestProfile = {
  id: string;
  displayName: string;
  assignment: {
    id: string;
    riddleText: string;
    targetKind: "PERSON" | "COUPLE";
  } | null;
};
type GalleryPhoto = {
  id: string;
  caption: string | null;
  submittedAt: string;
  assignment: { riddleText: string };
  guest: { displayName: string };
  fileUrl?: string;
};
type PhotoReviewStatus = "NONE" | "PENDING" | "APPROVED" | "REJECTED";
type ApiMenuItem = {
  id: string;
  name: string;
  description: string | null;
  category: string;
};
type DiningOption = { id: string; label: string; capacity: number };
type ScheduleData = {
  items: {
    id: string;
    title: string;
    description: string | null;
    startsAt: string;
    location: string | null;
  }[];
  cafeHours: { openAt: string; closeAt: string; label: string } | null;
  venueMap: {
    title: string;
    imageUrl: string | null;
    description: string | null;
  } | null;
};
type StaffOrder = {
  id: string;
  guestName: string;
  tableLabel: string | null;
  source: "QR" | "WAITER";
  status: string;
  note: string | null;
  createdAt: string;
  items: { itemName: string; quantity: number }[];
};
type GuestOrder = Pick<
  StaffOrder,
  "id" | "tableLabel" | "source" | "status" | "createdAt" | "items"
>;
type PendingPhoto = {
  id: string;
  objectKey: string;
  submittedAt: string;
  guest: { displayName: string };
  assignment: { riddleText: string };
  preview?: string;
};
const API = import.meta.env.VITE_API_URL ?? "http://localhost:3000/api";
const TRAILER_URL = import.meta.env.VITE_TRAILER_URL ?? "";

const menuItems = [
  {
    category: "З кухні з любов’ю",
    items: [
      ["Вареники з картоплею", "зі шкварками та сметаною"],
      ["Борщ український", "з пампушкою та часниковим маслом"],
      ["Котлета по-домашньому", "з картопляним пюре"],
    ],
  },
  {
    category: "До кави",
    items: [
      ["Медівник", "заварний крем, трішки дитинства"],
      ["Сирник родинний", "з вишневим соусом"],
    ],
  },
];

function StaffPortal({ mode }: { mode: "organizer" | "kitchen" | "waiter" }) {
  const [key, setKey] = useState("");
  const [savedKey, setSavedKey] = useState("");
  const [section, setSection] = useState<"orders" | "photos">("orders");
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [menu, setMenu] = useState<ApiMenuItem[]>([]);
  const [statusMessage, setStatusMessage] = useState("");
  const [guestName, setGuestName] = useState("");
  const [tableLabel, setTableLabel] = useState("Музейна зона");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const headers = {
    "x-organizer-key": savedKey,
    "Content-Type": "application/json",
  };
  const title =
    mode === "kitchen"
      ? "Кухня"
      : mode === "waiter"
        ? "Сторінка офіціанта"
        : "Службова панель";

  useEffect(() => {
    if (!savedKey || (mode === "organizer" && section !== "orders")) return;
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(API + "/organizer/orders", { headers });
        if (!response.ok)
          throw new Error("Ключ не прийнято або API недоступний.");
        const data = (await response.json()) as StaffOrder[];
        if (active) setOrders(data);
      } catch (err) {
        if (active)
          setStatusMessage(
            err instanceof Error
              ? err.message
              : "Не вдалося оновити замовлення.",
          );
      }
    };
    void load();
    const timer = window.setInterval(load, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [savedKey, section, mode]);

  useEffect(() => {
    if (!savedKey || mode !== "organizer" || section !== "photos") return;
    let active = true;
    let urls: string[] = [];
    (async () => {
      try {
        const response = await fetch(API + "/organizer/photos", { headers });
        if (!response.ok)
          throw new Error("Ключ не прийнято або API недоступний.");
        const data = (await response.json()) as PendingPhoto[];
        const previews = await Promise.all(
          data.map(async (photo) => {
            const image = await fetch(
              API + "/organizer/photos/" + photo.id + "/file",
              { headers: { "x-organizer-key": savedKey } },
            );
            if (!image.ok) return photo;
            const preview = URL.createObjectURL(await image.blob());
            urls.push(preview);
            return { ...photo, preview };
          }),
        );
        if (active) setPhotos(previews);
      } catch (err) {
        if (active)
          setStatusMessage(
            err instanceof Error ? err.message : "Не вдалося завантажити фото.",
          );
      }
    })();
    return () => {
      active = false;
      urls.forEach(URL.revokeObjectURL);
    };
  }, [savedKey, section, mode]);

  useEffect(() => {
    if (savedKey && mode !== "kitchen")
      fetch(API + "/menu")
        .then((response) => (response.ok ? response.json() : []))
        .then(setMenu)
        .catch(() => undefined);
  }, [savedKey, mode]);

  async function updateStatus(orderId: string, status: string) {
    const response = await fetch(
      API + "/organizer/orders/" + orderId + "/status",
      { method: "PATCH", headers, body: JSON.stringify({ status }) },
    );
    if (!response.ok) {
      setStatusMessage("Не вдалося змінити статус замовлення.");
      return;
    }
    setOrders((current) =>
      current.map((order) =>
        order.id === orderId ? { ...order, status } : order,
      ),
    );
  }
  async function review(photoId: string, status: "APPROVED" | "REJECTED") {
    const response = await fetch(
      API + "/organizer/photos/" + photoId + "/review",
      { method: "POST", headers, body: JSON.stringify({ status }) },
    );
    if (!response.ok) {
      setStatusMessage("Не вдалося оновити фото.");
      return;
    }
    setPhotos((current) => current.filter((photo) => photo.id !== photoId));
    setStatusMessage(
      status === "APPROVED"
        ? "Фото схвалено — воно з’явиться у галереї гостей."
        : "Фото відхилено.",
    );
  }
  async function createWaiterOrder() {
    setSubmitting(true);
    setStatusMessage("");
    try {
      const response = await fetch(API + "/organizer/orders/waiter", {
        method: "POST",
        headers,
        body: JSON.stringify({
          guestName,
          tableLabel,
          items: Object.entries(quantities)
            .filter(([, count]) => count > 0)
            .map(([menuItemId, quantity]) => ({ menuItemId, quantity })),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Не вдалося передати замовлення.");
      setOrders((current) => [data, ...current]);
      setGuestName("");
      setQuantities({});
      setStatusMessage("Замовлення передано на кухню.");
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : "Не вдалося передати замовлення.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const orderCards =
    orders.length === 0 ? (
      <div className="staff-empty">Активних замовлень поки немає.</div>
    ) : (
      orders.map((order) => (
        <article className="staff-order" key={order.id}>
          <div className="staff-order-head">
            <div>
              <span className="staff-source">
                {order.source === "QR" ? "QR · ЗАЛА" : "ОФІЦІАНТ"}
              </span>
              <h3>
                {order.tableLabel || "Стіл"} <i>·</i> {order.guestName}
              </h3>
            </div>
            <time>
              {new Date(order.createdAt).toLocaleTimeString("uk-UA", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          </div>
          <ul>
            {order.items.map((item, index) => (
              <li key={order.id + "-" + index}>
                <b>{item.quantity}×</b> {item.itemName}
              </li>
            ))}
          </ul>
          {order.note && (
            <p className="staff-order-note">Побажання: {order.note}</p>
          )}
          <div className="staff-order-controls">
            <span className={"order-status " + order.status.toLowerCase()}>
              {(
                {
                  NEW: "Нове",
                  ACCEPTED: "Прийняте",
                  PREPARING: "Готується",
                  READY: "Готове",
                  SERVED: "Видане",
                  CANCELLED: "Скасоване",
                } as Record<string, string>
              )[order.status] || order.status}
            </span>
            {mode === "waiter" ? (
              <span className="staff-order-updating">Статус оновлює кухня</span>
            ) : (
              <select
                value={order.status}
                onChange={(event) => updateStatus(order.id, event.target.value)}
                aria-label="Статус замовлення"
              >
                {(mode === "kitchen"
                  ? [
                      "NEW",
                      "ACCEPTED",
                      "PREPARING",
                      "READY",
                      "SERVED",
                      "CANCELLED",
                    ]
                  : [
                      "NEW",
                      "ACCEPTED",
                      "PREPARING",
                      "READY",
                      "SERVED",
                      "CANCELLED",
                    ]
                ).map((status) => (
                  <option value={status} key={status}>
                    {
                      (
                        {
                          NEW: "Нове",
                          ACCEPTED: "Прийняте",
                          PREPARING: "Готується",
                          READY: "Готове",
                          SERVED: "Видане",
                          CANCELLED: "Скасоване",
                        } as Record<string, string>
                      )[status]
                    }
                  </option>
                ))}
              </select>
            )}
          </div>
        </article>
      ))
    );

  const waiterForm = (
    <section className="waiter-form">
      <h2>Нове замовлення</h2>
      <label>
        Ім’я гостя
        <input
          value={guestName}
          onChange={(event) => setGuestName(event.target.value)}
          placeholder="Наприклад, Олена"
        />
      </label>
      <label>
        Стіл / зона
        <input
          value={tableLabel}
          onChange={(event) => setTableLabel(event.target.value)}
        />
      </label>
      <div className="waiter-items">
        {menu.map((item) => (
          <div key={item.id}>
            <span>{item.name}</span>
            <div>
              <button
                onClick={() =>
                  setQuantities({
                    ...quantities,
                    [item.id]: Math.max(0, (quantities[item.id] ?? 0) - 1),
                  })
                }
              >
                −
              </button>
              <b>{quantities[item.id] ?? 0}</b>
              <button
                onClick={() =>
                  setQuantities({
                    ...quantities,
                    [item.id]: (quantities[item.id] ?? 0) + 1,
                  })
                }
              >
                +
              </button>
            </div>
          </div>
        ))}
      </div>
      <button
        className="button button-dark"
        disabled={
          !guestName.trim() ||
          !Object.values(quantities).some((value) => value > 0) ||
          submitting
        }
        onClick={createWaiterOrder}
      >
        {submitting ? "Передаємо…" : "Передати на кухню"}{" "}
        <ArrowRight size={15} />
      </button>
    </section>
  );

  return (
    <main className="staff-page">
      <header className="staff-header">
        <a className="wordmark" href="/">
          <span className="mark">
            <Heart size={16} fill="currentColor" />
          </span>
          <span>
            сімейний
            <br />
            <i>вечір</i>
          </span>
        </a>
        <nav className="staff-role-nav">
          <a href="/kitchen">Кухня</a>
          <a href="/waiter">Офіціанти</a>
          <a href="/?staff">Організатор</a>
        </nav>
        <span>{title.toUpperCase()}</span>
      </header>
      {!savedKey ? (
        <section className="staff-login">
          <div className="section-kicker">ДОСТУП ДЛЯ КОМАНДИ</div>
          <h1>
            {title} <em>вечора.</em>
          </h1>
          <p>Введи організаторський ключ, щоб відкрити цю сторінку.</p>
          <label>
            Ключ доступу
            <input
              type="password"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && setSavedKey(key)}
              autoComplete="current-password"
            />
          </label>
          <button
            className="button button-dark"
            onClick={() => {
              setSavedKey(key);
              setStatusMessage("");
            }}
            disabled={!key}
          >
            Відкрити сторінку <ArrowRight size={16} />
          </button>
          <small>Ключ зберігається лише в пам’яті цієї вкладки.</small>
        </section>
      ) : (
        <div className="staff-content">
          <div className="staff-title">
            <div>
              <div className="section-kicker">КОМАНДА ГОСТЬОВОГО ЦЕНТРУ</div>
              <h1>
                {title}{" "}
                <em>
                  {mode === "kitchen"
                    ? "· черга"
                    : mode === "waiter"
                      ? "· замовлення"
                      : "· керування"}
                </em>
              </h1>
            </div>
            <button
              className="staff-lock"
              onClick={() => {
                setSavedKey("");
                setKey("");
                setOrders([]);
                setPhotos([]);
              }}
            >
              <LockKeyhole size={14} /> Вийти
            </button>
          </div>
          {mode === "organizer" && (
            <nav className="staff-tabs">
              <button
                className={section === "orders" ? "active" : ""}
                onClick={() => {
                  setSection("orders");
                  setStatusMessage("");
                }}
              >
                Замовлення{orders.length > 0 && <b>{orders.length}</b>}
              </button>
              <button
                className={section === "photos" ? "active" : ""}
                onClick={() => {
                  setSection("photos");
                  setStatusMessage("");
                }}
              >
                Фото на перевірку{photos.length > 0 && <b>{photos.length}</b>}
              </button>
            </nav>
          )}
          {statusMessage && (
            <div className="staff-message">{statusMessage}</div>
          )}
          {(mode === "kitchen" ||
            (mode === "organizer" && section === "orders")) && (
            <section className="staff-orders">
              <div className="staff-section-head">
                <h2>Черга замовлень</h2>
                <span>Оновлюється кожні 8 секунд</span>
              </div>
              {orderCards}
            </section>
          )}
          {mode === "waiter" && (
            <div className="staff-order-layout">
              {waiterForm}
              <section className="staff-orders">
                <div className="staff-section-head">
                  <h2>Активні замовлення</h2>
                  <span>Статус оновлюється автоматично</span>
                </div>
                {orderCards}
              </section>
            </div>
          )}
          {mode === "organizer" && section === "orders" && (
            <div className="staff-order-layout">{waiterForm}</div>
          )}
          {mode === "organizer" && section === "photos" && (
            <div className="staff-photo-grid">
              {photos.length === 0 ? (
                <div className="staff-empty">Фото на перевірку поки немає.</div>
              ) : (
                photos.map((photo) => (
                  <article className="staff-photo" key={photo.id}>
                    {photo.preview && (
                      <img src={photo.preview} alt="Фото гостей на модерацію" />
                    )}
                    <div className="section-kicker">
                      {photo.guest.displayName}
                    </div>
                    <p>{photo.assignment.riddleText}</p>
                    <div>
                      <button onClick={() => review(photo.id, "APPROVED")}>
                        <Check size={15} /> Схвалити
                      </button>
                      <button onClick={() => review(photo.id, "REJECTED")}>
                        <X size={15} /> Відхилити
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </main>
  );
}

function QROrderPage({ token }: { token: string }) {
  const [table, setTable] = useState<{ label: string; zone: string } | null>(
    null,
  );
  const [items, setItems] = useState<ApiMenuItem[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [confirmed, setConfirmed] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch(`${API}/orders/table/${encodeURIComponent(token)}`),
      fetch(`${API}/menu`),
    ])
      .then(async ([tableResponse, menuResponse]) => {
        const tableData = await tableResponse.json();
        if (!tableResponse.ok)
          throw new Error(tableData.message || "QR-код не знайдено.");
        setTable(tableData);
        if (menuResponse.ok) setItems(await menuResponse.json());
      })
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : "Не вдалося завантажити меню.",
        ),
      )
      .finally(() => setLoading(false));
    fetch(`${API}/auth/guest/me`, { credentials: "include" })
      .then(async (response) => {
        if (response.ok) {
          const profile = (await response.json()) as { displayName: string };
          setName((current) =>
            current.trim() ? current : profile.displayName,
          );
        }
      })
      .catch(() => undefined);
  }, [token]);

  const count = Object.values(quantities).reduce(
    (sum, value) => sum + value,
    0,
  );
  async function placeOrder() {
    setError("");
    setSending(true);
    try {
      const response = await fetch(`${API}/orders/qr`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableToken: token,
          guestName: name,
          note,
          items: Object.entries(quantities)
            .filter(([, quantity]) => quantity > 0)
            .map(([menuItemId, quantity]) => ({ menuItemId, quantity })),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Не вдалося передати замовлення.");
      setConfirmed(data.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Не вдалося передати замовлення.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="qr-page">
      <header className="qr-header">
        <a className="wordmark" href="/">
          <span className="mark">
            <Heart size={16} fill="currentColor" />
          </span>
          <span>
            сімейний
            <br />
            <i>вечір</i>
          </span>
        </a>
        <span>КАВ’ЯРНЯ ГОСТЬОВОГО ЦЕНТРУ</span>
      </header>
      <div className="qr-content">
        {loading ? (
          <div className="qr-loading">Завантажуємо меню…</div>
        ) : !table ? (
          <div className="qr-error">
            <h1>Ой, цей код не працює.</h1>
            <p>{error}</p>
            <a href="/">На головну</a>
          </div>
        ) : confirmed ? (
          <section className="qr-success">
            <span className="success-mark">
              <Check size={25} />
            </span>
            <div className="section-kicker">ЗАМОВЛЕННЯ ПЕРЕДАНО</div>
            <h1>
              Дякуємо,
              <br />
              <em>вже готують.</em>
            </h1>
            <p>
              Замовлення <strong>#{confirmed.slice(-6).toUpperCase()}</strong>{" "}
              передано персоналу.
            </p>
            <div className="qr-table-chip">
              {table.label} · {table.zone}
            </div>
            <a className="qr-back" href="/?orders">
              Переглянути мої замовлення
            </a>
            <a className="qr-back" href="/">
              Повернутись на сайт <ArrowRight size={16} />
            </a>
          </section>
        ) : (
          <>
            <div className="qr-title">
              <span className="section-kicker">
                {table.zone.toUpperCase()} · {table.label.toUpperCase()}
              </span>
              <h1>
                Що тобі <em>смакує?</em>
              </h1>
              <p>
                Обирай страви — ми передамо замовлення персоналу за твоїм
                столом.
              </p>
            </div>
            {items.length === 0 ? (
              <div className="qr-error">
                Меню поки не заповнили. Поклич, будь ласка, офіціанта.
              </div>
            ) : (
              <>
                {Array.from(new Set(items.map((item) => item.category))).map(
                  (category) => (
                    <section className="qr-menu-group" key={category}>
                      <h2>{category}</h2>
                      {items
                        .filter((item) => item.category === category)
                        .map((item) => (
                          <article className="qr-menu-item" key={item.id}>
                            <div>
                              <strong>{item.name}</strong>
                              <p>{item.description}</p>
                            </div>
                            <div className="qr-quantity">
                              <button
                                onClick={() =>
                                  setQuantities({
                                    ...quantities,
                                    [item.id]: Math.max(
                                      0,
                                      (quantities[item.id] ?? 0) - 1,
                                    ),
                                  })
                                }
                                aria-label="Зменшити"
                              >
                                −
                              </button>
                              <span>{quantities[item.id] ?? 0}</span>
                              <button
                                onClick={() =>
                                  setQuantities({
                                    ...quantities,
                                    [item.id]: (quantities[item.id] ?? 0) + 1,
                                  })
                                }
                                aria-label="Додати"
                              >
                                +
                              </button>
                            </div>
                          </article>
                        ))}
                    </section>
                  ),
                )}
                <section className="qr-order-card">
                  <div className="section-kicker">КУДИ ПРИНЕСТИ</div>
                  <div className="qr-form">
                    <label>
                      Твоє ім’я
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Як до тебе звертатися?"
                        maxLength={100}
                      />
                    </label>
                    <label>
                      Побажання до замовлення <span>(необов’язково)</span>
                      <textarea
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Наприклад, без цибулі"
                        maxLength={500}
                      />
                    </label>
                  </div>
                  <div className="qr-total">
                    <span>
                      {count} {count === 1 ? "позиція" : "позицій"}
                    </span>
                  </div>
                  {error && <p className="form-error">{error}</p>}
                  <button
                    className="button button-dark qr-submit"
                    disabled={!count || !name.trim() || sending}
                    onClick={placeOrder}
                  >
                    {sending ? "Передаємо…" : "Передати замовлення"}{" "}
                    <ArrowRight size={16} />
                  </button>
                </section>
              </>
            )}
          </>
        )}
      </div>
      <footer className="qr-footer">Зроблено з любов’ю — для своїх.</footer>
    </main>
  );
}

function App() {
  const qrToken = new URLSearchParams(window.location.search).get("table");
  const staffMode =
    window.location.pathname === "/kitchen"
      ? "kitchen"
      : window.location.pathname === "/waiter"
        ? "waiter"
        : new URLSearchParams(window.location.search).has("staff")
          ? "organizer"
          : null;
  const [guest, setGuest] = useState(false);
  const [profile, setProfile] = useState<GuestProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [publicMenuOpen, setPublicMenuOpen] = useState(false);
  const [publicScheduleOpen, setPublicScheduleOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>(
    new URLSearchParams(window.location.search).has("orders")
      ? "orders"
      : "mission",
  );
  const [fileName, setFileName] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoSent, setPhotoSent] = useState(false);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhoto[]>([]);
  const [photoReviewStatus, setPhotoReviewStatus] =
    useState<PhotoReviewStatus>("NONE");
  const [selectedPhoto, setSelectedPhoto] = useState<GalleryPhoto | null>(null);
  const [guestOrders, setGuestOrders] = useState<GuestOrder[]>([]);
  const [ordersError, setOrdersError] = useState("");
  const [catalog, setCatalog] = useState<ApiMenuItem[] | null>(null);
  const [scheduleData, setScheduleData] = useState<ScheduleData | null>(null);
  const [bookingStart, setBookingStart] = useState("");
  const [bookingDuration, setBookingDuration] = useState(90);
  const [bookingGuests, setBookingGuests] = useState(2);
  const [bookingNote, setBookingNote] = useState("");
  const [availableTables, setAvailableTables] = useState<DiningOption[]>([]);
  const [selectedTable, setSelectedTable] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [bookingLoading, setBookingLoading] = useState(false);
  const [reservationDone, setReservationDone] = useState<{
    table: string;
    startsAt: string;
    status: string;
  } | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);

  const displayMenu =
    catalog === null
      ? menuItems.map((group) => ({
          category: group.category,
          items: group.items.map(([name, description]) => ({
            name,
            description,
          })),
        }))
      : Array.from(new Set(catalog.map((item) => item.category))).map(
          (category) => ({
            category,
            items: catalog
              .filter((item) => item.category === category)
              .map((item) => ({
                name: item.name,
                description: item.description ?? "",
              })),
          }),
        );
  const displaySchedule = scheduleData?.items.map(
    (item) =>
      [
        new Date(item.startsAt).toLocaleTimeString("uk-UA", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Europe/Kyiv",
        }),
        item.title,
        item.description ?? "",
      ] as [string, string, string],
  ) ?? [
    ["16:00", "Зустрічаємось", "Вітання, кава та перші обійми."],
    ["17:00", "За спільним столом", "Вечеря і родинні історії."],
    ["18:30", "Знайди свою людину", "Час загадок, знайомств і фотозон."],
    ["20:00", "Музика, танці, спогади", "Вечір продовжується — не поспішай."],
  ];
  const cafeHoursText = scheduleData?.cafeHours
    ? `${scheduleData.cafeHours.openAt} — ${scheduleData.cafeHours.closeAt}`
    : "16:00 — 21:00";

  useEffect(() => {
    fetch(`${API}/auth/guest/me`, { credentials: "include" })
      .then(async (response) => {
        if (response.ok) {
          const data = (await response.json()) as GuestProfile;
          setProfile(data);
          setGuest(true);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    fetch(`${API}/menu`)
      .then(async (response) => {
        if (response.ok) setCatalog((await response.json()) as ApiMenuItem[]);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    fetch(`${API}/schedule`)
      .then(async (response) => {
        if (response.ok)
          setScheduleData((await response.json()) as ScheduleData);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!guest || tab !== "gallery") return;
    const controller = new AbortController();
    let objectUrls: string[] = [];
    (async () => {
      try {
        const response = await fetch(`${API}/photos`, {
          credentials: "include",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const metadata = (await response.json()) as GalleryPhoto[];
        const loaded = await Promise.all(
          metadata.map(async (photo) => {
            const image = await fetch(`${API}/photos/${photo.id}/file`, {
              credentials: "include",
              signal: controller.signal,
            });
            if (!image.ok) return photo;
            const url = URL.createObjectURL(await image.blob());
            objectUrls.push(url);
            return { ...photo, fileUrl: url };
          }),
        );
        if (!controller.signal.aborted) setGalleryPhotos(loaded);
      } catch {
        /* keep the gallery empty when the API is unavailable */
      }
    })();
    return () => {
      controller.abort();
      objectUrls.forEach(URL.revokeObjectURL);
    };
  }, [guest, tab]);

  useEffect(() => {
    if (!guest) {
      setPhotoReviewStatus("NONE");
      return;
    }
    let active = true;
    const loadStatus = async () => {
      try {
        const response = await fetch(`${API}/photos/mine`, {
          credentials: "include",
        });
        if (!response.ok) return;
        const data = (await response.json()) as { status: PhotoReviewStatus };
        if (active) setPhotoReviewStatus(data.status);
      } catch {
        /* keep the last known review status */
      }
    };
    void loadStatus();
    const timer = window.setInterval(loadStatus, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [guest]);

  useEffect(() => {
    if (!selectedPhoto) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedPhoto(null);
    };
    document.addEventListener("keydown", closeOnEscape);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = "";
    };
  }, [selectedPhoto]);

  useEffect(() => {
    if (!guest || tab !== "orders") return;
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(`${API}/orders/mine`, {
          credentials: "include",
        });
        if (!response.ok)
          throw new Error("Не вдалося завантажити історію замовлень.");
        const data = (await response.json()) as GuestOrder[];
        if (active) {
          setGuestOrders(data);
          setOrdersError("");
        }
      } catch (err) {
        if (active)
          setOrdersError(
            err instanceof Error ? err.message : "Сервер наразі недоступний.",
          );
      }
    };
    void load();
    const timer = window.setInterval(load, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [guest, tab]);

  async function enter() {
    if (code.trim().length < 6) {
      setError("Введіть код із запрошення — щонайменше 6 символів.");
      return;
    }
    setAuthLoading(true);
    setError("");
    try {
      const response = await fetch(`${API}/auth/guest/code`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.message ||
            "Не вдалося увійти. Перевірте код або зверніться до організатора.",
        );
      setProfile(data as GuestProfile);
      setGuest(true);
      setLoginOpen(false);
      setTab(
        new URLSearchParams(window.location.search).has("orders")
          ? "orders"
          : "mission",
      );
      setCode("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Сервер наразі недоступний. Спробуйте ще раз.",
      );
    } finally {
      setAuthLoading(false);
    }
  }

  function returnHome() {
    setGuest(false);
    setFileName("");
    setMobileMenu(false);
    window.scrollTo(0, 0);
  }

  async function submitPhoto() {
    if (!photoFile || !profile) return;
    setUploadLoading(true);
    setUploadError("");
    try {
      const form = new FormData();
      form.append("photo", photoFile);
      const response = await fetch(`${API}/photos/upload`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Не вдалося завантажити фото.");
      setPhotoSent(true);
      setPhotoReviewStatus("PENDING");
      setPhotoFile(null);
      setFileName("Фото надіслано на перевірку ✓");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Сервер наразі недоступний.";
      if (message.includes("вже схвалено")) setPhotoReviewStatus("APPROVED");
      if (message.includes("очікує на перевірку"))
        setPhotoReviewStatus("PENDING");
      setUploadError(message);
    } finally {
      setUploadLoading(false);
    }
  }

  async function findDiningTable() {
    if (!bookingStart) {
      setBookingError("Оберіть дату й час.");
      return;
    }
    const startsAt = new Date(bookingStart);
    const endsAt = new Date(startsAt.getTime() + bookingDuration * 60_000);
    setBookingError("");
    setBookingLoading(true);
    setSelectedTable("");
    setReservationDone(null);
    try {
      const query = new URLSearchParams({
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        guests: String(bookingGuests),
      });
      const response = await fetch(`${API}/reservations/availability?${query}`);
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Не вдалося перевірити столи.");
      setAvailableTables(data as DiningOption[]);
      if (!data.length)
        setBookingError("На цей час немає вільного столу. Спробуй інший час.");
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : "Сервер наразі недоступний.",
      );
    } finally {
      setBookingLoading(false);
    }
  }

  async function bookDiningTable() {
    if (!selectedTable || !profile || !bookingStart) return;
    const startsAt = new Date(bookingStart);
    const endsAt = new Date(startsAt.getTime() + bookingDuration * 60_000);
    setBookingLoading(true);
    setBookingError("");
    try {
      const response = await fetch(`${API}/reservations`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableId: selectedTable,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          guests: bookingGuests,
          note: bookingNote,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Не вдалося створити бронювання.");
      setReservationDone({
        table: data.table.label,
        startsAt: data.startsAt,
        status: data.status,
      });
      setSelectedTable("");
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : "Сервер наразі недоступний.",
      );
    } finally {
      setBookingLoading(false);
    }
  }

  const openLogin = async () => {
    setMobileMenu(false);
    if (profile) {
      try {
        const response = await fetch(`${API}/auth/guest/me`, {
          credentials: "include",
        });
        if (response.ok) {
          setProfile((await response.json()) as GuestProfile);
          setGuest(true);
          return;
        }
      } catch {
        /* Show the code form if the saved session cannot be restored. */
      }
      setProfile(null);
    }
    setLoginOpen(true);
  };

  if (qrToken) return <QROrderPage token={qrToken} />;
  if (staffMode) return <StaffPortal mode={staffMode} />;
  return (
    <>
      {!guest ? (
        <>
          <header className="topbar">
            <a
              className="wordmark"
              href="#trailer"
              onClick={(e) => {
                e.preventDefault();
                setTrailerOpen(true);
              }}
              aria-label="Відкрити трейлер-запрошення"
            >
              <span className="mark">
                <Heart size={17} fill="currentColor" />
              </span>
              <span>
                сімейний
                <br />
                <i>вечір</i>
              </span>
            </a>
            <nav className={mobileMenu ? "nav open" : "nav"}>
              <a href="#about" onClick={() => setMobileMenu(false)}>
                Про вечір
              </a>
              <a href="#program" onClick={() => setMobileMenu(false)}>
                Програма
              </a>
              <a href="#menu" onClick={() => setMobileMenu(false)}>
                Меню
              </a>
            </nav>
            <button
              className="button button-dark top-login"
              onClick={openLogin}
            >
              <LockKeyhole size={15} /> {profile ? "До кабінету" : "Увійти за кодом"}
            </button>
            <button
              className="icon-button mobile-toggle"
              onClick={() => setMobileMenu(!mobileMenu)}
              aria-label="Відкрити меню"
            >
              {mobileMenu ? <X size={21} /> : <MenuIcon size={21} />}
            </button>
          </header>

          <main id="top">
            <section className="hero">
              <div className="hero-copy">
                <div className="eyebrow">
                  <span className="eyebrow-dot" /> РОДИННА ЗУСТРІЧ · 2026
                </div>
                <h1>
                  У кожної родини
                  <br />є <em>своя</em> історія.
                </h1>
                <p className="hero-lede">
                  Наша — про людей, які знаходять одне одного знову. Цього
                  вечора продовжимо її разом.
                </p>
                <div className="hero-actions">
                  <button
                    className="button button-dark button-large"
                    onClick={openLogin}
                  >
                    Я вже серед своїх <ArrowRight size={17} />
                  </button>
                  <button
                    className="play-link"
                    onClick={() => setTrailerOpen(true)}
                  >
                    <span className="play-circle">
                      <Play size={14} fill="currentColor" />
                    </span>
                    <span>
                      Відчути атмосферу<small>дивитися запрошення · 1:24</small>
                    </span>
                  </button>
                </div>
                <div className="hero-meta">
                  <MapPin size={15} />
                  <span>Гостьовий центр</span>
                  <span className="meta-sep">·</span>
                  <span>Київська область</span>
                </div>
              </div>
              <div className="hero-art">
                <div className="hero-image" />
                <div className="image-wash" />
                <div className="sun-disc" />
                <div className="hero-stamp">
                  <span>зустрічаємось,</span>
                  <em>щоб бути ближче</em>
                  <Heart size={15} />
                </div>
                <div className="photo-caption">
                  <span className="caption-line" />
                  ДІМ — ЦЕ ТІ, ХТО ПОРУЧ
                </div>
                <div className="hero-count">
                  <span className="count-number">01</span>
                  <span>
                    вечір,
                    <br />
                    який об’єднає
                  </span>
                </div>
              </div>
              <a className="scroll-note" href="#about">
                <span>ГОРТАЙТЕ НИЖЧЕ</span>
                <ArrowDown size={14} />
              </a>
            </section>

            <section className="intro section-pad" id="about">
              <div className="section-kicker">01 / НАШ ВЕЧІР</div>
              <div>
                <h2>
                  Не просто свято.
                  <br />
                  <em>Нагода бути разом.</em>
                </h2>
                <div className="intro-bottom">
                  <p>
                    Ми збираємо різні покоління за одним столом, щоб пригадати
                    спільне, познайомитись ближче й створити нові історії. А ще
                    — відшукати одне одного за маленькими підказками.
                  </p>
                  <button
                    className="round-arrow"
                    onClick={openLogin}
                    aria-label="Увійти"
                  >
                    <ArrowUpRight size={22} />
                  </button>
                </div>
              </div>
            </section>

            <section className="program-teaser" id="program">
              <div className="teaser-image" />
              <div className="teaser-content">
                <div className="section-kicker light">02 / ЗУСТРІЧАЄМОСЬ</div>
                <h2>
                  Буде час
                  <br />
                  на <em>найважливіше.</em>
                </h2>
                <p>
                  Смачна вечеря, знайомі мелодії та цілий вечір без поспіху.
                  Усе, за чим сумували.
                </p>
                <button
                  className="text-link"
                  onClick={() => setPublicScheduleOpen(true)}
                >
                  Переглянути програму <ArrowRight size={16} />
                </button>
              </div>
              <div className="teaser-time">
                <Clock3 size={16} /> ДЕНЬ ЗУСТРІЧІ <span>16:00 — 22:00</span>
              </div>
            </section>

            <section className="menu-teaser section-pad" id="menu">
              <div className="section-kicker">03 / ЗА СІМЕЙНИМ СТОЛОМ</div>
              <div className="menu-head">
                <h2>
                  Знайомі смаки,
                  <br />
                  <em>нові спогади.</em>
                </h2>
                <button
                  className="button button-outline"
                  onClick={() => setPublicMenuOpen(true)}
                >
                  Меню вечора <ArrowUpRight size={16} />
                </button>
              </div>
              <div className="menu-cards">
                <article className="menu-card">
                  <span className="menu-number">01 — ДОМАШНЄ</span>
                  <span className="dish-name">Борщ та пампушки</span>
                  <span className="dish-desc">
                    Той самий смак, який знаєш змалечку.
                  </span>
                  <span className="dish-doodle">✳︎</span>
                </article>
                <article className="menu-card menu-card-cream">
                  <span className="menu-number">02 — ДО КАВИ</span>
                  <span className="dish-name">Медівник</span>
                  <span className="dish-desc">
                    На ще одну розмову за столом.
                  </span>
                  <span className="dish-doodle">✿</span>
                </article>
                <article className="menu-card menu-card-olive">
                  <span className="menu-number">03 — НА ЗГАДКУ</span>
                  <span className="dish-name">Теплий чай</span>
                  <span className="dish-desc">Трав’яний збір із саду.</span>
                  <span className="dish-doodle">❋</span>
                </article>
              </div>
            </section>

            <section className="cta-band">
              <div className="cta-flower">✳︎</div>
              <div>
                <span className="section-kicker light">
                  НА ТЕБЕ ВЖЕ ЧЕКАЮТЬ
                </span>
                <h2>
                  Твоя історія —<br />
                  <em>частина нашої.</em>
                </h2>
              </div>
              <button className="button button-light" onClick={openLogin}>
                {profile ? "До кабінету" : "Заходь за кодом"} <ArrowRight size={16} />
              </button>
            </section>
          </main>
          <footer className="footer">
            <a className="wordmark" href="#top">
              <span className="mark">
                <Heart size={16} fill="currentColor" />
              </span>
              <span>
                сімейний
                <br />
                <i>вечір</i>
              </span>
            </a>
            <span>Зроблено з любов’ю — для своїх.</span>
            <span>© 2026</span>
          </footer>
        </>
      ) : (
        <div className="app-shell">
          <aside className="sidebar">
            <a
              className="wordmark"
              href="#top"
              onClick={(event) => {
                event.preventDefault();
                returnHome();
              }}
            >
              <span className="mark">
                <Heart size={16} fill="currentColor" />
              </span>
              <span>
                сімейний
                <br />
                <i>вечір</i>
              </span>
            </a>
            <div className="side-label">ТВОЯ ЗУСТРІЧ</div>
            <button
              className={tab === "mission" ? "side-link active" : "side-link"}
              onClick={() => setTab("mission")}
            >
              <Sparkles size={17} /> Твоє завдання
              {tab === "mission" && <span className="side-dot" />}
            </button>
            <button
              className={tab === "gallery" ? "side-link active" : "side-link"}
              onClick={() => setTab("gallery")}
            >
              <Image size={17} /> Спільні миті
            </button>
            <button
              className={tab === "menu" ? "side-link active" : "side-link"}
              onClick={() => setTab("menu")}
            >
              <Coffee size={17} /> Меню
            </button>
            <button
              className={tab === "program" ? "side-link active" : "side-link"}
              onClick={() => setTab("program")}
            >
              <Clock3 size={17} /> Програма й мапа
            </button>
            <button
              className={
                tab === "reservation" ? "side-link active" : "side-link"
              }
              onClick={() => setTab("reservation")}
            >
              <CalendarDays size={17} /> Їдальня
            </button>
            <button
              className={tab === "orders" ? "side-link active" : "side-link"}
              onClick={() => setTab("orders")}
            >
              <History size={17} /> Мої замовлення
            </button>
            <div className="side-spacer" />
            <div className="sidebar-event">
              <span className="event-mini">ВЕЧІР ЗУСТРІЧІ</span>
              <strong>Дім, де свої</strong>
              <span>Гостьовий центр · 16:00</span>
              <div className="event-rule" />
              <span className="event-status">
                <span /> Ти серед своїх
              </span>
            </div>
            <button className="logout" onClick={returnHome}>
              <ArrowLeft size={15} /> На головну
            </button>
          </aside>
          <main className="guest-main">
            <header className="guest-header">
              <div className="mobile-brand">
                <span className="mark">
                  <Heart size={15} fill="currentColor" />
                </span>{" "}
                сімейний вечір
              </div>
              <span className="guest-date">СУБОТА · ДЕНЬ ЗУСТРІЧІ</span>
              <button
                className="avatar"
                title={profile?.displayName ?? "Гість"}
              >
                {profile?.displayName?.slice(0, 1) ?? "Г"}
              </button>
            </header>
            <nav
              className="guest-mobile-nav"
              aria-label="Розділи кабінету — прокрутіть убік для решти"
            >
              <button className="guest-home-link" onClick={returnHome}>
                <ArrowLeft size={15} />
                На головну
              </button>
              <button
                className={tab === "mission" ? "active" : ""}
                onClick={() => setTab("mission")}
              >
                <Sparkles size={15} />
                Завдання
              </button>
              <button
                className={tab === "gallery" ? "active" : ""}
                onClick={() => setTab("gallery")}
              >
                <Image size={15} />
                Галерея
              </button>
              <button
                className={tab === "menu" ? "active" : ""}
                onClick={() => setTab("menu")}
              >
                <Coffee size={15} />
                Меню
              </button>
              <button
                className={tab === "program" ? "active" : ""}
                onClick={() => setTab("program")}
              >
                <Clock3 size={15} />
                Програма
              </button>
              <button
                className={tab === "reservation" ? "active" : ""}
                onClick={() => setTab("reservation")}
              >
                <CalendarDays size={15} />
                Їдальня
              </button>
              <button
                className={tab === "orders" ? "active" : ""}
                onClick={() => setTab("orders")}
              >
                <History size={15} />
                Замовлення
              </button>
            </nav>
            <div className="guest-content">
              {tab === "mission" && (
                <>
                  <div className="welcome-line">
                    <div>
                      <div className="section-kicker">
                        ТВОЄ ОСОБИСТЕ ЗАВДАННЯ
                      </div>
                      <h1>
                        Привіт,{" "}
                        <em>
                          {profile?.displayName?.split(" ")[0] ?? "свій"}.
                        </em>
                      </h1>
                    </div>
                    <span className="mission-badge">
                      <Sparkles size={15} /> ТВОЯ ЗАГАДКА
                    </span>
                  </div>
                  <div className="mission-layout">
                    <article className="riddle-card">
                      <div className="riddle-top">
                        <span>ЗНАЙДИ СВОЮ ЛЮДИНУ</span>
                        <span>№ 01</span>
                      </div>
                      <div className="shadow-portrait">
                        <div className="portrait-halo" />
                        <div className="portrait-silhouette">
                          <span />
                        </div>
                        <span className="portrait-label">
                          {profile?.assignment?.targetKind === "COUPLE"
                            ? "ПАРА"
                            : "ОДНА ОСОБА"}
                        </span>
                      </div>
                      <div className="riddle-text">
                        <span className="quote-mark">“</span>
                        <p>
                          {profile?.assignment?.riddleText ??
                            "Твоє завдання ще готується. Організатор додасть загадку до початку вечора."}
                        </p>
                      </div>
                      <div className="riddle-foot">
                        <span>
                          <Heart size={14} /> Створи вашу спільну мить
                        </span>
                        <span className="riddle-spark">✳︎</span>
                      </div>
                    </article>
                    <div className="mission-aside">
                      <div className="mission-note">
                        <span className="note-icon">
                          <MapPin size={18} />
                        </span>
                        <div>
                          <strong>Коли знайдеш —</strong>
                          <p>
                            зробіть фото разом біля будь-якої фотозони та
                            завантаж сюди.
                          </p>
                        </div>
                      </div>
                      <div className="upload-card">
                        <div className="upload-title">
                          <Camera size={18} />
                          <span>Ваша спільна світлина</span>
                        </div>
                        {photoReviewStatus === "APPROVED" ? (
                          <div className="photo-feedback approved">
                            <Check size={19} />
                            <div>
                              <strong>Ви успішно відгадали загадку!</strong>
                              <span>
                                І створили власну мить, яка вже стала частиною
                                нашої спільної історії.
                              </span>
                            </div>
                          </div>
                        ) : photoReviewStatus === "PENDING" ? (
                          <div className="photo-feedback pending">
                            <Clock3 size={19} />
                            <div>
                              <strong>Фото на перевірці</strong>
                              <span>
                                Організатор перегляне світлину. Після перевірки
                                тут з’явиться результат.
                              </span>
                            </div>
                          </div>
                        ) : (
                          <>
                            {photoReviewStatus === "REJECTED" && (
                              <div className="photo-feedback rejected">
                                <Camera size={19} />
                                <div>
                                  <strong>Спробуй ще раз</strong>
                                  <span>
                                    Ой, схоже, відгадка була неправильна.
                                    Спробуй ще раз: знайди свою людину й надішли
                                    нове спільне фото.
                                  </span>
                                </div>
                              </div>
                            )}
                            <label className="upload-drop">
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                onChange={(e) => {
                                  const selected = e.target.files?.[0] ?? null;
                                  setUploadError("");
                                  if (
                                    selected &&
                                    selected.size > 15 * 1024 * 1024
                                  ) {
                                    setPhotoFile(null);
                                    setPhotoSent(false);
                                    setFileName("");
                                    e.target.value = "";
                                    setUploadError(
                                      "Фото має бути не більше 15 МБ.",
                                    );
                                    return;
                                  }
                                  setPhotoFile(selected);
                                  setPhotoSent(false);
                                  setFileName(selected?.name || "");
                                }}
                              />
                              {fileName ? (
                                <>
                                  <Check size={22} />
                                  <strong>{fileName}</strong>
                                  <small>Фото готове до надсилання</small>
                                </>
                              ) : (
                                <>
                                  <span className="upload-plus">+</span>
                                  <strong>Обери фото або перетягни сюди</strong>
                                  <small>JPG або PNG · до 15 МБ</small>
                                </>
                              )}
                              <span className="button button-dark upload-button">
                                {fileName ? "Замінити фото" : "Обрати фото"}
                              </span>
                            </label>
                            <button
                              className="submit-photo"
                              disabled={!photoFile || uploadLoading}
                              onClick={submitPhoto}
                            >
                              {uploadLoading
                                ? "Завантаження…"
                                : photoSent
                                  ? "Надіслано ✓"
                                  : "Надіслати фото"}{" "}
                              <ArrowRight size={16} />
                            </button>
                            {uploadError && (
                              <p className="form-error">{uploadError}</p>
                            )}
                            <p className="upload-privacy">
                              <LockKeyhole size={12} /> Фото побачать лише гості
                              вечора
                            </p>
                          </>
                        )}
                      </div>
                      <div className="hint-card">
                        <span>МАЛЕНЬКА ПІДКАЗКА</span>
                        <p>
                          Подивись на фотозони в головній залі — одна з них має
                          щось спільне з твоєю загадкою.
                        </p>
                        <Sparkles size={17} />
                      </div>
                    </div>
                  </div>
                </>
              )}
              {tab === "gallery" && (
                <>
                  <div className="welcome-line">
                    <div>
                      <div className="section-kicker">НАШІ СПІЛЬНІ ІСТОРІЇ</div>
                      <h1>
                        Моменти, що <em>з нами.</em>
                      </h1>
                    </div>
                    <span className="mission-badge">
                      <LockKeyhole size={14} /> ЛИШЕ ДЛЯ СВОЇХ
                    </span>
                  </div>
                  <p className="page-intro">
                    Світлини з вечора та маленькі підказки до людей, які зробили
                    їх особливими.
                  </p>
                  <div className="gallery-grid">
                    {galleryPhotos.map((photo, i) => (
                      <article className="gallery-card" key={photo.id}>
                        <button
                          type="button"
                          className="gallery-photo"
                          style={
                            photo.fileUrl
                              ? { backgroundImage: `url(${photo.fileUrl})` }
                              : {}
                          }
                          onClick={() => setSelectedPhoto(photo)}
                          aria-label={`Відкрити фото ${i + 1} на весь екран`}
                        >
                          <span className="gallery-index">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span className="gallery-open-hint">
                            <Image size={15} /> Переглянути
                          </span>
                        </button>
                        <div className="gallery-caption">
                          <span>
                            {photo.guest.displayName} ·{" "}
                            {new Date(photo.submittedAt).toLocaleDateString(
                              "uk-UA",
                            )}
                          </span>
                          <strong>
                            {photo.caption || photo.assignment.riddleText}
                          </strong>
                        </div>
                      </article>
                    ))}
                  </div>
                  {galleryPhotos.length === 0 && (
                    <div className="gallery-note">
                      <Image size={16} /> Схвалені фото з’являться тут після
                      перевірки організатором.
                    </div>
                  )}
                  <div className="gallery-note">
                    <Heart size={16} /> Це наша приватна галерея. Додавай фото
                    зі свого завдання — і воно стане частиною вечора.
                  </div>
                </>
              )}
              {tab === "menu" && (
                <>
                  <div className="welcome-line">
                    <div>
                      <div className="section-kicker">
                        КАВ’ЯРНЯ ГОСТЬОВОГО ЦЕНТРУ
                      </div>
                      <h1>
                        Смак <em>зустрічі.</em>
                      </h1>
                    </div>
                    <span className="mission-badge">
                      <Coffee size={15} /> 16:00 — 21:00
                    </span>
                  </div>
                  <p className="page-intro">
                    Обирай, що до душі. У сучасній залі замовлення можна
                    передати за QR-кодом на столі, а в музейній зоні прийде
                    офіціант.
                  </p>
                  <div className="menu-page">
                    {displayMenu.map((group) => (
                      <section className="menu-group" key={group.category}>
                        <h2>{group.category}</h2>
                        {group.items.map((item) => (
                          <div className="menu-row" key={item.name}>
                            <div>
                              <strong>{item.name}</strong>
                              <span>{item.description}</span>
                            </div>
                          </div>
                        ))}
                      </section>
                    ))}
                    {displayMenu.length === 0 && (
                      <p>Меню оновлюється. Зверніться до офіціанта.</p>
                    )}
                  </div>
                  <div className="menu-callout">
                    <Utensils size={18} />
                    <span>
                      Замовлення приймаємо лише на місці — скануй QR-код за
                      столом або звернись до офіціанта.
                    </span>
                  </div>
                </>
              )}
              {tab === "orders" && (
                <>
                  <div className="welcome-line">
                    <div>
                      <div className="section-kicker">
                        ТВОЇ ПОКУПКИ У КАВ’ЯРНІ
                      </div>
                      <h1>
                        Мої <em>замовлення.</em>
                      </h1>
                    </div>
                    <span className="mission-badge">
                      <History size={15} /> ІСТОРІЯ
                    </span>
                  </div>
                  <p className="page-intro">
                    Статус оновлюється автоматично. Тут показані QR-замовлення,
                    оформлені під час входу у твій гостьовий профіль.
                  </p>
                  {ordersError && (
                    <div className="form-error">{ordersError}</div>
                  )}
                  {guestOrders.length === 0 ? (
                    <div className="orders-empty">
                      <Coffee size={18} />
                      <span>
                        Замовлень поки немає. Увійди в профіль перед оформленням
                        замовлення за QR-кодом — тоді воно з’явиться тут.
                      </span>
                    </div>
                  ) : (
                    <div className="guest-orders-list">
                      {guestOrders.map((order) => (
                        <article className="guest-order-card" key={order.id}>
                          <div className="guest-order-top">
                            <div>
                              <span className="section-kicker">
                                {order.source === "QR"
                                  ? "ЗАМОВЛЕННЯ ЗА QR"
                                  : "ЗАМОВЛЕННЯ ВІД ОФІЦІАНТА"}
                              </span>
                              <h2>{order.tableLabel || "Кав’ярня"}</h2>
                            </div>
                            <span
                              className={`guest-order-status status-${order.status.toLowerCase()}`}
                            >
                              {(
                                {
                                  NEW: "Нове",
                                  ACCEPTED: "Прийняте",
                                  PREPARING: "Готується",
                                  READY: "Готове",
                                  SERVED: "Видане",
                                  CANCELLED: "Скасоване",
                                } as Record<string, string>
                              )[order.status] ?? order.status}
                            </span>
                          </div>
                          <time>
                            {new Date(order.createdAt).toLocaleString("uk-UA", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </time>
                          <ul>
                            {order.items.map((item, index) => (
                              <li key={`${item.itemName}-${index}`}>
                                <span>
                                  {item.quantity} × {item.itemName}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </article>
                      ))}
                    </div>
                  )}
                </>
              )}
              {tab === "reservation" && (
                <>
                  <div className="welcome-line">
                    <div>
                      <div className="section-kicker">
                        ЗАБРОНЮЙ МІСЦЕ ЗА СТОЛОМ
                      </div>
                      <h1>
                        Їдальня <em>для своїх.</em>
                      </h1>
                    </div>
                    <span className="mission-badge">
                      <Users size={14} /> СТІЛ ДЛЯ РОДИНИ
                    </span>
                  </div>
                  <p className="page-intro">
                    Обери зручний час і кількість гостей — покажемо доступні
                    столи.
                  </p>
                  {reservationDone ? (
                    <div className="booking-success">
                      <Check size={22} />
                      <div>
                        <strong>
                          {reservationDone.status === "CONFIRMED"
                            ? "Стіл заброньовано"
                            : "Запит на бронювання надіслано"}
                        </strong>
                        <span>
                          {reservationDone.table} ·{" "}
                          {new Date(reservationDone.startsAt).toLocaleString(
                            "uk-UA",
                            { dateStyle: "medium", timeStyle: "short" },
                          )}
                        </span>
                        {reservationDone.status !== "CONFIRMED" && (
                          <small>Організатор підтвердить бронювання.</small>
                        )}
                      </div>
                      <button onClick={() => setReservationDone(null)}>
                        Нове бронювання
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="booking-card">
                        <label>
                          Дата й час
                          <input
                            type="datetime-local"
                            value={bookingStart}
                            onChange={(e) => setBookingStart(e.target.value)}
                          />
                        </label>
                        <label>
                          Тривалість
                          <select
                            value={bookingDuration}
                            onChange={(e) =>
                              setBookingDuration(Number(e.target.value))
                            }
                          >
                            <option value={60}>1 година</option>
                            <option value={90}>1,5 години</option>
                            <option value={120}>2 години</option>
                            <option value={180}>3 години</option>
                          </select>
                        </label>
                        <label>
                          Кількість гостей
                          <select
                            value={bookingGuests}
                            onChange={(e) =>
                              setBookingGuests(Number(e.target.value))
                            }
                          >
                            {Array.from({ length: 20 }, (_, i) => (
                              <option key={i + 1} value={i + 1}>
                                {i + 1} {i === 0 ? "гість" : "гостей"}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="booking-note">
                          Побажання до бронювання
                          <textarea
                            value={bookingNote}
                            onChange={(e) => setBookingNote(e.target.value)}
                            maxLength={500}
                            placeholder="Наприклад, дитяче крісло"
                          />
                        </label>
                        <button
                          className="button button-dark"
                          onClick={findDiningTable}
                          disabled={bookingLoading}
                        >
                          {bookingLoading
                            ? "Перевіряємо…"
                            : "Показати вільні столи"}{" "}
                          <ArrowRight size={16} />
                        </button>
                      </div>
                      {bookingError && (
                        <p className="form-error booking-error">
                          {bookingError}
                        </p>
                      )}
                      {availableTables.length > 0 && (
                        <div className="available-table-list">
                          <div className="section-kicker">ОБЕРИ СТІЛ</div>
                          {availableTables.map((table) => (
                            <button
                              className={
                                selectedTable === table.id
                                  ? "available-table selected"
                                  : "available-table"
                              }
                              key={table.id}
                              onClick={() => setSelectedTable(table.id)}
                            >
                              <span>
                                <strong>{table.label}</strong>
                                <small>До {table.capacity} гостей</small>
                              </span>
                              <span className="table-radio">
                                {selectedTable === table.id && <i />}
                              </span>
                            </button>
                          ))}
                          <button
                            className="button button-dark"
                            disabled={!selectedTable || bookingLoading}
                            onClick={bookDiningTable}
                          >
                            {bookingLoading
                              ? "Бронюємо…"
                              : "Підтвердити бронювання"}{" "}
                            <Check size={16} />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
              {tab === "program" && (
                <>
                  <div className="welcome-line">
                    <div>
                      <div className="section-kicker">ПЛАНУЙ СВІЙ ВЕЧІР</div>
                      <h1>
                        Усе важливе <em>тут.</em>
                      </h1>
                    </div>
                    <span className="mission-badge">
                      <MapPin size={15} /> ГОСТЬОВИЙ ЦЕНТР
                    </span>
                  </div>
                  <div className="schedule-layout">
                    <div className="timeline">
                      <h2>Програма зустрічі</h2>
                      {displaySchedule.map(([time, title, desc]) => (
                        <div className="timeline-item" key={time}>
                          <span className="timeline-time">{time}</span>
                          <span className="timeline-dot" />
                          <div>
                            <strong>{title}</strong>
                            <p>{desc}</p>
                          </div>
                        </div>
                      ))}
                      <div className="schedule-hours">
                        <Coffee size={17} />
                        <span>Кав’ярня відкрита</span>
                        <strong>{cafeHoursText}</strong>
                      </div>
                    </div>
                    <div className="map-card">
                      <div className="map-top">
                        <span>ГОСТЬОВИЙ ЦЕНТР</span>
                        <span>МАПА ПРОСТОРУ</span>
                      </div>
                      {scheduleData?.venueMap?.imageUrl ? (
                        <div className="venue-map image-map">
                          <img
                            src={scheduleData.venueMap.imageUrl}
                            alt={scheduleData.venueMap.title}
                          />
                          {scheduleData.venueMap.description && (
                            <small>{scheduleData.venueMap.description}</small>
                          )}
                        </div>
                      ) : (
                        <div className="venue-map">
                          <div className="map-zone zone-museum">
                            <span>МУЗЕЙНА ЗОНА</span>
                            <Coffee size={18} />
                            <small>
                              Кав’ярня
                              <br />з офіціантом
                            </small>
                          </div>
                          <div className="map-zone zone-hall">
                            <span>ВЕЛИКА ЗАЛА</span>
                            <Utensils size={19} />
                            <small>
                              Столи з QR
                              <br />
                              замовленням
                            </small>
                          </div>
                          <div className="map-zone zone-stage">
                            <span>ФОТОЗОНИ</span>
                            <Camera size={17} />
                          </div>
                          <div className="map-entrance">ВХІД ↓</div>
                        </div>
                      )}
                      <div className="map-legend">
                        <span>
                          <i className="legend-coffee" /> Кав’ярня
                        </span>
                        <span>
                          <i className="legend-photo" /> Фотозона
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </main>
        </div>
      )}

      {selectedPhoto && (
        <div
          className="photo-lightbox"
          onClick={() => setSelectedPhoto(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Перегляд фото"
        >
          <button
            className="lightbox-close"
            onClick={() => setSelectedPhoto(null)}
            aria-label="Закрити"
          >
            <X size={23} />
          </button>
          <img
            src={selectedPhoto.fileUrl}
            alt={selectedPhoto.caption || selectedPhoto.assignment.riddleText}
            onClick={(event) => event.stopPropagation()}
          />
          <div
            className="lightbox-info"
            onClick={(event) => event.stopPropagation()}
          >
            <div>
              <strong>{selectedPhoto.guest.displayName}</strong>
              <span>
                {selectedPhoto.caption || selectedPhoto.assignment.riddleText}
              </span>
            </div>
            {selectedPhoto.fileUrl && (
              <a
                className="lightbox-download"
                href={selectedPhoto.fileUrl}
                download={`simейний-вечір-${selectedPhoto.id}.jpg`}
              >
                <Download size={17} /> Завантажити
              </a>
            )}
          </div>
        </div>
      )}
      {loginOpen && (
        <div className="modal-backdrop" onClick={() => setLoginOpen(false)}>
          <section className="login-modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="modal-close"
              onClick={() => setLoginOpen(false)}
              aria-label="Закрити"
            >
              <X size={19} />
            </button>
            <span className="login-heart">
              <Heart size={19} fill="currentColor" />
            </span>
            <div className="section-kicker">РАДІ, ЩО ТИ ТУТ</div>
            <h2>
              Заходь,
              <br />
              <em>тут свої.</em>
            </h2>
            <p>
              Введи особистий код із запрошення — і побачиш свою загадку та всі
              подробиці вечора.
            </p>
            <label className="code-label" htmlFor="guest-code">
              ТВІЙ КОД ЗАПРОШЕННЯ
            </label>
            <input
              id="guest-code"
              autoFocus
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError("");
              }}
              onKeyDown={(e) => e.key === "Enter" && enter()}
              placeholder="Введи код із запрошення"
            />
            {error && <div className="form-error">{error}</div>}
            <button
              className="button button-dark modal-submit"
              disabled={authLoading}
              onClick={enter}
            >
              {authLoading ? "Перевіряємо код…" : "Увійти до вечора"}{" "}
              {!authLoading && <ArrowRight size={17} />}
            </button>
            <span className="code-help">
              <LockKeyhole size={12} /> Не маєш коду? Звернись до організатора.
            </span>
            <div className="modal-decoration">✳︎︎</div>
          </section>
        </div>
      )}
      {publicMenuOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setPublicMenuOpen(false)}
        >
          <section
            className="login-modal public-menu-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setPublicMenuOpen(false)}
              aria-label="Закрити"
            >
              <X size={19} />
            </button>
            <div className="section-kicker">КАВ’ЯРНЯ ГОСТЬОВОГО ЦЕНТРУ</div>
            <h2>
              Меню <em>вечора.</em>
            </h2>
            <p>
              Перегляд меню доступний усім. Замовлення приймаємо на місці —
              через QR-код або офіціанта.
            </p>
            <div className="public-menu-list">
              {displayMenu.map((group) => (
                <div key={group.category}>
                  <h3>{group.category}</h3>
                  {group.items.map((item) => (
                    <div className="public-menu-item" key={item.name}>
                      <span>
                        <strong>{item.name}</strong>
                        <small>{item.description}</small>
                      </span>
                    </div>
                  ))}
                </div>
              ))}
              {displayMenu.length === 0 && <p>Меню поки не опубліковано.</p>}
            </div>
          </section>
        </div>
      )}
      {publicScheduleOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setPublicScheduleOpen(false)}
        >
          <section
            className="login-modal schedule-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setPublicScheduleOpen(false)}
              aria-label="Закрити"
            >
              <X size={19} />
            </button>
            <div className="section-kicker">ПЛАНУЙ СВІЙ ВЕЧІР</div>
            <h2>
              Програма <em>зустрічі.</em>
            </h2>
            <div className="public-timeline">
              {displaySchedule.map(([time, title, description]) => (
                <div className="public-timeline-row" key={time}>
                  <time>{time}</time>
                  <span>
                    <strong>{title}</strong>
                    <small>{description}</small>
                  </span>
                </div>
              ))}
            </div>
            <div className="public-hours">
              <Coffee size={16} />
              {scheduleData?.cafeHours?.label ?? "Кав’ярня відкрита"}
              <strong>{cafeHoursText}</strong>
            </div>
            <div className="public-zones">
              <MapPin size={15} />
              <span>
                Кав’ярня з офіціантом — у музейній зоні. У великій залі замовляй
                зі столу за QR-кодом. Фотозони — біля головної зали.
              </span>
            </div>
            {scheduleData?.venueMap?.imageUrl && (
              <img
                className="public-map-image"
                src={scheduleData.venueMap.imageUrl}
                alt={scheduleData.venueMap.title}
              />
            )}
          </section>
        </div>
      )}
      {trailerOpen && (
        <div className="modal-backdrop" onClick={() => setTrailerOpen(false)}>
          <section
            className="trailer-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close trailer-close"
              onClick={() => setTrailerOpen(false)}
              aria-label="Закрити"
            >
              <X size={19} />
            </button>
            {TRAILER_URL ? (
              <video
                className="trailer-video"
                src={TRAILER_URL}
                controls
                autoPlay
                playsInline
                poster="https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=1400&q=85"
              />
            ) : (
              <div className="trailer-placeholder">
                <div className="trailer-image" />
                <button
                  className="trailer-play"
                  aria-label="Трейлер ще не додано"
                >
                  <Play size={24} fill="currentColor" />
                </button>
                <span>ТУТ БУДЕ ТРЕЙЛЕР-ЗАПРОШЕННЯ</span>
              </div>
            )}
            <p>Наша історія починається з тебе.</p>
          </section>
        </div>
      )}
    </>
  );
}

export default App;
