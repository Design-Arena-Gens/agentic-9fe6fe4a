"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { clsx } from "clsx";

type DrinkEntry = {
  id: string;
  amount: number;
  beverage: string;
  timestamp: number;
};

type ReminderSetting = {
  id: string;
  label: string;
  intervalMinutes: number;
  active: boolean;
  nextTrigger?: number | null;
};

const STORAGE_KEY = "hydration-buddy-state-v1";

const DEFAULT_REMINDERS: ReminderSetting[] = [
  {
    id: "every-30",
    label: "Setiap 30 menit",
    intervalMinutes: 30,
    active: false,
    nextTrigger: null
  },
  {
    id: "every-60",
    label: "Setiap 1 jam",
    intervalMinutes: 60,
    active: true,
    nextTrigger: null
  },
  {
    id: "every-90",
    label: "Setiap 1.5 jam",
    intervalMinutes: 90,
    active: false,
    nextTrigger: null
  }
];

const BEVERAGE_PRESETS = [
  { label: "Air Putih 200 ml", amount: 200, beverage: "Air Putih" },
  { label: "Air Putih 300 ml", amount: 300, beverage: "Air Putih" },
  { label: "Infused Water 250 ml", amount: 250, beverage: "Infused Water" }
];

type PersistedState = {
  goal: number;
  entries: DrinkEntry[];
  reminders: ReminderSetting[];
};

const hydrateState = (): PersistedState => {
  if (typeof window === "undefined") return { goal: 2000, entries: [], reminders: DEFAULT_REMINDERS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { goal: 2000, entries: [], reminders: DEFAULT_REMINDERS };
    const parsed = JSON.parse(raw) as PersistedState;
    return {
      goal: parsed.goal ?? 2000,
      entries: parsed.entries ?? [],
      reminders: parsed.reminders?.map((item) => ({
        ...item,
        nextTrigger: item.nextTrigger ?? null
      })) ?? DEFAULT_REMINDERS
    };
  } catch (error) {
    console.error("Failed to load hydration state", error);
    return { goal: 2000, entries: [], reminders: DEFAULT_REMINDERS };
  }
};

const persistState = (state: PersistedState) => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
};

const requestNotificationPermission = async () => {
  if (typeof window === "undefined") return "denied";
  if (!("Notification" in window)) return "denied";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch (_error) {
    return "denied";
  }
};

const fireReminderNotification = (intervalMinutes: number) => {
  const title = "Saatnya minum air!";
  const body = `Ingat untuk minum ${intervalMinutes >= 45 ? "segelas " : ""}air putih sekarang.`;

  if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
    // eslint-disable-next-line no-new
    new Notification(title, {
      body
    });
  } else if (typeof window !== "undefined" && "navigator" in window && window.navigator.vibrate) {
    window.navigator.vibrate([200, 100, 200]);
  }
};

const createReminderLoop = (
  reminder: ReminderSetting,
  onFire: () => void
) => {
  const interval = reminder.intervalMinutes * 60 * 1000;
  const firstDelay = 5 * 1000; // first gentle nudge after 5s
  let intervalId: number | undefined;
  const timeoutId = window.setTimeout(() => {
    onFire();
    fireReminderNotification(reminder.intervalMinutes);
    intervalId = window.setInterval(() => {
      onFire();
      fireReminderNotification(reminder.intervalMinutes);
    }, interval);
  }, firstDelay);

  return () => {
    window.clearTimeout(timeoutId);
    if (intervalId) {
      window.clearInterval(intervalId);
    }
  };
};

const formatTime = (timestamp: number) =>
  format(timestamp, "HH:mm", {
    locale: localeId
  });

