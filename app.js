
/* =========================================
   MY EXECUTIVE ASSISTANT
   Supabase Authentication + Cloud Database
========================================= */

const SUPABASE_URL = "https://ubzoknmrjeelsrtcrwmc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_jPrkDrM9XMcDQwcqU5L7ng_Di12aYvA";

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const $ = (id) => document.getElementById(id);

const TABLES = {
  appointments: "appointments",
  tasks: "pending_works",
  calls: "call_reminders",
  followups: "follow_ups"
};

const STORE_KEY = "mea_records_v1";

let currentUser = null;
let records = {
  appointments: [],
  tasks: [],
  calls: [],
  followups: []
};

let currentType = "appointments";
let editingId = null;
let language = "en";

const oldLocalData = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ||
      '{"appointments":[],"tasks":[],"calls":[],"followups":[]}');
  } catch {
    return { appointments: [], tasks: [], calls: [], followups: [] };
  }
};

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function toast(message) {
  const el = $("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2800);
}

function authMessage(message, type = "") {
  const el = $("authMessage");
  if (!el) return;
  el.textContent = message;
  el.className = type;
}

function showAuthPanel(panel) {
  ["loginPanel", "registerPanel", "resetPanel"].forEach(id => {
    $(id).hidden = id !== panel;
  });
  authMessage("");
}

function showApplication() {
  $("authScreen").hidden = true;
  $("appShell").hidden = false;
}

function showLogin() {
  $("authScreen").hidden = false;
  $("appShell").hidden = true;
  showAuthPanel("loginPanel");
}

function profileUsername() {
  return currentUser?.user_metadata?.username ||
    currentUser?.email?.split("@")[0] ||
    "My Workspace";
}

/* =========================================
   AUTHENTICATION
========================================= */

$("showRegister").addEventListener("click", () => showAuthPanel("registerPanel"));
$("showLogin").addEventListener("click", () => showAuthPanel("loginPanel"));
$("backLogin").addEventListener("click", () => showAuthPanel("loginPanel"));

$("registerForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const username = $("registerUsername").value.trim();
  const email = $("registerEmail").value.trim().toLowerCase();
  const password = $("registerPassword").value;

  if (username.length < 3) {
    authMessage("Username must contain at least 3 characters.", "error");
    return;
  }

  if (password.length < 8) {
    authMessage("Password must contain at least 8 characters.", "error");
    return;
  }

  const button = event.submitter;
  button.disabled = true;
  button.textContent = "Creating account...";

  try {
    const { data, error } = await db.auth.signUp({
      email,
      password,
      options: {
        data: { username }
      }
    });

    if (error) throw error;

    if (data.session && data.user) {
      currentUser = data.user;
      await saveProfile(username);
      await migrateLocalData();
      await loadAllRecords();
      showApplication();
      updateProfile();
      toast("Account created successfully!");
    } else {
      authMessage(
        "Registration successful. Check your email and confirm your account, then log in.",
        "success"
      );
      showAuthPanel("loginPanel");
    }
  } catch (error) {
    authMessage(error.message || "Registration failed.", "error");
  } finally {
    button.disabled = false;
    button.textContent = "CREATE ACCOUNT";
  }
});

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = $("loginEmail").value.trim().toLowerCase();
  const password = $("loginPassword").value;
  const button = event.submitter;

  button.disabled = true;
  button.textContent = "Logging in...";

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    currentUser = data.user;
    await ensureProfile();
    await migrateLocalData();
    await loadAllRecords();

    showApplication();
    updateProfile();
    toast("Login successful!");
  } catch (error) {
    authMessage(error.message || "Login failed.", "error");
  } finally {
    button.disabled = false;
    button.textContent = "LOGIN";
  }
});

$("forgotBtn").addEventListener("click", () => showAuthPanel("resetPanel"));

$("resetForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = $("resetEmail").value.trim().toLowerCase();

  try {
    const { error } = await db.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + window.location.pathname
    });

    if (error) throw error;
    authMessage("Password reset link sent. Check your email.", "success");
  } catch (error) {
    authMessage(error.message || "Unable to send reset link.", "error");
  }
});

