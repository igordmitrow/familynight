import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  Camera,
  Check,
  Clock3,
  Coffee,
  Download,
  Dices,
  Gamepad2,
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
  login: string;
  firstName: string;
  familyName: string | null;
  displayName: string;
  riddleUnlocked: boolean;
  riddleUnlockAt: string;
  assignment: {
    id: string;
    riddleText: string;
    targetKind: "PERSON" | "COUPLE" | "SIBLINGS";
  } | null;
};
type GalleryPhoto = {
  id: string;
  caption: string | null;
  submittedAt: string;
  assignment: { riddleText: string; targetNames: string[] } | null;
  riddles: { riddleText: string; targetNames: string[] }[];
  guest: { displayName: string };
  likeCount: number;
  likedByMe: boolean;
  fileUrl?: string;
};
type PhotoReviewStatus = "NONE" | "PENDING" | "APPROVED" | "REJECTED";
type ApiMenuItem = {
  id: string;
  name: string;
  description: string | null;
  category: string;
  allergens: string[] | null;
  available?: boolean;
  priceCents?: number;
  location?: "GUEST_CENTER" | "DINING_HALL";
  limitGroup?: string | null;
  limitUnits?: number;
  perPersonLimit?: number | null;
};
type DiningOption = {
  id: string;
  label: string;
  capacity: number;
  occupiedSeats: number;
  freeSeats: number;
  seats: { number: number; guestName: string | null; status: string | null; mine?: boolean }[];
};
const newDiningNumberByOldNumber = [6, 1, 2, 7, 8, 9, 10, 11, 12, 15, 16, 17, 13, 18, 14, 3, 4, 5];
const emptyDiningFloor: DiningOption[] = Array.from({ length: 18 }, (_, index) => ({
  id: index === 0 ? "demo-dining-table-1" : `dining-floor-${String(index + 1).padStart(2, "0")}`,
  label: `Стіл ${String(newDiningNumberByOldNumber[index]).padStart(2, "0")}`,
  capacity: 10,
  occupiedSeats: 0,
  freeSeats: 10,
  seats: Array.from({ length: 10 }, (_, seat) => ({ number: seat + 1, guestName: null, status: null, mine: false })),
}));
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
  source: "QR" | "WAITER" | "WEBSITE";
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
  guest: { displayName: string; familyName: string | null; fullName: string };
  assignment: { riddleText: string; targetNames: string[] } | null;
  preview?: string;
};
type StaffReservation = {
  id: string;
  guests: number;
  guestNames: string[];
  seatNumbers: number[];
  status: "PENDING" | "CONFIRMED";
  note: string | null;
  table: { id: string; label: string };
  guest: { displayName: string };
};
type OrganizerGuest = {
  id: string;
  login: string;
  firstName: string;
  familyName: string | null;
  active: boolean;
};
type GuestDirectoryPerson = {
  id: string;
  login: string;
  firstName: string;
  familyName: string | null;
  fullName: string;
};
const API = import.meta.env.VITE_API_URL ?? "http://localhost:3000/api";
const APP_BASE = import.meta.env.BASE_URL;
const DINING_MENU_RELEASE_AT = new Date("2026-12-19T17:00:00+02:00").getTime();
const appPath = (path = "") => `${APP_BASE}${path}`;
const TRAILER_URL = import.meta.env.VITE_TRAILER_URL || "https://youtu.be/pN6t7Cv7hJo";
const TRAILER_VIDEO_ID = (() => {
  try {
    const url = new URL(TRAILER_URL);
    const candidate = url.hostname === "youtu.be"
      ? url.pathname.slice(1)
      : url.searchParams.get("v") ?? url.pathname.match(/\/(?:embed|shorts)\/([^/?]+)/)?.[1] ?? "";
    return /^[\w-]{11}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
})();
const guestFullName = (person: { firstName: string; familyName: string | null }) => [person.firstName, person.familyName].filter(Boolean).join(" ");
const normalizeGuestText = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("uk-UA");
const zipCrcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});
function zipCrc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = zipCrcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function createZip(files: { name: string; data: Uint8Array; date: Date }[]) {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = zipCrc32(file.data);
    const date = Number.isNaN(file.date.getTime()) ? new Date() : file.date;
    const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    const dosDate = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, dosTime, true);
    localView.setUint16(12, dosDate, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, file.data.length, true);
    localView.setUint32(22, file.data.length, true);
    localView.setUint16(26, name.length, true);
    local.set(name, 30);
    localParts.push(local, file.data);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, dosTime, true);
    centralView.setUint16(14, dosDate, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, file.data.length, true);
    centralView.setUint32(24, file.data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint32(42, localOffset, true);
    central.set(name, 46);
    centralParts.push(central);
    localOffset += local.length + file.data.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  const zipParts = [...localParts, ...centralParts, end];
  const zipBuffer = new ArrayBuffer(zipParts.reduce((size, part) => size + part.length, 0));
  const zip = new Uint8Array(zipBuffer);
  let offset = 0;
  for (const part of zipParts) {
    zip.set(part, offset);
    offset += part.length;
  }
  return new Blob([zipBuffer], { type: "application/zip" });
}
const allergenInfo = (allergens: string[] | null) => allergens?.length
  ? `Алергени: ${allergens.join(", ")}. Точний склад уточнюйте у персоналу.`
  : "Інформація про алергени не вказана — уточніть у персоналу.";

const menuLocations = [
  { key: "GUEST_CENTER" as const, title: "Кавʼярня в Гостьовому центрі", time: "Субота · 11:00–16:00", description: "Затишне місце з вільною розсадкою, щоб поспілкуватися й перекусити." },
  { key: "DINING_HALL" as const, title: "Їдальня", time: "Субота · 17:00–21:00", description: "Основна частина вечора — спільна вечеря та програма." },
];
const diningMenuTeasers = [
  { title: "Щось до початку", text: "На тебе чекають закуски, що допоможуть зав’язати першу розмову за столом." },
  { title: "Щось ситне", text: "Буде тепло, поживно й достатньо смачно, щоб ненадовго забути про телефон." },
  { title: "Щось солодке", text: "Десерт і чай — щоб нікуди не поспішати й смакувати останні миті вечора." },
];
const missionHints = [
  "Твоя загадка має ім'я та обличчя. Озирнись навколо — час знайти людину з іншого покоління! 😉",
  "Час познайомитися з іншим поколінням! Знайди людину, яку тобі загадали",
  "Різні покоління — одна цікава зустріч. Знайди свого загадкового знайомого!",
  "У кожній загадці є зачіпка. Поділися нею з гостями — раптом хтось одразу впізнає цю історію.",
  "Можливо, відповідь знає хтось із родини. Розкажи йому деталь із загадки — і слухай уважно!",
  "Різниця у віці — лише одна з підказок. Решту допоможе відкрити коротке знайомство.",
  "Придивись до гостей навколо — інколи одна спільна деталь допомагає знайти знайомого з іншого покоління.",
];
const RIDDLE_UNLOCK_AT = new Date("2026-12-19T11:00:00+02:00").getTime();
const DINING_MENU_PHOTOS: Record<string, { src: string; alt: string }> = {
  "dinner-snack-borodinsky": { src: "/dining-borodinsky.jpg", alt: "Бородинський хліб із салом з кокоса" },
  "dinner-snack-salmon-canape": { src: "/dining-salmon-canape.jpg", alt: "Канапка з лососем та огірком" },
  "dinner-snack-prosciutto-roll": { src: "/prosciutto-pear-arugula.jpg", alt: "Рол із прошуто, грушею та руколою з фісташками" },
  "dinner-main-gnocchi-meatballs": { src: "/dining-gnocchi-meatballs.jpg", alt: "Картопляні ньокі з мітболами та овочами" },
  "dinner-dessert-mille-feuille": { src: "/dining-mille-feuille.jpg", alt: "Мілфей із кремом, полуницею та лохиною" },
};
const STAFF_KEY_STORAGE = "familynight-staff-key";