export default function HomePage() {
  const [isReady, setIsReady] = useState(false);
  const [goal, setGoal] = useState(2000);
  const [entries, setEntries] = useState<DrinkEntry[]>([]);
  const [reminders, setReminders] = useState<ReminderSetting[]>(DEFAULT_REMINDERS);
  const reminderCleanupRefs = useRef<Record<string, () => void>>({});

  useEffect(() => {
    const { goal: persistedGoal, entries: persistedEntries, reminders: persistedReminders } = hydrateState();
    setGoal(persistedGoal);
    setEntries(
      persistedEntries.map((entry) => ({
        ...entry,
        timestamp: entry.timestamp ?? Date.now()
      }))
    );
    setReminders(persistedReminders);
    setIsReady(true);
  }, []);

  useEffect(() => {
    if (!isReady) return;
    persistState({ goal, entries, reminders });
  }, [goal, entries, reminders, isReady]);

  useEffect(() => {
    if (!isReady) return;
    Object.values(reminderCleanupRefs.current).forEach((cleanup) => cleanup());
    reminderCleanupRefs.current = {};

    reminders
      .filter((reminder) => reminder.active)
      .forEach((reminder) => {
        reminderCleanupRefs.current[reminder.id] = createReminderLoop(reminder, () => {
          setReminders((prev) =>
            prev.map((item) =>
              item.id === reminder.id
                ? {
                    ...item,
                    nextTrigger: Date.now() + item.intervalMinutes * 60 * 1000
                  }
                : item
            )
          );
        });
      });

    return () => {
      Object.values(reminderCleanupRefs.current).forEach((cleanup) => cleanup());
      reminderCleanupRefs.current = {};
    };
  }, [reminders, isReady]);

  const totalConsumed = useMemo(
    () =>
      entries.reduce((sum, entry) => {
        const entryDate = new Date(entry.timestamp);
        const now = new Date();
        const sameDay =
          entryDate.getFullYear() === now.getFullYear() &&
          entryDate.getMonth() === now.getMonth() &&
          entryDate.getDate() === now.getDate();
        return sameDay ? sum + entry.amount : sum;
      }, 0),
    [entries]
  );

  const hydrationPercentage = Math.min(100, Math.round((totalConsumed / goal) * 100));

  const addEntry = useCallback((amount: number, beverage: string) => {
    setEntries((prev) => [
      {
        id: crypto.randomUUID(),
        amount,
        beverage,
        timestamp: Date.now()
      },
      ...prev
    ]);
  }, []);

  const deleteEntry = useCallback((id: string) => {
    setEntries((prev) => prev.filter((entry) => entry.id !== id));
  }, []);

  const toggleReminder = useCallback(async (id: string) => {
    const permission = await requestNotificationPermission();
    if (permission !== "granted") {
      alert("Aktifkan notifikasi browser untuk menerima pengingat.");
      return;
    }
    setReminders((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              active: !item.active,
              nextTrigger: !item.active ? Date.now() + item.intervalMinutes * 60 * 1000 : null
            }
          : item
      )
    );
  }, []);

  const updateGoal = useCallback((newGoal: number) => {
    setGoal(newGoal);
  }, []);

  const dailyHistory = useMemo(() => {
    const byDate = new Map<string, number>();
    entries.forEach((entry) => {
      const key = format(entry.timestamp, "dd MMM yyyy", { locale: localeId });
      byDate.set(key, (byDate.get(key) ?? 0) + entry.amount);
    });
    return Array.from(byDate.entries())
      .map(([label, value]) => ({ label, value }))
      .slice(0, 7);
  }, [entries]);

  if (!isReady) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <div className="animate-pulse text-lg text-white/70">Menyiapkan data...</div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-6 py-8">
      <header className="flex flex-col gap-2">
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-sm text-white/70">
          <span className="size-2 rounded-full bg-emerald-400" />
          <span>Hydration Buddy</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Pengingat minum air putih dengan tampilan mobile friendly
        </h1>
        <p className="max-w-2xl text-base text-white/70">
          Tetap terhidrasi sepanjang hari. Atur target harian, catat setiap minum, dan aktifkan pengingat otomatis.
        </p>
      </header>

      <section className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
        <div className="card flex flex-col gap-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-white/70">Total hari ini</p>
              <h2 className="text-4xl font-bold">{totalConsumed} ml</h2>
            </div>
            <div className="text-right">
              <p className="text-sm text-white/70">Target harian</p>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-semibold">{goal}</span>
                <span className="text-sm text-white/60">ml</span>
              </div>
            </div>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between text-sm text-white/60">
              <span>Progress harian</span>
              <span>{hydrationPercentage}%</span>
            </div>
            <div className="relative h-4 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary-400 via-primary-500 to-emerald-400 transition-all duration-500 ease-out"
                style={{ width: `${hydrationPercentage}%` }}
              />
            </div>
          </div>
          <GoalSetter goal={goal} updateGoal={updateGoal} />
          <QuickAddButtons addEntry={addEntry} />
          <DrinkForm addEntry={addEntry} />
        </div>

        <div className="flex flex-col gap-6">
          <ReminderPanel reminders={reminders} toggleReminder={toggleReminder} />
          <TipsPanel />
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <HistoryList entries={entries} deleteEntry={deleteEntry} />
        <WeeklyOverview dailyHistory={dailyHistory} goal={goal} />
      </section>
    </main>
  );
}

