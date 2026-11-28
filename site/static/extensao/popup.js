const SETTINGS_DEFAULTS = {
  // Leitura
  fontFamily: "default",
  fontScale: 100,
  lineHeightScale: 100,
  letterSpacing: 0,
  // Acessível
  removeColor: false,
  flCalm: false,
  flFocus: false,
  ttsRate: 1,
  virtualKeyboard: false,
  showTabBadge: true,
  // Lembrete na página (mantido como false para garantir desativação ao resetar)
  showWidget: false
};

const DATA_DEFAULTS = {
  lastStep: "",
  quickNotes: "",
  savedLinks: [],
  tasks: []
};

const AI_CONFIG_DEFAULTS = {
  aiProvider: "local",
  aiApiKey: "",
  aiModel: "gemini-2.5-flash",
  aiBaseUrl: "https://api.openai.com/v1",
  aiTone: "objetivo",
  aiImproveStyle: "claro"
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
  // Acessível
  removeColor: $("removeColor"),
  flCalm: $("flCalm"),
  flFocus: $("flFocus"),
  ttsRate: $("ttsRate"),
  virtualKeyboard: $("virtualKeyboard"),
  showTabBadge: $("showTabBadge"),
  tabInfo: $("tab-info"),
  // IA
  aiSummarizePageBtn: $("aiSummarizePageBtn"),
  aiSimplifyPageBtn: $("aiSimplifyPageBtn"),
  aiActionItemsBtn: $("aiActionItemsBtn"),
  aiPromptInput: $("aiPromptInput"),
  aiIncludePageContext: $("aiIncludePageContext"),
  aiImproveStyle: $("aiImproveStyle"),
  aiAskBtn: $("aiAskBtn"),
  aiImproveTextBtn: $("aiImproveTextBtn"),
  aiResultWrapper: $("aiResultWrapper"),
  aiResultTitle: $("aiResultTitle"),
  aiResultBox: $("aiResultBox"),
  aiApplyResultBtn: $("aiApplyResultBtn"),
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
      if (old && old.reduceMotion && !moved.flCalm) moved.flCalm = true;
      store.set(moved, done);
    });
  });
}