function StaffPortal({ mode }: { mode: "organizer" | "kitchen" | "waiter" }) {
  const [key, setKey] = useState(() => window.sessionStorage.getItem(STAFF_KEY_STORAGE) ?? "");
  const [savedKey, setSavedKey] = useState(() => window.sessionStorage.getItem(STAFF_KEY_STORAGE) ?? "");
  const [authorizing, setAuthorizing] = useState(false);
  const [section, setSection] = useState<"orders" | "photos" | "reservations" | "menu" | "guests">("orders");
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [reservations, setReservations] = useState<StaffReservation[]>([]);
  const [reservationsLoading, setReservationsLoading] = useState(false);
  const [reservationActionId, setReservationActionId] = useState<string | null>(null);
  const [organizerGuests, setOrganizerGuests] = useState<OrganizerGuest[]>([]);
  const [guestsLoading, setGuestsLoading] = useState(false);
  const [guestLogin, setGuestLogin] = useState("");
  const [guestFirstName, setGuestFirstName] = useState("");
  const [guestFamilyName, setGuestFamilyName] = useState("");
  const [guestSaving, setGuestSaving] = useState(false);
  const [menu, setMenu] = useState<ApiMenuItem[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState("");
  const [menuRetry, setMenuRetry] = useState(0);
  const [guestLimits, setGuestLimits] = useState<Record<string, number>>({ GUEST_CENTER_SNACKS: 0, GUEST_CENTER_COCKTAILS: 0 });
  const [guestLimitsLoaded, setGuestLimitsLoaded] = useState(false);
  const [guestLimitsError, setGuestLimitsError] = useState("");
  const [guestLimitsRetry, setGuestLimitsRetry] = useState(0);
  const [statusMessage, setStatusMessage] = useState("");
  const [guestName, setGuestName] = useState("");
  const [waiterGuestInputFocused, setWaiterGuestInputFocused] = useState(false);
  const waiterLocation = "GUEST_CENTER" as const;
  const [waiterCategory, setWaiterCategory] = useState("Усі");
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
  const reservationStats = {
    tables: new Set(reservations.map((reservation) => reservation.table.id)).size,
    guests: reservations.reduce((total, reservation) => total + reservation.guests, 0),
    pending: reservations.filter((reservation) => reservation.status === "PENDING").length,
    confirmed: reservations.filter((reservation) => reservation.status === "CONFIRMED").length,
  };

  async function authorizeStaff() {
    const candidate = key.trim();
    if (!candidate || authorizing) return;
    setAuthorizing(true);
    setStatusMessage("");
    try {
      const response = await fetch(API + "/organizer/orders", {
        headers: { "x-organizer-key": candidate },
      });
      if (response.status === 401 || response.status === 403) {
        setStatusMessage("Неправильний ключ доступу. Перевір його та спробуй ще раз.");
        return;
      }
      if (!response.ok) throw new Error("Службовий API тимчасово недоступний.");
      setOrders((await response.json()) as StaffOrder[]);
      window.sessionStorage.setItem(STAFF_KEY_STORAGE, candidate);
      setSavedKey(candidate);
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? error.message : "Не вдалося перевірити ключ доступу.",
      );
    } finally {
      setAuthorizing(false);
    }
  }

  useEffect(() => {
    if (!savedKey) return;
    let active = true;
    fetch(API + "/organizer/orders", { headers: { "x-organizer-key": savedKey } })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          window.sessionStorage.removeItem(STAFF_KEY_STORAGE);
          if (active) {
            setSavedKey("");
            setKey("");
            setStatusMessage("Термін дії доступу завершився. Увійди знову.");
          }
          return;
        }
        if (!response.ok) return;
        const data = await response.json() as StaffOrder[];
        if (active) setOrders(data);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [savedKey]);

  async function updateReservationStatus(reservationId: string, status: "CONFIRMED" | "CANCELLED") {
    if (status === "CANCELLED") {
      const reservation = reservations.find((item) => item.id === reservationId);
      if (!window.confirm(`Скасувати бронювання столу «${reservation?.table.label ?? ""}»?`)) return;
    }
    setReservationActionId(reservationId);
    setStatusMessage("");
    try {
      const response = await fetch(`${API}/organizer/reservations/${reservationId}/status`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Не вдалося оновити бронювання.");
      setReservations((current) => status === "CANCELLED"
        ? current.filter((reservation) => reservation.id !== reservationId)
        : current.map((reservation) => reservation.id === reservationId
            ? { ...reservation, status: "CONFIRMED" }
            : reservation));
      setStatusMessage(status === "CONFIRMED" ? "Бронювання підтверджено." : "Бронювання скасовано.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Не вдалося оновити бронювання.");
    } finally {
      setReservationActionId(null);
    }
  }

  async function createOrganizerGuest() {
    setGuestSaving(true);
    setStatusMessage("");
    try {
      const response = await fetch(`${API}/organizer/guests`, {
        method: "POST", headers,
        body: JSON.stringify({ login: guestLogin, firstName: guestFirstName, familyName: guestFamilyName }),
      });
      const data = await response.json() as OrganizerGuest & { message?: string };
      if (!response.ok) throw new Error(data.message || "Не вдалося створити користувача.");
      setOrganizerGuests((current) => [data, ...current]);
      setGuestLogin(""); setGuestFirstName(""); setGuestFamilyName("");
      setStatusMessage(`Користувача ${data.login} створено.`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Не вдалося створити користувача.");
    } finally {
      setGuestSaving(false);
    }
  }

  async function toggleOrganizerGuest(guest: OrganizerGuest) {
    try {
      const response = await fetch(`${API}/organizer/guests/${guest.id}`, {
        method: "PATCH", headers, body: JSON.stringify({ active: !guest.active }),
      });
      const data = await response.json() as OrganizerGuest & { message?: string };
      if (!response.ok) throw new Error(data.message || "Не вдалося оновити користувача.");
      setOrganizerGuests((current) => current.map((row) => row.id === guest.id ? data : row));
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Не вдалося оновити користувача.");
    }
  }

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
    if (!savedKey || (mode !== "waiter" && mode !== "organizer")) return;
    let active = true;
    setMenuLoading(true);
    setMenuError("");
    fetch(API + (mode === "organizer" && section === "menu" ? "/organizer/menu" : "/menu"), { headers })
      .then(async (response) => {
        if (!response.ok) throw new Error("Не вдалося завантажити меню.");
        return await response.json() as ApiMenuItem[];
      })
      .then((data) => { if (active) setMenu(data); })
      .catch((error) => { if (active) setMenuError(error instanceof Error ? error.message : "Меню тимчасово недоступне."); })
      .finally(() => { if (active) setMenuLoading(false); });
    return () => { active = false; };
  }, [savedKey, mode, section, menuRetry]);

  useEffect(() => {
    if (!savedKey || mode !== "organizer" || section !== "guests") return;
    let active = true;
    setGuestsLoading(true);
    fetch(`${API}/organizer/guests`, { headers })
      .then(async (response) => {
        if (!response.ok) throw new Error("Не вдалося завантажити користувачів.");
        return await response.json() as OrganizerGuest[];
      })
      .then((data) => { if (active) setOrganizerGuests(data); })
      .catch((error) => { if (active) setStatusMessage(error instanceof Error ? error.message : "Не вдалося завантажити користувачів."); })
      .finally(() => { if (active) setGuestsLoading(false); });
    return () => { active = false; };
  }, [savedKey, mode, section]);

  useEffect(() => {
    if (!savedKey || (mode !== "waiter" && !(mode === "organizer" && section === "orders"))) return;
    let active = true;
    fetch(`${API}/organizer/guests`, { headers })
      .then(async (response) => {
        if (!response.ok) throw new Error("Не вдалося завантажити користувачів.");
        return await response.json() as (OrganizerGuest & { displayName?: string })[];
      })
      .then((data) => { if (active) setOrganizerGuests(data.filter((guest) => guest.active)); })
      .catch(() => { if (active) setOrganizerGuests([]); });
    return () => { active = false; };
  }, [savedKey, mode, section]);

  useEffect(() => {
    if (!savedKey || !guestName.trim() || (mode !== "waiter" && !(mode === "organizer" && section === "orders"))) {
      setGuestLimits({ GUEST_CENTER_SNACKS: 0, GUEST_CENTER_COCKTAILS: 0 });
      setGuestLimitsLoaded(false);
      setGuestLimitsError("");
      return;
    }
    let active = true;
    setGuestLimitsLoaded(false);
    setGuestLimitsError("");
    let interval = 0;
    const loadLimits = () => {
      void fetch(`${API}/organizer/menu/limits?guestName=${encodeURIComponent(guestName.trim())}`, {
        headers: { "x-organizer-key": savedKey },
      }).then(async (response) => {
        if (!response.ok) throw new Error("Не вдалося перевірити ліміти гостя.");
        return await response.json() as Record<string, number>;
      }).then((limits) => { if (active) { setGuestLimits(limits); setGuestLimitsLoaded(true); setGuestLimitsError(""); } })
        .catch(() => { if (active) setGuestLimitsError("Не вдалося перевірити попередні замовлення гостя."); });
    };
    const timer = window.setTimeout(() => {
      void loadLimits();
      interval = window.setInterval(() => { void loadLimits(); }, 8000);
    }, 300);
    return () => { active = false; window.clearTimeout(timer); window.clearInterval(interval); };
  }, [savedKey, guestName, mode, section, guestLimitsRetry]);

  useEffect(() => {
    if (!savedKey || mode !== "organizer" || section !== "reservations") return;
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(API + "/organizer/reservations", { headers });
        if (!response.ok) throw new Error("Не вдалося завантажити бронювання.");
        const data = (await response.json()) as StaffReservation[];
        if (active) {
          setReservations(data);
          setReservationsLoading(false);
          setStatusMessage("");
        }
      } catch (error) {
        if (active) {
          setReservationsLoading(false);
          setStatusMessage(error instanceof Error ? error.message : "API недоступний.");
        }
      }
    };
    setReservationsLoading(true);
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

  async function toggleMenuAvailability(item: ApiMenuItem) {
    const available = item.available === false;
    setStatusMessage("");
    try {
      const response = await fetch(`${API}/organizer/menu/${item.id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ available }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Не вдалося оновити позицію меню.");
      setMenu((current) => current.map((row) => row.id === item.id ? { ...row, available } : row));
      setStatusMessage(available ? `«${item.name}» знову доступна для замовлення.` : `«${item.name}» поставлено на стоп.`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Не вдалося оновити позицію меню.");
    }
  }

  async function updateMenuLocation(item: ApiMenuItem, location: "GUEST_CENTER" | "DINING_HALL") {
    try {
      const response = await fetch(`${API}/organizer/menu/${item.id}`, {
        method: "PATCH", headers, body: JSON.stringify({ location }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Не вдалося змінити локацію страви.");
      setMenu((current) => current.map((row) => row.id === item.id ? { ...row, location } : row));
      setStatusMessage(`«${item.name}» переміщено до меню: ${menuLocations.find((row) => row.key === location)?.title}.`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Не вдалося змінити локацію страви.");
    }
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
    const result = (await response.json()) as {
      push?: { sent: number; failed: number; subscriptions: number };
    };
    setPhotos((current) => current.filter((photo) => photo.id !== photoId));
    const reviewMessage = status === "APPROVED"
      ? "Фото схвалено — воно з’явиться у галереї гостей."
      : "Фото відхилено.";
    const pushMessage = result.push?.sent
      ? " Push-сповіщення надіслано."
      : result.push?.subscriptions === 0
        ? " Push не надіслано: для профілю гостя немає активної підписки."
        : result.push?.failed
          ? " Push-сервіс не прийняв сповіщення; деталі є в журналі API."
          : " Сповіщення не надсилалось повторно, бо статус фото не змінився.";
    setStatusMessage(reviewMessage + pushMessage);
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
          location: waiterLocation,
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
                {order.source === "QR" ? "QR · КАВʼЯРНЯ" : order.source === "WEBSITE" ? `САЙТ · ${order.tableLabel === "Гостьовий центр" ? "КАВʼЯРНЯ" : "ЇДАЛЬНЯ"}` : "ОФІЦІАНТ"}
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

  const draftLimitUnits = (group: string) => menu.reduce((sum, item) =>
    sum + (item.limitGroup === group ? (quantities[item.id] ?? 0) * (item.limitUnits ?? 1) : 0), 0);
  const menuForWaiter = menu.filter((item) => (item.location ?? "DINING_HALL") === "GUEST_CENTER");
  const categoryPriority = ["Закуски", "Коктейлі", "Напої"];
  const waiterMenuGroups = Array.from(new Set(menuForWaiter.map((item) => item.category)))
    .sort((a, b) => {
      const aOrder = categoryPriority.indexOf(a);
      const bOrder = categoryPriority.indexOf(b);
      return (aOrder < 0 ? categoryPriority.length : aOrder) - (bOrder < 0 ? categoryPriority.length : bOrder) || a.localeCompare(b, "uk");
    })
    .map((category) => ({ category, items: menuForWaiter.filter((item) => item.category === category) }));
  const visibleWaiterMenuGroups = waiterCategory === "Усі"
    ? waiterMenuGroups
    : waiterMenuGroups.filter((group) => group.category === waiterCategory);
  const atLimit = (item: ApiMenuItem) => Boolean(item.limitGroup && item.perPersonLimit &&
    (!guestName.trim() || !guestLimitsLoaded || Boolean(guestLimitsError) || (guestLimits[item.limitGroup] ?? 0) + draftLimitUnits(item.limitGroup) >= item.perPersonLimit));
  const hasLimitedSelection = menu.some((item) => item.limitGroup && (quantities[item.id] ?? 0) > 0);
  const draftExceedsLimit = menu.some((item) => item.limitGroup && item.perPersonLimit &&
    (guestLimits[item.limitGroup] ?? 0) + draftLimitUnits(item.limitGroup) > item.perPersonLimit);
  const waiterGuestMatches = organizerGuests.filter((person) => {
    const query = normalizeGuestText(guestName);
    const fullName = normalizeGuestText([person.firstName, person.familyName].filter(Boolean).join(" "));
    return fullName.includes(query) || normalizeGuestText(person.firstName).includes(query) || normalizeGuestText(person.familyName ?? "").includes(query) || normalizeGuestText(person.login).includes(query);
  }).slice(0, 8);

  const waiterForm = (
    <section className="waiter-form">
      <h2>Нове замовлення</h2>
      <label>
        Логін або ім’я та прізвище гостя
        <span className="booking-name-input">
          <input
            value={guestName}
            autoComplete="off"
            onFocus={() => setWaiterGuestInputFocused(true)}
            onBlur={() => window.setTimeout(() => setWaiterGuestInputFocused(false), 450)}
            onChange={(event) => setGuestName(event.target.value)}
            placeholder="Наприклад, jbetheline або John Bethelite"
          />
          {waiterGuestInputFocused && (
            <div className="guest-search-options" role="listbox">
              {waiterGuestMatches.map((person) => (
                <button key={person.id} type="button" role="option" onClick={() => {
                  setGuestName([person.firstName, person.familyName].filter(Boolean).join(" "));
                  setWaiterGuestInputFocused(false);
                }}>{[person.firstName, person.familyName].filter(Boolean).join(" ")} <small>· {person.login}</small></button>
              ))}
              {waiterGuestMatches.length === 0 && <small>{organizerGuests.length === 0 ? "Не вдалося завантажити список гостей" : "Користувача не знайдено"}</small>}
            </div>
          )}
        </span>
      </label>
      <p className="waiter-location-label">Кав’ярня · Гостьовий центр</p>
      {waiterLocation === "GUEST_CENTER" && <div className="waiter-limit-summary" aria-live="polite">
        {guestLimitsError ? <span>{guestLimitsError} <button type="button" onClick={() => setGuestLimitsRetry((value) => value + 1)}>Спробувати ще раз</button></span> : !guestName.trim() ? <span>Введи логін або зареєстроване ім’я гостя, щоб перевірити ліміти.</span> : !guestLimitsLoaded ? <span>Перевіряємо попередні замовлення…</span> : <>
          <span>Закуски: {(guestLimits.GUEST_CENTER_SNACKS ?? 0) + draftLimitUnits("GUEST_CENTER_SNACKS")} / 6</span>
          <span>Коктейлі: {(guestLimits.GUEST_CENTER_COCKTAILS ?? 0) + draftLimitUnits("GUEST_CENTER_COCKTAILS")} / 3</span>
        </>}
        {draftExceedsLimit && <span role="alert">Це замовлення перевищує ліміт для гостя. Зменш кількість позицій.</span>}
      </div>}
      <div className="waiter-category-filters" role="group" aria-label="Фільтр категорій меню">
        {["Усі", "Закуски", "Напої", "Коктейлі"].map((category) => (
          <button
            type="button"
            key={category}
            className={waiterCategory === category ? "active" : ""}
            aria-pressed={waiterCategory === category}
            onClick={() => setWaiterCategory(category)}
          >
            {category}
          </button>
        ))}
      </div>
      <div className="waiter-items">
        {menuLoading ? <div className="staff-menu-message">Завантажуємо меню…</div> : menuError ? (
          <div className="staff-menu-message error" role="alert">
            <span>{menuError}</span>
            <button type="button" onClick={() => setMenuRetry((value) => value + 1)}>Спробувати ще раз</button>
          </div>
        ) : waiterMenuGroups.length === 0 ? <div className="staff-menu-message">Немає доступних позицій у цьому меню.</div> : visibleWaiterMenuGroups.length === 0 ? <div className="staff-menu-message">У цій категорії немає позицій.</div> : visibleWaiterMenuGroups.map((group) => (
          <div className="waiter-menu-category" key={group.category}>
            <h3>{group.category}</h3>
            {group.items.map((item) => (
          <div className="waiter-menu-item" key={item.id}>
            <div className="waiter-menu-description">
              <span>{item.name}</span>
              <small>{item.location === "GUEST_CENTER" ? "Кавʼярня · Гостьовий центр" : "Їдальня"}</small>
              {item.description && <small>{item.description}</small>}
              <small className="menu-allergen-info">{allergenInfo(item.allergens)}</small>
              {item.limitGroup && item.perPersonLimit && <small>Ліміт: {item.perPersonLimit} на людину{(item.limitUnits ?? 1) > 1 ? ` · ${item.limitUnits} одиниць за сет` : ""}</small>}
            </div>
            <div className="waiter-quantity-controls">
              <button
                type="button"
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
                type="button"
                disabled={atLimit(item)}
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
        ))}
      </div>
      <button
        className="button button-dark"
        disabled={
          !guestName.trim() ||
          !Object.values(quantities).some((value) => value > 0) ||
          (hasLimitedSelection && (!guestLimitsLoaded || Boolean(guestLimitsError) || draftExceedsLimit)) ||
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
        <a className="wordmark" href={appPath()}>
          <span className="mark"><img src={appPath("logo-generation.png")} alt="" /></span>
          <span>
            сімейний
            <br />
            <i>вечір</i>
          </span>
        </a>
        <nav className="staff-role-nav">
          <a href={appPath("kitchen")}>Кухня</a>
          <a href={appPath("waiter")}>Офіціанти</a>
          <a href={`${appPath()}?staff`}>Організатор</a>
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
              onKeyDown={(event) => event.key === "Enter" && void authorizeStaff()}
              autoComplete="current-password"
            />
          </label>
          {statusMessage && (
            <div className="staff-message staff-login-error" role="alert">
              {statusMessage}
            </div>
          )}
          <button
            className="button button-dark"
            onClick={() => void authorizeStaff()}
            disabled={!key.trim() || authorizing}
          >
            {authorizing ? "Перевіряємо ключ…" : "Відкрити сторінку"} {!authorizing && <ArrowRight size={16} />}
          </button>
          <small>Вхід зберігається до закриття вкладки або виходу.</small>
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
                window.sessionStorage.removeItem(STAFF_KEY_STORAGE);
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
              <button
                className={section === "reservations" ? "active" : ""}
                onClick={() => {
                  setSection("reservations");
                  setReservationsLoading(true);
                  setStatusMessage("");
                }}
              >
                Їдальня{reservations.length > 0 && <b>{reservations.length}</b>}
              </button>
              <button
                className={section === "menu" ? "active" : ""}
                onClick={() => { setSection("menu"); setStatusMessage(""); }}
              >
                Меню
              </button>
              <button
                className={section === "guests" ? "active" : ""}
                onClick={() => { setSection("guests"); setStatusMessage(""); }}
              >
                Користувачі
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
                    Завантажив(-ла): {photo.guest.fullName}
                    </div>
                    <p>{photo.assignment?.riddleText ?? "Фото без загадки"}</p>
                    {photo.assignment && <p className="staff-photo-answer">
                      Про кого була загадка: {photo.assignment.targetNames.length > 0 ? photo.assignment.targetNames.join(" та ") : "не вказано"}
                    </p>}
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
          {mode === "organizer" && section === "reservations" && (
            <section className="staff-reservations">
              <div className="staff-section-head">
                <h2>Бронювання їдальні</h2>
                <span>Оновлюється кожні 8 секунд</span>
              </div>
              <div className="reservation-stat-grid">
                <article className="reservation-stat">
                  <span>Столів із бронюваннями</span>
                  <strong>{reservationStats.tables}</strong>
                </article>
                <article className="reservation-stat">
                  <span>Гостей у бронюваннях</span>
                  <strong>{reservationStats.guests}</strong>
                </article>
                <article className="reservation-stat">
                  <span>Очікують підтвердження</span>
                  <strong>{reservationStats.pending}</strong>
                </article>
                <article className="reservation-stat">
                  <span>Підтверджено</span>
                  <strong>{reservationStats.confirmed}</strong>
                </article>
              </div>
              {reservationsLoading && reservations.length === 0 ? (
                <div className="staff-empty">Завантажуємо бронювання…</div>
              ) : reservations.length === 0 ? (
                <div className="staff-empty">Активних бронювань поки немає.</div>
              ) : (
                <div className="reservation-list">
                  {reservations.map((reservation) => (
                    <article className="reservation-row" key={reservation.id}>
                      <div className="reservation-guest">
                        <strong>{reservation.guest.displayName}</strong>
                        {reservation.guestNames?.length > 0 && <span>{reservation.guestNames.join(", ")}</span>}
                        {reservation.note && <span>{reservation.note}</span>}
                      </div>
                      <div className="reservation-table-info">
                        <span>{reservation.table.label}</span>
                        <strong><Users size={14} /> {reservation.guests} гостей</strong>
                      </div>
                      <span className={`reservation-status ${reservation.status.toLowerCase()}`}>
                        {reservation.status === "CONFIRMED" ? "Підтверджено" : "Очікує"}
                      </span>
                      <div className="reservation-actions">
                        {reservation.status === "PENDING" && (
                          <button
                            className="reservation-confirm"
                            disabled={reservationActionId === reservation.id}
                            onClick={() => void updateReservationStatus(reservation.id, "CONFIRMED")}
                          >
                            <Check size={14} /> Підтвердити
                          </button>
                        )}
                        <button
                          className="reservation-cancel"
                          disabled={reservationActionId === reservation.id}
                          onClick={() => void updateReservationStatus(reservation.id, "CANCELLED")}
                        >
                          <X size={14} /> Скасувати
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
          {mode === "organizer" && section === "menu" && (
            <section className="staff-reservations">
              <div className="staff-section-head">
                <h2>Стоп-лист меню</h2>
                <span>Недоступні страви не показуються гостям і не приймають замовлення</span>
              </div>
              {menuLoading ? <div className="staff-empty">Завантажуємо меню…</div> : menuError ? (
                <div className="staff-menu-message error" role="alert">{menuError}</div>
              ) : menu.length === 0 ? <div className="staff-empty">Позицій меню поки немає.</div> : (
                <div className="reservation-list">
                  {menu.map((item) => (
                    <article className="reservation-row menu-stop-row" key={item.id}>
                      <div className="reservation-guest">
                        <strong>{item.name}</strong>
                        <span>{item.category}</span>
                      </div>
                      <span className={`reservation-status menu-stop-status ${item.available === false ? "cancelled" : "confirmed"}`}>
                        {item.available === false ? "У стопі" : "Доступна"}
                      </span>
                      <select
                        aria-label={`Локація страви ${item.name}`}
                        value={item.location ?? "DINING_HALL"}
                        onChange={(event) => void updateMenuLocation(item, event.target.value as "GUEST_CENTER" | "DINING_HALL")}
                      >
                        {menuLocations.map((location) => <option key={location.key} value={location.key}>{location.title}</option>)}
                      </select>
                      <button
                        className={`menu-stop-toggle ${item.available === false ? "is-available" : "is-stopped"}`}
                        onClick={() => void toggleMenuAvailability(item)}
                      >
                        {item.available === false ? "Повернути в меню" : "Поставити на стоп"}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
          {mode === "organizer" && section === "guests" && (
            <section className="staff-reservations">
              <div className="staff-section-head">
                <h2>Користувачі</h2>
                <span>Вхід лише за логіном</span>
              </div>
              <form className="guest-create-form" onSubmit={(event) => { event.preventDefault(); void createOrganizerGuest(); }}>
                <label>
                  Логін
                  <input value={guestLogin} onChange={(event) => setGuestLogin(event.target.value.toLowerCase())} minLength={3} maxLength={40} pattern="[a-z0-9._-]+" required placeholder="Наприклад, jbethelite" />
                </label>
                <label>
                  Ім’я
                  <input value={guestFirstName} onChange={(event) => setGuestFirstName(event.target.value)} maxLength={100} required />
                </label>
                <label>
                  Прізвище
                  <input value={guestFamilyName} onChange={(event) => setGuestFamilyName(event.target.value)} maxLength={100} required />
                </label>
                <button className="button button-dark" disabled={guestSaving}>
                  {guestSaving ? "Створюємо…" : "Створити користувача"}
                </button>
              </form>
              {guestsLoading ? <div className="staff-empty">Завантажуємо користувачів…</div> : organizerGuests.length === 0 ? (
                <div className="staff-empty">Користувачів поки немає.</div>
              ) : (
                <div className="reservation-list">
                  {organizerGuests.map((guest) => (
                    <article className="reservation-row guest-account-row" key={guest.id}>
                      <div className="reservation-guest">
                        <strong>{guest.firstName} {guest.familyName}</strong>
                        <span>Логін: <b>{guest.login}</b></span>
                      </div>
                      <span className={`reservation-status ${guest.active ? "confirmed" : "cancelled"}`}>
                        {guest.active ? "Активний" : "Вимкнений"}
                      </span>
                      <button className={`guest-account-toggle ${guest.active ? "is-active" : "is-disabled"}`} onClick={() => void toggleOrganizerGuest(guest)}>
                        {guest.active ? "Вимкнути вхід" : "Увімкнути вхід"}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>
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
  const [dataRetry, setDataRetry] = useState(0);
  const [sending, setSending] = useState(false);
  const [confirmed, setConfirmed] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      fetch(`${API}/orders/table/${encodeURIComponent(token)}`),
      fetch(`${API}/menu/qr`),
    ])
      .then(async ([tableResponse, menuResponse]) => {
        const tableData = await tableResponse.json();
        if (!tableResponse.ok)
          throw new Error(tableData.message || "QR-код не знайдено.");
        if (active) setTable(tableData);
        if (!menuResponse.ok) throw new Error("Меню тимчасово не завантажилося.");
        const menuData = await menuResponse.json() as ApiMenuItem[];
        if (active) {
          setItems(menuData);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Не вдалося завантажити меню.");
      })
      .finally(() => { if (active) setLoading(false); });
    fetch(`${API}/auth/guest/me`, { credentials: "include" })
      .then(async (response) => {
        if (response.ok) {
          const profile = (await response.json()) as { displayName: string; familyName: string | null };
          setName((current) =>
            current.trim() ? current : [profile.displayName, profile.familyName].filter(Boolean).join(" "),
          );
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [token, dataRetry]);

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
        <a className="wordmark" href={appPath()}>
          <span className="mark"><img src={appPath("logo-generation.png")} alt="" /></span>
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
            <button className="button button-dark" onClick={() => setDataRetry((value) => value + 1)}>
              Спробувати ще раз <ArrowRight size={15} />
            </button>
            <a href={appPath()}>На головну</a>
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
            <a className="qr-back" href={`${appPath()}?orders`}>
              Переглянути мої замовлення
            </a>
            <a className="qr-back" href={appPath()}>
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
                Обирай, що до смаку, а ми передамо замовлення до кав’ярні Гостьового центру.
              </p>
            </div>
            {items.length === 0 ? (
              <div className="qr-error">
                <p>{error || "Меню кав’ярні поки не заповнили. Звернись, будь ласка, до персоналу."}</p>
                {error && (
                  <button className="button button-dark" onClick={() => setDataRetry((value) => value + 1)}>
                    Спробувати ще раз <ArrowRight size={15} />
                  </button>
                )}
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
                              <small className="menu-allergen-info">{allergenInfo(item.allergens)}</small>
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
                  <div className="section-kicker">КОМУ ПРИНЕСТИ</div>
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
    window.location.pathname === `${APP_BASE}kitchen`
      ? "kitchen"
      : window.location.pathname === `${APP_BASE}waiter`
        ? "waiter"
        : new URLSearchParams(window.location.search).has("staff")
          ? "organizer"
          : null;
  const [guest, setGuest] = useState(false);
  const [profile, setProfile] = useState<GuestProfile | null>(null);
  const [riddleUnlocked, setRiddleUnlocked] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const loginInputRef = useRef<HTMLInputElement>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [publicMenuOpen, setPublicMenuOpen] = useState(false);
  const [menuLocationView, setMenuLocationView] = useState<"GUEST_CENTER" | "DINING_HALL">("GUEST_CENTER");
  const [publicScheduleOpen, setPublicScheduleOpen] = useState(false);
  const [login, setLogin] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>(
    new URLSearchParams(window.location.search).has("orders")
      ? "orders"
      : "mission",
  );
  const [missionHintIndex, setMissionHintIndex] = useState(() => Math.floor(Math.random() * missionHints.length));
  const [fileName, setFileName] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoSent, setPhotoSent] = useState(false);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhoto[]>([]);
  const [photoReviewStatus, setPhotoReviewStatus] =
    useState<PhotoReviewStatus>("NONE");
  const [riddleSolved, setRiddleSolved] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<GalleryPhoto | null>(null);
  const [selectedPhotoFullUrl, setSelectedPhotoFullUrl] = useState("");
  const [selectedPhotoLoadError, setSelectedPhotoLoadError] = useState("");
  const [downloadingSelectedPhoto, setDownloadingSelectedPhoto] = useState(false);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryError, setGalleryError] = useState("");
  const [galleryRetry, setGalleryRetry] = useState(0);
  const [galleryPage, setGalleryPage] = useState(0);
  const [galleryHasMore, setGalleryHasMore] = useState(true);
  const [galleryLoadingMore, setGalleryLoadingMore] = useState(false);
  const galleryLoadMoreRef = useRef<HTMLDivElement | null>(null);
  const galleryObjectUrlsRef = useRef<string[]>([]);
  const galleryImageControllerRef = useRef<AbortController | null>(null);
  const galleryRequestingRef = useRef(false);
  const [galleryLikePending, setGalleryLikePending] = useState<Set<string>>(() => new Set());
  const [downloadingLikedPhotos, setDownloadingLikedPhotos] = useState(false);

  const [guestOrders, setGuestOrders] = useState<GuestOrder[]>([]);
  const [menuCart, setMenuCart] = useState<Record<string, number>>({});
  const [orderLimits, setOrderLimits] = useState<Record<string, number> | null>(null);
  const [orderLimitsError, setOrderLimitsError] = useState("");
  const [orderLimitsRetry, setOrderLimitsRetry] = useState(0);
  const [orderNote, setOrderNote] = useState("");
  const [orderSending, setOrderSending] = useState(false);
  const [orderSubmitError, setOrderSubmitError] = useState("");
  const [ordersError, setOrdersError] = useState("");
  const [catalog, setCatalog] = useState<ApiMenuItem[] | null>(null);
  const [diningMenuReleased, setDiningMenuReleased] = useState(() => Date.now() >= DINING_MENU_RELEASE_AT);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [scheduleData, setScheduleData] = useState<ScheduleData | null>(null);
  const [guestDirectory, setGuestDirectory] = useState<GuestDirectoryPerson[]>([]);
  const [guestCouples, setGuestCouples] = useState<{ firstName: string; secondName: string }[]>([]);
  const [activeGuestInput, setActiveGuestInput] = useState<number | null>(null);
  const [bookingNames, setBookingNames] = useState<string[]>([""]);
  const [bookingNote, setBookingNote] = useState("");
  const [availableTables, setAvailableTables] = useState<DiningOption[]>(emptyDiningFloor);
  const [mapLoading, setMapLoading] = useState(true);
  const [selectedTable, setSelectedTable] = useState("");
  const [selectedMapTable, setSelectedMapTable] = useState<string | null>(null);
  const [diningMapView, setDiningMapView] = useState<"map" | "list">("map");
  const [seatAssignments, setSeatAssignments] = useState<Record<number, number>>({});
  const [selectedGuestIndex, setSelectedGuestIndex] = useState(0);
  const [bookingError, setBookingError] = useState("");
  const [bookingLoading, setBookingLoading] = useState(false);
  const [reservationDone, setReservationDone] = useState<{
    table: string;
    status: string;
  } | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    if (!loginOpen) return;
    const viewport = window.visualViewport;
    const syncLoginViewport = () => {
      document.documentElement.style.setProperty("--login-vheight", `${viewport?.height ?? window.innerHeight}px`);
      document.documentElement.style.setProperty("--login-vtop", `${viewport?.offsetTop ?? 0}px`);
    };
    syncLoginViewport();
    const focusTimer = window.setTimeout(() => loginInputRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
    viewport?.addEventListener("resize", syncLoginViewport);
    viewport?.addEventListener("scroll", syncLoginViewport);
    window.addEventListener("resize", syncLoginViewport);
    return () => {
      window.clearTimeout(focusTimer);
      viewport?.removeEventListener("resize", syncLoginViewport);
      viewport?.removeEventListener("scroll", syncLoginViewport);
      window.removeEventListener("resize", syncLoginViewport);
      document.documentElement.style.removeProperty("--login-vheight");
      document.documentElement.style.removeProperty("--login-vtop");
    };
  }, [loginOpen]);

  const menuSource = catalog ?? [];
  const cartLimitUnits = Object.entries(menuCart).reduce<Record<string, number>>((totals, [itemId, quantity]) => {
    const item = menuSource.find((entry) => entry.id === itemId);
    if (item?.limitGroup) totals[item.limitGroup] = (totals[item.limitGroup] ?? 0) + quantity * (item.limitUnits ?? 1);
    return totals;
  }, {});
  const limitRemaining = (item: ApiMenuItem) => item.limitGroup && item.perPersonLimit
    ? orderLimits === null ? null : Math.max(0, item.perPersonLimit - (orderLimits[item.limitGroup] ?? 0) - (cartLimitUnits[item.limitGroup] ?? 0))
    : null;
  function openMissionTab() {
    if (tab !== "mission") setMissionHintIndex((current) => {
      const next = Math.floor(Math.random() * (missionHints.length - 1));
      return next >= current ? next + 1 : next;
    });
    setTab("mission");
  }
  const displayMenus = menuLocations.map((location) => ({
    ...location,
    groups: Array.from(new Set(menuSource.filter((item) => (item.location ?? "DINING_HALL") === location.key).map((item) => item.category))).map((category) => ({
      category,
      items: menuSource.filter((item) => (item.location ?? "DINING_HALL") === location.key && item.category === category),
    })),
  }));
  const diningHallTeaserItems = ["Закуски", "Основна страва", "Десерт"].map((category) =>
    menuSource.find((item) => (item.location ?? "DINING_HALL") === "DINING_HALL" && item.category === category),
  ).filter((item): item is ApiMenuItem => Boolean(item));
  const diningHallTeaserCaptions: Record<string, string> = {
    "Закуски": "Маленький початок великого вечора",
    "Основна страва": "Коли навіть найбалакучіші роблять паузу",
    "Десерт": "Покоління змінюються, любов до солодкого — ні...",
  };
  const scheduleItems = scheduleData?.items ?? [
    { id: "welcome", startsAt: "2026-11-07T14:00:00.000Z", title: "Зустрічаємось", description: "Вітання, кава та перші обійми.", location: "Вхід" },
    { id: "dinner", startsAt: "2026-11-07T15:00:00.000Z", title: "За спільним столом", description: "Вечеря і родинні історії.", location: "Їдальня" },
    { id: "activities", startsAt: "2026-11-07T16:30:00.000Z", title: "Знайди свою людину", description: "Час загадок, знайомств і фотозон.", location: "Велика зала" },
    { id: "music", startsAt: "2026-11-07T18:00:00.000Z", title: "Музика, танці, спогади", description: "Вечір продовжується — не поспішай.", location: "Велика зала" },
  ];
  let previousScheduleLocation: string | null = null;
  const displaySchedule = scheduleItems.map((item) => {
    const location = item.location && item.location !== previousScheduleLocation ? item.location : null;
    previousScheduleLocation = item.location;
    return [
      new Date(item.startsAt).toLocaleTimeString("uk-UA", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Kyiv",
      }),
      item.title,
      item.description ?? "",
      location,
    ] as [string, string, string, string | null];
  });
  const cafeHoursText = scheduleData?.cafeHours
    ? `${scheduleData.cafeHours.openAt} — ${scheduleData.cafeHours.closeAt}`
    : "16:00 — 21:00";

  useEffect(() => {
    fetch(`${API}/auth/guest/me`, { credentials: "include" })
      .then(async (response) => {
        if (response.ok) {
          const data = (await response.json()) as GuestProfile;
          setProfile(data);
          setRiddleUnlocked(data.riddleUnlocked);
          setBookingNames((current) => current.length === 1 && !current[0] ? [guestFullName(data)] : current);
          setGuest(true);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!guest || riddleUnlocked) return;
    let active = true;
    let timer = 0;
    const refreshAtRelease = async () => {
      const delay = RIDDLE_UNLOCK_AT - Date.now();
      if (delay > 0) {
        timer = window.setTimeout(refreshAtRelease, delay);
        return;
      }
      try {
        const response = await fetch(`${API}/auth/guest/me`, { credentials: "include" });
        if (response.ok) {
          const data = await response.json() as GuestProfile;
          if (active && data.riddleUnlocked) {
            setProfile(data);
            setRiddleUnlocked(true);
            return;
          }
        }
      } catch {
        // Retry shortly if the API is briefly unavailable at release time.
      }
      if (active) timer = window.setTimeout(refreshAtRelease, 15000);
    };
    void refreshAtRelease();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [guest, riddleUnlocked]);

  useEffect(() => {
    const controller = new AbortController();
    galleryRequestingRef.current = true;
    let active = true;
    setCatalogLoading(true);
    fetch(`${API}/menu`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Меню тимчасово не завантажилося.");
        const data = await response.json() as ApiMenuItem[];
        if (active) {
          setCatalog(data);
          setCatalogError("");
        }
      })
      .catch((error) => {
        if (active && !controller.signal.aborted) {
          setCatalogError(error instanceof Error ? error.message : "Не вдалося завантажити меню.");
        }
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [catalogRetry]);

  useEffect(() => {
    if (diningMenuReleased) return;
    const timer = window.setTimeout(() => {
      setDiningMenuReleased(true);
      setCatalogRetry((value) => value + 1);
    }, Math.max(0, DINING_MENU_RELEASE_AT - Date.now()));
    return () => window.clearTimeout(timer);
  }, [diningMenuReleased]);

  useEffect(() => {
    fetch(`${API}/schedule`)
      .then(async (response) => {
        if (response.ok)
          setScheduleData((await response.json()) as ScheduleData);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const imageController = new AbortController();
    galleryImageControllerRef.current = imageController;
    setGalleryPhotos([]);
    setGalleryPage(0);
    setGalleryHasMore(true);
    return () => {
      imageController.abort();
      if (galleryImageControllerRef.current === imageController) {
        galleryImageControllerRef.current = null;
      }
      galleryObjectUrlsRef.current.forEach(URL.revokeObjectURL);
      galleryObjectUrlsRef.current = [];
    };
  }, [guest, tab, galleryRetry]);

  useEffect(() => {
    if (!guest || tab !== "gallery") return;
    const controller = new AbortController();
    if (galleryPage === 0) setGalleryLoading(true);
    else setGalleryLoadingMore(true);
    setGalleryError("");
    (async () => {
      try {
        const response = await fetch(`${API}/photos?offset=${galleryPage * 6}`, {
          credentials: "include",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(response.status === 401 ? "Сесія завершилася. Увійди ще раз." : "Не вдалося завантажити галерею.");
        const result = (await response.json()) as { photos: GalleryPhoto[]; hasMore: boolean };
        if (!controller.signal.aborted) {
          setGalleryPhotos((current) => galleryPage === 0 ? result.photos : [...current, ...result.photos]);
          setGalleryHasMore(result.hasMore);
          // Show the cards as soon as their metadata arrives. Fetch each image
          // independently so one slow file doesn't hold the gallery back.
          for (const photo of result.photos) {
            const imageSignal = galleryImageControllerRef.current?.signal;
            void (async () => {
              try {
                const image = await fetch(`${API}/photos/${photo.id}/file?variant=preview`, {
                  credentials: "include",
                  // Page changes abort the metadata request for the previous
                  // page, but images from that page should finish loading.
                  signal: imageSignal,
                });
                if (!image.ok) throw new Error("Не вдалося завантажити фото.");
                const url = URL.createObjectURL(await image.blob());
                if (imageSignal?.aborted) {
                  URL.revokeObjectURL(url);
                  return;
                }
                galleryObjectUrlsRef.current.push(url);
                setGalleryPhotos((current) => current.map((item) => item.id === photo.id ? { ...item, fileUrl: url } : item));
              } catch {
                // Leave the photo skeleton visible; the card and its details
                // remain usable while other images continue loading.
              }
            })();
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setGalleryError(error instanceof Error ? error.message : "Не вдалося завантажити галерею.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setGalleryLoading(false);
          setGalleryLoadingMore(false);
        }
        galleryRequestingRef.current = false;
      }
    })();
    return () => controller.abort();
  }, [guest, tab, galleryRetry, galleryPage]);

  useEffect(() => {
    if (tab !== "gallery" || galleryLoading || galleryLoadingMore || !galleryHasMore || galleryPhotos.length === 0 || galleryError) return;
    const target = galleryLoadMoreRef.current;
    if (!target) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        if (!galleryRequestingRef.current) {
          galleryRequestingRef.current = true;
          setGalleryPage((page) => page + 1);
        }
      }
    }, { rootMargin: "1000px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [tab, galleryLoading, galleryLoadingMore, galleryHasMore, galleryPhotos.length, galleryError, galleryPage]);

  useEffect(() => {
    if (!guest) {
      setPhotoReviewStatus("NONE");
      setRiddleSolved(false);
      return;
    }
    let active = true;
    const loadStatus = async () => {
      try {
        const response = await fetch(`${API}/photos/mine`, {
          credentials: "include",
        });
        if (!response.ok) return;
        const data = (await response.json()) as { status: PhotoReviewStatus; hasSolved?: boolean };
        if (active) {
          setPhotoReviewStatus(data.status);
          setRiddleSolved(Boolean(data.hasSolved));
          if (data.status === "REJECTED") {
            setPhotoSent(false);
            setFileName("");
          }
        }
      } catch {
        /* keep the last known review status */
      }
    };
    void loadStatus();
    const timer = window.setInterval(loadStatus, 8000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadStatus();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [guest, tab]);

  useEffect(() => {
    if (!selectedPhoto) return;
    const controller = new AbortController();
    let objectUrl = "";
    setSelectedPhotoFullUrl("");
    setSelectedPhotoLoadError("");
    void fetch(`${API}/photos/${selectedPhoto.id}/file`, { credentials: "include", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Не вдалося завантажити оригінал фото. Спробуйте ще раз.");
        objectUrl = URL.createObjectURL(await response.blob());
        if (!controller.signal.aborted) setSelectedPhotoFullUrl(objectUrl);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setSelectedPhotoLoadError(error instanceof Error ? error.message : "Не вдалося завантажити оригінал фото.");
      });
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedPhoto(null);
    };
    document.addEventListener("keydown", closeOnEscape);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = "";
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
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

  useEffect(() => {
    if (!guest || tab !== "menu") return;
    let active = true;
    setOrderLimits(null);
    setOrderLimitsError("");
    void fetch(`${API}/orders/limits`, { credentials: "include" })
      .then(async (response) => {
        const data = await response.json() as Record<string, number> & { message?: string };
        if (!response.ok) throw new Error(data.message || "Не вдалося перевірити використані ліміти.");
        if (active) setOrderLimits(data);
      })
      .catch((err) => {
        if (!active) return;
        setOrderLimitsError(err instanceof Error ? err.message : "Не вдалося перевірити використані ліміти.");
      });
    return () => { active = false; };
  }, [guest, tab, orderLimitsRetry]);

  useEffect(() => {
    if (!guest || tab !== "reservation") return;
    let active = true;
    void fetch(`${API}/reservations/guests`, { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Не вдалося завантажити список гостей.");
        return await response.json() as { people: GuestDirectoryPerson[]; couples: { firstName: string; secondName: string }[] };
      })
      .then(({ people, couples }) => {
        if (!active) return;
        setGuestDirectory(people);
        setGuestCouples(couples);
        const profileName = profile ? guestFullName(profile) : "";
        setBookingNames((current) => current.length === 1 && !current[0] && profileName
          ? [profileName]
          : current);
        if (profileName) {
          const partner = couples.find((pair) => pair.firstName === profileName || pair.secondName === profileName);
          if (partner) setBookingNames((current) => current.includes(profileName)
            ? current.includes(partner.firstName === profileName ? partner.secondName : partner.firstName)
              ? current
              : [...current, partner.firstName === profileName ? partner.secondName : partner.firstName]
            : current);
        }
      })
      .catch(() => { if (active) setGuestDirectory([]); });
    return () => { active = false; };
  }, [guest, tab, profile?.displayName, profile?.familyName]);

  useEffect(() => {
    if (!guest || tab !== "reservation") return;
    void loadDiningMap();
  }, [guest, tab]);

  async function enter() {
    if (!/^[a-z0-9._-]{3,40}$/i.test(login.trim())) {
      setError("Введіть логін довжиною від 3 до 40 символів.");
      return;
    }
    setAuthLoading(true);
    setError("");
    try {
      const response = await fetch(`${API}/auth/guest/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.message ||
            "Не вдалося увійти. Перевірте логін або зверніться до організатора.",
        );
      setProfile(data as GuestProfile);
      setRiddleUnlocked((data as GuestProfile).riddleUnlocked);
      setBookingNames([guestFullName(data as GuestProfile)]);
      setGuest(true);
      setLoginOpen(false);
      setTab(
        new URLSearchParams(window.location.search).has("orders")
          ? "orders"
          : "mission",
      );
      setLogin("");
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
    setRiddleUnlocked(false);
    setFileName("");
    setMobileMenu(false);
    window.scrollTo(0, 0);
  }

  async function toggleGalleryLike(photoId: string) {
    if (galleryLikePending.has(photoId)) return;
    setGalleryLikePending((current) => new Set(current).add(photoId));
    try {
      const response = await fetch(`${API}/photos/${photoId}/like`, { method: "POST", credentials: "include" });
      const data = await response.json() as { likedByMe: boolean; likeCount: number; message?: string };
      if (!response.ok) throw new Error(data.message || "Не вдалося оновити вподобання.");
      setGalleryPhotos((current) => current.map((photo) => photo.id === photoId ? { ...photo, ...data } : photo));
      setSelectedPhoto((current) => current?.id === photoId ? { ...current, ...data } : current);
    } catch (error) {
      setGalleryError(error instanceof Error ? error.message : "Не вдалося оновити вподобання.");
    } finally {
      setGalleryLikePending((current) => {
        const next = new Set(current);
        next.delete(photoId);
        return next;
      });
    }
  }

  async function downloadLikedPhotos() {
    const liked = galleryPhotos.filter((photo) => photo.likedByMe && photo.fileUrl);
    if (!liked.length || downloadingLikedPhotos) return;
    setDownloadingLikedPhotos(true);
    setGalleryError("");
    try {
      const files = await Promise.all(liked.map(async (photo, index) => {
        const response = await fetch(`${API}/photos/${photo.id}/file`, { credentials: "include" });
        if (!response.ok) throw new Error("Не вдалося завантажити одне з фото.");
        const blob = await response.blob();
        const extension = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
        return { name: `family-night-${String(index + 1).padStart(2, "0")}.${extension}`, data: new Uint8Array(await blob.arrayBuffer()), date: new Date(photo.submittedAt) };
      }));
      const url = URL.createObjectURL(createZip(files));
      const link = document.createElement("a");
      link.href = url;
      link.download = "family-night-liked-photos.zip";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (error) {
      setGalleryError(error instanceof Error ? error.message : "Не вдалося підготувати архів фото.");
    } finally {
      setDownloadingLikedPhotos(false);
    }
  }

  async function downloadSelectedPhoto() {
    if (!selectedPhoto || downloadingSelectedPhoto) return;
    setDownloadingSelectedPhoto(true);
    setSelectedPhotoLoadError("");
    try {
      const response = await fetch(`${API}/photos/${selectedPhoto.id}/file`, { credentials: "include" });
      if (!response.ok) throw new Error("Не вдалося завантажити оригінал фото. Спробуйте ще раз.");
      const blob = await response.blob();
      const extension = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `simейний-вечір-${selectedPhoto.id}.${extension}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (error) {
      setSelectedPhotoLoadError(error instanceof Error ? error.message : "Не вдалося завантажити оригінал фото.");
    } finally {
      setDownloadingSelectedPhoto(false);
    }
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
      const data = await response.json() as { status: PhotoReviewStatus; addedToGallery?: boolean; message?: string };
      if (!response.ok)
        throw new Error(data.message || "Не вдалося завантажити фото.");
      setPhotoSent(true);
      setPhotoReviewStatus(data.status);
      if (data.status === "APPROVED") setRiddleSolved(true);
      setPhotoFile(null);
      setFileName("");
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

  async function loadDiningMap() {
    setMapLoading(true);
    setBookingError("");
    try {
      const response = await fetch(`${API}/reservations/availability`, {
        credentials: "include",
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Не вдалося перевірити столи.");
      setAvailableTables(data as DiningOption[]);
      if (!data.length) setBookingError("Схема столів недоступна. Перевірте, чи застосована міграція БД.");
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : "Не вдалося завантажити схему столів.");
    } finally {
      setMapLoading(false);
    }
  }

  async function submitWebsiteOrder() {
      if (!riddleUnlocked) {
      setOrderSubmitError("Самостійне замовлення на сайті відкриється 19 грудня об 11:00.");
      return;
    }
      if (menuLocationView !== "GUEST_CENTER") {
        setOrderSubmitError("Замовлення їжі в їдальні недоступні.");
        return;
      }
    const items = Object.entries(menuCart).filter(([, quantity]) => quantity > 0).map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
    if (!items.length) return;
    setOrderSending(true);
    setOrderSubmitError("");
    try {
      const response = await fetch(`${API}/orders/website`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location: menuLocationView, note: orderNote, items }),
      });
      const data = await response.json() as { message?: string };
      if (!response.ok) {
        throw new Error(typeof data.message === "string" ? data.message : "Не вдалося оформити замовлення.");
      }
      setMenuCart({});
      setOrderNote("");
      setTab("orders");
    } catch (err) {
      setOrderSubmitError(err instanceof Error ? err.message : "Сервер наразі недоступний.");
    } finally {
      setOrderSending(false);
    }
  }

  function assignSeat(seatNumber: number) {
    const table = availableTables.find((item) => item.id === selectedMapTable);
    if (!table || (table.seats[seatNumber - 1]?.guestName && !table.seats[seatNumber - 1]?.mine)) return;
    const next = { ...seatAssignments };
    const currentSeat = Number(Object.entries(next).find(([, guestIndex]) => guestIndex === selectedGuestIndex)?.[0]);
    if (currentSeat === seatNumber) {
      delete next[seatNumber];
      setSeatAssignments(next);
      return;
    }
    if (currentSeat) delete next[currentSeat];
    delete next[seatNumber];
    next[seatNumber] = selectedGuestIndex;
    setSeatAssignments(next);
    const seated = new Set(Object.values(next));
    const nextGuest = bookingNames.findIndex((_, index) => !seated.has(index));
    if (nextGuest >= 0) setSelectedGuestIndex(nextGuest);
  }

  function removeBookingGuest(guestIndex: number) {
    setBookingNames((current) => current.filter((_, index) => index !== guestIndex));
    setSeatAssignments((current) => Object.fromEntries(Object.entries(current)
      .filter(([, assigned]) => assigned !== guestIndex)
      .map(([seat, assigned]) => [seat, assigned > guestIndex ? assigned - 1 : assigned])));
    setSelectedGuestIndex((current) => Math.max(0, current > guestIndex ? current - 1 : current));
  }

  function bookingPerson(identifier: string) {
    const key = normalizeGuestText(identifier);
    if (!key) return null;
    const exact = guestDirectory.filter((person) => normalizeGuestText(person.login) === key || normalizeGuestText(person.fullName) === key);
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) return null;
    const firstNameMatches = guestDirectory.filter((person) => normalizeGuestText(person.firstName) === key);
    return firstNameMatches.length === 1 ? firstNameMatches[0] : null;
  }

  const bookingSelectionsValid = bookingNames.length > 0 && bookingNames.length <= 10 &&
    bookingNames.every((name) => bookingPerson(name) !== null) &&
    new Set(bookingNames.map((name) => bookingPerson(name)?.id)).size === bookingNames.length;

  function selectBookingGuest(guestIndex: number, guestName: string) {
    setBookingNames((current) => {
      const next = current.map((item, index) => index === guestIndex ? guestName : item);
      const couple = guestCouples.find((pair) => pair.firstName === guestName || pair.secondName === guestName);
      if (!couple) return next;
      const partner = couple.firstName === guestName ? couple.secondName : couple.firstName;
      if (next.includes(partner)) return next;
      const emptyIndex = next.findIndex((name, index) => index !== guestIndex && !name);
      if (emptyIndex >= 0) next[emptyIndex] = partner;
      else if (next.length < 10) next.push(partner);
      return next;
    });
  }

  async function bookDiningTable() {
    if (!selectedTable || !profile) return;
    if (!bookingSelectionsValid) {
      setBookingError("Вкажіть логін або ім’я та прізвище зареєстрованого гостя для кожного місця.");
      return;
    }
    const seatNumbers = bookingNames.map((_, index) => Number(Object.entries(seatAssignments).find(([, assignedGuest]) => assignedGuest === index)?.[0]));
    if (seatNumbers.some((seat) => !Number.isInteger(seat))) {
      setBookingError("Оберіть окреме місце для кожної людини за столом.");
      return;
    }
    setBookingLoading(true);
    setBookingError("");
    try {
      const response = await fetch(`${API}/reservations`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableId: selectedTable,
          guests: bookingNames.length,
          guestNames: bookingNames.map((name) => name.trim()),
          seatNumbers,
          note: bookingNote,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Не вдалося створити бронювання.");
      setReservationDone({
        table: data.table.label,
        status: data.status,
      });
      setSelectedTable("");
      setSelectedMapTable(null);
      setSeatAssignments({});
      setBookingNames([guestFullName(profile)]);
      setBookingNote("");
      void loadDiningMap();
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
          const data = await response.json() as GuestProfile;
          setProfile(data);
          setRiddleUnlocked(data.riddleUnlocked);
          setGuest(true);
          return;
        }
      } catch {
        /* Show the login form if the saved session cannot be restored. */
      }
      setProfile(null);
    }
    setLoginOpen(true);
  };

  if (qrToken) return <QROrderPage token={qrToken} />;
  if (staffMode) return <StaffPortal mode={staffMode} />;
  const hasSolvedRiddle = riddleSolved || photoReviewStatus === "APPROVED";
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
              <span className="mark"><img src={appPath("logo-generation.png")} alt="" /></span>
              <span>
                сімейний
                <br />
                <i>вечір</i>
              </span>
            </a>
            <nav
              className={mobileMenu ? "nav open" : "nav"}
            >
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
              <LockKeyhole size={15} /> {profile ? "До кабінету" : "Увійти за логіном"}
            </button>
            <button
              className="icon-button mobile-toggle"
              onClick={() => setMobileMenu(!mobileMenu)}
              aria-label="Відкрити меню"
              aria-expanded={mobileMenu}
            >
              {mobileMenu ? <X size={21} /> : <MenuIcon size={21} />}
            </button>
          </header>

          <main id="top">
            <section className="hero">
              <div className="hero-copy">
                <div className="eyebrow">
                  <span className="eyebrow-dot" /> РОДИННА ЗУСТРІЧ · 2027
                </div>
                <h1>
                  <em>Сила</em> поколінь
                  <br />у гармонії.
                </h1>
                <p className="hero-lede">
                  Вечір про те, як різні покоління в Бетелі підтримують одне
                  одного, діляться досвідом і творять спільну історію.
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
                      Відчути атмосферу<small>дивитися запрошення · 2:12</small>
                    </span>
                  </button>
                </div>
                <div className="hero-meta">
                  <MapPin size={15} />
                  <span>Гостьовий центр</span>
                  <span className="meta-sep">·</span>
                  <span>Бетель</span>
                </div>
              </div>
              <div className="hero-art">
                <div className="hero-image" style={{ backgroundImage: `url("${appPath("bethel-team-photo.jpg")}")` }} />
                <div className="image-wash" />
                <div className="sun-disc" />
                <div className="hero-stamp">
                  <span>СИЛА</span>
                  <em>поколінь</em>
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
                <Clock3 size={16} /> ДЕНЬ ЗУСТРІЧІ <span>11:00 — 21:00</span>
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
                {!diningMenuReleased ? diningMenuTeasers.map((item, index) => (
                  <article className={`menu-card${index === 1 ? " menu-card-cream" : index === 2 ? " menu-card-olive" : ""}`} key={item.title}>
                    <span className="menu-number">0{index + 1} — {item.title.toLocaleUpperCase("uk-UA")}</span>
                    <span className="dish-name">Скоро дізнаєшся</span>
                    <span className="dish-desc">{item.text}</span>
                    <span className="dish-doodle">{["✳︎", "✿", "❋"][index % 3]}</span>
                  </article>
                )) : diningHallTeaserItems.map((item, index) => (
                  <article className={`menu-card${index === 1 ? " menu-card-cream" : index === 2 ? " menu-card-olive" : ""}`} key={item.id}>
                    <span className="menu-number">0{index + 1} — {item.category.toLocaleUpperCase("uk-UA")}</span>
                    <span className="dish-name">{item.name}</span>
                    <span className="dish-desc">{diningHallTeaserCaptions[item.category] ?? item.description}</span>
                    <span className="dish-doodle">{["✳︎", "✿", "❋"][index % 3]}</span>
                  </article>
                ))}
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
                {profile ? "До кабінету" : "Заходь за логіном"} <ArrowRight size={16} />
              </button>
            </section>
          </main>
          <footer className="footer">
            <a className="wordmark" href="#top">
              <span className="mark"><img src={appPath("logo-generation.png")} alt="" /></span>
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
              <span className="mark"><img src={appPath("logo-generation.png")} alt="" /></span>
              <span>
                сімейний
                <br />
                <i>вечір</i>
              </span>
            </a>
            <div className="side-label">ТВОЯ ЗУСТРІЧ</div>
            <button
              className={tab === "mission" ? "side-link active" : "side-link"}
              onClick={openMissionTab}
            >
              <Sparkles size={17} /> Твоє завдання
              {tab === "mission" && <span className="side-dot" />}
            </button>
            <button
              className={tab === "gallery" ? "side-link active" : "side-link"}
              onClick={() => {
                setGalleryError("");
                if (tab === "gallery") {
                  setGalleryLoading(true);
                  setGalleryRetry((value) => value + 1);
                } else if (galleryPhotos.length === 0) setGalleryLoading(true);
                setTab("gallery");
              }}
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
              <CalendarDays size={17} /> Бронювання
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
              <span>Гостьовий центр · 11:00</span>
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
              <div className="mobile-brand wordmark" aria-label="Сімейний вечір">
                <span className="mark">
                  <img src={appPath("logo-generation.png")} alt="" />
                </span>
                <span>
                  сімейний
                  <br />
                  <i>вечір</i>
                </span>
              </div>
              <span className="guest-date">СУБОТА · ДЕНЬ ЗУСТРІЧІ</span>
              <div className="guest-account">
                <span className="guest-account-name">{profile?.firstName} {profile?.familyName}</span>
                <button
                  className="avatar"
                  title={profile ? `${profile.firstName} ${profile.familyName ?? ""}`.trim() : "Гість"}
                >
                  {profile?.displayName?.slice(0, 1) ?? "Г"}
                </button>
              </div>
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
                onClick={openMissionTab}
              >
                <Sparkles size={15} />
                Завдання
              </button>
              <button
                className={tab === "gallery" ? "active" : ""}
                onClick={() => {
                  setGalleryError("");
                  if (tab === "gallery") {
                    setGalleryLoading(true);
                    setGalleryRetry((value) => value + 1);
                  } else if (galleryPhotos.length === 0) setGalleryLoading(true);
                  setTab("gallery");
                }}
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
                Бронювання
              </button>
              <button
                className={tab === "orders" ? "active" : ""}
                onClick={() => setTab("orders")}
              >
                <History size={15} />
                Замовлення
              </button>
            </nav>
            <div className="guest-content" key={tab}>
              {tab === "mission" && !riddleUnlocked && (
                <section className="riddle-waiting">
                  <div className="riddle-waiting-icon"><LockKeyhole size={24} /></div>
                  <div className="section-kicker">ТВОЄ ОСОБИСТЕ ЗАВДАННЯ</div>
                  <h1>Загадка відкриється <em>19 грудня об 11:00.</em></h1>
                  <div className="riddle-waiting-explainer">
                    <div className="riddle-waiting-explainer-heading"><Sparkles size={15} /><span>ЩО ТАКЕ ЗАГАДКА</span></div>
                    <p>Це коротка загадка про людину або пару з нашої родини. Розгадай її й знайди їх на зустрічі. Зроби з ними спільне фото у фотозоні Гостьового центру. <br />Виконай завдання й отримай не лише теплий спогад, а й особливий солодкий приз у барі кав'ярні — маленьку подорож у дитинство зі смаком ностальгії!</p>
                  </div>
                  <div className="riddle-waiting-before">
                    <div className="section-kicker">А ДО ТОГО ЧАСУ</div>
                    <p>Переглянь меню й програму або забронюй місце в їдальні.</p>
                  </div>
                  <div className="riddle-waiting-actions">
                    <button type="button" onClick={() => setTab("menu")}><Coffee size={18} /> Меню <ArrowRight size={16} /></button>
                    <button type="button" onClick={() => setTab("program")}><Clock3 size={18} /> Програма <ArrowRight size={16} /></button>
                    <button type="button" onClick={() => setTab("reservation")}><CalendarDays size={18} /> Забронювати стіл <ArrowRight size={16} /></button>
                  </div>
                </section>
              )}
              {tab === "mission" && riddleUnlocked && (
                <>
                  <div className="welcome-line">
                    <div>
                      <div className="section-kicker">
                        {hasSolvedRiddle ? "НОВІ СПІЛЬНІ МОМЕНТИ" : "ТВОЄ ОСОБИСТЕ ЗАВДАННЯ"}
                      </div>
                      <h1>
                        Привіт,{" "}
                        <em>
                          {profile?.displayName?.split(" ")[0] ?? "свій"}.
                        </em>
                      </h1>
                    </div>
                    <span className="mission-badge">
                      <Sparkles size={15} /> {hasSolvedRiddle ? "ЗАГАДКУ РОЗГАДАНО" : "ТВОЯ ЗАГАДКА"}
                    </span>
                  </div>
                  <div className={`mission-layout${hasSolvedRiddle ? " mission-solved" : ""}`}>
                    {!hasSolvedRiddle && <article className="riddle-card">
                      <div className="riddle-top">
                        <span>ЗНАЙДИ СВОЮ ЛЮДИНУ</span>
                      </div>
                      <div className="shadow-portrait" role="img" aria-label={profile?.assignment?.targetKind === "SIBLINGS" ? "Силуети двох осіб" : profile?.assignment?.targetKind === "COUPLE" ? "Силуети чоловіка та жінки" : "Силует однієї людини"}>
                        <div className="portrait-halo" />
                        {profile?.assignment?.targetKind === "SIBLINGS" ? (
                          <div className="portrait-pair siblings-pair" aria-hidden="true">
                            <img src={appPath("bust-in-silhouette-svgrepo-com.svg")} alt="" />
                            <img src={appPath("bust-in-silhouette-svgrepo-com.svg")} alt="" />
                          </div>
                        ) : profile?.assignment?.targetKind === "COUPLE" ? (
                          <div className="portrait-pair" aria-hidden="true">
                            <img src={appPath("couple-portrait-with-frame-svgrepo-com.svg")} alt="" />
                          </div>
                        ) : (
                          <div className="portrait-single" aria-hidden="true">
                            <img src={appPath("bust-in-silhouette-svgrepo-com.svg")} alt="" />
                          </div>
                        )}
                        <span className="portrait-label">
                          {profile?.assignment?.targetKind === "SIBLINGS"
                            ? "2 особи"
                            : profile?.assignment?.targetKind === "COUPLE"
                              ? "Пара"
                              : "Одна особа"}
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
                    </article>}
                    <div className="mission-aside">
                      {!hasSolvedRiddle && <div className="mission-note">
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
                      </div>}
                      <div className="upload-card">
                        <div className="upload-title">
                          <Camera size={18} />
                          <span>{hasSolvedRiddle ? "Зберігай спільні моменти" : "Ваша спільна світлина"}</span>
                        </div>
                          {hasSolvedRiddle ? (
                            <>
                              <div className="photo-feedback approved">
                                <Check size={19} />
                                <div>
                                  <strong>Загадку розгадано — час створювати нові спільні моменти!</strong>
                                  <span>Фотографуй теплі миті вечора й додавай їх до галереї — вони з’являться одразу, без перевірки.<br/><b>А на барі кав’ярні на тебе чекає приз за правильну відгадку!</b></span>
                                </div>
                              </div>
                              <label className="upload-drop upload-drop-compact">
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={(event) => {
                                    const selected = event.target.files?.[0] ?? null;
                                    setUploadError("");
                                    setPhotoSent(false);
                                    if (selected && selected.size > 15 * 1024 * 1024) {
                                      setPhotoFile(null);
                                      event.target.value = "";
                                      setUploadError("Фото має бути не більше 15 МБ.");
                                      return;
                                    }
                                    setPhotoFile(selected);
                                    setFileName(selected?.name || "");
                                  }}
                                />
                                {fileName && !photoFile ? <><Check size={20} /><strong>{fileName}</strong></> : <><span className="upload-plus">+</span><strong>{photoFile?.name || "Додай ще один спільний момент"}</strong><small>JPG, PNG або WebP · до 15 МБ</small></>}
                                <span className="button button-dark upload-button">{photoFile ? "Замінити фото" : "Обрати фото"}</span>
                              </label>
                              <button className="submit-photo" disabled={!photoFile || uploadLoading} onClick={submitPhoto}>
                                {uploadLoading ? "Додаємо до галереї…" : photoSent ? "Додано до галереї ✓" : "Додати фото до галереї"} <ArrowRight size={16} />
                              </button>
                              {uploadError && <p className="form-error">{uploadError}</p>}
                              <p className="upload-privacy"><LockKeyhole size={12} /> Фото побачать лише гості вечора</p>
                            </>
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
                      {!hasSolvedRiddle && <div className="hint-card">
                        <span>МАЛЕНЬКА ПІДКАЗКА</span>
                        <p aria-live="polite">{missionHints[missionHintIndex]}</p>
                        <Sparkles size={17} />
                      </div>}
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
                  <div className="gallery-actions">
                    <button
                      type="button"
                      className="button button-dark gallery-download-favorites"
                      disabled={downloadingLikedPhotos || galleryPhotos.every((photo) => !photo.likedByMe || !photo.fileUrl)}
                      onClick={() => void downloadLikedPhotos()}
                    >
                      <Download size={16} /> {downloadingLikedPhotos ? "Готуємо архів…" : `Завантажити вподобані (${galleryPhotos.filter((photo) => photo.likedByMe).length})`}
                    </button>
                  </div>
                  {galleryError && (
                    <div className="load-error" role="alert">
                      <span>{galleryError}</span>
                      <button onClick={() => {
                        setGalleryError("");
                        setGalleryLoading(true);
                        setGalleryRetry((value) => value + 1);
                      }}>Спробувати ще раз</button>
                    </div>
                  )}
                  <div className="gallery-grid" aria-busy={galleryLoading}>
                    {galleryLoading && galleryPhotos.length === 0
                      ? Array.from({ length: 6 }, (_, index) => (
                          <article
                            className="gallery-skeleton"
                            key={`gallery-skeleton-${index}`}
                            aria-hidden="true"
                          >
                            <div className="skeleton-photo" />
                            <div className="skeleton-line skeleton-meta" />
                            <div className="skeleton-line skeleton-title" />
                          </article>
                        ))
                      : galleryPhotos.map((photo, i) => (
                      <article className="gallery-card" key={`${photo.id}-${i}`}>
                        <button
                          type="button"
                          className="gallery-photo"
                          aria-busy={!photo.fileUrl}
                          onClick={() => setSelectedPhoto(photo)}
                          aria-label={`Відкрити фото ${i + 1} на весь екран`}
                        >
                          {photo.fileUrl && <>
                            <span className="gallery-photo-backdrop" style={{ backgroundImage: `url(${photo.fileUrl})` }} aria-hidden="true" />
                            <img className="gallery-photo-image" src={photo.fileUrl} alt="" aria-hidden="true" />
                          </>}
                          {!photo.fileUrl && <span className="gallery-photo-skeleton" aria-hidden="true" />}
                          <span className="gallery-index">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span className="gallery-open-hint">
                            <Image size={15} /> Переглянути
                          </span>
                        </button>
                        <button
                          type="button"
                          className={`gallery-like-button${photo.likedByMe ? " liked" : ""}`}
                          aria-label={photo.likedByMe ? "Прибрати вподобання" : "Вподобати фото"}
                          aria-pressed={photo.likedByMe}
                          disabled={galleryLikePending.has(photo.id)}
                          onClick={() => void toggleGalleryLike(photo.id)}
                        >
                          <Heart size={16} fill={photo.likedByMe ? "currentColor" : "none"} />
                          <span>{photo.likeCount}</span>
                        </button>
                        <div className="gallery-caption">
                          <span>
                            {photo.guest.displayName} ·{" "}
                            {new Date(photo.submittedAt).toLocaleDateString(
                              "uk-UA",
                            )}
                          </span>
                          {photo.caption && <div className="gallery-photo-note"><span className="gallery-caption-kicker is-caption">Підпис до фото</span><p>{photo.caption}</p></div>}
                          {(photo.riddles?.length ? photo.riddles : photo.assignment ? [photo.assignment] : []).length > 0 ? (
                            <div className="gallery-riddles">
                              {(photo.riddles?.length ? photo.riddles : photo.assignment ? [photo.assignment] : []).map((riddle, riddleIndex) => (
                                <div className="gallery-riddle" key={`${photo.id}-riddle-${riddleIndex}`}>
                                  <span className="gallery-riddle-number">ЗАГАДКА {String(riddleIndex + 1).padStart(2, "0")}</span>
                                  <p>{riddle.riddleText}</p>
                                  {riddle.targetNames.length > 0 && <span className="gallery-riddle-target">Про кого: <strong>{riddle.targetNames.join(" та ")}</strong></span>}
                                </div>
                              ))}
                            </div>
                          ) : !photo.caption ? <span className="gallery-caption-kicker is-memory">Спільний момент</span> : null}
                        </div>
                      </article>
                    ))}
                  </div>
                  {!galleryLoading && !galleryError && galleryPhotos.length > 0 && galleryHasMore && (
                    <div ref={galleryLoadMoreRef} aria-hidden="true" style={{ height: 1 }} />
                  )}
                  {galleryLoadingMore && <div className="gallery-note">Завантажуємо ще фото…</div>}
                  {!galleryLoading && !galleryError && galleryPhotos.length === 0 && (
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
                  <div className="welcome-line menu-welcome-line">
                    <div>
                      <div className="section-kicker">
                        ДВА МІСЦЯ · ДВА МЕНЮ
                      </div>
                      <h1>
                        Смак <em>зустрічі.</em>
                      </h1>
                    </div>
                    <img
                      className="menu-brand-logo"
                      src={appPath("cafe-family-night-2027.png")}
                      alt="Сила поколінь — Сімейний вечір 2027"
                    />
                  </div>
                  <p className="page-intro">
                    Два меню для різних частин нашого вечора.
                  </p>
                  {catalogLoading && catalog === null && (
                    <p className="load-status" role="status">Завантажуємо меню…</p>
                  )}
                  {catalogError && (
                    <div className="load-error" role="alert">
                      <span>{catalogError}</span>
                      <button onClick={() => {
                        setCatalogError("");
                        setCatalogLoading(true);
                        setCatalogRetry((value) => value + 1);
                      }}>Спробувати ще раз</button>
                    </div>
                  )}
                  <div className="menu-location-switch" role="group" aria-label="Оберіть місце меню">
                    {menuLocations.map((location) => (
                      <button type="button" key={location.key} aria-pressed={menuLocationView === location.key} className={menuLocationView === location.key ? "active" : ""} onClick={() => { if (menuLocationView !== location.key) setMenuCart({}); setMenuLocationView(location.key); setOrderSubmitError(""); }}>
                        <span>{location.title}</span><small>{location.time.replace("Субота · ", "")}</small>
                      </button>
                    ))}
                  </div>
                  <div className="menu-page menu-locations">
                    {displayMenus.filter((location) => location.key === menuLocationView).map((location) => (
                      <section className="menu-location" key={location.key}>
                        <div className="menu-location-heading">
                          <div className="section-kicker">{location.time}</div>
                          <h2>{location.title}</h2>
                          <p>{location.description}</p>
                          <div className="menu-order-note">
                            {location.key === "GUEST_CENTER" ? <Coffee size={15} /> : <Utensils size={15} />}
                            <span>{location.key === "DINING_HALL" || !riddleUnlocked ? "Меню доступне для перегляду" : "Обери страви й замов самостійно через сайт"}</span>
                          </div>
                          {riddleUnlocked && orderLimitsError && location.key === "GUEST_CENTER" && <div className="load-error" role="alert"><span>{orderLimitsError}</span><button type="button" onClick={() => setOrderLimitsRetry((value) => value + 1)}>Оновити ліміти</button></div>}
                        </div>
                        {location.key === "GUEST_CENTER" && (
                          <div className="guest-center-menu">
                            <div className="guest-center-menu-note">
                              <strong>Закуски</strong>
                              <p>Сет «The Appetizer Collection» — повна колекція. Сет «3в1» — без риби. Також можна обрати будь-яку закуску окремо. До 6 закусок на людину.</p>
                            </div>
                            <div className="guest-center-menu-note">
                              <strong>Напої</strong>
                              <p>До 3 коктейлів на людину. Фреш — без обмеження. Також будуть кола, спрайт, звичайний чай і кава, а ще чай у чайничках: ройбуш, анчан і «Персикове зачарування».</p>
                            </div>
                          </div>
                        )}
                        {location.key === "DINING_HALL" && !diningMenuReleased ? (
                          <div className="dining-menu-teaser" role="status">
                            <Utensils size={21} />
                            <h3>Щось смачне готується</h3>
                            <p>На тебе чекатимуть закуски, тепла ситна страва та солодке до чаю.</p>
                            <span>Повне меню відкриється 19 грудня о 17:00.</span>
                          </div>
                        ) : <>
                        {location.groups.length > 1 && <nav className="menu-category-nav" aria-label="Перейти до категорії меню">
                          {location.groups.map((group, groupIndex) => <a key={group.category} href={`#menu-category-${location.key}-${groupIndex}`}>{group.category}</a>)}
                        </nav>}
                        {location.groups.length > 0 ? location.groups.map((group, groupIndex) => (
                          <section className="menu-group" id={`menu-category-${location.key}-${groupIndex}`} key={group.category}>
                            <h3>{group.category}</h3>
                            {group.items.map((item) => (
                              <div className={`menu-row orderable-menu-row${DINING_MENU_PHOTOS[item.id] ? " has-menu-photo" : ""}`} key={item.id}>
                                {DINING_MENU_PHOTOS[item.id] && (
                                  <img
                                    className="menu-item-photo"
                                    src={DINING_MENU_PHOTOS[item.id].src}
                                    alt={DINING_MENU_PHOTOS[item.id].alt}
                                    loading="lazy"
                                  />
                                )}
                                <div>
                                  <strong>{item.name}</strong>
                                  <span>{item.description}</span>
                                  <small className="menu-allergen-info">{allergenInfo(item.allergens)}</small>
                                  {riddleUnlocked && item.limitGroup && item.perPersonLimit && <small className="menu-limit-info">{orderLimits === null ? "Перевіряємо залишок ліміту…" : `Залишок ліміту: ${limitRemaining(item)}`}</small>}
                                </div>
                                {riddleUnlocked && menuLocationView === "GUEST_CENTER" && <div className="menu-item-order">
                                  <div className="menu-quantity-control" aria-label={`Кількість: ${item.name}`}>
                                    <button type="button" aria-label={`Прибрати ${item.name}`} disabled={!riddleUnlocked || !menuCart[item.id]} onClick={() => setMenuCart((current) => { const next = { ...current }; if ((next[item.id] ?? 0) <= 1) delete next[item.id]; else next[item.id] -= 1; return next; })}>−</button>
                                    <span>{menuCart[item.id] ?? 0}</span>
                                    <button type="button" aria-label={`Додати ${item.name}`} disabled={!riddleUnlocked || Boolean(item.limitGroup && item.perPersonLimit && (limitRemaining(item) === null || limitRemaining(item)! < (item.limitUnits ?? 1)))} onClick={() => setMenuCart((current) => ({ ...current, [item.id]: Math.min(20, (current[item.id] ?? 0) + 1) }))}>+</button>
                                  </div>
                                </div>}
                              </div>
                            ))}
                          </section>
                        )) : location.key === "DINING_HALL" && !catalogLoading && !catalogError ? (
                          <p className="menu-location-empty">Меню їдальні скоро з’явиться.</p>
                        ) : null}
                        </>}
                        {menuLocationView === "GUEST_CENTER" && Object.values(menuCart).some((quantity) => quantity > 0) && (
                          <section className="website-order-card" aria-label="Кошик">
                            <div className="website-order-heading"><div><span className="section-kicker">САМООБСЛУГОВУВАННЯ</span><h3>Твоє замовлення</h3></div><strong>{Object.values(menuCart).reduce((sum, quantity) => sum + quantity, 0)} позицій</strong></div>
                            <ul>{Object.entries(menuCart).filter(([, quantity]) => quantity > 0).map(([id, quantity]) => { const item = menuSource.find((entry) => entry.id === id); return item ? <li key={id}><span>{quantity} × {item.name}</span></li> : null; })}</ul>
                            <label className="website-order-note">Побажання до замовлення<textarea value={orderNote} maxLength={500} onChange={(event) => setOrderNote(event.target.value)} placeholder="За бажанням" /></label>
                            {orderSubmitError && <div className="form-error" role="alert">{orderSubmitError}</div>}
                            <button className="button button-dark website-submit" type="button" disabled={!riddleUnlocked || orderSending} onClick={() => void submitWebsiteOrder()}>{orderSending ? "Надсилаємо…" : "Підтвердити замовлення"}</button>
                          </section>
                        )}
                        {!riddleUnlocked && location.key === "GUEST_CENTER" && <p className="website-order-unavailable" role="status">Самостійне замовлення на сайті відкриється 19 грудня об 11:00.</p>}
                      </section>
                    ))}
                  </div>
                </>
              )}
              {tab === "orders" && (
                <>
                  <div className="welcome-line">
                    <div>
                      <div className="section-kicker">
                        ІСТОРІЯ ЗАМОВЛЕНЬ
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
                    Статус замовлень оновлюється автоматично. Тут показана історія твоїх замовлень. 
                  </p>
                  {ordersError && (
                    <div className="form-error">{ordersError}</div>
                  )}
                  {guestOrders.length === 0 ? (
                    <div className="orders-empty">
                      <Coffee size={18} />
                      <span>
                        Поки що тут чистий аркуш. Але саме ти можеш написати першу сторінку! <br /> Заповни сторінку своїми замовленнями 😉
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
                                  : order.source === "WEBSITE"
                                    ? "ЗАМОВЛЕННЯ ЧЕРЕЗ САЙТ"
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
                  <p className="page-intro">Оберіть стіл і місця для себе та друзів на інтерактивній схемі.</p>
                  {reservationDone && (
                    <div className="booking-success">
                      <Check size={22} />
                      <div className="booking-success-copy">
                        <strong>Стіл заброньовано</strong>
                        <span>{reservationDone.table}</span>
                      </div>
                      <div className="booking-success-actions">
                        {Object.values(menuCart).some((quantity) => quantity > 0) && <button className="button button-dark" type="button" onClick={() => { setReservationDone(null); setMenuLocationView("GUEST_CENTER"); setTab("menu"); }}>
                          Повернутися до замовлення
                        </button>}
                        <button className="booking-success-dismiss" type="button" onClick={() => { setReservationDone(null); setSelectedTable(""); setSeatAssignments({}); }}>
                          Закрити
                        </button>
                      </div>
                    </div>
                  )}
                      <div className="booking-card">
                        <div className="booking-guests-field">
                          <div className="booking-guests-heading">
                            <strong>Хто сидітиме за столом?</strong>
                            <span>{bookingNames.length}/10 місць</span>
                          </div>
                          <div className="booking-name-list">
                            {bookingNames.map((name, index) => (
                              <label key={index}>
                                {index === 0 ? "Ви або відповідальна особа" : `Друг ${index}`}
                                <span className="booking-name-input">
                                  <input
                                    value={name}
                                    maxLength={100}
                                    placeholder={index === 0 ? (profile ? guestFullName(profile) : "Ваше ім’я") : "Логін або ім’я та прізвище"}
                                    autoComplete="off"
                                    onBlur={() => window.setTimeout(() => setActiveGuestInput((current) => current === index ? null : current), 450)}
                                    onFocus={() => setActiveGuestInput(index)}
                                    onChange={(event) => setBookingNames((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}
                                  />
                                  {activeGuestInput === index && (
                                    <div className="guest-search-options" role="listbox">
                                      {guestDirectory.filter((person) => normalizeGuestText(person.fullName).includes(normalizeGuestText(name)) || normalizeGuestText(person.login).includes(normalizeGuestText(name)) || normalizeGuestText(person.firstName).includes(normalizeGuestText(name))).filter((person) => !bookingNames.some((chosen, chosenIndex) => chosenIndex !== index && bookingPerson(chosen)?.id === person.id)).sort((a, b) => (a.familyName ?? "").localeCompare(b.familyName ?? "", "uk-UA") || a.firstName.localeCompare(b.firstName, "uk-UA")).slice(0, 8).map((person) => (
                                        <button key={person.id} type="button" role="option" onClick={() => {
                                          selectBookingGuest(index, person.fullName);
                                          setActiveGuestInput(null);
                                        }}>{[person.familyName, person.firstName].filter(Boolean).join(" ")} <small>· {person.login}</small></button>
                                      ))}
                                      {guestDirectory.filter((person) => normalizeGuestText(person.fullName).includes(normalizeGuestText(name)) || normalizeGuestText(person.login).includes(normalizeGuestText(name)) || normalizeGuestText(person.firstName).includes(normalizeGuestText(name))).length === 0 && <small>Користувача не знайдено</small>}
                                    </div>
                                  )}
                                  {bookingNames.length > 1 && (
                                    <button type="button" aria-label={`Прибрати гостя ${index + 1}`} onClick={() => removeBookingGuest(index)}>
                                      <X size={15} />
                                    </button>
                                  )}
                                </span>
                              </label>
                            ))}
                          </div>
                          <button className="booking-add-guest" type="button" disabled={bookingNames.length >= 10} onClick={() => { setBookingNames((current) => [...current, ""]); setSelectedGuestIndex(bookingNames.length); }}>
                            + Додати друга
                          </button>
                        </div>
                      </div>
                      {bookingError && (
                        <p className="form-error booking-error">
                          {bookingError}
                        </p>
                      )}
                      {availableTables.length > 0 && (
                        <div className="available-table-list interactive-dining">
                          <div className="dining-map-heading">
                            <div>
                              <div className="section-kicker">СХЕМА ЇДАЛЬНІ</div>
                              <h2>Оберіть місце за столом</h2>
                            </div>
                            <button className="map-refresh" onClick={() => void loadDiningMap()} disabled={mapLoading}>
                              {mapLoading ? "Оновлюємо…" : "Оновити місця"}
                            </button>
                          </div>
                          <div className="dining-map-legend">
                            <span><i className="legend-free" /> Вільний стіл</span>
                            <span><i className="legend-partial" /> Частково зайнятий</span>
                            <span><i className="legend-full" /> Усі місця зайняті</span>
                          </div>
                          <p className="dining-map-hint">Оберіть вільний стіл на схемі, потім призначте кожній людині конкретне місце. За бажанням можна перемкнутися на список.</p>
                          <div className="dining-map-view-switch" role="group" aria-label="Спосіб вибору столу">
                            <button type="button" className={diningMapView === "map" ? "active" : ""} aria-pressed={diningMapView === "map"} onClick={() => setDiningMapView("map")}>Схема зали</button>
                            <button type="button" className={diningMapView === "list" ? "active" : ""} aria-pressed={diningMapView === "list"} onClick={() => setDiningMapView("list")}>Список столів</button>
                          </div>
                          {diningMapView === "map" ? <div className="floorplan-viewport">
                            <div className="floorplan-room">
                              <svg className="floorplan-walls" viewBox="0 0 100 1000" preserveAspectRatio="none" aria-hidden="true">
                                <path d="M0 0H100V1000H0V720H26V320H0V0" />
                              </svg>
                              {availableTables.map((table, index) => {
                                const tableNumber = Number(table.label.match(/\d+/)?.[0] ?? index + 1);
                                const tableClass = String(tableNumber).padStart(2, "0");
                                const tableState = table.freeSeats === 0 ? "no-space" : table.occupiedSeats > 0 ? "partly-occupied" : "has-space";
                                return (
                                  <button
                                    key={table.id}
                                    className={`floor-table floor-table-${tableClass} ${tableState} ${selectedTable === table.id ? "booking-selected" : ""}`}
                                    disabled={mapLoading}
                                    onClick={() => {
                                      if (selectedTable !== table.id) {
                                        setSelectedTable("");
                                        setSeatAssignments({});
                                        setSelectedGuestIndex(0);
                                      }
                                      setSelectedMapTable(table.id);
                                    }}
                                    aria-label={`${table.label}, ${table.occupiedSeats} зайнято, ${table.freeSeats} вільно`}
                                  >
                                    <span className="floor-chair-list">
                                      {table.seats.map((seat) => <i key={seat.number} className={seat.guestName ? "occupied" : selectedTable === table.id && seatAssignments[seat.number] !== undefined ? "assigned" : ""} />)}
                                    </span>
                                    <span className="floor-table-surface">
                                      <b>{tableNumber}</b>
                                      {/* <small>{table.occupiedSeats}/10</small> */}
                                    </span>
                                  </button>
                                );
                              })}
                              <span className="floor-entry-label floor-entry-middle"><ArrowRight size={13} /> ВХІД</span>
                              <span className="floor-entry-label floor-entry-bottom"><ArrowUp size={15} /> ВХІД</span>
                            </div>
                          </div> : <div className="dining-table-options" aria-label="Доступні столи">
                            {availableTables.map((table) => {
                              const isSelected = selectedTable === table.id;
                              const isFull = table.freeSeats === 0;
                              return <button key={table.id} type="button" disabled={mapLoading || isFull} className={`dining-table-option${isSelected ? " active" : ""}${isFull ? " full" : ""}`} onClick={() => {
                                if (!isSelected) {
                                  setSelectedTable("");
                                  setSeatAssignments({});
                                  setSelectedGuestIndex(0);
                                }
                                setSelectedMapTable(table.id);
                              }}>
                                <span className="dining-table-option-number">{table.label}</span>
                                <span className="dining-table-option-status">{isFull ? "Усі місця зайняті" : table.occupiedSeats > 0 ? `Вільно ${table.freeSeats} з ${table.seats.length}` : `Вільно ${table.freeSeats} місць`}</span>
                                <ArrowRight size={16} aria-hidden="true" />
                              </button>;
                            })}
                          </div>}
                          {selectedTable && (() => {
                            const chosen = availableTables.find((table) => table.id === selectedTable);
                            return chosen ? (
                              <div className="selected-table-summary">
                                <span><Check size={16} /> Обрано {chosen.label} · {Object.keys(seatAssignments).length}/{bookingNames.length} місць для вашої компанії</span>
                                <button className="button button-dark" disabled={Object.keys(seatAssignments).length !== bookingNames.length || !bookingSelectionsValid || bookingLoading} onClick={bookDiningTable}>
                                  {bookingLoading ? "Зберігаємо…" : "Забронювати стіл"}
                                  <ArrowRight size={16} />
                                </button>
                              </div>
                            ) : null;
                          })()}
                        </div>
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
                      <h2>Програма на день</h2>
                      {displaySchedule.map(([time, title, desc, location]) => (
                        <div className="timeline-item" key={time}>
                          <span className="timeline-time">{time}</span>
                          <span className="timeline-dot" />
                          <div>
                            {location && <small className="schedule-location"><MapPin size={10} />{location}</small>}
                            <span className="schedule-title-line"><strong>{title}</strong></span>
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
                          <svg className="map-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                            <defs>
                              <marker id="map-route-arrow" fill="#bd694c" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto" markerUnits="strokeWidth">
                                <path d="M0,0 L8,4 L0,8 Z" />
                              </marker>
                            </defs>
                            <path className="map-route-line" d="M37 50 H73 Q77 50 77 46 V34" markerEnd="url(#map-route-arrow)" />
                            <path className="map-route-line" d="M58 50 V68" markerEnd="url(#map-route-arrow)" />
                            <circle className="map-route-start" cx="37" cy="50" r="2" />
                          </svg>
                          <div className="map-zone zone-museum">
                            <span>КАВ’ЯРНЯ</span>
                            <Coffee size={18} />
                            <small>Кавʼярня, що обʼєднує покоління</small>
                          </div>
                          <div className="map-zone zone-hall">
                            <span>Ігри нового покоління</span>
                            <Gamepad2 size={19} />
                            <small>Ігри нового покоління</small>
                          </div>
                          <div className="map-zone zone-stage">
                            <span>Ретроігрова кімната</span>
                            <Dices size={19} />
                            <small>Ретроігрова кімната</small>
                          </div>
                          <div className="map-entrance">ВХІД →</div>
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

      {selectedMapTable && (() => {
        const table = availableTables.find((item) => item.id === selectedMapTable);
        if (!table) return null;
        const occupants = table.seats.filter((seat) => seat.guestName);
        const assignedCount = Object.keys(seatAssignments).length;
        const replaceableSeats = table.seats.filter((seat) => seat.mine).length;
        const allAssigned = assignedCount === bookingNames.length && bookingSelectionsValid && table.freeSeats + replaceableSeats >= bookingNames.length;
        const assignedSeatFor = (guestIndex: number) => Number(Object.entries(seatAssignments).find(([, assigned]) => assigned === guestIndex)?.[0]) || null;
        return (
          <div className="table-detail-backdrop" onClick={() => setSelectedMapTable(null)}>
            <section className="table-detail-modal" role="dialog" aria-modal="true" aria-label={`Інформація про ${table.label}`} onClick={(event) => event.stopPropagation()}>
              <button className="table-detail-close" onClick={() => setSelectedMapTable(null)} aria-label="Закрити"><X size={20} /></button>
              <div className="section-kicker">СХЕМА ЇДАЛЬНІ</div>
              <h2>{table.label}</h2>
              <div className="table-detail-diagram" aria-label={`Стіл на 10 місць, ${table.occupiedSeats} зайнято`}>
                {table.seats.map((seat) => {
                  const assignedGuest = seatAssignments[seat.number];
                  const occupied = Boolean(seat.guestName && !seat.mine);
                  const mine = Boolean(seat.guestName && seat.mine);
                  return (
                    <button
                      key={seat.number}
                      type="button"
                      disabled={occupied}
                      className={`seat-pick seat-pick-${seat.number} ${occupied ? "occupied" : assignedGuest !== undefined ? "assigned" : mine ? "owned" : ""}`}
                      aria-label={occupied ? `Місце ${seat.number}: ${seat.guestName}` : assignedGuest !== undefined ? `Місце ${seat.number}: ${bookingNames[assignedGuest]}` : mine ? `Ваше місце ${seat.number}, можна залишити або замінити` : `Обрати місце ${seat.number}`}
                      title={occupied ? `${seat.guestName} · місце ${seat.number}` : mine ? `Ваше місце · ${seat.number}` : `Місце ${seat.number}`}
                      onClick={() => assignSeat(seat.number)}
                    >
                      {occupied ? seat.guestName?.slice(0, 1) : assignedGuest !== undefined ? bookingNames[assignedGuest]?.slice(0, 1) || seat.number : mine ? seat.guestName?.slice(0, 1) : seat.number}
                    </button>
                  );
                })}
                <div className="table-detail-surface"><strong>{table.occupiedSeats}/10</strong><span>місць зайнято</span></div>
              </div>
              <div className="seat-guest-picker">
                <strong>Оберіть, кому призначаєте місце</strong>
                <div>
                  {bookingNames.map((name, index) => {
                    const seatNumber = assignedSeatFor(index);
                    return (
                      <button key={index} className={selectedGuestIndex === index ? "active" : ""} onClick={() => setSelectedGuestIndex(index)}>
                        <span>{name.trim() || `Друг ${index + 1}`}</span>
                        <small>{seatNumber ? `Місце ${seatNumber}` : "Оберіть місце"}</small>
                      </button>
                    );
                  })}
                </div>
                <small>Натисніть на вільне місце за столом, щоб призначити його вибраній людині.</small>
              </div>
              {table.freeSeats + replaceableSeats < bookingNames.length && <p className="table-no-room">Для всієї компанії за цим столом не вистачає вільних місць.</p>}
              <div className="table-occupants">
                <strong>Хто вже сидить за столом</strong>
                {occupants.length ? (
                  <ul>{occupants.map((seat) => <li key={seat.number}><span>{seat.guestName}</span><small>місце {seat.number}</small></li>)}</ul>
                ) : <p>Поки всі місця вільні.</p>}
              </div>
              <div className="table-detail-footer">
                <span>{table.freeSeats} місць вільно{replaceableSeats ? ` · ${replaceableSeats} ваше бронювання` : ""}</span>
                <button className="button button-dark" disabled={!allAssigned || mapLoading} onClick={() => { setSelectedTable(table.id); setSelectedMapTable(null); }}>
                  Підтвердити місця ({assignedCount}/{bookingNames.length}) {allAssigned && <Check size={16} />}
                </button>
              </div>
            </section>
          </div>
        );
      })()}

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
            src={selectedPhotoFullUrl || selectedPhoto.fileUrl}
            alt={selectedPhoto.caption || selectedPhoto.assignment?.riddleText || `Фото від ${selectedPhoto.guest.displayName}`}
            onClick={(event) => event.stopPropagation()}
          />
          {selectedPhotoLoadError && <div className="lightbox-error" role="alert">{selectedPhotoLoadError}</div>}
          <div
            className="lightbox-info"
            onClick={(event) => event.stopPropagation()}
          >
            <div>
              <strong>{selectedPhoto.guest.displayName}</strong>
              {(selectedPhoto.caption || selectedPhoto.assignment?.riddleText) && <span>
                {selectedPhoto.caption || selectedPhoto.assignment?.riddleText}
              </span>}
            </div>
            <div className="lightbox-actions">
              <button
                type="button"
                className="photo-like-action"
                aria-pressed={selectedPhoto.likedByMe}
                disabled={galleryLikePending.has(selectedPhoto.id)}
                onClick={() => void toggleGalleryLike(selectedPhoto.id)}
              >
                <Heart size={17} fill={selectedPhoto.likedByMe ? "currentColor" : "none"} />
                {selectedPhoto.likedByMe ? "Вподобано" : "Вподобати"} · {selectedPhoto.likeCount}
              </button>
              <button type="button" className="lightbox-download" disabled={downloadingSelectedPhoto} onClick={() => void downloadSelectedPhoto()}>
                <Download size={17} /> {downloadingSelectedPhoto ? "Завантажуємо…" : "Завантажити оригінал"}
              </button>
            </div>
          </div>
        </div>
      )}
      {loginOpen && (
        <div className="modal-backdrop login-backdrop" onClick={() => setLoginOpen(false)}>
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
              Введи логін, який тобі надав організатор, і побачиш свою загадку та всі
              подробиці вечора.
            </p>
            <label className="code-label" htmlFor="guest-login">
              ТВІЙ ЛОГІН
            </label>
            <input
              id="guest-login"
              ref={loginInputRef}
              autoFocus
              autoComplete="username"
              value={login}
              onChange={(e) => {
                setLogin(e.target.value);
                setError("");
              }}
              onKeyDown={(e) => e.key === "Enter" && enter()}
              placeholder="Наприклад, jbethelite"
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
              <LockKeyhole size={12} /> Не маєш логіна? Звернись до організатора.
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
            <div className="public-menu-intro">
              <div className="public-menu-intro-copy">
                <div className="section-kicker">СМАКИ НАШОЇ ЗУСТРІЧІ</div>
                <h2>Меню <em>вечора.</em></h2>
                <p>Обирай до смаку й приходь трохи раніше — буде час посидіти разом.</p>
              </div>
              <img
                className="menu-brand-logo"
                src={appPath("cafe-family-night-2027.png")}
                alt="Сила поколінь — Сімейний вечір 2027"
              />
            </div>
            <div className="menu-location-switch public-menu-location-switch" role="group" aria-label="Оберіть місце меню">
              {menuLocations.map((location) => (
                <button type="button" key={location.key} aria-pressed={menuLocationView === location.key} className={menuLocationView === location.key ? "active" : ""} onClick={() => setMenuLocationView(location.key)}>
                  <span>{location.title}</span><small>{location.time.replace("Субота · ", "")}</small>
                </button>
              ))}
            </div>
            {catalogLoading && catalog === null && (
              <p className="load-status" role="status">Завантажуємо меню…</p>
            )}
            {catalogError && (
              <div className="load-error" role="alert">
                <span>{catalogError}</span>
                <button onClick={() => {
                  setCatalogError("");
                  setCatalogLoading(true);
                  setCatalogRetry((value) => value + 1);
                }}>Спробувати ще раз</button>
              </div>
            )}
            <div className="public-menu-list public-menu-locations">
              {displayMenus.filter((location) => location.key === menuLocationView).map((location) => (
                <section className="public-menu-location" key={location.key}>
                  <div className="public-menu-location-heading">
                    <span>{location.key === "GUEST_CENTER" ? "11:00 — 16:00" : "17:00 — 21:00"}</span>
                    <h3>{location.title}</h3>
                    <p>{location.description}</p>
                    {location.key === "GUEST_CENTER" && <div className="menu-order-note">
                      {location.key === "GUEST_CENTER" ? <Coffee size={15} /> : <Utensils size={15} />}
                      <span>Замовлення приймає персонал</span>
                    </div>}
                  {location.key === "DINING_HALL" && <div className="menu-order-note"><Utensils size={15} /><span>Меню доступне лише для перегляду</span></div>}
                  </div>
                  {location.key === "GUEST_CENTER" && <>
                    <div className="public-menu-note-grid">
                      <div><strong>Закуски</strong><p>Сет «The Appetizer Collection» — повна колекція; сет «3в1» — без риби. Можна обрати закуски окремо. До 6 на людину.</p></div>
                      <div><strong>Напої</strong><p>До 3 коктейлів на людину, фреш без обмеження. Також будуть кола, спрайт, чай, кава й авторські чаї.</p></div>
                    </div>
                  </>}
                  {location.key === "DINING_HALL" && !diningMenuReleased ? (
                    <div className="dining-menu-teaser" role="status">
                      <Utensils size={21} />
                      <h3>Щось смачне готується</h3>
                      <p>На тебе чекатимуть закуски, тепла ситна страва та солодке до чаю.</p>
                      <span>Повне меню відкриється 19 грудня о 17:00.</span>
                    </div>
                  ) : <>
                  {location.groups.map((group) => (
                    <div key={group.category}>
                      <h3>{group.category}</h3>
                      {group.items.map((item) => (
                        <div className="public-menu-item" key={item.id}>
                          <span><strong>{item.name}</strong><small>{item.description}</small><small className="menu-allergen-info">{allergenInfo(item.allergens)}</small></span>
                        </div>
                      ))}
                    </div>
                  ))}
                  {location.key === "DINING_HALL" && location.groups.length === 0 && !catalogLoading && !catalogError && <p>Меню їдальні скоро з’явиться.</p>}
                  </>}
                </section>
              ))}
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
              {displaySchedule.map(([time, title, description, location]) => (
                <div className="public-timeline-row" key={time}>
                  <time>{time}</time>
                  <i className="public-timeline-dot" />
                  <span className="public-schedule-event">
                    {location && <small className="schedule-location"><MapPin size={10} />{location}</small>}
                    <span className="schedule-title-line"><strong>{title}</strong></span>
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
      {/* <a
        className="support-button"
        href="https://wa.me/380662125875?text=%D0%92%D1%96%D1%82%D0%B0%D1%8E!%20%D0%9F%D0%BE%D1%82%D1%80%D1%96%D0%B1%D0%BD%D0%B0%20%D1%82%D0%B5%D1%85%D0%BD%D1%96%D1%87%D0%BD%D0%B0%20%D0%BF%D1%96%D0%B4%D1%82%D1%80%D0%B8%D0%BC%D0%BA%D0%B0."
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Написати в техпідтримку у WhatsApp"
      >
        <span>Техпідтримка</span>
      </a> */}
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
            {TRAILER_VIDEO_ID ? (
              <iframe
                className="trailer-embed"
                src={`https://www.youtube-nocookie.com/embed/${TRAILER_VIDEO_ID}?autoplay=1&playsinline=1&rel=0`}
                title="Трейлер сімейної зустрічі"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            ) : TRAILER_URL ? (
              <video
                className="trailer-video"
                src={TRAILER_URL}
                controls
                autoPlay
                playsInline
                poster={appPath("bethel-team-photo.jpg")}
              />
            ) : (
              <div className="trailer-placeholder">
                <div className="trailer-image" style={{ background: `linear-gradient(#26382d77, #26382d77), url("${appPath("bethel-team-photo.jpg")}") center 68% / cover` }} />
                <button
                  className="trailer-play"
                >
                  <Play size={24} fill="currentColor" />
                </button>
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