function GoalSetter({ goal, updateGoal }: { goal: number; updateGoal: (value: number) => void }) {
  const [value, setValue] = useState(goal);

  useEffect(() => {
    setValue(goal);
  }, [goal]);

  return (
    <div className="grid gap-4 rounded-2xl border border-white/10 bg-white/5 p-4">
      <div>
        <h3 className="text-lg font-semibold">Target harian</h3>
        <p className="text-sm text-white/60">Sesuaikan target sesuai kebutuhan tubuh Anda.</p>
      </div>
      <div className="flex items-center gap-3">
        <input
          type="range"
          min={1200}
          max={4000}
          step={100}
          value={value}
          onChange={(event) => setValue(Number(event.target.value))}
          className="w-full accent-primary-500"
        />
        <div className="w-20 text-center text-lg font-semibold">{value} ml</div>
      </div>
      <button
        type="button"
        className="btn-secondary"
        onClick={() => updateGoal(value)}
      >
        Simpan target
      </button>
    </div>
  );
}

function QuickAddButtons({ addEntry }: { addEntry: (amount: number, beverage: string) => void }) {
  return (
    <div className="flex flex-wrap gap-3">
      {BEVERAGE_PRESETS.map((preset) => (
        <button
          key={preset.label}
          type="button"
          className="btn-secondary flex-1 min-w-[120px]"
          onClick={() => addEntry(preset.amount, preset.beverage)}
        >
          {preset.label}
        </button>
      ))}
    </div>
  );
}

function DrinkForm({ addEntry }: { addEntry: (amount: number, beverage: string) => void }) {
  const [amount, setAmount] = useState(250);
  const [beverage, setBeverage] = useState("Air Putih");

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (amount <= 0) return;
      addEntry(amount, beverage);
    },
    [addEntry, amount, beverage]
  );

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 rounded-2xl border border-white/10 bg-white/5 p-4">
      <h3 className="text-lg font-semibold">Catat minum manual</h3>
      <div className="grid gap-2">
        <label className="text-sm text-white/60" htmlFor="amount">
          Jumlah (ml)
        </label>
        <input
          id="amount"
          type="number"
          inputMode="numeric"
          className="rounded-xl border border-white/10 bg-white/10 px-3 py-3 text-base text-white outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-500/40"
          value={amount}
          onChange={(event) => setAmount(Number(event.target.value))}
          min={50}
          step={50}
        />
      </div>
      <div className="grid gap-2">
        <label className="text-sm text-white/60" htmlFor="beverage">
          Jenis minuman
        </label>
        <input
          id="beverage"
          type="text"
          className="rounded-xl border border-white/10 bg-white/10 px-3 py-3 text-base text-white outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-500/40"
          value={beverage}
          onChange={(event) => setBeverage(event.target.value)}
          placeholder="Air Putih"
        />
      </div>
      <button type="submit" className="btn-primary">
        Tambahkan catatan
      </button>
    </form>
  );
}

