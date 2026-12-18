
const $ = (id) => document.getElementById(id);

const screens = [
  "setup-screen",
  "register-screen",
  "admin-login-screen",
  "forum-screen",
  "application-screen",
  "admin-screen"
];

let db = null;
let currentUser = null;
let currentProfile = null;
let currentRole = "photographer";

let signatureCanvas = null;
let ctx = null;
let strokes = [];
let drawing = false;
let currentStroke = [];

const cfg = {
  url: "https://cvebsnxtaqmjhbusdhje.supabase.co",
  key: "sb_publishable_huXV7f844kiIousJffwLyA_ed7QgAtI"
};

function showScreen(id) {
  screens.forEach((screen) => {
    const element = $(screen);
    if (element) element.classList.toggle("hidden", screen !== id);
  });
}

function toast(message) {
  const element = $("toast");
  if (!element) {
    alert(message);
    return;
  }

  element.textContent = message;
  element.classList.add("show");
  setTimeout(() => element.classList.remove("show"), 3000);
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function roleName(role) {
  return role === "editor" ? "фоторедактора" : "фотографа";
}

function dateText(value) {
  return new Date(value).toLocaleString("ru-RU", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function isAdmin() {
  return currentProfile?.is_admin === true;
}

function setLoggedInInterface() {
  $("logout-btn")?.classList.remove("hidden");
  $("user-chip")?.classList.remove("hidden");

  if ($("user-chip")) {
    $("user-chip").textContent = currentProfile.name;
  }
}

function setLoggedOutInterface() {
  $("logout-btn")?.classList.add("hidden");
  $("user-chip")?.classList.add("hidden");
}

async function init() {
  const theme = localStorage.getItem("tver-photo-theme");

  if (theme === "light") {
    document.body.classList.add("light");
  }

  $("theme-toggle").onclick = () => {
    document.body.classList.toggle("light");

    localStorage.setItem(
      "tver-photo-theme",
      document.body.classList.contains("light") ? "light" : "dark"
    );
  };

  if (!cfg.url || !cfg.key || cfg.key.startsWith("ВСТАВЬ_")) {
    showScreen("setup-screen");
    toast("Не указан публичный ключ Supabase в app.js");
    return;
  }

  db = window.supabase.createClient(cfg.url, cfg.key);

  const { data, error } = await db.auth.getSession();

  if (error) throw error;

  if (data.session?.user) {
    currentUser = data.session.user;
    await loadProfileAndRoute();
  } else {
    setLoggedOutInterface();
    showScreen("register-screen");
  }
}

/* Регистрация обычного пользователя */

$("register-form").onsubmit = async (event) => {
  event.preventDefault();

  const name = $("display-name").value.trim();
  const email = $("register-email").value.trim();
  const password = $("register-password").value;

  if (name.length < 2) {
    toast("Имя должно быть не короче двух символов");
    return;
  }

  if (!email || password.length < 6) {
    toast("Проверь почту и пароль. Пароль — минимум 6 символов.");
    return;
  }

  const button = event.submitter;
  if (button) button.disabled = true;

  try {
    const { data, error } = await db.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: name
        }
      }
    });

    if (error) throw error;

    if (!data.session || !data.user) {
      toast("Регистрация создана. Подтверди почту, затем войди в аккаунт.");
      $("user-login-form")?.scrollIntoView({
        behavior: "smooth",
        block: "center"
      });
      return;
    }

    currentUser = data.user;

    const { error: profileError } = await db
      .from("profiles")
      .upsert(
        {
          id: currentUser.id,
          name
        },
        {
          onConflict: "id"
        }
      );

    if (profileError) throw profileError;

    await loadProfileAndRoute();
    toast("Аккаунт успешно создан!");
  } catch (error) {
    console.error(error);
    toast(error.message || "Не удалось зарегистрироваться");
  } finally {
    if (button) button.disabled = false;
  }
};

/* Вход обычного пользователя */

$("user-login-form").onsubmit = async (event) => {
  event.preventDefault();

  const email = $("login-email").value.trim();
  const password = $("login-password").value;

  const button = event.submitter;
  if (button) button.disabled = true;

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    currentUser = data.user;
    await loadProfileAndRoute();

    toast("Вход выполнен!");
  } catch (error) {
    console.error(error);
    toast(error.message || "Не удалось войти");
  } finally {
    if (button) button.disabled = false;
  }
};

