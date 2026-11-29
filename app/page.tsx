"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../lib/supabase";
import type { Session } from "@supabase/supabase-js";

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [startFile, setStartFile] = useState<File | null>(null);
  const [endFile, setEndFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => setSession(nextSession)
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  async function signIn(e: FormEvent) {
    e.preventDefault();

    if (!supabase) {
      setMessage("بيانات ربط Supabase غير مكتملة.");
      return;
    }

    setBusy(true);
    setMessage("");

    const loginEmail = email.trim().includes("@")
      ? email.trim()
      : `${email.trim()}@afrofleet.test`;

    const { error } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password
    });

    setBusy(false);
    setMessage(
      error ? `تعذر تسجيل الدخول: ${error.message}` : "تم تسجيل الدخول."
    );
  }

  async function uploadPhoto(
    e: FormEvent,
    type: "start" | "end",
    selectedFile: File | null
  ) {
    e.preventDefault();

    if (!supabase || !session?.user) return;

    if (!selectedFile) {
      setMessage("التقط صورة العداد أولاً.");
      return;
    }

    if (!selectedFile.type.startsWith("image/")) {
      setMessage("الملف لازم يكون صورة.");
      return;
    }

    if (selectedFile.size > 8 * 1024 * 1024) {
      setMessage("حجم الصورة أكبر من 8 ميجابايت.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      // تحديد السائق المرتبط بحساب الدخول
      const { data: driver, error: driverError } = await supabase
        .from("drivers")
        .select("id")
        .eq("user_id", session.user.id)
        .single();

      if (driverError || !driver) {
        throw new Error(
          "لم يتم العثور على بيانات السائق المرتبطة بحساب الدخول."
        );
      }

      // تحديد السيارة المرتبطة بالسائق
      const { data: vehicle, error: vehicleError } = await supabase
        .from("vehicles")
        .select("id")
        .eq("driver_id", driver.id)
        .eq("is_active", true)
        .single();

      if (vehicleError || !vehicle) {
        throw new Error(
          "لم يتم العثور على سيارة نشطة مرتبطة بهذا السائق."
        );
      }

      // رفع الصورة إلى Storage
      const safeName = selectedFile.name.replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      );

      const path = `${session.user.id}/${type}/${Date.now()}-${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from("Odometer-photos")
        .upload(path, selectedFile, {
          cacheControl: "3600",
          upsert: false,
          contentType: selectedFile.type
        });

      if (uploadError) {
        throw new Error(`فشل رفع الصورة: ${uploadError.message}`);
      }

      // تسجيل الصورة في جدول قراءات العداد
      const now = new Date().toISOString();

      const { error: insertError } = await supabase
        .from("odometer_entries")
        .insert({
          driver_id: driver.id,
          vehicle_id: vehicle.id,
          image_path: path,
          captured_at: now,
          submitted_at: now,
          status: "pending",
          entry_type: type
        });

      if (insertError) {
        // محاولة حذف الصورة إذا فشل تسجيلها في قاعدة البيانات
        await supabase.storage
          .from("Odometer-photos")
          .remove([path]);

        throw new Error(
          `تم رفع الصورة لكن تعذر تسجيلها في قاعدة البيانات: ${insertError.message}`
        );
      }

      if (type === "start") {
        setStartFile(null);
        const input = document.getElementById(
          "start-photo"
        ) as HTMLInputElement | null;

        if (input) input.value = "";

        setMessage("تم رفع وتسجيل صورة عداد بداية اليوم بنجاح.");
      } else {
        setEndFile(null);
        const input = document.getElementById(
          "end-photo"
        ) as HTMLInputElement | null;

        if (input) input.value = "";

        setMessage("تم رفع وتسجيل صورة عداد نهاية اليوم بنجاح.");
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "حدث خطأ غير متوقع."
      );
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setMessage("تم تسجيل الخروج.");
  }

  const cardStyle = {
    background: "#f7f9fc",
    border: "1px solid #e2e8f0",
    borderRadius: "16px",
    padding: "20px",
    marginTop: "18px"
  };

  if (!supabase) {
    return (
      <main className="shell">
        <section className="panel">
          <h1>Afro Egypt Fleet</h1>
          <p>إعدادات الاتصال بـ Supabase غير مكتملة.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="top">
        <div>
          <p className="eyebrow">AFRO EGYPT</p>
          <h1>حركة السيارة اليومية</h1>
          <p className="muted">تسجيل صور عداد السيارة</p>
        </div>
        <span className="tag">Afro Egypt Fleet</span>
      </header>

      {!session ? (
        <section className="panel narrow">
          <h2>تسجيل الدخول</h2>
          <p className="muted">استخدم رقم الموظف وكلمة المرور.</p>

          <form onSubmit={signIn} className="form">
            <label>
              رقم الموظف
              <input
                type="text"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                placeholder="1001"
              />
            </label>

            <label>
              كلمة المرور
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                placeholder="كلمة المرور"
              />
            </label>

            <button disabled={busy}>
              {busy ? "جارٍ التنفيذ..." : "دخول"}
            </button>
          </form>
        </section>
      ) : (
        <section className="panel">
          <div className="userline">
            <div>
              <h2>أهلاً بك</h2>
              <p className="muted">{session.user.email}</p>
            </div>
            <button className="secondary" onClick={signOut}>
              تسجيل خروج
            </button>
          </div>

          <div style={cardStyle}>
            <h2 style={{ color: "#b7791f" }}>☀️ عداد بداية اليوم</h2>
            <p className="muted">
              صوّر العداد عند استلام السيارة في بداية العمل.
            </p>

            <form
              onSubmit={e => uploadPhoto(e, "start", startFile)}
              className="form"
            >
              <label>
                صورة عداد البداية
                <input
                  id="start-photo"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={e =>
                    setStartFile(e.target.files?.[0] ?? null)
                  }
                  required
                />
              </label>

              <button disabled={busy}>
                {busy ? "جارٍ الرفع..." : "📷 تصوير ورفع عداد البداية"}
              </button>
            </form>
          </div>

          <div style={cardStyle}>
            <h2 style={{ color: "#2875b9" }}>🌙 عداد نهاية اليوم</h2>
            <p className="muted">
              صوّر العداد عند تسليم السيارة في نهاية العمل.
            </p>

            <form
              onSubmit={e => uploadPhoto(e, "end", endFile)}
              className="form"
            >
              <label>
                صورة عداد النهاية
                <input
                  id="end-photo"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={e =>
                    setEndFile(e.target.files?.[0] ?? null)
                  }
                  required
                />
              </label>

              <button disabled={busy}>
                {busy ? "جارٍ الرفع..." : "📷 تصوير ورفع عداد النهاية"}
              </button>
            </form>
          </div>

          <p className="small muted" style={{ marginTop: "20px" }}>
            يتم تسجيل صور العداد وربطها بالسائق والسيارة. قراءة الأرقام
            وحساب المسافة تلقائياً ستكون في الخطوات التالية.
          </p>
        </section>
      )}

      {message && (
        <div className="message" role="status">
          {message}
        </div>
      )}

      <footer>Afro Egypt Fleet · نظام داخلي قيد التطوير</footer>
    </main>
  );
}