function ReminderPanel({
  reminders,
  toggleReminder
}: {
  reminders: ReminderSetting[];
  toggleReminder: (id: string) => Promise<void>;
}) {
  return (
    <div className="card flex flex-col gap-4">
      <div>
        <h3 className="text-lg font-semibold">Pengingat otomatis</h3>
        <p className="text-sm text-white/60">
          Aktifkan interval pengingat agar tidak lupa minum air.
        </p>
      </div>
      <div className="grid gap-3">
        {reminders.map((reminder) => (
          <button
            key={reminder.id}
            type="button"
            className={clsx(
              "flex flex-col gap-1 rounded-2xl border px-4 py-3 text-left transition",
              reminder.active
                ? "border-primary-400/60 bg-primary-500/20 shadow-lg shadow-primary-500/20"
                : "border-white/10 bg-white/5 hover:bg-white/10"
            )}
            onClick={() => void toggleReminder(reminder.id)}
          >
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold">{reminder.label}</span>
              <span
                className={clsx(
                  "h-2.5 w-2.5 rounded-full",
                  reminder.active ? "bg-emerald-400" : "bg-white/30"
                )}
              />
            </div>
            <span className="text-xs text-white/60">
              {reminder.active && reminder.nextTrigger
                ? `Pengingat berikutnya ${format(reminder.nextTrigger, "HH:mm", { locale: localeId })}`
                : "Ketuk untuk aktif/nonaktif"}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function TipsPanel() {
  const tips = [
    "Mulai hari Anda dengan segelas air setelah bangun tidur.",
    "Simpan botol air 600 ml di samping Anda sebagai pengingat visual.",
    "Tambahkan irisan lemon atau timun agar rasa lebih segar tanpa gula.",
    "Minum sebelum merasa haus; rasa haus adalah tanda tubuh sudah kekurangan cairan."
  ];

  return (
    <div className="card flex flex-col gap-4">
      <div>
        <h3 className="text-lg font-semibold">Tips hidrasi</h3>
        <p className="text-sm text-white/60">Kebiasaan kecil yang membantu menjaga keseimbangan cairan.</p>
      </div>
      <ul className="grid gap-3 text-sm text-white/70">
        {tips.map((tip) => (
          <li key={tip} className="flex items-start gap-3 rounded-2xl bg-white/5 p-3">
            <span className="mt-1 size-2 flex-shrink-0 rounded-full bg-primary-400" />
            <span>{tip}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HistoryList({
  entries,
  deleteEntry
}: {
  entries: DrinkEntry[];
  deleteEntry: (id: string) => void;
}) {
  return (
    <div className="card flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Riwayat minum</h3>
          <p className="text-sm text-white/60">Catatan terbaru ditampilkan di atas.</p>
        </div>
        <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/50">
          {entries.length} catatan
        </span>
      </div>
      <div className="flex max-h-[360px] flex-col gap-2 overflow-y-auto pr-1 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-white/10">
        {entries.length === 0 && (
          <div className="rounded-2xl border border-dashed border-white/10 bg-white/5 p-6 text-center text-sm text-white/60">
            Belum ada catatan minum untuk hari ini. Mulai dengan menambahkan catatan atau gunakan tombol cepat.
          </div>
        )}
        {entries.map((entry) => (
          <div
            key={entry.id}
            className="flex items-center justify-between gap-4 rounded-2xl bg-white/5 px-4 py-3 text-sm"
          >
            <div>
              <p className="font-semibold text-white">{entry.amount} ml</p>
              <p className="text-xs text-white/60">{entry.beverage}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-white/50">{formatTime(entry.timestamp)}</span>
              <button
                type="button"
                className="text-xs font-medium text-red-300 transition hover:text-red-200"
                onClick={() => deleteEntry(entry.id)}
              >
                Hapus
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function WeeklyOverview({
  dailyHistory,
  goal
}: {
  dailyHistory: { label: string; value: number }[];
  goal: number;
}) {
  return (
    <div className="card flex flex-col gap-4">
      <div>
        <h3 className="text-lg font-semibold">Rekap singkat</h3>
        <p className="text-sm text-white/60">Progress tujuh hari terakhir dibanding target harian.</p>
      </div>
      <div className="grid gap-3">
        {dailyHistory.length === 0 && (
          <div className="rounded-2xl border border-dashed border-white/10 bg-white/5 p-6 text-center text-sm text-white/60">
            Catatan akan muncul setelah Anda menambahkan data minum.
          </div>
        )}
        {dailyHistory.map((day) => {
          const percentage = Math.min(100, Math.round((day.value / goal) * 100));
          return (
            <div key={day.label} className="grid gap-1 rounded-2xl bg-white/5 p-3">
              <div className="flex items-center justify-between text-xs text-white/60">
                <span>{day.label}</span>
                <span>{day.value} ml</span>
              </div>
              <div className="relative h-2.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-primary-500 transition-all duration-500 ease-out"
                  style={{ width: `${percentage}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
