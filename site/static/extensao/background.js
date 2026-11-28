const TAB_LIMIT = 8;

const AI_LOCAL_DEFAULTS = {
  aiProvider: "gemini",
  aiApiKey: "",
  aiModel: "gemini-2.5-flash",
  aiBaseUrl: "https://api.openai.com/v1",
  aiTone: "objetivo"
};

function updateBadge() {
  chrome.storage.local.get({ showTabBadge: true }, (prefs) => {
    if (!prefs.showTabBadge) {
      chrome.action.setBadgeText({ text: "" });
      return;
    }
    chrome.tabs.query({}, (tabs) => {
      const count = tabs.length;
      chrome.action.setBadgeText({ text: String(count) });
      chrome.action.setBadgeBackgroundColor({
        color: count > TAB_LIMIT ? "#dc2626" : "#0B2820"
      });
    });
  });
}

function setupContextMenus() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "Cognify-ai-parent",
      title: "Cognify IA",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "Cognify-ai-explain",
      parentId: "Cognify-ai-parent",
      title: "Explicar de forma simples",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "Cognify-ai-summarize",
      parentId: "Cognify-ai-parent",
      title: "Resumir em tópicos",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "Cognify-ai-tasks",
      parentId: "Cognify-ai-parent",
      title: "Criar tarefas com este texto",
      contexts: ["selection"]
    });
  });
}

function injectIntoOpenTabs() {
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach((tab) => {
      if (!tab.id || !tab.url) return;
      if (!tab.url.startsWith("http://") && !tab.url.startsWith("https://")) return;
      chrome.scripting.insertCSS({
        target: { tabId: tab.id, allFrames: true },
        files: ["content.css"]
      }).catch(() => {});
      chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        files: ["content.js"]
      }).catch(() => {});
    });
  });
}

chrome.tabs.onCreated.addListener(updateBadge);
chrome.tabs.onRemoved.addListener(updateBadge);
chrome.tabs.onUpdated.addListener(updateBadge);
chrome.runtime.onStartup.addListener(updateBadge);

const MIGRATE_KEYS = [
  "fontFamily", "fontScale", "lineHeightScale", "letterSpacing", "reduceEmphasis",
  "flFocus", "flCalm", "reduceMotion", "showTabBadge", "blockPopupWindows",
  "confirmExternalLinks", "blockAutoRefresh", "showWidget",
  "removeColor", "virtualKeyboard", "ttsRate",
  "lastStep", "quickNotes", "savedLinks", "tasks"
];

function migrateFromSync() {
  chrome.storage.local.get({ settingsMigrated: false }, (flag) => {
    if (flag.settingsMigrated) return;
    chrome.storage.sync.get(null, (old) => {
      const moved = { settingsMigrated: true };
      MIGRATE_KEYS.forEach((key) => {
        if (old && old[key] !== undefined) moved[key] = old[key];
      });
      chrome.storage.local.set(moved, updateBadge);
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  migrateFromSync();
  updateBadge();
  setupContextMenus();
  injectIntoOpenTabs();
});

chrome.runtime.onStartup.addListener(migrateFromSync);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.showTabBadge) {
    updateBadge();
  }
});

if (chrome.windows && chrome.windows.onCreated) {
  chrome.windows.onCreated.addListener((win) => {
    if (win.type !== "popup") return;
    chrome.storage.local.get({ blockPopupWindows: false }, (prefs) => {
      if (prefs.blockPopupWindows && win.id) {
        chrome.windows.remove(win.id).catch(() => {});
      }
    });
  });
}

function buildToneInstruction(tone) {
  switch (tone) {
    case "didatico":
      return "Explique passo a passo, com exemplos simples.";
    case "profissional":
      return "Use um tom formal, mas com palavras simples e frases curtas.";
    case "objetivo":
    default:
      return "Seja bem curto e direto. Use frases curtas e tópicos fáceis de ler.";
  }
}