function switchToTab(tabName) {
  const validTabs = ["leitura", "ia", "acessivel"];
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
    chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
      const currentTab = tabs && tabs[0];
      if (!currentTab) {
        resolve({ title: "", url: "", selection: "", text: "" });
        return;
      }
      const tabUrl = currentTab.url || currentTab.pendingUrl || "";
      if (!isScriptableUrl(tabUrl)) {
        resolve({
          title: currentTab.title || "",
          url: tabUrl,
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
              url: tabUrl,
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
    chrome.runtime.sendMessage({ type: "NEURONAV_RUN_AI", payload }, (response) => {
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

function updateTabInfo() {
  const enabled = els.showTabBadge.checked;
  if (!enabled) {
    els.tabInfo.style.display = "none";
    return;
  }
  els.tabInfo.style.display = "block";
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

function renderAll(state) {
  // Leitura
  els.fontFamily.value = state.fontFamily || "default";
  NUMERIC_FIELDS.forEach((field) => {
    const raw = state[field.key];
    const val = typeof raw === "number" && !Number.isNaN(raw) ? raw : field.def;
    setNumericUI(field, val);
  });

  // Acessível
  els.removeColor.checked = !!state.removeColor;
  els.flCalm.checked = !!state.flCalm;
  els.flFocus.checked = !!state.flFocus;
  els.ttsRate.value = String(state.ttsRate || 1);
  els.virtualKeyboard.checked = !!state.virtualKeyboard;
  els.showTabBadge.checked = state.showTabBadge !== false;
  updateTabInfo();
}

function updateAiConfigUI(provider) {
  if (provider === "local" || provider === "chrome") {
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
    const provider = cfg.aiProvider || "local";
    els.aiProvider.value = provider;
    els.aiApiKey.value = cfg.aiApiKey || "";
    els.aiModel.value = cfg.aiModel || (provider === "openai" ? "gpt-4o-mini" : "gemini-2.5-flash");
    els.aiBaseUrl.value = cfg.aiBaseUrl || "https://api.openai.com/v1";
    els.aiTone.value = cfg.aiTone || "objetivo";
    if (els.aiImproveStyle) {
      els.aiImproveStyle.value = cfg.aiImproveStyle || "claro";
    }
    updateAiConfigUI(provider);

    const hasKey = !!(cfg.aiApiKey && cfg.aiApiKey.trim());
    const isLocalUrl =
      provider === "openai" &&
      ((cfg.aiBaseUrl || "").includes("localhost") || (cfg.aiBaseUrl || "").includes("127.0.0.1"));

    if (provider === "local") {
      els.aiProviderStatus.textContent = "IA Integrada";
      els.aiProviderStatus.classList.remove("warn");
      els.aiConfigDetails.open = false;
    } else if (provider === "chrome") {
      els.aiProviderStatus.textContent = "IA do Chrome";
      els.aiProviderStatus.classList.remove("warn");
      els.aiConfigDetails.open = false;
    } else if (hasKey || isLocalUrl) {
      els.aiProviderStatus.textContent = provider === "openai" ? "OpenAI pronta" : "Gemini pronto";
      els.aiProviderStatus.classList.remove("warn");
      els.aiConfigDetails.open = false;
    } else {
      els.aiProviderStatus.textContent = "Sem chave (usa integrada)";
      els.aiProviderStatus.classList.add("warn");
      els.aiConfigDetails.open = false;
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

/* ---------- Leitura e Acessível ---------- */
els.fontFamily.addEventListener("change", (e) => saveField("fontFamily", e.target.value));
els.ttsRate.addEventListener("change", (e) => saveField("ttsRate", parseFloat(e.target.value) || 1));

["removeColor", "flCalm", "flFocus", "virtualKeyboard", "showTabBadge"].forEach((key) => {
  els[key].addEventListener("change", (e) => {
    const checked = e.target.checked;
    if (key === "showTabBadge") updateTabInfo();
    saveField(key, checked);
  });
});

if (chrome.tabs) {
  chrome.tabs.onCreated.addListener(updateTabInfo);
  chrome.tabs.onRemoved.addListener(updateTabInfo);
}

/* ---------- IA ---------- */
const AI_BUTTONS = [
  els.aiSummarizePageBtn,
  els.aiSimplifyPageBtn,
  els.aiActionItemsBtn,
  els.aiAskBtn,
  els.aiImproveTextBtn
];

function setAiLoading(title) {
  els.aiResultWrapper.style.display = "block";
  els.aiResultTitle.textContent = title;
  els.aiResultBox.classList.remove("error");
  els.aiResultBox.textContent = "Pensando...";
  if (els.aiApplyResultBtn) els.aiApplyResultBtn.style.display = "none";
  AI_BUTTONS.forEach((btn) => {
    if (btn) btn.disabled = true;
  });
}

function setAiOutput(title, text, isError = false, allowApply = false) {
  els.aiResultWrapper.style.display = "block";
  els.aiResultTitle.textContent = title;
  els.aiResultBox.classList.toggle("error", isError);
  els.aiResultBox.textContent = text;
  lastAiOutput = isError ? "" : text;
  if (els.aiApplyResultBtn) {
    els.aiApplyResultBtn.style.display = !isError && allowApply ? "inline-block" : "none";
  }
  AI_BUTTONS.forEach((btn) => {
    if (btn) btn.disabled = false;
  });
}

els.aiSummarizePageBtn.addEventListener("click", async () => {
  setAiLoading("Resumo da página");
  try {
    const ctx = await getActiveTabContext();
    const content = ctx.selection || ctx.text;
    if (!content) {
      setAiOutput("Aviso", "Abra uma página com texto ou selecione um trecho primeiro.", true);
      return;
    }
    const res = await callBackgroundAI({
      taskType: "summarize",
      title: ctx.title,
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
      taskType: "simplify",
      title: ctx.title,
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
      taskType: "actions",
      title: ctx.title,
      prompt: `Leia o texto abaixo e liste só: (1) o que a pessoa precisa fazer e (2) datas, prazos ou valores importantes. Se não houver prazos, liste só o que fazer:`,
      contextText: content
    });
    setAiOutput("O que fazer", res);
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
    let title = "";
    if (els.aiIncludePageContext.checked) {
      const ctx = await getActiveTabContext();
      title = ctx.title || "";
      const raw = ctx.selection || ctx.text;
      if (raw) {
        contextText = `Título da página: ${ctx.title}\nEndereço: ${ctx.url}\n\n${raw}`;
      }
    }
    const res = await callBackgroundAI({
      taskType: "general",
      title,
      prompt: question,
      contextText
    });
    setAiOutput("Resposta", res);
  } catch (err) {
    setAiOutput("Erro", err.message, true);
  }
});

if (els.aiImproveStyle) {
  els.aiImproveStyle.addEventListener("change", (e) => {
    saveField("aiImproveStyle", e.target.value, "Estilo salvo");
  });
}

const IMPROVE_STYLE_PROMPTS = {
  claro: {
    label: "Texto melhorado",
    instruction:
      "Corrija erros de português, pontuação e concordância, e deixe o texto mais claro e natural, sem mudar o sentido original. Responda apenas com o texto melhorado, sem explicações:"
  },
  simples: {
    label: "Texto simplificado",
    instruction:
      "Corrija o texto e reescreva com palavras fáceis e frases curtas, ideal para leitura confortável, mantendo o mesmo sentido. Responda apenas com o texto melhorado, sem explicações:"
  },
  formal: {
    label: "Texto formal",
    instruction:
      "Corrija o texto e reescreva em tom formal, educado e profissional, claro e bem estruturado, sem mudar o sentido original. Responda apenas com o texto melhorado, sem explicações:"
  },
  amigavel: {
    label: "Texto amigável",
    instruction:
      "Corrija o texto e reescreva em tom amigável, leve e acolhedor, mantendo a clareza e o sentido original. Responda apenas com o texto melhorado, sem explicações:"
  },
  curto: {
    label: "Texto mais curto",
    instruction:
      "Corrija o texto e deixe bem mais curto, direto ao ponto e fácil de ler, mantendo todas as informações essenciais. Responda apenas com o texto melhorado, sem explicações:"
  }
};

els.aiImproveTextBtn.addEventListener("click", async () => {
  let draft = els.aiPromptInput.value.trim();

  if (!draft) {
    const ctx = await getActiveTabContext();
    if (ctx.selection) {
      draft = ctx.selection;
      els.aiPromptInput.value = draft;
    }
  }

  if (!draft) {
    showStatus("Escreva, cole ou selecione um texto na página");
    els.aiPromptInput.focus();
    return;
  }

  const styleKey = (els.aiImproveStyle && els.aiImproveStyle.value) || "claro";
  const styleCfg = IMPROVE_STYLE_PROMPTS[styleKey] || IMPROVE_STYLE_PROMPTS.claro;

  setAiLoading(styleCfg.label);
  try {
    const res = await callBackgroundAI({
      taskType: "improve",
      improveStyle: styleKey,
      prompt: styleCfg.instruction,
      contextText: draft
    });
    setAiOutput(styleCfg.label, res, false, true);
  } catch (err) {
    setAiOutput("Erro", err.message, true, false);
  }
});

if (els.aiApplyResultBtn) {
  els.aiApplyResultBtn.addEventListener("click", () => {
    const textToApply = lastAiOutput || els.aiResultBox.textContent;
    if (!textToApply) return;
    els.aiPromptInput.value = textToApply;
    els.aiPromptInput.focus();
    showStatus("Texto aplicado no campo");
  });
}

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
      taskType: "test",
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
});