$("logoutBtn").addEventListener("click", async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    toast(error.message);
    return;
  }

  currentUser = null;
  records = {
    appointments: [],
    tasks: [],
    calls: [],
    followups: []
  };

  showLogin();
  toast("Logged out successfully.");
});

/* =========================================
   USER PROFILE
========================================= */

async function saveProfile(username) {
  if (!currentUser) return;

  const { error } = await db.from("user_profiles").upsert({
    id: currentUser.id,
    username
  }, { onConflict: "id" });

  if (error) console.error("Profile save:", error.message);
}

async function ensureProfile() {
  if (!currentUser) return;

  const { data, error } = await db
    .from("user_profiles")
    .select("username")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    await saveProfile(profileUsername());
  }
}

function updateProfile() {
  const name = profileUsername();
  $("profileName").textContent = name;
}

/* =========================================
   LOCAL DATA MIGRATION
========================================= */

async function migrateLocalData() {
  if (!currentUser) return;

  const marker = `mea_migrated_${currentUser.id}`;

  if (localStorage.getItem(marker)) return;

  const local = oldLocalData();
  const hasData = Object.values(local).some(
    list => Array.isArray(list) && list.length > 0
  );

  if (!hasData) {
    localStorage.setItem(marker, "yes");
    return;
  }

  const { data: existing, error } = await db
    .from("appointments")
    .select("id")
    .eq("user_id", currentUser.id)
    .limit(1);

  if (error) throw error;

  if (existing && existing.length) {
    const accepted = confirm(
      "Existing cloud data was found. Import this browser's old records too?"
    );
    if (!accepted) {
      localStorage.setItem(marker, "yes");
      return;
    }
  }

  const jobs = [];

  for (const item of local.appointments || []) {
    jobs.push(db.from("appointments").insert({
      user_id: currentUser.id,
      title: item.title || "Appointment",
      appointment_date: item.date || todayISO(),
      appointment_time: item.time || null,
      location: item.location || "",
      notes: item.notes || "",
      extra_data: item
    }));
  }

  for (const item of local.tasks || []) {
    jobs.push(db.from("pending_works").insert({
      user_id: currentUser.id,
      title: item.title || "Pending work",
      priority: item.priority || "Normal",
      due_date: item.date || null,
      is_completed: item.status === "Completed",
      extra_data: item
    }));
  }

  for (const item of local.calls || []) {
    const reminderAt = item.date
      ? `${item.date}T${item.time || "09:00"}:00`
      : null;

    jobs.push(db.from("call_reminders").insert({
      user_id: currentUser.id,
      person_name: item.person || "Contact",
      phone: item.phone || "",
      reason: item.title || item.reason || "",
      reminder_at: reminderAt,
      is_completed: item.status === "Completed",
      extra_data: item
    }));
  }

  for (const item of local.followups || []) {
    jobs.push(db.from("follow_ups").insert({
      user_id: currentUser.id,
      title: item.title || "Follow-up",
      follow_up_date: item.date || null,
      notes: item.notes || "",
      is_completed: item.status === "Completed",
      extra_data: item
    }));
  }

  const results = await Promise.all(jobs);
  const failed = results.find(result => result.error);

  if (failed) {
    throw failed.error;
  }

  localStorage.setItem(marker, "yes");
  toast("Your old records have been imported.");
}

/* =========================================
   DATABASE LOAD
========================================= */