/* Переход к входу директора */

$("admin-login-open").onclick = () => {
  showScreen("admin-login-screen");
};

$("back-register").onclick = () => {
  showScreen("register-screen");
};

/* Вход директора */

$("admin-login-form").onsubmit = async (event) => {
  event.preventDefault();

  const button = event.submitter;
  if (button) button.disabled = true;

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email: $("admin-email").value.trim(),
      password: $("admin-password").value
    });

    if (error) throw error;

    currentUser = data.user;
    await loadProfileAndRoute();

    if (!isAdmin()) {
      await db.auth.signOut();

      currentUser = null;
      currentProfile = null;

      setLoggedOutInterface();
      showScreen("register-screen");

      throw new Error("У этой учётной записи нет прав директора.");
    }

    toast("Вход директора выполнен!");
  } catch (error) {
    console.error(error);
    toast(error.message || "Ошибка входа");
  } finally {
    if (button) button.disabled = false;
  }
};

/* Выход из аккаунта */

$("logout-btn").onclick = async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    toast(error.message);
    return;
  }

  currentUser = null;
  currentProfile = null;

  setLoggedOutInterface();
  showScreen("register-screen");

  toast("Вы вышли из аккаунта");
};

/* Загрузка профиля и определение роли */

async function loadProfileAndRoute() {
  if (!currentUser) {
    throw new Error("Пользователь не найден");
  }

  const { data: adminData, error: adminError } = await db
    .from("admins")
    .select("user_id")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (adminError) throw adminError;

  const { data: profile, error: profileError } = await db
    .from("profiles")
    .select("id,name")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (profileError) throw profileError;

  const name =
    profile?.name ||
    currentUser.user_metadata?.display_name ||
    (adminData ? "Директор" : "Участник");

  if (!profile) {
    const { error } = await db
      .from("profiles")
      .insert({
        id: currentUser.id,
        name
      });

    if (error) throw error;
  }

  currentProfile = {
    id: currentUser.id,
    name,
    is_admin: !!adminData
  };

  setLoggedInInterface();

  if (isAdmin()) {
    showScreen("admin-screen");
    await loadAdmin();
  } else {
    showScreen("forum-screen");

    $("welcome-name").textContent = currentProfile.name;

    await loadUserData();
  }
}

/* Счётчик пользователей */

async function loadCount(target) {
  const { count, error } = await db
    .from("profiles")
    .select("*", {
      count: "exact",
      head: true
    });

  if (!error && $(target)) {
    $(target).textContent = count ?? 0;
  }
}

/* Личный кабинет пользователя */

async function loadUserData() {
  await loadCount("user-count");

  const { data, error } = await db
    .from("submissions")
    .select("id,role,full_name,status,created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", {
      ascending: false
    });

  if (error) {
    toast(error.message);
    return;
  }

  const host = $("my-applications");

  if (!data.length) {
    host.innerHTML = `
      <div class="empty-state">
        Пока заявлений нет. Выбери должность выше, чтобы подать первое.
      </div>
    `;
    return;
  }

  host.innerHTML = data.map((application) => `
    <div class="application-item">
      <div>
        <b>
          ${escapeHtml(roleName(application.role))}
          · ${escapeHtml(application.full_name)}
        </b>
        <p>Отправлено: ${dateText(application.created_at)}</p>
      </div>

      <span class="status">
        ${application.status === "answered"
          ? "Есть ответ"
          : "На рассмотрении"}
      </span>

      <button
        class="ghost-btn view-replies"
        data-id="${application.id}"
      >
        Ответ директора
      </button>

      <div
        class="reply-slot"
        id="reply-${application.id}"
      ></div>
    </div>
  `).join("");

  host.querySelectorAll(".view-replies").forEach((button) => {
    button.onclick = () => {
      loadReplies(
        button.dataset.id,
        `reply-${button.dataset.id}`
      );
    };
  });
}

/* Загрузка ответов директора */

async function loadReplies(submissionId, targetId) {
  const { data, error } = await db
    .from("replies")
    .select("body,created_at")
    .eq("submission_id", submissionId)
    .order("created_at");

  if (error) {
    toast(error.message);
    return;
  }

  const target = $(targetId);
  if (!target) return;

  target.innerHTML = data.length
    ? data.map((reply) => `
        <div class="reply-box">
          <b>Ответ директора:</b><br>
          ${escapeHtml(reply.body)}
          <br>
          <small>${dateText(reply.created_at)}</small>
        </div>
      `).join("")
    : `
        <div class="reply-box">
          Ответов пока нет.
        </div>
      `;
}

