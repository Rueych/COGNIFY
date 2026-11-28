/* ============================================================
   Ajustes: tudo fica salvo em chrome.storage.local.
   Assim os ajustes continuam depois de fechar o popup,
   clicar em um link ou abrir outra página.
   ============================================================ */

const SETTINGS_DEFAULTS = {
  // Leitura
  fontFamily: "default",
  fontScale: 100,
  lineHeightScale: 100,
  letterSpacing: 0,
  reduceEmphasis: false,
  // Foco
  flFocus: false,
  flCalm: false,
  reduceMotion: false,
  showTabBadge: true,
  blockPopupWindows: false,
  confirmExternalLinks: false,
  blockAutoRefresh: false,
  // Acessível
  removeColor: false,
  virtualKeyboard: false,
  ttsRate: 1,
  // Lembrete na página
  showWidget: false
};

const DATA_DEFAULTS = {
  lastStep: "",
  quickNotes: "",
  savedLinks: [],
  tasks: []
};

const AI_CONFIG_DEFAULTS = {
  aiProvider: "gemini",
  aiApiKey: "",
  aiModel: "gemini-2.5-flash",
  aiBaseUrl: "https://api.openai.com/v1",
  aiTone: "objetivo"
};

const ALL_DEFAULTS = { ...SETTINGS_DEFAULTS, ...DATA_DEFAULTS };
const TAB_LIMIT = 8;
const store = chrome.storage.local;

const $ = (id) => document.getElementById(id);

const els = {
  // Leitura
  fontFamily: $("fontFamily"),
  fontScale: $("fontScale"),
  fontScaleNum: $("fontScaleNum"),
  lineHeightScale: $("lineHeightScale"),
  lineHeightNum: $("lineHeightNum"),
  letterSpacing: $("letterSpacing"),
  letterSpacingNum: $("letterSpacingNum"),
  reduceEmphasis: $("reduceEmphasis"),
  // Foco
  tabInfo: $("tab-info"),
  flFocus: $("flFocus"),
  flCalm: $("flCalm"),
  reduceMotion: $("reduceMotion"),
  showTabBadge: $("showTabBadge"),
  blockPopupWindows: $("blockPopupWindows"),
  confirmExternalLinks: $("confirmExternalLinks"),
  blockAutoRefresh: $("blockAutoRefresh"),
  // Acessível
  removeColor: $("removeColor"),
  flFocusMirror: $("flFocusMirror"),
  ttsRate: $("ttsRate"),
  virtualKeyboard: $("virtualKeyboard"),
  // Organizar
  lastStepInput: $("lastStepInput"),
  aiSuggestStepBtn: $("aiSuggestStepBtn"),
  saveStepBtn: $("saveStepBtn"),
  currentStepDisplay: $("currentStepDisplay"),
  showWidgetToggle: $("showWidgetToggle"),
  saveTabBtn: $("saveTabBtn"),
  linksList: $("linksList"),
  quickNotes: $("quickNotes"),
  taskInput: $("taskInput"),
  aiBreakdownTaskBtn: $("aiBreakdownTaskBtn"),
  addTaskBtn: $("addTaskBtn"),
  taskList: $("taskList"),
  // IA
  aiSummarizePageBtn: $("aiSummarizePageBtn"),
  aiSimplifyPageBtn: $("aiSimplifyPageBtn"),
  aiActionItemsBtn: $("aiActionItemsBtn"),
  aiPageToTasksBtn: $("aiPageToTasksBtn"),
  aiPromptInput: $("aiPromptInput"),
  aiIncludePageContext: $("aiIncludePageContext"),
  aiAskBtn: $("aiAskBtn"),
  aiImproveTextBtn: $("aiImproveTextBtn"),
  aiResultWrapper: $("aiResultWrapper"),
  aiResultTitle: $("aiResultTitle"),
  aiResultBox: $("aiResultBox"),
  aiCopyResultBtn: $("aiCopyResultBtn"),
  aiClearResultBtn: $("aiClearResultBtn"),
  aiConfigDetails: $("aiConfigDetails"),
  aiProviderStatus: $("aiProviderStatus"),
  aiProvider: $("aiProvider"),
  aiApiKeyField: $("aiApiKeyField"),
  aiApiKey: $("aiApiKey"),
  toggleApiKeyVisBtn: $("toggleApiKeyVisBtn"),
  aiModelField: $("aiModelField"),
  aiModel: $("aiModel"),
  aiBaseUrlField: $("aiBaseUrlField"),
  aiBaseUrl: $("aiBaseUrl"),
  aiTone: $("aiTone"),
  saveAiConfigBtn: $("saveAiConfigBtn"),
  testAiConfigBtn: $("testAiConfigBtn"),
  // Rodapé
  resetSettingsBtn: $("resetSettingsBtn"),
  clearAllBtn: $("clearAllBtn"),
  status: $("status")
};