async function loadAllRecords() {
  if (!currentUser) return;

  const [appointments, tasks, calls, followups] = await Promise.all([
    db.from("appointments").select("*").order("appointment_date", { ascending: true }),
    db.from("pending_works").select("*").order("created_at", { ascending: false }),
    db.from("call_reminders").select("*").order("created_at", { ascending: false }),
    db.from("follow_ups").select("*").order("created_at", { ascending: false })
  ]);

  for (const result of [appointments, tasks, calls, followups]) {
    if (result.error) throw result.error;
  }

  records.appointments = appointments.data.map(row => ({
    ...row.extra_data,
    id: row.id,
    title: row.title,
    date: row.appointment_date,
    time: row.appointment_time || "",
    location: row.location || "",
    notes: row.notes || "",
    status: row.extra_data?.status || "Pending"
  }));

  records.tasks = tasks.data.map(row => ({
    ...row.extra_data,
    id: row.id,
    title: row.title,
    date: row.due_date || "",
    priority: row.priority || "Normal",
    status: row.is_completed ? "Completed" : "Pending"
  }));

  records.calls = calls.data.map(row => ({
    ...row.extra_data,
    id: row.id,
    person: row.person_name,
    phone: row.phone || "",
    title: row.reason || "",
    date: row.reminder_at ? row.reminder_at.slice(0, 10) : "",
    time: row.reminder_at ? row.reminder_at.slice(11, 16) : "",
    status: row.is_completed ? "Completed" : "Pending"
  }));

  records.followups = followups.data.map(row => ({
    ...row.extra_data,
    id: row.id,
    title: row.title,
    date: row.follow_up_date || "",
    notes: row.notes || "",
    status: row.is_completed ? "Completed" : "Pending"
  }));

  renderAll();
}

/* =========================================
   DATABASE SAVE / UPDATE / DELETE
========================================= */

function toDatabaseRow(type, item) {
  const extra = { ...item };
  delete extra.id;

  if (type === "appointments") {
    return {
      user_id: currentUser.id,
      title: item.title,
      appointment_date: item.date,
      appointment_time: item.time || null,
      location: item.location || "",
      notes: item.notes || "",
      extra_data: extra
    };
  }

  if (type === "tasks") {
    return {
      user_id: currentUser.id,
      title: item.title,
      priority: item.priority || "Normal",
      due_date: item.date || null,
      is_completed: item.status === "Completed",
      extra_data: extra
    };
  }

  if (type === "calls") {
    return {
      user_id: currentUser.id,
      person_name: item.person || "Contact",
      phone: item.phone || "",
      reason: item.title || "",
      reminder_at: item.date
        ? `${item.date}T${item.time || "09:00"}:00`
        : null,
      is_completed: item.status === "Completed",
      extra_data: extra
    };
  }

  return {
    user_id: currentUser.id,
    title: item.title,
    follow_up_date: item.date || null,
    notes: item.notes || "",
    is_completed: item.status === "Completed",
    extra_data: extra
  };
}

async function saveRecord(type, item) {
  const payload = toDatabaseRow(type, item);
  let result;

  if (editingId) {
    result = await db.from(TABLES[type])
      .update(payload)
      .eq("id", editingId)
      .eq("user_id", currentUser.id);
  } else {
    result = await db.from(TABLES[type]).insert(payload);
  }

  if (result.error) throw result.error;

  await loadAllRecords();
  toast(editingId ? "Record updated." : "Record saved.");
  editingId = null;
}

async function deleteRecord(type, id) {
  if (!confirm("Are you sure you want to delete this record?")) return;

  const { error } = await db.from(TABLES[type])
    .delete()
    .eq("id", id)
    .eq("user_id", currentUser.id);

  if (error) {
    toast(error.message);
    return;
  }

  await loadAllRecords();
  toast("Record deleted.");
}

async function toggleComplete(type, id) {
  const item = records[type].find(record => String(record.id) === String(id));
  if (!item) return;

  const updated = {
    ...item,
    status: item.status === "Completed" ? "Pending" : "Completed"
  };

  try {
    await saveRecord(type, updated);
  } catch (error) {
    toast(error.message);
  }
}

/* =========================================
   RECORD FORM
========================================= */

