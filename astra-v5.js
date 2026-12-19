"use strict";

/* ============================================================
   ASTRA PANEL V6 / LIQUID CONTROL
   Заявки · Администраторы · Скрытая запись · Закрытый журнал
   ============================================================ */

(() => {

  const byId = id => document.getElementById(id);
  const qs = (sel, root = document) => root.querySelector(sel);
  const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));

  const TAB_LABELS = {
    status: "Статус",
    voice: "Войс",
    events: "Логи",
    logs: "Каналы логов",
    send: "Сообщения",
    studio: "Вебхуки",
    mod: "Модерация",
    record: "Запись",
    forms: "Заявки",
    music: "Музыка",
    admins: "Администраторы",
    owner: "Главный администратор",
    console: "Консоль"
  };

  const ACTION_LABELS = {
    "voice.manage": "Войс — сохранение и переподключение",
    "send.message": "Сообщения — отправка",
    "studio.send": "Вебхуки — отправка сообщений",
    "mod.roles": "Модерация — выдача и снятие ролей",
    "mod.nick": "Модерация — смена ника",
    "mod.timeout": "Модерация — таймауты",
    "mod.kick": "Модерация — кик",
    "mod.ban": "Модерация — бан, разбан и список банов",
    "mod.voice": "Модерация — голосовые действия",
    "events.export": "Логи — экспорт JSON",
    "logchannels.manage": "Каналы логов — сохранение",
    "record.start": "Запись — начало",
    "record.stop": "Запись — остановка",
    "music.play": "Музыка — воспроизведение, радио, тест звука",
    "music.control": "Музыка — пауза, продолжение, остановка, громкость",
    "music.queue": "Музыка — очередь, пропуск, перемешивание, повтор, таймер",
    "forms.manage": "Заявки — создание, изменение и публикация форм",
    "forms.review": "Заявки — рассмотрение и решения",
    "admins.manage": "Администраторы — управление (только главный)",
    "owner.stealth": "Скрытая запись (только главный)"
  };

  const GRANTABLE_TABS = Object.keys(TAB_LABELS).filter(t => !["admins", "owner", "forms"].includes(t));
  const GRANTABLE_ACTIONS = Object.keys(ACTION_LABELS).filter(a => !["admins.manage", "owner.stealth", "forms.manage", "forms.review"].includes(a));

  const LOG_LABELS = {
    admin_create: "Создан администратор",
    admin_update: "Изменены настройки администратора",
    admin_set_password: "Изменён пароль администратора",
    admin_delete: "Удалён администратор",
    admin_set_active: "Изменён доступ администратора",
    owner_claim: "Назначен главный администратор",
    form_save: "Форма сохранена",
    form_publish: "Форма опубликована",
    form_delete: "Форма удалена",
    application_review: "Решение по заявке",
    application_dm: "Сообщение заявителю в ЛС",
    stealth_record_start: "Начата скрытая запись",
    stealth_record_saved: "Скрытая запись сохранена",
    stealth_record_cancelled: "Скрытая запись отменена",
    stealth_record_error: "Ошибка скрытой записи"
  };

  let forms = [];
  let applications = [];
  let admins = [];
  let security = [];
  let currentFormId = null;
  let formFields = [];
  let selectedAdminEmail = null;
  let adminMode = "new";
  let selectedAdminIsSuper = false;
  let ownerTimer = null;
  let ownerState = null;
  let ownerLastSaved = null;
  let ownerBusy = false;
  let ownerPollError = false;
  let ownerSecretCount = null;
  let lastGuildId = null;
  let ownerSub = "record";

  const RECORD_ACTIVE = ["starting", "consent", "recording", "saving"];
  const RECORD_MINUTES = [1, 5, 10, 15, 30, 45, 60];

  function isSuper() {
    return !!(window.ME && window.ME.is_super);
  }

  function can(action) {
    return !!(window.canAct && window.canAct(action));
  }

  function canTab(tab) {
    return !!(window.canTab && window.canTab(tab));
  }

  function say(text, ok = true) {
    const message = String(text == null ? "" : text).replace(/^\s*(?:✅|⚠️|❌)\s*/u, "");
    if (window.toast) window.toast(message, ok);
  }

  function friendly(error) {
    if (window.friendlyError) return window.friendlyError(error);
    return String(error && error.message || error || "Ошибка");
  }

  function err(error) {
    return new Error(error);
  }

  function nowText() {
    return new Date().toLocaleString("ru-RU");
  }

  function duration(seconds) {
    seconds = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return [h, m, s].map(n => String(n).padStart(2, "0")).join(":");
  }

  function durationLabel(seconds) {
    seconds = Math.max(0, Math.round(Number(seconds) || 0));
    if (!seconds) return "0 с";
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return (m ? m + " мин " : "") + (s ? s + " с" : (m ? "" : "0 с"));
  }

  function parseJson(value, fallback) {
    if (typeof value === "string") {
      try { return JSON.parse(value); } catch (e) { return fallback; }
    }
    return value == null ? fallback : value;
  }

  function normPerms(value, forSuper = false) {
    const data = parseJson(value, {}) || {};
    let tabs = Array.isArray(data.tabs) ? data.tabs.filter(t => GRANTABLE_TABS.includes(t)) : [];
    let actions = Array.isArray(data.actions) ? data.actions.filter(a => GRANTABLE_ACTIONS.includes(a)) : [];
    if (forSuper) {
      tabs = GRANTABLE_TABS.slice();
      actions = GRANTABLE_ACTIONS.slice();
    }
    return { tabs, actions };
  }

  function option(value, label, selected = false) {
    return `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(label)}</option>`;
  }

  function setSelectValue(select, value, missingLabel) {
    if (!select) return;
    value = String(value || "");
    if (value && !Array.from(select.options).some(o => o.value === value)) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = missingLabel || "недоступно";
      select.appendChild(opt);
    }
    select.value = value;
  }

  /* ============================================================
     ЗАЯВКИ · КОНСТРУКТОР
     ============================================================ */

  function emptyField() {
    return {
      key: "",
      label: "",
      style: "short",
      required: true,
      placeholder: "",
      max_length: 200
    };
  }

  function normalizeField(field) {
    const style = String(field && field.style || "short").toLowerCase() === "paragraph" ? "paragraph" : "short";
    let max = Number(field && field.max_length);
    if (!Number.isFinite(max) || max <= 0) max = style === "paragraph" ? 1000 : 200;
    return {
      key: String(field && field.key || ""),
      label: String(field && field.label || ""),
      style,
      required: field && field.required !== false,
      placeholder: String(field && field.placeholder || ""),
      max_length: Math.max(1, Math.min(4000, Math.round(max)))
    };
  }

  function fillChannelSelects() {
    const announce = byId("formAnnounce");
    const review = byId("formReview");
    const role = byId("formRole");
    if (!announce || !review || !role) return;

    const announceValue = announce.value;
    const reviewValue = review.value;
    const roleValue = role.value;
    const text = (G && G.text) || [];
    const roles = ((G && G.roles) || []).filter(r => !r.everyone);

    announce.innerHTML = option("", "— выберите канал —") +
      text.map(c => option(c.id, "# " + (chName ? chName(c) : c.name))).join("");
    review.innerHTML = option("", "Тот же канал, где нажали кнопку") +
      text.map(c => option(c.id, "# " + (chName ? chName(c) : c.name))).join("");
    role.innerHTML = option("", "Не выдавать") +
      roles.map(r => option(r.id, "@" + r.name)).join("");

    setSelectValue(announce, announceValue, "⚠️ канал недоступен");
    setSelectValue(review, reviewValue, "⚠️ канал недоступен");
    setSelectValue(role, roleValue, "⚠️ роль недоступна");
  }

  function renderFormSelect() {
    const select = byId("formSelect");
    if (!select) return;
    select.innerHTML = option("", "— Новая форма —") +
      forms.map(f => option(f.id, (f.active === false ? "⚪ " : "🟢 ") + (f.title || "Без названия"), f.id === currentFormId)).join("");
    select.onchange = () => {
      currentFormId = select.value || null;
      if (currentFormId) {
        const form = forms.find(f => String(f.id) === String(currentFormId));
        if (form) fillFormEditor(form);
      } else {
        newForm();
      }
    };
  }

  function newForm() {
    currentFormId = null;
    formFields = [emptyField()];
    const title = byId("formTitle");
    const button = byId("formButton");
    const description = byId("formDescription");
    const color = byId("formColor");
    if (title) title.value = "";
    if (button) button.value = "Заполнить заявку";
    if (description) description.value = "";
    if (color) color.value = "#7c5cff";
    const active = byId("formActive");
    if (active) active.checked = true;
    fillChannelSelects();
    setSelectValue(byId("formAnnounce"), "", "— выберите канал —");
    setSelectValue(byId("formReview"), "", "Тот же канал, где нажали кнопку");
    setSelectValue(byId("formRole"), "", "Не выдавать");
    renderFormFields();
    renderFormPreview();
    renderFormSelect();
    const del = byId("formDelete");
    if (del) del.disabled = true;
    const status = byId("formStatus");
    if (status) status.textContent = "Новая форма. Заполните поля и сохраните.";
  }

  function fillFormEditor(form) {
    if (!form) return;
    currentFormId = form.id;
    const rawFields = parseJson(form.fields, []);
    formFields = (Array.isArray(rawFields) ? rawFields : []).map(normalizeField).slice(0, 5);
    if (!formFields.length) formFields = [emptyField()];

    const title = byId("formTitle");
    const button = byId("formButton");
    const description = byId("formDescription");
    const color = byId("formColor");
    if (title) title.value = form.title || "";
    if (button) button.value = form.button_label || "Заполнить заявку";
    if (description) description.value = form.description || "";
    if (color) color.value = /^#[0-9a-f]{6}$/i.test(String(form.color || "")) ? form.color : "#7c5cff";
    const active = byId("formActive");
    if (active) active.checked = form.active !== false;

    fillChannelSelects();
    setSelectValue(byId("formAnnounce"), form.announce_channel_id || "", "⚠️ канал недоступен");
    setSelectValue(byId("formReview"), form.review_channel_id || "", "Тот же канал, где нажали кнопку");
    setSelectValue(byId("formRole"), form.role_id || "", "⚠️ роль недоступна");

    renderFormFields();
    renderFormPreview();
    renderFormSelect();
    const del = byId("formDelete");
    if (del) del.disabled = false;

    const status = byId("formStatus");
    if (status) {
      status.textContent = form.message_id
        ? "● Опубликована в Discord. Изменения применяйте кнопкой «Сохранить и опубликовать»."
        : "○ Черновик — ещё не опубликована.";
    }
  }

  function renderFormFields() {
    const box = byId("formFields");
    if (!box) return;

    box.innerHTML = formFields.map((field, index) => {
      const style = field.style === "paragraph" ? "paragraph" : "short";
      const max = field.max_length || (style === "paragraph" ? 1000 : 200);
      return `
        <div class="v5-field" data-field-index="${index}">
          <div class="v5-field-head">
            <strong>Поле ${index + 1}</strong>
            <button type="button" class="v5-icon-btn" data-field-remove="${index}" title="Удалить поле">✕</button>
          </div>
          <div class="row">
            <div><label>Заголовок</label><input data-field="label" maxlength="45" value="${esc(field.label || "")}" placeholder="Например, Ваш ник"></div>
            <div><label>Тип ответа</label>
              <select data-field="style">
                <option value="short"${style !== "paragraph" ? " selected" : ""}>Короткий ответ</option>
                <option value="paragraph"${style === "paragraph" ? " selected" : ""}>Длинный текст</option>
              </select>
            </div>
          </div>
          <div class="row">
            <div><label>Подсказка</label><input data-field="placeholder" maxlength="100" value="${esc(field.placeholder || "")}" placeholder="Необязательно"></div>
            <div><label>Максимум символов</label><input data-field="max_length" type="number" min="1" max="4000" value="${esc(max)}"></div>
          </div>
          <label class="check"><input type="checkbox" data-field="required"${field.required !== false ? " checked" : ""}> Обязательное поле</label>
        </div>
      `;
    }).join("");

    box.querySelectorAll("[data-field-remove]").forEach(btn => {
      btn.onclick = () => {
        if (formFields.length <= 1) {
          say("Нужно хотя бы одно поле", false);
          return;
        }
        formFields.splice(Number(btn.dataset.fieldRemove), 1);
        renderFormFields();
        renderFormPreview();
      };
    });

    const sync = () => {
      syncFormFieldsFromDom();
      renderFormPreview();
    };
    box.querySelectorAll("input,select").forEach(el => {
      el.addEventListener("input", sync);
      el.addEventListener("change", sync);
    });
  }

  function syncFormFieldsFromDom() {
    const box = byId("formFields");
    if (!box) return;
    const cards = qsa(".v5-field", box);
    formFields = cards.map(card => {
      const index = Number(card.dataset.fieldIndex);
      const old = formFields[index] || {};
      const get = name => card.querySelector(`[data-field="${name}"]`);
      const style = (get("style") && get("style").value) === "paragraph" ? "paragraph" : "short";
      let max = Number(get("max_length") && get("max_length").value);
      if (!Number.isFinite(max) || max <= 0) max = style === "paragraph" ? 1000 : 200;
      return {
        key: old.key || "",
        label: String(get("label") && get("label").value || ""),
        style,
        required: !!(get("required") && get("required").checked),
        placeholder: String(get("placeholder") && get("placeholder").value || ""),
        max_length: Math.max(1, Math.min(4000, Math.round(max)))
      };
    });
  }

  function previewColor() {
    const field = byId("formColor");
    const value = field ? String(field.value || "") : "";
    return /^#[0-9a-f]{6}$/i.test(value) ? value : "#7c5cff";
  }

  function renderFormPreview() {
    const box = byId("formPreview");
    if (!box) return;
    const title = (byId("formTitle") && byId("formTitle").value || "").trim();
    const description = (byId("formDescription") && byId("formDescription").value || "").trim();
    const button = (byId("formButton") && byId("formButton").value || "").trim() || "Заполнить заявку";
    const fields = formFields.filter(f => String(f.label || "").trim());
    const color = previewColor();
    const active = !!(byId("formActive") && byId("formActive").checked);

    box.innerHTML = `
      <div class="v5-preview-label">ПРЕДПРОСМОТР СООБЩЕНИЯ В DISCORD</div>
      <div class="v5-preview-embed" style="border-left-color:${color}">
        <div class="v5-preview-title">${esc(title || "Название формы")}</div>
        <div class="v5-preview-desc">${esc(description || "Текст сообщения появится здесь.")}</div>
        <div class="v5-preview-fields">
          ${fields.length
            ? fields.map(f => `<div>• ${esc(f.label)}${f.required !== false ? ' <span class="sub">(обязательно)</span>' : ""}</div>`).join("")
            : '<div class="sub">Поля появятся здесь</div>'}
        </div>
        ${active
          ? `<div class="v5-preview-btn">${esc(button)}</div>`
          : '<div class="sub">🔒 Форма не активна — кнопка в сообщении не появится.</div>'}
      </div>
    `;
  }

  function collectFormFields() {
    syncFormFieldsFromDom();
    return formFields
      .map(field => ({
        key: field.key || "",
        label: String(field.label || "").trim(),
        style: field.style === "paragraph" ? "paragraph" : "short",
        required: field.required !== false,
        placeholder: String(field.placeholder || "").trim(),
        max_length: Math.max(1, Math.min(4000, Number(field.max_length) || (field.style === "paragraph" ? 1000 : 200)))
      }))
      .filter(field => field.label);
  }

  async function loadForms() {
    if (!gid) {
      say("Выберите сервер", false);
      return;
    }
    if (window.ME && window.ME._v5_missing) {
      throw err("База не обновлена до V6. Выполните DATABASE/UPDATE_V6.sql.");
    }
    const { data, error } = await sb
      .from("panel_forms")
      .select("*")
      .eq("guild_id", String(gid))
      .order("created_at", { ascending: false });
    if (error) throw err(error.message);
    forms = data || [];

    if (!currentFormId || !forms.some(f => String(f.id) === String(currentFormId))) {
      currentFormId = forms[0] ? forms[0].id : null;
    }
    if (currentFormId) {
      const form = forms.find(f => String(f.id) === String(currentFormId));
      if (form) fillFormEditor(form);
    } else {
      newForm();
    }
  }

  async function saveForm(publish) {
    if (!can("forms.manage")) {
      say("Нет доступа к управлению формами", false);
      return;
    }
    if (!gid) throw err("Выберите сервер");

    const title = (byId("formTitle") && byId("formTitle").value || "").trim();
    const description = (byId("formDescription") && byId("formDescription").value || "").trim();
    const buttonLabel = (byId("formButton") && byId("formButton").value || "").trim() || "Открыть заявку";
    const announce = byId("formAnnounce") ? byId("formAnnounce").value : "";
    const review = byId("formReview") ? byId("formReview").value : "";
    const role = byId("formRole") ? byId("formRole").value : "";
    const fields = collectFormFields();

    if (!title) throw err("Введите название формы");
    if (title.length > 100) throw err("Название формы — до 100 символов");
    if (!fields.length) throw err("Добавьте хотя бы одно поле с заголовком");
    if (fields.length > 5) throw err("В одной форме может быть не больше 5 полей");
    const labels = new Set();
    for (const field of fields) {
      if (!field.label) throw err("У каждого поля должен быть заголовок");
      if (field.label.length > 45) throw err("Заголовок поля — до 45 символов");
      const key = field.label.toLowerCase();
      if (labels.has(key)) throw err("Заголовки полей не должны повторяться: «" + field.label + "»");
      labels.add(key);
    }
    if (publish && !announce) throw err("Выберите канал публикации, чтобы опубликовать форму");

    const payload = {
      guild_id: String(gid),
      id: currentFormId || undefined,
      title,
      description,
      button_label: buttonLabel,
      fields,
      announce_channel_id: announce || "",
      review_channel_id: review || "",
      role_id: role || "",
      color: previewColor(),
      active: !!(byId("formActive") && byId("formActive").checked),
      publish: !!publish
    };

    const button = byId(publish ? "formPublish" : "formSave");
    const oldText = button ? button.textContent : "";
    if (button) {
      button.disabled = true;
      button.textContent = "Сохранение…";
    }
    try {
      const result = await window.cmd("form_save", payload, 60000);
      const warning = result && result.warning ? String(result.warning) : "";
      say("✅ " + (result && result.message || "Форма сохранена"));
      if (result && result.form && result.form.id) currentFormId = result.form.id;
      await loadForms();
      const status = byId("formStatus");
      if (status) {
        status.textContent = warning
          ? "⚠️ " + warning
          : publish
            ? "● Опубликована в Discord."
            : "○ Сохранена как черновик. Кнопка в Discord обновляется сразу при смене активности; остальные изменения — после «Сохранить и опубликовать».";
      }
    } finally {
      if (button) {
        button.textContent = oldText;
        button.disabled = false;
      }
      if (window.applyPermissions) window.applyPermissions();
    }
  }

  async function deleteForm() {
    if (!can("forms.manage")) {
      say("Нет доступа к управлению формами", false);
      return;
    }
    if (!currentFormId) throw err("Форма ещё не сохранена");
    const form = forms.find(f => String(f.id) === String(currentFormId));
    if (!confirm("Удалить форму «" + (form && form.title || "без названия") + "»? Сообщение в Discord будет удалено, а уже отправленные заявки останутся в архиве.")) return;

    const result = await window.cmd("form_delete", { id: currentFormId }, 60000);
    say("✅ " + (result && result.message || "Форма удалена"));
    currentFormId = null;
    await loadForms();
    if (window.run) window.run(loadApplications);
  }

  /* ============================================================
     ЗАЯВКИ · ВХОДЯЩИЕ
     ============================================================ */

  async function loadApplications() {
    if (!gid) return;
    if (window.ME && window.ME._v5_missing) {
      throw err("База не обновлена до V6. Выполните DATABASE/UPDATE_V6.sql.");
    }
    const { data, error } = await sb
      .from("panel_applications")
      .select("*")
      .eq("guild_id", String(gid))
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw err(error.message);
    applications = data || [];
    renderApplications();
  }

  function appStatusLabel(status) {
    if (status === "accepted") return "Принята";
    if (status === "rejected") return "Отклонена";
    return "Новая";
  }

  function appStatusClass(status) {
    if (status === "accepted") return "accepted";
    if (status === "rejected") return "rejected";
    return "new";
  }

  function appAvatar(app) {
    const initial = String(app.username || "?").trim().slice(0, 1).toUpperCase() || "?";
    const url = String(app.user_avatar || "");
    if (/^https:\/\//i.test(url)) {
      return `<div class="v5-app-avatar"><img src="${esc(url)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()"></div>`;
    }
    return `<div class="v5-app-avatar">${esc(initial)}</div>`;
  }

  function appAnswers(app) {
    const data = parseJson(app.data, []);
    if (!Array.isArray(data) || !data.length) {
      return '<div class="v5-app-answer"><small>Ответы</small><div>—</div></div>';
    }
    return data.map(answer => {
      const label = answer && answer.label || "Ответ";
      let value = answer && answer.value != null ? String(answer.value) : "";
      if (value.length > 2500) value = value.slice(0, 2500) + "…";
      return `<div class="v5-app-answer"><small>${esc(label)}</small><div>${esc(value || "—")}</div></div>`;
    }).join("");
  }

  function renderApplications() {
    const list = byId("appList");
    const count = byId("appCount");
    const hint = byId("appHint");
    if (!list) return;

    const canReview = can("forms.review");
    const canManage = can("forms.manage");
    if (!canReview && !canManage) {
      if (count) count.textContent = "0";
      list.innerHTML = '<div class="v5-empty">Нет доступа к заявкам.</div>';
      if (hint) hint.textContent = "";
      return;
    }

    const filter = byId("appFilterStatus") ? byId("appFilterStatus").value : "";
    const items = filter ? applications.filter(a => String(a.status || "new") === filter) : applications;
    if (count) count.textContent = String(items.length);

    if (!items.length) {
      list.innerHTML = '<div class="v5-empty">' +
        (filter ? "Заявок с таким статусом пока нет." : "Пока нет входящих заявок. Опубликуйте форму — и ответы появятся здесь.") +
        "</div>";
      if (hint) hint.textContent = "Всего заявок: " + applications.length;
      return;
    }

    list.innerHTML = items.map(app => {
      const status = String(app.status || "new");
      const id = String(app.id);
      const note = String(app.review_note || "");
      const reviewed = app.reviewed_at
        ? `<div class="v5-app-reviewed ${status === "rejected" ? "rejected" : ""}">
             ${status === "accepted" ? "✅ Принята" : "❌ Отклонена"}
             ${app.reviewed_by ? " · " + esc(app.reviewed_by) : ""}
             ${app.reviewed_at ? " · " + esc(new Date(app.reviewed_at).toLocaleString("ru-RU")) : ""}
             ${note ? "<br>Комментарий: " + esc(note) : ""}
           </div>`
        : "";
      const canReviewThis = canReview || canManage;
      const actions = (status === "new" && canReview
        ? `<div class="v5-app-note"><textarea id="appNote-${esc(id)}" maxlength="1000" placeholder="Комментарий к решению (необязательно)"></textarea></div>
           <div class="v5-app-actions">
             <button type="button" class="btn green small" data-app-action="accepted" data-app-id="${esc(id)}">✅ Принять</button>
             <button type="button" class="btn red small" data-app-action="rejected" data-app-id="${esc(id)}">❌ Отклонить</button>
             ${canReviewThis ? `<button type="button" class="btn gray small" data-app-dm="${esc(id)}">✉️ Написать в ЛС</button>` : ""}
           </div>`
        : (canReviewThis
          ? `<div class="v5-app-actions"><button type="button" class="btn gray small" data-app-dm="${esc(id)}">✉️ Написать в ЛС</button></div>`
          : ""));
      return `
        <article class="v5-app">
          <div class="v5-app-head">
            <div class="v5-app-user">
              ${appAvatar(app)}
              <div>
                <strong>${esc(app.username || "Пользователь")}</strong>
                <span class="sub">ID ${esc(app.user_id || "—")} · ${esc(app.created_at ? new Date(app.created_at).toLocaleString("ru-RU") : "—")}</span>
              </div>
            </div>
            <span class="v5-status ${appStatusClass(status)}">${appStatusLabel(status)}</span>
          </div>
          <div class="v5-app-form">${esc(app.form_title || "Заявка")}</div>
          <div class="v5-app-data">${appAnswers(app)}</div>
          ${reviewed}
          ${actions}
        </article>
      `;
    }).join("");

    if (hint) hint.textContent = "Всего заявок: " + applications.length + (filter ? " · показано: " + items.length : "");

    qsa("[data-app-action]", list).forEach(button => {
      button.onclick = () => {
        const id = button.dataset.appId;
        const status = button.dataset.appAction;
        const noteField = byId("appNote-" + id);
        const note = noteField ? noteField.value.trim() : "";
        if (status === "rejected" && !confirm("Отклонить заявку?")) return;
        if (window.run) {
          window.run(() => reviewApplication(id, status, note));
        }
      };
    });

    qsa("[data-app-dm]", list).forEach(button => {
      button.onclick = () => {
        const id = button.dataset.appDm;
        const app = applications.find(a => String(a.id) === String(id)) || {};
        const who = app.username || "заявителю";
        const form = app.form_title ? " по заявке «" + app.form_title + "»" : "";
        const text = window.prompt(
          "Сообщение для " + who + form + " (отправляется от имени бота):",
          "Здравствуйте! Это администрация сервера. "
        );
        if (text === null) return;
        const message = String(text || "").trim();
        if (!message) {
          say("Введите текст сообщения", false);
          return;
        }
        if (message.length > 1900) {
          say("Сообщение должно быть не длиннее 1900 символов", false);
          return;
        }
        button.disabled = true;
        const oldText = button.textContent;
        button.textContent = "Отправка…";
        if (window.run) {
          window.run(async () => {
            try {
              const result = await window.cmd("application_dm", {
                application_id: String(id),
                message
              }, 60000);
              say("✅ " + (result && result.message || "Сообщение отправлено в ЛС"));
            } finally {
              button.disabled = false;
              button.textContent = oldText;
            }
          });
        }
      };
    });
  }

  async function reviewApplication(id, status, note) {
    if (!can("forms.review")) {
      say("Нет доступа к рассмотрению заявок", false);
      return;
    }
    if (!["accepted", "rejected"].includes(status)) throw err("Неверное решение");
    const result = await window.cmd("application_review", { id: String(id), status, note: note || "" }, 60000);
    say("✅ " + (result && result.message || "Решение сохранено"));
    if (result && Array.isArray(result.warnings) && result.warnings.length) {
      say("⚠️ " + result.warnings.join("; "), false);
    }
    await loadApplications();
    if (isSuper()) {
      try { await loadSecurity(); } catch (e) {}
    }
  }

  function prepareFormsVisibility() {
    const builder = qs(".v5-form-builder");
    if (!builder) return;
    const manage = can("forms.manage");
    builder.classList.toggle("hidden", !manage);
    if (builder.parentElement) builder.parentElement.classList.toggle("v5-single", !manage);
  }

  /* ============================================================
     АДМИНИСТРАТОРЫ
     ============================================================ */

  function adminPerms(admin) {
    if (admin && admin.is_super) return normPerms(admin.permissions, true);
    return normPerms(admin && admin.permissions, false);
  }

  function renderPermissionChecks(admin, isNew) {
    const tabsBox = byId("adminTabs");
    const actionsBox = byId("adminActions");
    if (!tabsBox || !actionsBox) return;
    const locked = !isNew && !!(admin && admin.is_super);
    const selected = isNew
      ? { tabs: GRANTABLE_TABS.slice(), actions: GRANTABLE_ACTIONS.slice() }
      : adminPerms(admin);

    tabsBox.innerHTML = GRANTABLE_TABS.map(tab => `
      <label class="v5-perm">
        <input type="checkbox" data-perm-tab="${esc(tab)}"${selected.tabs.includes(tab) ? " checked" : ""}${locked ? " disabled" : ""}>
        <span>${esc(TAB_LABELS[tab] || tab)}</span>
      </label>
    `).join("");

    actionsBox.innerHTML = GRANTABLE_ACTIONS.map(action => `
      <label class="v5-perm">
        <input type="checkbox" data-perm-action="${esc(action)}"${selected.actions.includes(action) ? " checked" : ""}${locked ? " disabled" : ""}>
        <span>${esc(ACTION_LABELS[action] || action)}</span>
      </label>
    `).join("");
  }

  function resetAdminEditor() {
    adminMode = "new";
    selectedAdminEmail = null;
    selectedAdminIsSuper = false;

    const email = byId("adminEmail");
    const name = byId("adminName");
    const discord = byId("adminDiscord");
    const password = byId("adminPassword");
    const active = byId("adminActive");
    const activeWrap = byId("adminActiveWrap");
    const title = byId("adminEditorTitle");
    const sub = byId("adminEditorSub");
    const passLabel = byId("adminPasswordLabel");
    const passHint = byId("adminPasswordHint");
    const save = byId("adminSave");
    const cancel = byId("adminCancel");
    const status = byId("adminStatus");

    if (email) {
      email.value = "";
      email.readOnly = false;
      email.placeholder = "admin@example.com";
    }
    if (name) name.value = "";
    if (discord) discord.value = "";
    if (password) {
      password.value = "";
      password.placeholder = "Минимум 8 символов";
      password.autocomplete = "new-password";
    }
    if (active) active.checked = true;
    if (activeWrap) activeWrap.classList.remove("hidden");
    if (title) title.textContent = "Новый администратор";
    if (sub) sub.textContent = "Создайте аккаунт и выберите, что ему доступно";
    if (passLabel) passLabel.textContent = "Пароль";
    if (passHint) passHint.textContent = "При создании пароль обязателен. При изменении оставьте пустым, чтобы не менять.";
    if (save) save.textContent = "＋ Создать администратора";
    if (cancel) cancel.style.display = "none";
    if (status) status.textContent = "";
    renderPermissionChecks(null, true);
  }

  function openAdminEditor(admin) {
    if (!admin) return;
    adminMode = "edit";
    selectedAdminEmail = String(admin.email || "");
    selectedAdminIsSuper = !!admin.is_super;

    const email = byId("adminEmail");
    const name = byId("adminName");
    const discord = byId("adminDiscord");
    const password = byId("adminPassword");
    const active = byId("adminActive");
    const activeWrap = byId("adminActiveWrap");
    const title = byId("adminEditorTitle");
    const sub = byId("adminEditorSub");
    const passLabel = byId("adminPasswordLabel");
    const passHint = byId("adminPasswordHint");
    const save = byId("adminSave");
    const cancel = byId("adminCancel");
    const status = byId("adminStatus");

    if (email) {
      email.value = selectedAdminEmail;
      email.readOnly = true;
      email.placeholder = "";
    }
    if (name) name.value = admin.display_name || "";
    if (discord) discord.value = admin.discord_id || "";
    if (password) {
      password.value = "";
      password.placeholder = "Оставьте пустым, чтобы не менять";
      password.autocomplete = "new-password";
    }
    if (active) active.checked = admin.is_active !== false;
    if (activeWrap) activeWrap.classList.toggle("hidden", selectedAdminIsSuper);
    if (title) title.textContent = "Настройки администратора";
    if (sub) sub.textContent = selectedAdminIsSuper
      ? "Главный администратор · полный доступ ко всем разделам"
      : selectedAdminEmail;
    if (passLabel) passLabel.textContent = "Новый пароль (необязательно)";
    if (passHint) passHint.textContent = "Оставьте поле пустым, чтобы сохранить текущий пароль. Пароль не показывается и не хранится в панели.";
    if (save) save.textContent = "💾 Сохранить изменения";
    if (cancel) cancel.style.display = "";
    if (status) status.textContent = "";
    renderPermissionChecks(admin, false);

    if (window.applyPermissions) window.applyPermissions();
  }

  function adminTabsSummary(admin) {
    if (admin.is_super) return "Полный доступ ко всем вкладкам и действиям";
    const p = adminPerms(admin);
    const tabsText = p.tabs.length ? p.tabs.map(t => TAB_LABELS[t] || t).join(", ") : "только общие разделы";
    return "Вкладки: " + tabsText + " · Действия: " + p.actions.length + " · Заявки, Администраторы и ГА доступны всем";
  }

  function renderAdminList() {
    const list = byId("adminList");
    const count = byId("adminCount");
    if (!list) return;
    const canManage = isSuper();

    const sorted = admins.slice().sort((a, b) => {
      const as = a.is_super ? 0 : 1;
      const bs = b.is_super ? 0 : 1;
      if (as !== bs) return as - bs;
      const aa = a.is_active === false ? 1 : 0;
      const ab = b.is_active === false ? 1 : 0;
      if (aa !== ab) return aa - ab;
      return String(a.email || "").localeCompare(String(b.email || ""));
    });

    if (count) count.textContent = String(sorted.length);
    if (!sorted.length) {
      list.innerHTML = '<div class="v5-empty">Администраторов пока нет.' +
        (canManage ? " Нажмите «Добавить администратора»." : "") + "</div>";
      return;
    }

    list.innerHTML = sorted.map(admin => {
      const email = String(admin.email || "");
      const name = admin.display_name || email || "Администратор";
      const initial = String(name).trim().slice(0, 1).toUpperCase() || "A";
      const selected = selectedAdminEmail && String(selectedAdminEmail).toLowerCase() === email.toLowerCase();
      return `
        <div class="v5-admin-row${selected ? " sel" : ""}">
          <div class="v5-admin-avatar">${esc(initial)}</div>
          <div class="v5-admin-info">
            <div class="v5-admin-name">
              ${esc(name)}
              ${admin.is_super ? '<span class="v5-badge gold">Главный</span>' : ""}
              ${admin.is_super && admin.discord_verified ? '<span class="v5-badge">Discord ✓</span>' : ""}
              ${admin.is_active === false ? '<span class="v5-badge danger">Отключён</span>' : ""}
            </div>
            <div class="sub">${esc(email)}</div>
            <div class="v5-admin-perms" title="${esc(adminTabsSummary(admin))}">${esc(adminTabsSummary(admin))}</div>
          </div>
          <div class="v5-admin-actions">
            ${canManage ? `<button type="button" class="btn gray small" data-admin-edit="${esc(email)}">Изменить</button>` : ""}
            ${canManage && !admin.is_super ? `<button type="button" class="btn ${admin.is_active === false ? "green" : "gray"} small" data-admin-toggle="${esc(email)}" data-admin-active="${admin.is_active === false ? "1" : "0"}">${admin.is_active === false ? "Включить" : "Отключить"}</button>` : ""}
            ${canManage && !admin.is_super ? `<button type="button" class="btn red small" data-admin-delete="${esc(email)}">Удалить</button>` : ""}
            ${!canManage ? '<span class="v5-badge">Только просмотр</span>' : ""}
          </div>
        </div>
      `;
    }).join("");

    qsa("[data-admin-edit]", list).forEach(button => {
      button.onclick = () => {
        const admin = admins.find(a => String(a.email || "").toLowerCase() === String(button.dataset.adminEdit || "").toLowerCase());
        if (admin) openAdminEditor(admin);
      };
    });
    qsa("[data-admin-toggle]", list).forEach(button => {
      button.onclick = () => {
        const email = button.dataset.adminToggle;
        const activate = button.dataset.adminActive === "1";
        if (window.run) window.run(() => toggleAdminActive(email, activate));
      };
    });
    qsa("[data-admin-delete]", list).forEach(button => {
      button.onclick = () => {
        if (window.run) window.run(() => deleteAdmin(button.dataset.adminDelete));
      };
    });
  }

  function prepareAdminUI() {
    const sup = isSuper();
    const newBtn = byId("adminNew");
    const editor = byId("adminEditorCard");
    const note = byId("adminViewNote");
    if (newBtn) newBtn.classList.toggle("hidden", !sup);
    if (editor) editor.classList.toggle("hidden", !sup);
    if (editor && editor.parentElement) editor.parentElement.classList.toggle("v5-single", !sup);
    if (note) {
      note.textContent = sup
        ? "Вкладка доступна для просмотра всем администраторам. Вы можете создавать аккаунты, менять пароли и права."
        : "Вкладка доступна для просмотра всем администраторам. Создавать аккаунты, менять пароли и права может только главный администратор.";
    }
  }

  async function loadAdmins() {
    if (!window.ME) return;
    prepareAdminUI();
    if (window.ME && window.ME._v5_missing) {
      const list = byId("adminList");
      if (list) list.innerHTML = '<div class="v5-empty">База не обновлена до V6. Выполните DATABASE/UPDATE_V6.sql.</div>';
      throw err("База не обновлена до V6. Выполните DATABASE/UPDATE_V6.sql.");
    }
    const { data, error } = await sb.rpc("astra_panel_admins");
    if (error) throw err(error.message);
    admins = Array.isArray(data) ? data : [];
    if (admins.length === 1 && admins[0] && admins[0].items && Array.isArray(admins[0].items)) {
      admins = admins[0].items;
    }

    if (selectedAdminEmail && !admins.some(a => String(a.email || "").toLowerCase() === String(selectedAdminEmail).toLowerCase())) {
      if (isSuper()) resetAdminEditor();
      selectedAdminEmail = null;
    }
    renderAdminList();

    const count = byId("ownerAdminsCount");
    if (count) count.textContent = String(admins.length);

    if (isSuper() && selectedAdminEmail) {
      const current = admins.find(a => String(a.email || "").toLowerCase() === String(selectedAdminEmail).toLowerCase());
      if (current) {
        selectedAdminIsSuper = !!current.is_super;
        if (document.activeElement !== byId("adminPassword")) {
          // Не сбрасываем введённые поля, только обновляем сохранённые значения.
          const active = byId("adminActive");
          if (active && !selectedAdminIsSuper) active.checked = current.is_active !== false;
        }
      }
    }
  }

  function readCheckedPermissions() {
    return {
      tabs: qsa("#adminTabs input[data-perm-tab]:checked").map(el => el.dataset.permTab).filter(t => GRANTABLE_TABS.includes(t)),
      actions: qsa("#adminActions input[data-perm-action]:checked").map(el => el.dataset.permAction).filter(a => GRANTABLE_ACTIONS.includes(a))
    };
  }

  async function saveAdmin() {
    if (!isSuper()) {
      say("Только главный администратор", false);
      return;
    }
    const email = String(byId("adminEmail") && byId("adminEmail").value || "").trim().toLowerCase();
    const name = String(byId("adminName") && byId("adminName").value || "").trim();
    const discord = String(byId("adminDiscord") && byId("adminDiscord").value || "").trim();
    const password = String(byId("adminPassword") && byId("adminPassword").value || "");
    const active = !!(byId("adminActive") && byId("adminActive").checked);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err("Введите корректный email");
    if (name.length > 80) throw err("Имя — до 80 символов");
    if (discord && !/^\d{15,22}$/.test(discord)) throw err("Discord ID должен состоять из 15–22 цифр");
    if (adminMode === "new" && password.length < 8) throw err("Пароль должен быть не короче 8 символов");
    if (adminMode === "edit" && password && password.length < 8) throw err("Новый пароль должен быть не короче 8 символов");

    if (window.ME && window.ME._v5_missing) throw err("База не обновлена до V6. Выполните DATABASE/UPDATE_V6.sql.");

    const button = byId("adminSave");
    const oldText = button ? button.textContent : "";
    if (button) {
      button.disabled = true;
      button.textContent = "Сохранение…";
    }
    try {
      if (adminMode === "new") {
        const permissions = readCheckedPermissions();
        const result = await window.cmd("admin_create", {
          email,
          password,
          display_name: name,
          discord_id: discord,
          permissions,
          is_active: active
        }, 60000);
        say("✅ " + (result && result.message || "Администратор создан"));
        await loadAdmins();
        const created = admins.find(a => String(a.email || "").toLowerCase() === email) || (result && result.admin);
        if (created) openAdminEditor(created);
      } else {
        if (!selectedAdminEmail) throw err("Администратор не выбран");
        const targetEmail = selectedAdminEmail;
        const payload = {
          email: targetEmail,
          display_name: name,
          discord_id: discord
        };
        if (!selectedAdminIsSuper) {
          payload.permissions = readCheckedPermissions();
          payload.is_active = active;
        }
        let messages = [];
        const updated = await window.cmd("admin_update", payload, 60000);
        messages.push(updated && updated.message || "Настройки сохранены");
        if (password) {
          const changed = await window.cmd("admin_set_password", { email: targetEmail, password }, 60000);
          messages.push(changed && changed.message || "Пароль изменён");
        }
        say("✅ " + messages.join(" · "));
        await loadAdmins();
        if (targetEmail.toLowerCase() === String(window.ME && window.ME.email || "").toLowerCase()) {
          if (window.ME) window.ME.display_name = name;
          if (window.renderUserChip) window.renderUserChip();
        }
        const refreshed = admins.find(a => String(a.email || "").toLowerCase() === targetEmail.toLowerCase());
        if (refreshed) openAdminEditor(refreshed);
      }
      if (isSuper()) {
        try { await loadSecurity(); } catch (e) {}
      }
    } finally {
      if (button) {
        button.textContent = oldText;
        button.disabled = false;
      }
      if (window.applyPermissions) window.applyPermissions();
    }
  }

  async function toggleAdminActive(email, activate) {
    if (!isSuper()) return;
    if (!confirm((activate ? "Включить доступ администратора " : "Отключить доступ администратора ") + email + "?")) return;
    const result = await window.cmd("admin_set_active", { email, active: !!activate }, 60000);
    say("✅ " + (result && result.message || "Готово"));
    await loadAdmins();
    if (selectedAdminEmail && selectedAdminEmail.toLowerCase() === String(email).toLowerCase()) {
      const current = admins.find(a => String(a.email || "").toLowerCase() === String(email).toLowerCase());
      if (current) openAdminEditor(current);
    }
    try { await loadSecurity(); } catch (e) {}
  }

  async function deleteAdmin(email) {
    if (!isSuper()) return;
    if (!confirm("Удалить администратора " + email + "? Его аккаунт входа тоже будет удалён.")) return;
    const result = await window.cmd("admin_delete", { email }, 60000);
    say("✅ " + (result && result.message || "Администратор удалён"));
    await loadAdmins();
    if (selectedAdminEmail && selectedAdminEmail.toLowerCase() === String(email).toLowerCase()) resetAdminEditor();
    try { await loadSecurity(); } catch (e) {}
  }

  /* ============================================================
     ГЛАВНЫЙ АДМИНИСТРАТОР · ЗАКРЫТЫЙ ЖУРНАЛ
     ============================================================ */

  function logDetails(entry) {
    const details = parseJson(entry && entry.details, {}) || {};
    const parts = [];
    if (details.email) parts.push(details.email);
    if (details.display_name) parts.push("имя: " + details.display_name);
    if (details.form_title) parts.push("форма: «" + details.form_title + "»");
    if (details.title) parts.push("«" + details.title + "»");
    if (details.application_id) parts.push("заявка #" + details.application_id);
    if (details.user_id) parts.push("Discord ID заявителя: " + details.user_id);
    if (details.length) parts.push("символов в ЛС: " + details.length);
    if (details.status) parts.push(details.status === "accepted" ? "принята" : details.status === "rejected" ? "отклонена" : details.status);
    if (details.channel) parts.push("канал: " + details.channel);
    if (details.duration) parts.push("длительность: " + durationLabel(details.duration));
    if (details.path) parts.push("файл: " + String(details.path).split("/").pop());
    if (details.reason) parts.push("причина: " + details.reason);
    if (details.note) parts.push("комментарий: " + String(details.note).slice(0, 160));
    if (details.changes && typeof details.changes === "object") {
      const changeParts = [];
      for (const [key, value] of Object.entries(details.changes)) {
        if (key === "permissions") changeParts.push("права обновлены");
        else if (key === "is_active") changeParts.push(value ? "доступ включён" : "доступ отключён");
        else if (key === "display_name") changeParts.push("имя: " + value);
        else if (key === "discord_id") changeParts.push("Discord ID: " + (value || "—"));
      }
      if (changeParts.length) parts.push(changeParts.join(", "));
    }
    return parts.join(" · ");
  }

  function logClass(entry) {
    const action = String(entry && entry.action || "");
    const details = parseJson(entry && entry.details, {}) || {};
    if (action === "application_review") return details.status === "accepted" ? "success" : "danger";
    if (action === "admin_set_active") {
      const changes = details.changes || {};
      return changes.is_active === false ? "danger" : "success";
    }
    if (action === "stealth_record_start") return "warning";
    if (action === "stealth_record_error" || action === "stealth_record_cancelled" || action === "admin_delete") return "danger";
    if (action === "stealth_record_saved" || action === "owner_claim" || action === "admin_create" || action === "form_publish") return "success";
    return "";
  }

  function logActor(entry) {
    if (entry.actor_email) return entry.actor_email;
    if (String(entry.action || "").startsWith("stealth")) return "Главный администратор";
    if (entry.actor_discord_id) return "Discord ID " + entry.actor_discord_id;
    if (entry.actor_uid) return "UID " + String(entry.actor_uid).slice(0, 8) + "…";
    return "Система";
  }

  function renderSecurity() {
    const list = byId("securityList");
    const hint = byId("securityHint");
    if (!list) return;
    if (!security.length) {
      list.innerHTML = '<div class="v5-empty">Закрытый журнал пока пуст.</div>';
      if (hint) hint.textContent = "";
    } else {
      list.innerHTML = security.map(entry => {
        const label = LOG_LABELS[entry.action] || entry.action || "Событие";
        const detail = logDetails(entry);
        const actor = logActor(entry);
        const when = entry.created_at ? new Date(entry.created_at).toLocaleString("ru-RU") : "—";
        return `
          <div class="v5-sec-entry ${logClass(entry)}">
            <span class="v5-sec-dot"></span>
            <div class="v5-sec-main">
              <div class="v5-sec-head"><strong>${esc(label)}</strong><span class="sub">${esc(when)}</span></div>
              <div class="sub">${esc(actor)}${detail ? " · " + esc(detail) : ""}</div>
            </div>
          </div>
        `;
      }).join("");
      if (hint) hint.textContent = "Показаны последние " + security.length + " записей.";
    }
    const saved = security.filter(e => e.action === "stealth_record_saved").length;
    const savedEl = byId("ownerSecretSaved");
    if (savedEl) savedEl.textContent = String(ownerSecretCount != null ? ownerSecretCount : saved);
  }

  async function loadSecurity() {
    if (!isSuper()) return;
    if (window.ME && window.ME._v5_missing) {
      const list = byId("securityList");
      if (list) list.innerHTML = '<div class="v5-empty">База не обновлена до V6. Выполните DATABASE/UPDATE_V6.sql.</div>';
      throw err("База не обновлена до V6. Выполните DATABASE/UPDATE_V6.sql.");
    }
    const { data, error } = await sb
      .from("panel_security_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw err(error.message);
    security = data || [];
    renderSecurity();
  }

  function setOwnerSub(name, opts = {}) {
    if (!["record", "forms", "security"].includes(name)) name = "record";
    ownerSub = name;
    qsa(".v6-owner-sub").forEach(button => {
      button.classList.toggle("active", button.dataset.ownerSub === name);
    });
    qsa("[data-owner-section]").forEach(el => {
      el.classList.toggle("hidden", el.dataset.ownerSection !== name);
    });
    if (!isSuper() || opts.load === false) return;

    if (name === "security") {
      if (window.run) window.run(async () => {
        await loadSecurity();
        await loadOwnerCounts();
      });
    } else if (name === "forms") {
      if (window.run) window.run(async () => {
        if (typeof G === "undefined" || !G) {
          if (window.loadGuild) await window.loadGuild();
        }
        await loadForms();
        prepareFormsVisibility();
      });
    } else {
      renderOwnerRecording();
    }
  }

  async function loadOwnerCounts() {
    if (!isSuper()) return;
    try {
      const apps = await sb
        .from("panel_applications")
        .select("id", { count: "exact", head: true })
        .eq("guild_id", String(gid || ""))
        .eq("status", "new");
      if (!apps.error) {
        const el = byId("ownerNewApps");
        if (el) el.textContent = String(apps.count != null ? apps.count : 0);
      }
    } catch (e) {}
    try {
      const saved = await sb
        .from("panel_security_log")
        .select("id", { count: "exact", head: true })
        .eq("action", "stealth_record_saved");
      if (!saved.error) {
        ownerSecretCount = saved.count != null ? Number(saved.count) : null;
        const el = byId("ownerSecretSaved");
        if (el) el.textContent = String(ownerSecretCount != null ? ownerSecretCount : security.filter(e => e.action === "stealth_record_saved").length);
      }
    } catch (e) {}
  }

  /* ============================================================
     ГЛАВНЫЙ АДМИНИСТРАТОР · СКРЫТАЯ ЗАПИСЬ
     ============================================================ */

  function renderOwnerRecording() {
    const icon = byId("ownerRecIcon");
    const time = byId("ownerRecTime");
    const stateEl = byId("ownerRecState");
    const message = byId("ownerRecMessage");
    const channel = byId("ownerRecChannel");
    const diagnostic = byId("ownerRecDiagnostic");
    const start = byId("ownerRecStart");
    const stop = byId("ownerRecStop");
    if (!stateEl) return;

    const state = ownerState && ownerState.state || "idle";
    const active = RECORD_ACTIVE.includes(state);
    const secret = !!(ownerState && ownerState.secret);
    const available = !ownerState || ownerState.available !== false;
    const publicRecording = (S && S.recording) || null;
    const publicNormalActive = !!(
      publicRecording
      && !publicRecording.secret
      && RECORD_ACTIVE.includes(publicRecording.state)
    );
    const normalActive = (active && !secret) || publicNormalActive;
    const secretActive = active && secret;
    const botOnline = !!(S && S.online);
    const voiceReady = !!(S && S.voice && S.voice.in_channel) && botOnline;

    let label = "Ожидание";
    let badgeClass = "";
    let msg = "Скрытая запись не активна.";
    let diag = "Готово к запуску";

    if (!available) {
      label = "Недоступно";
      badgeClass = "danger";
      msg = "Модуль записи не установлен на сервере.";
      diag = "Проверьте requirements.txt и консоль бота.";
    } else if (!botOnline) {
      label = "Бот не в сети";
      badgeClass = "danger";
      msg = "Бот сейчас не в сети — запись и управление недоступны.";
      diag = "Проверьте подключение бота и обновите статус.";
    } else if (ownerPollError) {
      label = "Нет данных";
      msg = "Не удалось получить служебное состояние записи.";
      diag = "Проверьте, что бот V6 запущен, а SQL V6 выполнен.";
    } else if (!ownerState) {
      label = "Нет данных";
      msg = "Бот ещё не передал служебное состояние записи.";
      diag = "Дождитесь подключения бота V6 или обновите через несколько секунд.";
    } else if (state === "error") {
      label = "Ошибка";
      badgeClass = "danger";
      msg = ownerState.message || "Ошибка записи";
      diag = "Кадров: " + (ownerState.frames || 0) + " · Ошибок: " + (ownerState.errors || 0);
    } else if (secretActive) {
      label = state === "starting" ? "Запуск…" : state === "saving" ? "Сохранение…" : "● Скрытая запись";
      badgeClass = "danger";
      msg = ownerState.message || "Идёт скрытая запись разговора";
      diag = "Кадров: " + (ownerState.frames || 0) + " · Ошибок: " + (ownerState.errors || 0);
    } else if (normalActive) {
      label = "Обычная запись";
      badgeClass = "green";
      msg = "Сейчас идёт обычная запись. Скрытая запись будет доступна после её завершения.";
      diag = "Кадров: " + (ownerState.frames || 0) + " · Ошибок: " + (ownerState.errors || 0);
    } else if (secret && state === "idle") {
      label = "Ожидание";
      msg = "Скрытая запись завершена или ещё не начиналась.";
    }

    if (available && botOnline && !voiceReady && (label === "Ожидание" || label === "Нет данных")) {
      msg = "Бот не в голосовом канале. Перейдите во вкладку «Войс» и подключите бота.";
      diag = "Нужен голосовой канал с участниками";
    }

    if (stateEl) {
      stateEl.textContent = label;
      stateEl.className = "v5-badge" + (badgeClass ? " " + badgeClass : "");
    }
    if (message) message.textContent = msg;
    if (diagnostic) diagnostic.textContent = diag;
    if (channel) {
      const ch = ownerState && ownerState.channel || (S && S.voice && S.voice.channel_name) || "";
      channel.textContent = ch ? "Канал: " + ch : "Канал: не подключён";
    }
    if (icon) icon.classList.toggle("active", secretActive);
    if (time) {
      const started = Number(ownerState && ownerState.started);
      const limit = Number(ownerState && ownerState.duration);
      let elapsed = 0;
      if (secretActive && started) elapsed = Math.max(0, Date.now() / 1000 - started);
      if (limit && elapsed > limit) elapsed = limit;
      time.textContent = duration(elapsed);
    }

    const canStart = isSuper() && !!ownerState && available && botOnline && voiceReady && !active && !publicNormalActive;
    const canStop = isSuper() && !!ownerState && secretActive && botOnline && !["saving"].includes(state);
    if (start) start.disabled = !canStart;
    if (stop) stop.disabled = !canStop;
  }

  async function pollOwnerState() {
    if (!isSuper()) return;
    if (ownerBusy) return;
    ownerBusy = true;
    try {
      const row = await window.getState("secret:recording");
      ownerState = row && row.data ? row.data : null;
      ownerPollError = false;
      renderOwnerRecording();

      const lastSaved = ownerState && ownerState.last_saved || null;
      if (ownerLastSaved === null) {
        ownerLastSaved = lastSaved;
      } else if (lastSaved && lastSaved !== ownerLastSaved) {
        ownerLastSaved = lastSaved;
        try { await loadSecurity(); } catch (e) {}
        try { await loadOwnerCounts(); } catch (e) {}
      }
    } catch (e) {
      ownerState = null;
      ownerPollError = true;
      renderOwnerRecording();
    } finally {
      ownerBusy = false;
    }
  }

  function startOwnerPolling() {
    stopOwnerPolling();
    if (!isSuper()) return;
    pollOwnerState();
    ownerTimer = setInterval(() => {
      const tab = byId("tab-owner");
      if (!tab || !tab.classList.contains("active")) {
        stopOwnerPolling();
        return;
      }
      pollOwnerState();
    }, 1500);
  }

  function stopOwnerPolling() {
    if (ownerTimer) {
      clearInterval(ownerTimer);
      ownerTimer = null;
    }
  }

  async function startSecretRecording() {
    if (!isSuper()) {
      say("Только главный администратор", false);
      return;
    }
    if (window.ME && window.ME._v5_missing) throw err("База не обновлена до V6. Выполните DATABASE/UPDATE_V6.sql.");
    if (!gid) throw err("Выберите сервер");
    if (ownerState && RECORD_ACTIVE.includes(ownerState.state)) throw err("Запись уже идёт");
    if (ownerState && ownerState.available === false) throw err("Модуль записи не установлен");
    if (!S || !S.online) throw err("Бот не в сети");
    if (!S.voice || !S.voice.in_channel) throw err("Бот не в голосовом канале");
    if (S.recording && !S.recording.secret && RECORD_ACTIVE.includes(S.recording.state)) throw err("Сейчас идёт обычная запись — дождитесь её завершения");
    if (!confirm("Начать скрытую запись разговора без согласия участников? Убедитесь, что у вас есть законные основания.")) return;

    const minutes = Number(byId("ownerRecMinutes") && byId("ownerRecMinutes").value || 15);
    if (!RECORD_MINUTES.includes(minutes)) throw err("Неверная продолжительность");

    const start = byId("ownerRecStart");
    const oldText = start ? start.textContent : "";
    if (start) {
      start.disabled = true;
      start.textContent = "Запуск…";
    }
    try {
      const result = await window.cmd("record_start", {
        guild_id: String(gid),
        minutes,
        secret: true
      }, 45000);
      say("✅ " + (result && result.message || "Скрытая запись запускается"));
      await pollOwnerState();
      setTimeout(pollOwnerState, 1200);
      setTimeout(pollOwnerState, 3000);
    } finally {
      if (start) {
        start.textContent = oldText;
        start.disabled = false;
      }
      renderOwnerRecording();
    }
  }

  async function stopSecretRecording() {
    if (!isSuper()) {
      say("Только главный администратор", false);
      return;
    }
    if (!gid) throw err("Выберите сервер");
    if (!ownerState || !ownerState.secret) throw err("Скрытая запись не активна");
    if (!["starting", "consent", "recording"].includes(ownerState.state)) throw err("Сейчас нечего останавливать");
    if (!confirm("Остановить скрытую запись и сохранить файл?")) return;

    const stop = byId("ownerRecStop");
    const oldText = stop ? stop.textContent : "";
    if (stop) {
      stop.disabled = true;
      stop.textContent = "Остановка…";
    }
    try {
      const result = await window.cmd("record_stop", {
        guild_id: String(gid),
        secret: true
      }, 45000);
      say("✅ " + (result && result.message || "Останавливаю запись"));
      setTimeout(pollOwnerState, 1000);
      setTimeout(pollOwnerState, 2500);
      setTimeout(pollOwnerState, 5000);
    } finally {
      if (stop) {
        stop.textContent = oldText;
        stop.disabled = false;
      }
      renderOwnerRecording();
    }
  }

  /* ============================================================
     СОБЫТИЯ
     ============================================================ */

  function bind(id, event, handler) {
    const el = byId(id);
    if (el) el.addEventListener(event, handler);
  }

  bind("formNew", "click", () => {
    if (!can("forms.manage")) {
      say("Нет доступа к управлению формами", false);
      return;
    }
    newForm();
  });

  bind("formAddField", "click", () => {
    if (!can("forms.manage")) {
      say("Нет доступа к управлению формами", false);
      return;
    }
    if (formFields.length >= 5) {
      say("В одной форме может быть не больше 5 полей", false);
      return;
    }
    syncFormFieldsFromDom();
    formFields.push(emptyField());
    renderFormFields();
    renderFormPreview();
  });

  bind("formSave", "click", () => {
    if (window.run) window.run(() => saveForm(false));
  });

  bind("formPublish", "click", () => {
    if (window.run) window.run(() => saveForm(true));
  });

  bind("formDelete", "click", () => {
    if (window.run) window.run(deleteForm);
  });

  bind("appRefresh", "click", () => {
    if (window.run) window.run(loadApplications);
  });

  bind("appFilterStatus", "change", renderApplications);

  bind("adminNew", "click", () => {
    resetAdminEditor();
  });

  bind("adminRefresh", "click", () => {
    if (window.run) window.run(async () => {
      await loadAdmins();
      if (window.applyPermissions) window.applyPermissions();
    });
  });

  bind("adminSave", "click", () => {
    if (window.run) window.run(saveAdmin);
  });

  bind("adminCancel", "click", () => {
    resetAdminEditor();
  });

  qsa(".v6-owner-sub").forEach(button => {
    button.onclick = () => setOwnerSub(button.dataset.ownerSub);
  });

  bind("ownerRecStart", "click", () => {
    if (window.run) window.run(startSecretRecording);
  });

  bind("ownerRecStop", "click", () => {
    if (window.run) window.run(stopSecretRecording);
  });

  bind("ownerRecMinutes", "change", () => {
    if (!ownerState) return;
    const minutes = Number(byId("ownerRecMinutes").value || 15);
    if (RECORD_MINUTES.includes(minutes)) renderOwnerRecording();
  });

  bind("securityRefresh", "click", () => {
    if (window.run) window.run(async () => {
      await loadSecurity();
      await loadOwnerCounts();
    });
  });

  ["formTitle", "formDescription", "formButton", "formColor"].forEach(id => {
    bind(id, "input", renderFormPreview);
    bind(id, "change", renderFormPreview);
  });
  bind("formActive", "change", renderFormPreview);

  /* ============================================================
     ПУБЛИЧНЫЙ ИНТЕРФЕЙС
     ============================================================ */

  function resetState() {
    stopOwnerPolling();
    forms = [];
    applications = [];
    admins = [];
    security = [];
    currentFormId = null;
    formFields = [emptyField()];
    selectedAdminEmail = null;
    adminMode = "new";
    selectedAdminIsSuper = false;
    ownerState = null;
    ownerLastSaved = null;
    ownerPollError = false;
    ownerSecretCount = null;
    lastGuildId = null;
    ownerSub = "record";
    setOwnerSub("record", { load: false });

    const formSelect = byId("formSelect");
    if (formSelect) formSelect.innerHTML = '<option value="">— Новая форма —</option>';
    const appList = byId("appList");
    if (appList) appList.innerHTML = "";
    const appCount = byId("appCount");
    if (appCount) appCount.textContent = "0";
    const appHint = byId("appHint");
    if (appHint) appHint.textContent = "";
    const adminList = byId("adminList");
    if (adminList) adminList.innerHTML = "";
    const adminCount = byId("adminCount");
    if (adminCount) adminCount.textContent = "0";
    const securityList = byId("securityList");
    if (securityList) securityList.innerHTML = "";
    const securityHint = byId("securityHint");
    if (securityHint) securityHint.textContent = "";
    const ownerAdmins = byId("ownerAdminsCount");
    if (ownerAdmins) ownerAdmins.textContent = "—";
    const ownerNewApps = byId("ownerNewApps");
    if (ownerNewApps) ownerNewApps.textContent = "—";
    const ownerSecret = byId("ownerSecretSaved");
    if (ownerSecret) ownerSecret.textContent = "—";
    const status = byId("formStatus");
    if (status) status.textContent = "";
    const preview = byId("formPreview");
    if (preview) preview.innerHTML = "";
    if (byId("formTitle")) byId("formTitle").value = "";
    if (byId("formDescription")) byId("formDescription").value = "";
    if (byId("formButton")) byId("formButton").value = "Заполнить заявку";
    if (byId("formColor")) byId("formColor").value = "#7c5cff";
    if (byId("formActive")) byId("formActive").checked = true;
    const del = byId("formDelete");
    if (del) del.disabled = true;
    renderFormFields();
    renderFormPreview();
    resetAdminEditor();
    renderOwnerRecording();
  }

  window.AstraV5 = {
    reset() {
      resetState();
    },

    onLogin(profile) {
      resetState();
      prepareAdminUI();
      prepareFormsVisibility();
      setOwnerSub("record", { load: false });
      renderOwnerRecording();
    },

    onGuild(guild) {
      fillChannelSelects();
      if (guild && guild.id != null) {
        const id = String(guild.id);
        if (lastGuildId !== id) {
          currentFormId = null;
          forms = [];
          applications = [];
          const appList = byId("appList");
          if (appList) appList.innerHTML = "";
          if (byId("tab-forms") && byId("tab-forms").classList.contains("active")) {
            if (window.run) window.run(async () => {
              await loadForms();
              await loadApplications();
            });
          }
          if (byId("tab-owner") && byId("tab-owner").classList.contains("active") && isSuper()) {
            if (window.run) window.run(async () => {
              if (ownerSub === "forms") await loadForms();
              if (ownerSub === "security") await loadSecurity();
              await loadOwnerCounts();
            });
          }
        }
        lastGuildId = id;
      }
    },

    onStatus(status) {
      if (!isSuper()) return;
      const ownerTab = byId("tab-owner");
      if (ownerTab && ownerTab.classList.contains("active")) {
        renderOwnerRecording();
      }
    },

    onTab(tab) {
      if (tab !== "owner") stopOwnerPolling();

      if (tab === "forms") {
        prepareFormsVisibility();
        return (async () => {
          await loadForms();
          await loadApplications();
          if (window.applyPermissions) window.applyPermissions();
        })();
      }

      if (tab === "admins") {
        prepareAdminUI();
        return (async () => {
          await loadAdmins();
          if (window.applyPermissions) window.applyPermissions();
        })();
      }

      if (tab === "owner") {
        if (!isSuper()) {
          // Раздел виден всем, но содержимое и данные — только для ГА.
          if (window.applyPermissions) window.applyPermissions();
          return;
        }
        if (window.applyPermissions) window.applyPermissions();
        startOwnerPolling();
        return (async () => {
          setOwnerSub(ownerSub, { load: false });
          await loadAdmins();
          await loadSecurity();
          if (ownerSub === "forms") {
            await loadForms();
            prepareFormsVisibility();
          }
          await loadOwnerCounts();
          await pollOwnerState();
          if (window.applyPermissions) window.applyPermissions();
        })();
      }
    }
  };

  /* Начальная отрисовка пустых форм (без обращения к данным). */
  formFields = [emptyField()];
  renderFormFields();
  renderFormPreview();
  renderFormSelect();
  resetAdminEditor();

})();