let statusTimer = null;
let confirmClear = false;
let lastAiOutput = "";

function showStatus(msg) {
  els.status.textContent = msg;
  els.status.classList.add("show");
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    els.status.classList.remove("show");
  }, 2500);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function migrateFromSync(done) {
  store.get({ settingsMigrated: false }, (flag) => {
    if (flag.settingsMigrated) {
      done();
      return;
    }
    chrome.storage.sync.get(null, (old) => {
      const moved = { settingsMigrated: true };
      Object.keys(ALL_DEFAULTS).forEach((key) => {
        if (old && old[key] !== undefined) moved[key] = old[key];
      });
      store.set(moved, done);
    });
  });
}

function switchToTab(tabName) {
  const validTabs = ["leitura", "foco", "organizacao", "ia", "acessivel"];
  const target = validTabs.includes(tabName) ? tabName : "leitura";
  document.querySelectorAll(".tab-btn").forEach((b) => {
    const active = b.dataset.tab === target;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", active ? "true" : "false");
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === `tab-${target}`);
  });
  try {
    store.set({ lastPopupTab: target });
  } catch (_) {}
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchToTab(btn.dataset.tab));
});

async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  } catch (_) {
    return false;
  }
}

function isScriptableUrl(url) {
  if (!url) return false;
  return (
    !url.startsWith("chrome://") &&
    !url.startsWith("chrome-extension://") &&
    !url.startsWith("edge://") &&
    !url.startsWith("about:") &&
    !url.startsWith("https://chrome.google.com/webstore") &&
    !url.startsWith("https://chromewebstore.google.com")
  );
}

function getActiveTabContext() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const currentTab = tabs && tabs[0];
      if (!currentTab) {
        resolve({ title: "", url: "", selection: "", text: "" });
        return;
      }
      if (!isScriptableUrl(currentTab.url)) {
        resolve({
          title: currentTab.title || "",
          url: currentTab.url || "",
          selection: "",
          text: ""
        });
        return;
      }

      chrome.scripting.executeScript(
        {
          target: { tabId: currentTab.id },
          func: () => {
            const selection = window.getSelection ? window.getSelection().toString().trim() : "";
            const mainContainer =
              document.querySelector("main, article, [role='main']") || document.body;
            const rawText = mainContainer ? mainContainer.innerText || "" : "";
            const cleanedText = rawText.replace(/\n{3,}/g, "\n\n").trim().slice(0, 14000);
            return {
              title: document.title || "",
              url: window.location.href || "",
              selection,
              text: cleanedText
            };
          }
        },
        (results) => {
          if (chrome.runtime.lastError || !results || !results[0] || !results[0].result) {
            resolve({
              title: currentTab.title || "",
              url: currentTab.url || "",
              selection: "",
              text: ""
            });
            return;
          }
          resolve(results[0].result);
        }
      );
    });
  });
}

function callBackgroundAI(payload) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: "Cognify_RUN_AI", payload }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!response) {
        reject(new Error("A IA não respondeu."));
        return;
      }
      if (!response.ok) {
        reject(new Error(response.error || "A IA não conseguiu responder."));
        return;
      }
      resolve(response.text);
    });
  });
}

function parseTaskLines(rawText) {
  return rawText
    .split("\n")
    .map((line) => line.replace(/^[\s\-*•\d.)]+/, "").trim())
    .filter((line) => line.length >= 3 && line.length <= 140)
    .slice(0, 8);
}

const NUMERIC_FIELDS = [
  { key: "fontScale", range: els.fontScale, num: els.fontScaleNum, def: 100 },
  { key: "lineHeightScale", range: els.lineHeightScale, num: els.lineHeightNum, def: 100 },
  { key: "letterSpacing", range: els.letterSpacing, num: els.letterSpacingNum, def: 0 }
];

function limitsOf(field) {
  return {
    min: parseFloat(field.range.min),
    max: parseFloat(field.range.max)
  };
}