const fields = {
  appointments: [
    ["title", "Appointment title", "text", true],
    ["date", "Date", "date", true],
    ["time", "Time", "time"],
    ["person", "Person", "text"],
    ["phone", "Phone", "tel"],
    ["location", "Location", "text"],
    ["reminder", "Reminder", "datetime-local"],
    ["notes", "Notes", "textarea"]
  ],
  tasks: [
    ["title", "Work title", "text", true],
    ["date", "Due date", "date"],
    ["priority", "Priority", "select", false, ["Low", "Normal", "High", "Urgent"]],
    ["person", "Responsible person", "text"],
    ["notes", "Notes", "textarea"]
  ],
  calls: [
    ["person", "Person name", "text", true],
    ["phone", "Phone number", "tel"],
    ["title", "Reason for call", "text"],
    ["date", "Reminder date", "date"],
    ["time", "Reminder time", "time"],
    ["notes", "Notes", "textarea"]
  ],
  followups: [
    ["title", "Follow-up title", "text", true],
    ["person", "Person / Organization", "text"],
    ["date", "Follow-up date", "date"],
    ["notes", "Notes", "textarea"]
  ]
};

function openRecordDialog(type, id = null) {
  currentType = type;
  editingId = id;

  const item = id
    ? records[type].find(record => String(record.id) === String(id))
    : {};

  const titles = {
    appointments: "Appointment",
    tasks: "Pending work",
    calls: "Call reminder",
    followups: "Follow-up"
  };

  $("dialogTitle").textContent =
    (id ? "Edit " : "Add ") + titles[type];

  $("dialogKicker").textContent = id ? "EDIT RECORD" : "NEW RECORD";

  $("dialogFields").innerHTML = fields[type].map(field => {
    const [name, label, kind, required, options] = field;
    const value = item?.[name] ?? "";
    const full = kind === "textarea" || name === "notes" ? " full" : "";

    let control = "";

    if (kind === "textarea") {
      control = `<textarea class="field-textarea" name="${name}" placeholder="${label}">${escapeHTML(value)}</textarea>`;
    } else if (kind === "select") {
      control = `<select class="field-select" name="${name}">${options.map(option =>
        `<option value="${escapeHTML(option)}" ${value === option ? "selected" : ""}>${escapeHTML(option)}</option>`
      ).join("")}</select>`;
    } else {
      control = `<input class="field-input" name="${name}" type="${kind}" value="${escapeHTML(value)}" ${required ? "required" : ""}>`;
    }

    return `<div class="field-wrap${full}">
      <label>${escapeHTML(label)}</label>${control}
    </div>`;
  }).join("");

  $("recordDialog").showModal();
}

function closeRecordDialog() {
  $("recordDialog").close();
  editingId = null;
}

$("recordForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!currentUser) return;

  const formData = new FormData(event.currentTarget);
  const item = {};

  for (const [key, value] of formData.entries()) {
    item[key] = String(value).trim();
  }

  item.status = editingId
    ? records[currentType].find(record => String(record.id) === String(editingId))?.status || "Pending"
    : "Pending";

  try {
    await saveRecord(currentType, item);
    closeRecordDialog();
  } catch (error) {
    toast(error.message || "Unable to save record.");
  }
});

$("closeDialog").addEventListener("click", closeRecordDialog);
$("cancelDialog").addEventListener("click", closeRecordDialog);

/* =========================================
   RENDERING
========================================= */

function renderCard(type, item) {
  const title = type === "calls"
    ? item.person || "Call"
    : item.title || "Untitled";

  const details = [
    item.date ? `📅 ${item.date}` : "",
    item.time ? `🕒 ${item.time}` : "",
    item.location ? `📍 ${item.location}` : "",
    item.phone ? `☎ ${item.phone}` : "",
    item.person && type !== "calls" ? `👤 ${item.person}` : "",
    item.priority ? `Priority: ${item.priority}` : "",
    item.notes || ""
  ].filter(Boolean);

  const done = item.status === "Completed";

  return `
    <article class="record-card">
      <h4>${escapeHTML(title)}</h4>
      ${details.map(detail => `<p>${escapeHTML(detail)}</p>`).join("")}
      <div class="card-meta">
        <span class="status ${done ? "done" : ""}">${done ? "Completed" : "Pending"}</span>
      </div>
      <div class="card-actions">
        <button class="small-btn complete" data-action="toggle" data-type="${type}" data-id="${item.id}">
          ${done ? "Reopen" : "Complete"}
        </button>
        <button class="small-btn" data-action="edit" data-type="${type}" data-id="${item.id}">Edit</button>
        <button class="small-btn" data-action="delete" data-type="${type}" data-id="${item.id}">Delete</button>
      </div>
    </article>`;
}