$("refresh-user").onclick = loadUserData;

/* Открытие заявления */

document.querySelectorAll(".apply-btn").forEach((button) => {
  button.onclick = () => openApplication(button.dataset.role);
});

$("back-forum").onclick = () => {
  showScreen("forum-screen");
};

function openApplication(role) {
  currentRole = role;

  $("application-title").textContent =
    "Заявление на должность " +
    (role === "editor" ? "фоторедактора" : "фотографа");

  $("paper-role").textContent = roleName(role);

  $("today-date").textContent =
    new Date().toLocaleDateString("ru-RU");

  $("app-fullname").value = currentProfile?.name || "";

  showScreen("application-screen");

  initPad();
}

/* Поле для подписи */

function initPad() {
  signatureCanvas = $("signature-pad");
  ctx = signatureCanvas.getContext("2d");

  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#18365d";

  strokes = [];
  drawing = false;
  currentStroke = [];

  redraw();

  const getPosition = (event) => {
    const rect = signatureCanvas.getBoundingClientRect();

    return {
      x: (event.clientX - rect.left) *
        signatureCanvas.width / rect.width,
      y: (event.clientY - rect.top) *
        signatureCanvas.height / rect.height
    };
  };

  signatureCanvas.onpointerdown = (event) => {
    drawing = true;
    currentStroke = [getPosition(event)];

    signatureCanvas.setPointerCapture(event.pointerId);
  };

  signatureCanvas.onpointermove = (event) => {
    if (!drawing) return;

    currentStroke.push(getPosition(event));
    redraw(true);
  };

  signatureCanvas.onpointerup = () => {
    if (!drawing) return;

    drawing = false;
    strokes.push(currentStroke);
    currentStroke = [];

    redraw();
  };

  signatureCanvas.onpointercancel = () => {
    drawing = false;
    currentStroke = [];
    redraw();
  };
}

function drawStroke(stroke) {
  if (!stroke?.length) return;

  ctx.beginPath();

  ctx.moveTo(stroke[0].x, stroke[0].y);

  for (let i = 1; i < stroke.length; i++) {
    ctx.lineTo(stroke[i].x, stroke[i].y);
  }

  if (stroke.length === 1) {
    ctx.lineTo(
      stroke[0].x + 0.1,
      stroke[0].y + 0.1
    );
  }

  ctx.stroke();
}

function redraw(includeCurrent = false) {
  if (!ctx || !signatureCanvas) return;

  ctx.clearRect(
    0,
    0,
    signatureCanvas.width,
    signatureCanvas.height
  );

  strokes.forEach(drawStroke);

  if (includeCurrent) {
    drawStroke(currentStroke);
  }
}

/* Кнопки управления подписью */

$("undo-sign").onclick = () => {
  strokes.pop();
  redraw();
};

$("clear-sign").onclick = () => {
  strokes = [];
  redraw();
};

/* Отправка заявления */

$("send-application").onclick = async () => {
  const fullName = $("app-fullname").value.trim();

  if (fullName.length < 5) {
    toast("Впиши ФИО полностью");
    return;
  }

  if (!strokes.length) {
    toast("Поставь подпись в поле справа");
    return;
  }

  const button = $("send-application");
  button.disabled = true;

  try {
    const { error } = await db
      .from("submissions")
      .insert({
        user_id: currentUser.id,
        role: currentRole,
        full_name: fullName,
        signature_data: signatureCanvas.toDataURL("image/png")
      });

    if (error) throw error;

    toast("Заявление отправлено директору!");

    showScreen("forum-screen");
    await loadUserData();
  } catch (error) {
    console.error(error);
    toast(error.message || "Не удалось отправить заявление");
  } finally {
    button.disabled = false;
  }
};

/* Вкладки директорской панели */

document.querySelectorAll(".tab-btn").forEach((button) => {
  button.onclick = () => {
    document.querySelectorAll(".tab-btn").forEach((item) => {
      item.classList.toggle("active", item === button);
    });

    $("admin-applications").classList.toggle(
      "hidden",
      button.dataset.tab !== "applications"
    );

    $("admin-users").classList.toggle(
      "hidden",
      button.dataset.tab !== "users"
    );
  };
});