function clampValue(field, value) {
  const { min, max } = limitsOf(field);
  return Math.min(max, Math.max(min, value));
}

function roundValue(field, value) {
  return field.key === "letterSpacing" ? Math.round(value * 10) / 10 : Math.round(value);
}

function setNumericUI(field, value) {
  field.range.value = value;
  field.num.value = value;
}

NUMERIC_FIELDS.forEach((field) => {
  field.range.addEventListener("input", () => {
    const val = roundValue(field, parseFloat(field.range.value));
    field.num.value = val;
    saveField(field.key, val);
  });

  field.num.addEventListener("input", () => {
    const typed = parseFloat(field.num.value);
    if (Number.isNaN(typed)) return;
    const { min, max } = limitsOf(field);
    if (typed < min || typed > max) return;
    const val = roundValue(field, typed);
    field.range.value = val;
    saveField(field.key, val);
  });

  field.num.addEventListener("change", () => {
    let typed = parseFloat(field.num.value);
    if (Number.isNaN(typed)) typed = field.def;
    const val = roundValue(field, clampValue(field, typed));
    setNumericUI(field, val);
    saveField(field.key, val);
  });

  field.num.addEventListener("keydown", (e) => {
    if (e.key === "Enter") field.num.blur();
  });
});

function renderAll(state) {
  // Leitura
  els.fontFamily.value = state.fontFamily || "default";
  NUMERIC_FIELDS.forEach((field) => {
    const raw = state[field.key];
    const val = typeof raw === "number" && !Number.isNaN(raw) ? raw : field.def;
    setNumericUI(field, val);
  });
  els.reduceEmphasis.checked = !!state.reduceEmphasis;

  // Foco
  els.flFocus.checked = !!state.flFocus;
  els.flCalm.checked = !!state.flCalm;
  els.reduceMotion.checked = !!state.reduceMotion;
  els.showTabBadge.checked = state.showTabBadge !== false;
  els.blockPopupWindows.checked = !!state.blockPopupWindows;
  els.confirmExternalLinks.checked = !!state.confirmExternalLinks;
  els.blockAutoRefresh.checked = !!state.blockAutoRefresh;

  // Acessível
  els.removeColor.checked = !!state.removeColor;
  els.flFocusMirror.checked = !!state.flFocus;
  els.ttsRate.value = String(state.ttsRate || 1);
  els.virtualKeyboard.checked = !!state.virtualKeyboard;

  // Organizar
  els.currentStepDisplay.textContent = state.lastStep
    ? `Você parou em: ${state.lastStep}`
    : "Nada salvo ainda.";
  els.showWidgetToggle.checked = !!state.showWidget;
  if (document.activeElement !== els.quickNotes) {
    els.quickNotes.value = state.quickNotes || "";
  }

  els.linksList.innerHTML = "";
  (state.savedLinks || []).forEach((item, index) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(item.url)}">${escapeHtml(item.title || item.url)}</a>
      <button type="button" class="remove-btn" data-index="${index}">Apagar</button>
    `;
    els.linksList.appendChild(li);
  });

  els.taskList.innerHTML = "";
  (state.tasks || []).forEach((task, index) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <label class="task-label">
        <input type="checkbox" class="task-check" data-index="${index}" ${task.done ? "checked" : ""}>
        <span class="${task.done ? "task-done" : ""}">${escapeHtml(task.text)}</span>
      </label>
      <button type="button" class="remove-task-btn remove-btn" data-index="${index}">Apagar</button>
    `;
    els.taskList.appendChild(li);
  });
}

function updateAiConfigUI(provider) {
  if (provider === "chrome") {
    els.aiApiKeyField.style.display = "none";
    els.aiModelField.style.display = "none";
    els.aiBaseUrlField.style.display = "none";
  } else if (provider === "openai") {
    els.aiApiKeyField.style.display = "flex";
    els.aiModelField.style.display = "flex";
    els.aiBaseUrlField.style.display = "flex";
  } else {
    els.aiApiKeyField.style.display = "flex";
    els.aiModelField.style.display = "flex";
    els.aiBaseUrlField.style.display = "none";
  }
}