function renderList(type) {
  const ids = {
    appointments: "appointmentsList",
    tasks: "tasksList",
    calls: "callsList",
    followups: "followupsList"
  };

  const container = $(ids[type]);
  if (!container) return;

  let list = [...records[type]];

  if (type === "appointments" && $("appointmentSearch")) {
    const query = $("appointmentSearch").value.toLowerCase();
    const month = $("monthFilter").value;

    list = list.filter(item => {
      const text = `${item.title || ""} ${item.person || ""} ${item.location || ""}`.toLowerCase();
      return text.includes(query) && (!month || (item.date || "").startsWith(month));
    });
  }

  container.innerHTML = list.length
    ? list.map(item => renderCard(type, item)).join("")
    : `<div class="empty-state">No records yet. Add your first record.</div>`;
}

function renderDashboard() {
  const today = todayISO();

  $("todayCount").textContent =
    records.appointments.filter(item => item.date === today).length;

  $("pendingCount").textContent =
    records.tasks.filter(item => item.status !== "Completed").length;

  $("callsCount").textContent =
    records.calls.filter(item => item.status !== "Completed").length;

  $("followCount").textContent =
    records.followups.filter(item => item.status !== "Completed").length;

  const upcoming = [...records.appointments]
    .filter(item => item.date >= today)
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
    .slice(0, 5);

  $("upcomingList").className = "record-list" +
    (upcoming.length ? "" : " empty-state");

  $("upcomingList").innerHTML = upcoming.length
    ? upcoming.map(item => `
      <div class="record-row">
        <div class="date-tile">
          <b>${escapeHTML((item.date || "").slice(8, 10))}</b>
          <small>${escapeHTML((item.date || "").slice(5, 7))}</small>
        </div>
        <div class="record-info">
          <strong>${escapeHTML(item.title)}</strong>
          <small>${escapeHTML(item.time || "")} ${escapeHTML(item.location || "")}</small>
        </div>
      </div>`).join("")
    : "No appointments yet. Add your first appointment.";

  const priorities = records.tasks
    .filter(item => item.status !== "Completed")
    .sort((a, b) => {
      const order = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
      return (order[a.priority] ?? 2) - (order[b.priority] ?? 2);
    }).slice(0, 5);

  $("priorityList").className = "record-list" +
    (priorities.length ? "" : " empty-state");

  $("priorityList").innerHTML = priorities.length
    ? priorities.map(item => `
      <div class="record-row">
        <div class="date-tile"><b>!</b><small>${escapeHTML(item.priority || "Work")}</small></div>
        <div class="record-info">
          <strong>${escapeHTML(item.title)}</strong>
          <small>${escapeHTML(item.date || "No due date")}</small>
        </div>
      </div>`).join("")
    : "Your priority list is clear.";
}

function renderAll() {
  renderDashboard();
  Object.keys(TABLES).forEach(renderList);
}

/* =========================================
   NAVIGATION
========================================= */

const viewTitles = {
  dashboard: "Good day. Here's your overview.",
  appointments: "Appointments & meetings",
  tasks: "Pending works",
  calls: "Call reminders",
  followups: "Follow-ups"
};