async function runAIRequest({ prompt, contextText = "", systemInstruction = "" }) {
  const cfg = await chrome.storage.local.get(AI_LOCAL_DEFAULTS);
  const provider = cfg.aiProvider || "gemini";
  const apiKey = (cfg.aiApiKey || "").trim();
  const toneRule = buildToneInstruction(cfg.aiTone);

  const fullSystem = [
    "Você é o assistente da extensão Cognify, feita para pessoas com dislexia.",
    "Responda sempre em Português do Brasil.",
    "Use palavras simples, frases curtas e parágrafos curtos. Não use emojis. Evite palavras difíceis e abreviações.",
    toneRule,
    systemInstruction
  ]
    .filter(Boolean)
    .join("\n");

  const fullUserPrompt = contextText
    ? `${prompt}\n\n--- CONTEÚDO DE REFERÊNCIA ---\n${contextText.slice(0, 14000)}`
    : prompt;

  if (provider === "chrome") {
    const lmApi = self.LanguageModel || (self.ai && self.ai.languageModel);
    if (!lmApi) {
      throw new Error(
        "A IA do Chrome não está ligada neste navegador. Abra a aba IA, vá em Configurar IA e escolha outra opção."
      );
    }
    const session = await lmApi.create({
      systemPrompt: fullSystem
    });
    try {
      const result = await session.prompt(fullUserPrompt);
      return (result || "").trim();
    } finally {
      if (session && typeof session.destroy === "function") {
        session.destroy();
      }
    }
  }

  if (provider === "openai") {
    const baseUrl = (cfg.aiBaseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    const model = (cfg.aiModel || "gpt-4o-mini").trim();
    const isLocalEndpoint =
      baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1");

    if (!apiKey && !isLocalEndpoint) {
      throw new Error(
        "Falta a chave de acesso. Abra a aba IA e vá em Configurar IA."
      );
    }

    const headers = {
      "Content-Type": "application/json"
    };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: fullSystem },
          { role: "user", content: fullUserPrompt }
        ],
        temperature: 0.4,
        max_tokens: 1200
      })
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errMsg =
        (data && data.error && data.error.message) ||
        `Erro ${resp.status} ao falar com a IA.`;
      throw new Error(errMsg);
    }

    const text =
      data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content;

    if (!text) {
      throw new Error("A IA não deu resposta.");
    }
    return text.trim();
  }

  if (!apiKey) {
    throw new Error(
      "Falta a chave de acesso do Gemini. Abra a aba IA e vá em Configurar IA."
    );
  }

  const model = (cfg.aiModel || "gemini-2.5-flash").trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: fullSystem }]
      },
      contents: [
        {
          role: "user",
          parts: [{ text: fullUserPrompt }]
        }
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 1200
      }
    })
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const errMsg =
      (data && data.error && data.error.message) ||
      `Erro ${resp.status} ao falar com o Gemini.`;
    throw new Error(errMsg);
  }

  const parts =
    data &&
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    data.candidates[0].content.parts;

  const text = Array.isArray(parts)
    ? parts.map((p) => p.text || "").join("")
    : "";

  if (!text) {
    throw new Error("O Gemini não deu resposta.");
  }
  return text.trim();
}

function parseTaskLines(rawText) {
  return rawText
    .split("\n")
    .map((line) => line.replace(/^[\s\-*•\d.)]+/, "").trim())
    .filter((line) => line.length >= 3 && line.length <= 140)
    .slice(0, 8);
}

if (chrome.contextMenus) {
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (!tab || !tab.id || !info.selectionText) return;
    const selected = info.selectionText.trim();
    if (!selected) return;

    let title = "Cognify IA";
    let prompt = "";

    if (info.menuItemId === "Cognify-ai-explain") {
      title = "Explicação simples";
      prompt =
        "Explique o texto abaixo com palavras simples e frases curtas. Diga a ideia principal em 1 frase. Depois liste até 3 pontos:";
    } else if (info.menuItemId === "Cognify-ai-summarize") {
      title = "Resumo";
      prompt =
        "Resuma o texto abaixo em 3 a 5 tópicos curtos e simples:";
    } else if (info.menuItemId === "Cognify-ai-tasks") {
      title = "Tarefas criadas";
      prompt =
        "Transforme o texto abaixo em 3 a 6 tarefas pequenas e simples. Responda SÓ com uma tarefa por linha, começando com '- ', sem introdução:";
    } else {
      return;
    }

    chrome.tabs
      .sendMessage(tab.id, {
        type: "Cognify_AI_OVERLAY_LOADING",
        title
      })
      .catch(() => {});

    try {
      const resultText = await runAIRequest({
        prompt,
        contextText: selected
      });

      if (info.menuItemId === "Cognify-ai-tasks") {
        const newTasks = parseTaskLines(resultText);
        if (newTasks.length > 0) {
          const current = await chrome.storage.local.get({ tasks: [] });
          const merged = [
            ...current.tasks,
            ...newTasks.map((t) => ({ text: t, done: false }))
          ];
          await chrome.storage.local.set({ tasks: merged });
          chrome.tabs
            .sendMessage(tab.id, {
              type: "Cognify_AI_OVERLAY_RESULT",
              title,
              content: `${newTasks.length} tarefas foram para a aba Organizar:\n\n${newTasks
                .map((t) => `- ${t}`)
                .join("\n")}`
            })
            .catch(() => {});
          return;
        }
      }

      chrome.tabs
        .sendMessage(tab.id, {
          type: "Cognify_AI_OVERLAY_RESULT",
          title,
          content: resultText
        })
        .catch(() => {});
    } catch (err) {
      chrome.tabs
        .sendMessage(tab.id, {
          type: "Cognify_AI_OVERLAY_RESULT",
          title: "Aviso",
          content: err.message || "Não deu para usar a IA agora."
        })
        .catch(() => {});
    }
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return false;

  if (msg.type === "Cognify_CHECK_CHROME_AI") {
    const available =
      typeof self.LanguageModel !== "undefined" ||
      !!(self.ai && self.ai.languageModel);
    sendResponse({ available });
    return false;
  }

  if (msg.type === "Cognify_RUN_AI") {
    runAIRequest(msg.payload || {})
      .then((text) => sendResponse({ ok: true, text }))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err.message || "Algo deu errado com a IA."
        })
      );
    return true;
  }

  return false;
});