function loadAiConfig() {
  store.get(AI_CONFIG_DEFAULTS, (cfg) => {
    const provider = cfg.aiProvider || "gemini";
    els.aiProvider.value = provider;
    els.aiApiKey.value = cfg.aiApiKey || "";
    els.aiModel.value = cfg.aiModel || (provider === "openai" ? "gpt-4o-mini" : "gemini-2.5-flash");
    els.aiBaseUrl.value = cfg.aiBaseUrl || "https://api.openai.com/v1";
    els.aiTone.value = cfg.aiTone || "objetivo";
    updateAiConfigUI(provider);

    const isConfigured =
      provider === "chrome" ||
      !!(cfg.aiApiKey && cfg.aiApiKey.trim()) ||
      (provider === "openai" &&
        ((cfg.aiBaseUrl || "").includes("localhost") || (cfg.aiBaseUrl || "").includes("127.0.0.1")));

    if (isConfigured) {
      const label =
        provider === "chrome" ? "IA do Chrome" : provider === "openai" ? "OpenAI ou parecida" : "Gemini pronto";
      els.aiProviderStatus.textContent = label;
      els.aiProviderStatus.classList.remove("warn");
      els.aiConfigDetails.open = false;
    } else {
      els.aiProviderStatus.textContent = "Falta a chave";
      els.aiProviderStatus.classList.add("warn");
      els.aiConfigDetails.open = true;
    }
  });
}

function loadState() {
  store.get({ ...ALL_DEFAULTS, lastPopupTab: "leitura" }, (state) => {
    renderAll(state);
    if (!loadState.tabRestored) {
      loadState.tabRestored = true;
      switchToTab(state.lastPopupTab || "leitura");
    }
  });
}

function saveField(key, value, msg = "Salvo") {
  store.set({ [key]: value }, () => {
    if (msg) showStatus(msg);
  });
}

function updateTabInfo() {
  chrome.tabs.query({}, (tabs) => {
    const count = tabs.length;
    if (count > TAB_LIMIT) {
      els.tabInfo.textContent = `Você tem ${count} abas abertas. Feche algumas para focar melhor.`;
      els.tabInfo.classList.add("notice");
    } else {
      els.tabInfo.textContent = `Você tem ${count} ${count === 1 ? "aba aberta" : "abas abertas"}.`;
      els.tabInfo.classList.remove("notice");
    }
  });
}

/* ---------- Leitura, Foco e Acessível ---------- */
els.fontFamily.addEventListener("change", (e) => saveField("fontFamily", e.target.value));
els.ttsRate.addEventListener("change", (e) => saveField("ttsRate", parseFloat(e.target.value) || 1));

[
  "reduceEmphasis",
  "flFocus",
  "flCalm",
  "reduceMotion",
  "showTabBadge",
  "blockPopupWindows",
  "confirmExternalLinks",
  "blockAutoRefresh",
  "removeColor",
  "virtualKeyboard"
].forEach((key) => {
  els[key].addEventListener("change", (e) => {
    const checked = e.target.checked;
    if (key === "flFocus") {
      els.flFocusMirror.checked = checked;
    }
    saveField(key, checked);
  });
});

els.flFocusMirror.addEventListener("change", (e) => {
  const checked = e.target.checked;
  els.flFocus.checked = checked;
  saveField("flFocus", checked);
});

/* ---------- Organizar ---------- */
els.saveStepBtn.addEventListener("click", () => {
  const val = els.lastStepInput.value.trim();
  if (!val) {
    showStatus("Escreva onde você parou");
    els.lastStepInput.focus();
    return;
  }
  store.set({ lastStep: val }, () => {
    els.lastStepInput.value = "";
    loadState();
    showStatus("Salvo");
  });
});

els.aiSuggestStepBtn.addEventListener("click", async () => {
  const origLabel = els.aiSuggestStepBtn.textContent;
  els.aiSuggestStepBtn.disabled = true;
  els.aiSuggestStepBtn.textContent = "Pensando...";
  try {
    const ctx = await getActiveTabContext();
    const ref = ctx.selection || ctx.text || ctx.title;
    if (!ref) {
      showStatus("Abra uma página da internet primeiro");
      return;
    }
    const suggestion = await callBackgroundAI({
      prompt: `Com base no título "${ctx.title}" e no texto abaixo, escreva UMA frase curta (até 90 letras) dizendo onde a pessoa parou, para ela continuar depois. Exemplo: "Lendo os preços do plano anual". Responda só com a frase, sem aspas.`,
      contextText: ref.slice(0, 3000)
    });
    els.lastStepInput.value = suggestion.replace(/^["']|["']$/g, "").trim();
    els.lastStepInput.focus();
    showStatus("Pronto. Clique em Salvar");
  } catch (err) {
    showStatus(err.message);
  } finally {
    els.aiSuggestStepBtn.disabled = false;
    els.aiSuggestStepBtn.textContent = origLabel;
  }
});

els.lastStepInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") els.saveStepBtn.click();
});