function showView(view) {
  document.querySelectorAll(".view").forEach(el => el.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(el => el.classList.remove("active"));

  const section = $(view + "View");
  if (section) section.classList.add("active");

  const nav = document.querySelector(`.nav-item[data-view="${view}"]`);
  if (nav) nav.classList.add("active");

  $("pageTitle").textContent = viewTitles[view] || "My Workspace";
  $("sidebar").classList.remove("open");
}

document.querySelectorAll(".nav-item").forEach(button => {
  button.addEventListener("click", () => showView(button.dataset.view));
});

document.querySelectorAll("[data-goto]").forEach(button => {
  button.addEventListener("click", () => showView(button.dataset.goto));
});

$("menuBtn").addEventListener("click", () => {
  $("sidebar").classList.toggle("open");
});

/* =========================================
   ADD BUTTONS
========================================= */

$("quickAdd").addEventListener("click", () => openRecordDialog("appointments"));
$("addAppointment").addEventListener("click", () => openRecordDialog("appointments"));
$("addTask").addEventListener("click", () => openRecordDialog("tasks"));
$("addCall").addEventListener("click", () => openRecordDialog("calls"));
$("addFollow").addEventListener("click", () => openRecordDialog("followups"));

/* =========================================
   CARD ACTIONS
========================================= */

document.addEventListener("click", async event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const { action, type, id } = button.dataset;

  try {
    if (action === "edit") openRecordDialog(type, id);
    if (action === "delete") await deleteRecord(type, id);
    if (action === "toggle") await toggleComplete(type, id);
  } catch (error) {
    toast(error.message);
  }
});

/* =========================================
   SEARCH
========================================= */

$("appointmentSearch").addEventListener("input", () => renderList("appointments"));
$("monthFilter").addEventListener("change", () => renderList("appointments"));

/* =========================================
   MONTHLY PDF
========================================= */

$("exportPdf").addEventListener("click", () => {
  const month = $("monthFilter").value || todayISO().slice(0, 7);

  const items = records.appointments
    .filter(item => (item.date || "").startsWith(month))
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  const content = items.map(item => `
    <tr>
      <td>${escapeHTML(item.date || "")}</td>
      <td>${escapeHTML(item.time || "")}</td>
      <td>${escapeHTML(item.title || "")}</td>
      <td>${escapeHTML(item.person || "")}</td>
      <td>${escapeHTML(item.location || "")}</td>
    </tr>`).join("");

  const win = window.open("", "_blank");

  if (!win) {
    toast("Allow pop-ups to export PDF.");
    return;
  }

  win.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Monthly Appointments - ${month}</title>
      <style>
        body{font-family:Arial,sans-serif;padding:30px;color:#172b24}
        h1{color:#08785b}table{width:100%;border-collapse:collapse;margin-top:25px}
        th,td{border:1px solid #ccd8cf;padding:10px;text-align:left;font-size:12px}
        th{background:#0b4935;color:white}
      </style>
    </head>
    <body>
      <h1>MY EXECUTIVE ASSISTANT</h1>
      <h2>Monthly Appointment Report</h2>
      <p>Month: ${month}</p>
      <table>
        <thead><tr><th>Date</th><th>Time</th><th>Appointment</th><th>Person</th><th>Location</th></tr></thead>
        <tbody>${content || '<tr><td colspan="5">No appointments for this month.</td></tr>'}</tbody>
      </table>
      <script>window.onload=()=>window.print();<\/script>
    </body>
    </html>
  `);

  win.document.close();
});

/* =========================================
   THEME
========================================= */

$("themeBtn").addEventListener("click", () => {
  document.body.classList.toggle("dark");
  localStorage.setItem("mea_theme",
    document.body.classList.contains("dark") ? "dark" : "light");
});

if (localStorage.getItem("mea_theme") === "dark") {
  document.body.classList.add("dark");
}

/* =========================================
   LANGUAGE BUTTON
========================================= */

$("langBtn").addEventListener("click", () => {
  language = language === "en" ? "ta" : "en";

  document.querySelectorAll("[data-en][data-ta]").forEach(el => {
    el.textContent = language === "ta" ? el.dataset.ta : el.dataset.en;
  });

  $("langBtn").textContent = language === "ta" ? "EN / த" : "த / EN";
});

/* =========================================
   AUTH SESSION CHECK
========================================= */

async function startApp() {
  try {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;

    if (data.session?.user) {
      currentUser = data.session.user;
      await ensureProfile();
      await migrateLocalData();
      await loadAllRecords();
      showApplication();
      updateProfile();
    } else {
      showLogin();
    }
  } catch (error) {
    console.error(error);
    showLogin();
    authMessage(error.message || "Unable to connect to your account.", "error");
  }
}

db.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    currentUser = null;
    showLogin();
  }
});

startApp();