/* Директорская панель */

async function loadAdmin() {
  await loadCount("admin-user-count");
  await loadAdminApplications();
  await loadAdminUsers();
}

/* Заявления для директора */

async function loadAdminApplications() {
  const { data, error } = await db
    .from("submissions")
    .select("id,user_id,role,full_name,signature_data,status,created_at")
    .order("created_at", {
      ascending: false
    });

  if (error) {
    $("admin-applications").innerHTML = `
      <div class="empty-state">
        ${escapeHtml(error.message)}
      </div>
    `;
    return;
  }

  if (!data.length) {
    $("admin-applications").innerHTML = `
      <div class="empty-state">
        Входящих заявлений пока нет.
      </div>
    `;
    return;
  }

  const userIds = [...new Set(data.map((item) => item.user_id))];

  const { data: profiles } = await db
    .from("profiles")
    .select("id,name")
    .in("id", userIds);

  const names = Object.fromEntries(
    (profiles || []).map((profile) => [
      profile.id,
      profile.name
    ])
  );

  $("admin-applications").innerHTML = `
    <div class="admin-list">
      ${data.map((application) => `
        <article class="admin-item">
          <h3>
            ${escapeHtml(roleName(application.role))}
            · ${escapeHtml(application.full_name)}
          </h3>

          <div class="admin-meta">
            <span>
              Аккаунт:
              ${escapeHtml(names[application.user_id] || "Участник")}
            </span>

            <span>${dateText(application.created_at)}</span>

            <span>
              ${application.status === "answered"
                ? "Отвечено"
                : "Ожидает ответа"}
            </span>
          </div>

          <details>
            <summary style="cursor:pointer;color:var(--blue);font-size:12px;margin-top:12px">
              Посмотреть подпись
            </summary>

            <img
              alt="Подпись заявителя"
              src="${application.signature_data}"
              style="display:block;max-width:260px;width:100%;background:#fff;border-radius:8px;margin-top:10px"
            >
          </details>

          <div class="admin-reply">
            <label>Ответ заявителю</label>

            <textarea
              id="reply-text-${application.id}"
              placeholder="Напиши ответ…"
            ></textarea>

            <button
              class="primary-btn send-reply"
              data-id="${application.id}"
            >
              Отправить ответ
            </button>

            <div id="admin-replies-${application.id}"></div>
          </div>
        </article>
      `).join("")}
    </div>
  `;

  for (const application of data) {
    loadReplies(
      application.id,
      `admin-replies-${application.id}`
    );
  }

  document.querySelectorAll(".send-reply").forEach((button) => {
    button.onclick = () => sendReply(button.dataset.id);
  });
}

/* Отправка ответа директором */

async function sendReply(id) {
  const textarea = $("reply-text-" + id);
  const body = textarea.value.trim();

  if (body.length < 2) {
    toast("Напиши текст ответа");
    return;
  }

  const { error } = await db
    .from("replies")
    .insert({
      submission_id: id,
      admin_id: currentUser.id,
      body
    });

  if (error) {
    toast(error.message);
    return;
  }

  const { error: updateError } = await db
    .from("submissions")
    .update({
      status: "answered"
    })
    .eq("id", id);

  if (updateError) {
    toast("Ответ сохранён, но статус не обновился: " + updateError.message);
    return;
  }

  textarea.value = "";

  toast("Ответ отправлен пользователю");

  await loadAdminApplications();
}

/* Список пользователей */

async function loadAdminUsers() {
  const { data, error } = await db
    .from("profiles")
    .select("id,name,created_at")
    .order("created_at", {
      ascending: false
    });

  if (error) {
    $("admin-users").innerHTML = `
      <div class="empty-state">
        ${escapeHtml(error.message)}
      </div>
    `;
    return;
  }

  $("admin-users").innerHTML = data.length
    ? data.map((profile) => `
        <div class="user-item">
          <b>${escapeHtml(profile.name)}</b>

          <span>
            В фотослужбе с
            ${new Date(profile.created_at).toLocaleDateString("ru-RU")}
          </span>
        </div>
      `).join("")
    : `
        <div class="empty-state">
          Пользователей пока нет.
        </div>
      `;
}

/* Запуск сайта */

init().catch((error) => {
  console.error(error);
  toast(error.message || "Ошибка запуска сайта");
});
                