els.showWidgetToggle.addEventListener("change", (e) => {
  saveField("showWidget", e.target.checked);
});

els.saveTabBtn.addEventListener("click", () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]) return;
    const currentTab = { title: tabs[0].title || tabs[0].url, url: tabs[0].url };
    store.get({ savedLinks: [] }, (data) => {
      const updated = [currentTab, ...data.savedLinks];
      store.set({ savedLinks: updated }, () => {
        loadState();
        showStatus("Página salva");
      });
    });
  });
});

els.linksList.addEventListener("click", (e) => {
  if (e.target.classList.contains("remove-btn")) {
    const idx = parseInt(e.target.dataset.index, 10);
    store.get({ savedLinks: [] }, (data) => {
      const updated = data.savedLinks.filter((_, i) => i !== idx);
      store.set({ savedLinks: updated }, loadState);
    });
  }
});

els.quickNotes.addEventListener("input", (e) => {
  store.set({ quickNotes: e.target.value });
});

els.addTaskBtn.addEventListener("click", () => {
  const text = els.taskInput.value.trim();
  if (!text) {
    showStatus("Escreva uma tarefa");
    els.taskInput.focus();
    return;
  }
  store.get({ tasks: [] }, (data) => {
    const updated = [...data.tasks, { text, done: false }];
    store.set({ tasks: updated }, () => {
      els.taskInput.value = "";
      loadState();
    });
  });
});

els.aiBreakdownTaskBtn.addEventListener("click", async () => {
  const bigTask = els.taskInput.value.trim();
  if (!bigTask) {
    showStatus("Escreva uma tarefa primeiro");
    els.taskInput.focus();
    return;
  }
  const origLabel = els.aiBreakdownTaskBtn.textContent;
  els.aiBreakdownTaskBtn.disabled = true;
  els.aiBreakdownTaskBtn.textContent = "Pensando...";
  try {
    const result = await callBackgroundAI({
      prompt: `Divida a tarefa "${bigTask}" em 4 a 6 passos pequenos, simples e fáceis de começar agora. Responda SÓ com um passo por linha, começando com "- ", sem introdução.`
    });
    const steps = parseTaskLines(result);
    if (steps.length === 0) {
      showStatus("Não deu para dividir a tarefa");
      return;
    }
    store.get({ tasks: [] }, (data) => {
      const updated = [...data.tasks, ...steps.map((t) => ({ text: t, done: false }))];
      store.set({ tasks: updated }, () => {
        els.taskInput.value = "";
        loadState();
        showStatus(`${steps.length} passos adicionados`);
      });
    });
  } catch (err) {
    showStatus(err.message);
  } finally {
    els.aiBreakdownTaskBtn.disabled = false;
    els.aiBreakdownTaskBtn.textContent = origLabel;
  }
});

els.taskInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") els.addTaskBtn.click();
});

els.taskList.addEventListener("change", (e) => {
  if (e.target.classList.contains("task-check")) {
    const idx = parseInt(e.target.dataset.index, 10);
    store.get({ tasks: [] }, (data) => {
      const updated = [...data.tasks];
      if (updated[idx]) updated[idx].done = e.target.checked;
      store.set({ tasks: updated }, loadState);
    });
  }
});

els.taskList.addEventListener("click", (e) => {
  if (e.target.classList.contains("remove-task-btn")) {
    const idx = parseInt(e.target.dataset.index, 10);
    store.get({ tasks: [] }, (data) => {
      const updated = data.tasks.filter((_, i) => i !== idx);
      store.set({ tasks: updated }, loadState);
    });
  }
});

/* ---------- IA ---------- */
const AI_BUTTONS = [
  els.aiSummarizePageBtn,
  els.aiSimplifyPageBtn,
  els.aiActionItemsBtn,
  els.aiPageToTasksBtn,
  els.aiAskBtn,
  els.aiImproveTextBtn
];

function setAiLoading(title) {
  els.aiResultWrapper.style.display = "block";
  els.aiResultTitle.textContent = title;
  els.aiResultBox.classList.remove("error");
  els.aiResultBox.textContent = "Pensando...";
  AI_BUTTONS.forEach((btn) => {
    btn.disabled = true;
  });
}

function setAiOutput(title, text, isError = false) {
  els.aiResultWrapper.style.display = "block";
  els.aiResultTitle.textContent = title;
  els.aiResultBox.classList.toggle("error", isError);
  els.aiResultBox.textContent = text;
  lastAiOutput = isError ? "" : text;
  AI_BUTTONS.forEach((btn) => {
    btn.disabled = false;
  });
}

els.aiSummarizePageBtn.addEventListener("click", async () => {
  setAiLoading("Resumo da página");
  try {
    const ctx = await getActiveTabContext();
    const content = ctx.selection || ctx.text;
    if (!content) {
      setAiOutput("Aviso", "Não deu para ler o texto desta página.", true);
      return;
    }
    const res = await callBackgroundAI({
      prompt: `Faça um resumo bem simples da página "${ctx.title}". Comece com 1 frase curta com a ideia principal. Depois liste de 4 a 6 pontos curtos:`,
      contextText: content
    });
    setAiOutput("Resumo da página", res);
  } catch (err) {
    setAiOutput("Erro", err.message, true);
  }
});

els.aiSimplifyPageBtn.addEventListener("click", async () => {
  setAiLoading("Texto simples");
  try {
    const ctx = await getActiveTabContext();
    const content = ctx.selection || ctx.text;
    if (!content) {
      setAiOutput("Aviso", "Selecione um texto na página ou abra um artigo.", true);
      return;
    }
    const label = ctx.selection ? "texto selecionado" : "texto da página";
    const res = await callBackgroundAI({
      prompt: `Reescreva o ${label} abaixo com palavras simples e frases curtas, sem termos difíceis:`,
      contextText: content
    });
    setAiOutput("Texto simples", res);
  } catch (err) {
    setAiOutput("Erro", err.message, true);
  }
});

els.aiActionItemsBtn.addEventListener("click", async () => {
  setAiLoading("O que fazer");
  try {
    const ctx = await getActiveTabContext();
    const content = ctx.selection || ctx.text;
    if (!content) {
      setAiOutput("Aviso", "Não achei texto nesta página.", true);
      return;
    }
    const res = await callBackgroundAI({
      prompt: `Leia o texto abaixo e liste só: (1) o que a pessoa precisa fazer e (2) datas, prazos ou valores importantes. Se não houver prazos, liste só o que fazer:`,
      contextText: content
    });
    setAiOutput("O que fazer", res);
  } catch (err) {
    setAiOutput("Erro", err.message, true);
  }
});

els.aiPageToTasksBtn.addEventListener("click", async () => {
  setAiLoading("Criando tarefas");
  try {
    const ctx = await getActiveTabContext();
    const content = ctx.selection || ctx.text || ctx.title;
    if (!content) {
      setAiOutput("Aviso", "Não achei texto para criar tarefas.", true);
      return;
    }
    const res = await callBackgroundAI({
      prompt: `Com base na página "${ctx.title}", crie de 3 a 6 tarefas pequenas e simples. Responda SÓ com uma tarefa por linha, começando com "- ", sem introdução:`,
      contextText: content
    });
    const steps = parseTaskLines(res);
    if (steps.length === 0) {
      setAiOutput("Tarefas", res);
      return;
    }
    store.get({ tasks: [] }, (data) => {
      const updated = [...data.tasks, ...steps.map((t) => ({ text: t, done: false }))];
      store.set({ tasks: updated }, () => {
        loadState();
        setAiOutput(
          "Tarefas criadas",
          `${steps.length} tarefas foram para a aba Organizar:\n\n${steps.map((s) => `- ${s}`).join("\n")}`
        );
      });
    });
  } catch (err) {
    setAiOutput("Erro", err.message, true);
  }
});

els.aiAskBtn.addEventListener("click", async () => {
  const question = els.aiPromptInput.value.trim();
  if (!question) {
    showStatus("Escreva uma pergunta");
    els.aiPromptInput.focus();
    return;
  }
  setAiLoading("Resposta");
  try {
    let contextText = "";
    if (els.aiIncludePageContext.checked) {
      const ctx = await getActiveTabContext();
      const raw = ctx.selection || ctx.text;
      if (raw) {
        contextText = `Título da página: ${ctx.title}\nEndereço: ${ctx.url}\n\n${raw}`;
      }
    }
    const res = await callBackgroundAI({
      prompt: question,
      contextText
    });
    setAiOutput("Resposta", res);
  } catch (err) {
    setAiOutput("Erro", err.message, true);
  }
});

els.aiImproveTextBtn.addEventListener("click", async () => {
  const draft = els.aiPromptInput.value.trim();
  if (!draft) {
    showStatus("Escreva ou cole um texto");
    els.aiPromptInput.focus();
    return;
  }
  setAiLoading("Texto melhorado");
  try {
    const res = await callBackgroundAI({
      prompt:
        "Melhore o texto abaixo. Deixe mais claro e fácil de ler, sem mudar o sentido. Responda só com o texto melhorado:",
      contextText: draft
    });
    setAiOutput("Texto melhorado", res);
  } catch (err) {
    setAiOutput("Erro", err.message, true);
  }
});

els.aiCopyResultBtn.addEventListener("click", async () => {
  const textToCopy = lastAiOutput || els.aiResultBox.textContent;
  if (!textToCopy) return;
  const ok = await copyToClipboard(textToCopy);
  showStatus(ok ? "Copiado" : "Não deu para copiar");
});

els.aiClearResultBtn.addEventListener("click", () => {
  els.aiResultWrapper.style.display = "none";
  els.aiResultBox.textContent = "";
  lastAiOutput = "";
});

/* ---------- Configurar IA ---------- */
function readAiConfigFromForm() {
  const provider = els.aiProvider.value;
  return {
    aiProvider: provider,
    aiApiKey: els.aiApiKey.value.trim(),
    aiModel:
      els.aiModel.value.trim() || (provider === "openai" ? "gpt-4o-mini" : "gemini-2.5-flash"),
    aiBaseUrl: els.aiBaseUrl.value.trim() || "https://api.openai.com/v1",
    aiTone: els.aiTone.value || "objetivo"
  };
}

els.aiProvider.addEventListener("change", (e) => {
  const prov = e.target.value;
  updateAiConfigUI(prov);
  if (prov === "gemini" && (!els.aiModel.value || els.aiModel.value.startsWith("gpt-"))) {
    els.aiModel.value = "gemini-2.5-flash";
  } else if (prov === "openai" && (!els.aiModel.value || els.aiModel.value.startsWith("gemini-"))) {
    els.aiModel.value = "gpt-4o-mini";
  }
});

els.toggleApiKeyVisBtn.addEventListener("click", () => {
  const hidden = els.aiApiKey.type === "password";
  els.aiApiKey.type = hidden ? "text" : "password";
  els.toggleApiKeyVisBtn.textContent = hidden ? "Esconder" : "Mostrar";
});

els.saveAiConfigBtn.addEventListener("click", () => {
  store.set(readAiConfigFromForm(), () => {
    loadAiConfig();
    showStatus("IA salva");
  });
});

els.testAiConfigBtn.addEventListener("click", async () => {
  await store.set(readAiConfigFromForm());
  loadAiConfig();
  setAiLoading("Teste");
  try {
    const res = await callBackgroundAI({
      prompt: "Responda só com esta frase: 'A IA está funcionando!'"
    });
    setAiOutput("Deu certo", res);
  } catch (err) {
    setAiOutput("Não funcionou", err.message, true);
  }
});

/* ---------- Voltar ao padrão / Apagar tudo ---------- */
els.resetSettingsBtn.addEventListener("click", () => {
  store.set(SETTINGS_DEFAULTS, () => {
    loadState();
    showStatus("Ajustes voltaram ao padrão");
  });
});

els.clearAllBtn.addEventListener("click", () => {
  if (!confirmClear) {
    confirmClear = true;
    els.clearAllBtn.textContent = "Clique de novo";
    setTimeout(() => {
      confirmClear = false;
      els.clearAllBtn.textContent = "Apagar tudo";
    }, 3000);
    return;
  }
  confirmClear = false;
  els.clearAllBtn.textContent = "Apagar tudo";
  store.set(ALL_DEFAULTS, () => {
    loadState();
    showStatus("Tudo foi apagado");
  });
});

/* ---------- Início ---------- */
migrateFromSync(() => {
  loadState();
  loadAiConfig();
  updateTabInfo();
});
