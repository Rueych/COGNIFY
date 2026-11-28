const TAB_LIMIT = 8;

const AI_LOCAL_DEFAULTS = {
  aiProvider: "local",
  aiApiKey: "",
  aiModel: "gemini-2.5-flash",
  aiBaseUrl: "https://api.openai.com/v1",
  aiTone: "objetivo"
};

function broadcastTabNotification(count) {
  chrome.tabs.query({ active: true, currentWindow: true }, (activeTabs) => {
    const activeTab = activeTabs && activeTabs[0];
    if (!activeTab || !activeTab.id) return;
    chrome.tabs
      .sendMessage(activeTab.id, {
        type: "COGNIFY_TAB_NOTIFY",
        count,
        limit: TAB_LIMIT
      })
      .catch(() => {});
  });
}

function updateBadge(notifyOnLimit = false) {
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
      if (notifyOnLimit && count > TAB_LIMIT) {
        broadcastTabNotification(count);
      }
    });
  });
}

function setupContextMenus() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "neuronav-ai-parent",
      title: "Cognify IA",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "neuronav-ai-explain",
      parentId: "neuronav-ai-parent",
      title: "Explicar de forma simples",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "neuronav-ai-summarize",
      parentId: "neuronav-ai-parent",
      title: "Resumir em tópicos",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "neuronav-ai-tasks",
      parentId: "neuronav-ai-parent",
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
      chrome.scripting
        .insertCSS({
          target: { tabId: tab.id, allFrames: true },
          files: ["content.css"]
        })
        .catch(() => {});
      chrome.scripting
        .executeScript({
          target: { tabId: tab.id, allFrames: true },
          files: ["content.js"]
        })
        .catch(() => {});
    });
  });
}

chrome.tabs.onCreated.addListener(() => updateBadge(true));
chrome.tabs.onRemoved.addListener(() => updateBadge(false));
chrome.tabs.onUpdated.addListener(() => updateBadge(false));
chrome.runtime.onStartup.addListener(() => updateBadge(false));

const MIGRATE_KEYS = [
  "fontFamily",
  "fontScale",
  "lineHeightScale",
  "letterSpacing",
  "flFocus",
  "flCalm",
  "showTabBadge",
  "showWidget",
  "removeColor",
  "virtualKeyboard",
  "ttsRate",
  "lastStep",
  "quickNotes",
  "savedLinks",
  "tasks"
];

function migrateSettings() {
  chrome.storage.local.get(null, (localData) => {
    const patch = {};
    if (localData && localData.reduceMotion && !localData.flCalm) {
      patch.flCalm = true;
    }
    if (!localData || !localData.settingsMigrated) {
      chrome.storage.sync.get(null, (old) => {
        patch.settingsMigrated = true;
        MIGRATE_KEYS.forEach((key) => {
          if (old && old[key] !== undefined && localData[key] === undefined) {
            patch[key] = old[key];
          }
        });
        if (old && old.reduceMotion && !patch.flCalm) {
          patch.flCalm = true;
        }
        chrome.storage.local.set(patch, () => updateBadge(false));
      });
    } else if (Object.keys(patch).length > 0) {
      chrome.storage.local.set(patch, () => updateBadge(false));
    }
  });
}

chrome.runtime.onInstalled.addListener(() => {
  migrateSettings();
  updateBadge(false);
  setupContextMenus();
  injectIntoOpenTabs();
});

chrome.runtime.onStartup.addListener(migrateSettings);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.showTabBadge) {
    updateBadge(!!changes.showTabBadge.newValue);
  }
});

/* ---------- Motor de IA Integrada (funciona offline e sem chave) ---------- */
function splitSentences(text) {
  return String(text || "")
    .replace(/\r/g, "\n")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 20 && s.length <= 420);
}

function getKeywords(text) {
  const stop = new Set([
    "para", "com", "que", "uma", "por", "mais", "como", "mas", "foi", "sao",
    "dos", "das", "nos", "nas", "seu", "sua", "seus", "suas", "isso", "esse",
    "essa", "este", "esta", "aqui", "onde", "quando", "sobre", "entre", "pode",
    "tambem", "muito", "todos", "todas", "pelo", "pela", "voce", "nao", "sim",
    "the", "and", "for", "with", "that", "this", "from", "are", "have"
  ]);
  const counts = new Map();
  const words = String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .match(/[a-z0-9]{4,}/g) || [];
  for (const w of words) {
    if (stop.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return counts;
}

function pickTopSentences(text, count = 5) {
  const sentences = splitSentences(text);
  if (sentences.length <= count) return sentences;
  const freq = getKeywords(text);
  const scored = sentences.map((s, idx) => {
    const words = s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[a-z0-9]{4,}/g) || [];
    let score = 0;
    for (const w of words) score += freq.get(w) || 0;
    score = score / Math.max(4, words.length);
    if (idx < 3) score *= 1.2;
    return { s, idx, score };
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .sort((a, b) => a.idx - b.idx)
    .map((item) => item.s);
}

function simplifySentence(sentence) {
  const replacements = [
    [/\bconsequentemente\b/gi, "por isso"],
    [/\bno entanto\b/gi, "mas"],
    [/\bentretanto\b/gi, "mas"],
    [/\btodavia\b/gi, "mas"],
    [/\bportanto\b/gi, "então"],
    [/\bposteriormente\b/gi, "depois"],
    [/\banteriormente\b/gi, "antes"],
    [/\baproximadamente\b/gi, "cerca de"],
    [/\bnecessário\b/gi, "preciso"],
    [/\brealizar\b/gi, "fazer"],
    [/\befetuar\b/gi, "fazer"],
    [/\bdisponibilizar\b/gi, "oferecer"],
    [/\butilizar\b/gi, "usar"],
    [/\bauxiliar\b/gi, "ajudar"]
  ];
  let out = sentence.replace(/\s+/g, " ").trim();
  for (const [rx, rep] of replacements) {
    out = out.replace(rx, rep);
  }
  if (out.length > 160 && out.includes(", ")) {
    out = out.replace(/,\s+(?=[a-záéíóúâêôãõç]{3,})/i, ". ");
  }
  return out;
}

function improveTextLocally(rawText, style = "claro") {
  let text = String(rawText || "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!text) return "";

  const commonFixes = [
    [/\bvc\b/gi, "você"],
    [/\bvcs\b/gi, "vocês"],
    [/\bpq\b/gi, "porque"],
    [/\btb\b/gi, "também"],
    [/\btbm\b/gi, "também"],
    [/\btd\b/gi, "tudo"],
    [/\btds\b/gi, "todos"],
    [/\bmsg\b/gi, "mensagem"],
    [/\bobg\b/gi, "obrigado"],
    [/\bpfv\b/gi, "por favor"],
    [/\bpf\b/gi, "por favor"],
    [/\bqdo\b/gi, "quando"],
    [/\bmt\b/gi, "muito"],
    [/\bmto\b/gi, "muito"],
    [/\bnao\b/gi, "não"],
    [/\bentao\b/gi, "então"],
    [/\btambem\b/gi, "também"],
    [/\bvoce\b/gi, "você"],
    [/\bja\b/gi, "já"],
    [/\bate\b/gi, "até"],
    [/\bso\b/gi, "só"],
    [/\bsera\b/gi, "será"],
    [/\besta\b/gi, "está"],
    [/\bfaco\b/gi, "faço"],
    [/\bcomeco\b/gi, "começo"]
  ];

  const paragraphs = text.split(/\n+/).map((p) => p.trim()).filter(Boolean);

  const processed = paragraphs.map((paragraph) => {
    let p = paragraph.replace(/[ \t]+/g, " ");

    for (const [rx, rep] of commonFixes) {
      p = p.replace(rx, (match) =>
        match[0] === match[0].toUpperCase()
          ? rep.charAt(0).toUpperCase() + rep.slice(1)
          : rep
      );
    }

    p = p.replace(/\s+([,.;:!?])/g, "$1");
    p = p.replace(/([,.;:!?])(?=[A-Za-zÀ-ÿ0-9])/g, "$1 ");

    if (style === "simples") {
      p = simplifySentence(p);
    } else if (style === "curto") {
      p = p
        .replace(/\b(na verdade|basicamente|tipo assim|de certa forma|por assim dizer),?\s*/gi, "")
        .replace(/\b(muito|bem|realmente)\s+(?=(importante|bom|boa|grande|fácil|difícil|rápido))/gi, "");
      p = simplifySentence(p);
    } else if (style === "formal") {
      p = p
        .replace(/\boi\b/gi, "Olá")
        .replace(/\btudo bem\??/gi, "espero que esteja bem")
        .replace(/\bpra\b/gi, "para")
        .replace(/\bpro\b/gi, "para o")
        .replace(/\bta\b/gi, "está")
        .replace(/\bto\b/gi, "estou")
        .replace(/\bvaleu\b/gi, "Agradeço");
    } else if (style === "amigavel") {
      p = p
        .replace(/\bprezado(a)?\b/gi, "Olá")
        .replace(/\bsolicito\b/gi, "gostaria de pedir");
    }

    p = p.replace(/(^\s*|[.!?]\s+)([a-záéíóúâêôãõç])/g, (_, sep, ch) => sep + ch.toUpperCase());

    if (!/[.!?]$/.test(p)) {
      p += ".";
    }

    return p;
  });

  return processed.join("\n\n");
}

function breakdownTaskLocally(taskText) {
  const clean = String(taskText || "").replace(/^["']|["']$/g, "").trim();
  const lower = clean.toLowerCase();

  if (/(estud|ler|prova|livro|aula|curso|resumo)/i.test(lower)) {
    return [
      `Separar o material principal sobre: ${clean}`,
      "Ler os títulos e pontos principais por 10 minutos",
      "Anotar 3 ideias importantes com palavras simples",
      "Fazer uma pausa curta de 5 minutos",
      "Revisar as anotações para fixar o conteúdo"
    ];
  }
  if (/(escrev|relat|redaç|texto|email|e-mail|mensagem|trabalho)/i.test(lower)) {
    return [
      `Definir o objetivo principal de: ${clean}`,
      "Listar 3 tópicos que não podem faltar",
      "Escrever um rascunho simples, sem se preocupar com perfeição",
      "Ler em voz alta ou com a régua para conferir a clareza",
      "Fazer os ajustes finais e enviar ou salvar"
    ];
  }
  if (/(pagar|comprar|conta|boleto|mercado|orçamento)/i.test(lower)) {
    return [
      `Conferir o valor e o prazo de: ${clean}`,
      "Separar os dados ou a lista necessária",
      "Acessar o site, aplicativo ou local de pagamento",
      "Confirmar os detalhes antes de concluir",
      "Guardar o comprovante ou marcar como concluído"
    ];
  }
  if (/(limp|organiz|arrum|casa|quarto|mesa|arquivo)/i.test(lower)) {
    return [
      `Escolher um pequeno espaço para começar: ${clean}`,
      "Retirar o que não pertence ao lugar",
      "Separar o que fica e o que vai para o lixo ou outro cômodo",
      "Guardar cada item no seu lugar",
      "Dar uma olhada final e encerrar a tarefa"
    ];
  }
  return [
    `Definir o primeiro pequeno passo para: ${clean}`,
    "Separar tudo o que você precisa para começar",
    "Trabalhar nisso por 10 minutos sem interrupções",
    "Conferir o que já foi feito e o que falta",
    `Finalizar e marcar "${clean}" como concluída`
  ];
}

function runLocalAI({ taskType = "general", prompt = "", contextText = "", title = "", improveStyle = "claro" }) {
  const rawContext = String(contextText || "").trim();
  const cleanPrompt = String(prompt || "").trim();

  if (taskType === "test") {
    return "A IA está funcionando!";
  }

  if (taskType === "breakdown") {
    const target = cleanPrompt.replace(/^Divida a tarefa\s*"?|"?\s*em.*$/gi, "").trim() || cleanPrompt;
    return breakdownTaskLocally(target).map((s) => `- ${s}`).join("\n");
  }

  if (taskType === "suggest_step") {
    const top = pickTopSentences(rawContext, 1)[0] || "";
    const baseTitle = title || cleanPrompt.match(/"([^"]+)"/)?.[1] || "";
    if (baseTitle && top) {
      const snippet = top.slice(0, 55).replace(/[,:;.\s]+$/, "");
      return `Lendo "${baseTitle.slice(0, 35)}": ${snippet}`.slice(0, 90);
    }
    if (baseTitle) return `Vendo a página: ${baseTitle}`.slice(0, 90);
    if (top) return `Lendo sobre: ${top}`.slice(0, 90);
    return "Continuar leitura desta página";
  }

  if (taskType === "summarize") {
    const picks = pickTopSentences(rawContext, 5);
    if (picks.length === 0) return "Não encontrei texto suficiente nesta página para resumir.";
    const intro = `Ideia principal: ${simplifySentence(picks[0])}`;
    const bullets = picks.slice(1).map((s) => `- ${simplifySentence(s)}`).join("\n");
    return bullets ? `${intro}\n\n${bullets}` : intro;
  }

  if (taskType === "simplify") {
    const picks = pickTopSentences(rawContext, 6);
    if (picks.length === 0) return "Não encontrei texto para simplificar.";
    return picks.map((s) => `- ${simplifySentence(s)}`).join("\n\n");
  }

  if (taskType === "actions") {
    const sentences = splitSentences(rawContext);
    const actionRx = /(precisa|deve|clique|envie|preencha|acesse|faça|pague|entregue|prazo|até dia|\d{1,2}\/\d{1,2}|R\$|\d+\s*dias)/i;
    const matched = sentences.filter((s) => actionRx.test(s)).slice(0, 6);
    const chosen = matched.length > 0 ? matched : pickTopSentences(rawContext, 4);
    if (chosen.length === 0) return "Não encontrei ações ou prazos claros neste texto.";
    return chosen.map((s) => `- ${simplifySentence(s)}`).join("\n");
  }

  if (taskType === "tasks") {
    const sentences = splitSentences(rawContext);
    const actionRx = /(precisa|deve|clique|envie|preencha|acesse|faça|pague|entregue|verifique|leia|confira)/i;
    const matched = sentences.filter((s) => actionRx.test(s)).slice(0, 5);
    const chosen = matched.length > 0 ? matched : pickTopSentences(rawContext, 4);
    if (chosen.length === 0) {
      return `- Ler a página ${title || "atual"}\n- Anotar os pontos principais\n- Definir o próximo passo`;
    }
    return chosen
      .map((s) => `- ${simplifySentence(s).slice(0, 120)}`)
      .join("\n");
  }

  if (taskType === "improve") {
    const source = rawContext || cleanPrompt;
    return improveTextLocally(source, improveStyle);
  }

  if (rawContext) {
    const qWords = Array.from(getKeywords(cleanPrompt).keys());
    const sentences = splitSentences(rawContext);
    const ranked = sentences
      .map((s) => {
        const norm = s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        let hits = 0;
        for (const w of qWords) {
          if (norm.includes(w)) hits += 1;
        }
        return { s, hits };
      })
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 4)
      .map((x) => `- ${simplifySentence(x.s)}`);

    if (ranked.length > 0) {
      return `O que encontrei na página sobre isso:\n\n${ranked.join("\n")}`;
    }
    const fallback = pickTopSentences(rawContext, 3).map((s) => `- ${simplifySentence(s)}`);
    return `Pontos principais encontrados na página:\n\n${fallback.join("\n")}`;
  }

  return "Estou no modo IA Integrada (sem chave). Para perguntas abertas fora da página, você também pode adicionar uma chave do Google Gemini em Configurar IA.";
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

async function runAIRequest({ prompt, contextText = "", systemInstruction = "", taskType = "general", title = "", improveStyle = "claro" }) {
  const cfg = await chrome.storage.local.get(AI_LOCAL_DEFAULTS);
  const provider = cfg.aiProvider || "local";
  const apiKey = (cfg.aiApiKey || "").trim();
  const toneRule = buildToneInstruction(cfg.aiTone);

  if (provider === "local") {
    return runLocalAI({ taskType, prompt, contextText, title, improveStyle });
  }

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
      return runLocalAI({ taskType, prompt, contextText, title, improveStyle });
    }
    const session = await lmApi.create({ systemPrompt: fullSystem });
    try {
      const result = await session.prompt(fullUserPrompt);
      return (result || "").trim() || runLocalAI({ taskType, prompt, contextText, title, improveStyle });
    } finally {
      if (session && typeof session.destroy === "function") {
        session.destroy();
      }
    }
  }

  if (provider === "openai") {
    const baseUrl = (cfg.aiBaseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    const model = (cfg.aiModel || "gpt-4o-mini").trim();
    const isLocalEndpoint = baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1");

    if (!apiKey && !isLocalEndpoint) {
      return runLocalAI({ taskType, prompt, contextText, title, improveStyle });
    }

    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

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

    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error("A IA não deu resposta.");
    return text.trim();
  }

  // Google Gemini
  if (!apiKey) {
    return runLocalAI({ taskType, prompt, contextText, title, improveStyle });
  }

  const model = (cfg.aiModel || "gemini-2.5-flash").trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig = {
    temperature: 0.4,
    maxOutputTokens: 2048
  };
  if (model.includes("2.5")) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: fullSystem }] },
      contents: [{ role: "user", parts: [{ text: fullUserPrompt }] }],
      generationConfig
    })
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const errMsg =
      (data && data.error && data.error.message) ||
      `Erro ${resp.status} ao falar com o Gemini.`;
    throw new Error(errMsg);
  }

  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts) ? parts.map((p) => p.text || "").join("") : "";
  if (!text) throw new Error("O Gemini não deu resposta.");
  return text.trim();
}

function parseTaskLines(rawText) {
  return String(rawText || "")
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s*(?:[-*•]+|\d+[.)])\s*/, "")
        .replace(/\*\*/g, "")
        .trim()
    )
    .filter((line) => line.length >= 3 && line.length <= 200)
    .slice(0, 8);
}

if (chrome.contextMenus) {
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (!tab || !tab.id || !info.selectionText) return;
    const selected = info.selectionText.trim();
    if (!selected) return;

    let title = "Cognify IA";
    let prompt = "";
    let taskType = "general";

    if (info.menuItemId === "neuronav-ai-explain") {
      title = "Explicação simples";
      taskType = "simplify";
      prompt =
        "Explique o texto abaixo com palavras simples e frases curtas. Diga a ideia principal em 1 frase. Depois liste até 3 pontos:";
    } else if (info.menuItemId === "neuronav-ai-summarize") {
      title = "Resumo";
      taskType = "summarize";
      prompt = "Resuma o texto abaixo em 3 a 5 tópicos curtos e simples:";
    } else if (info.menuItemId === "neuronav-ai-tasks") {
      title = "Tarefas criadas";
      taskType = "tasks";
      prompt =
        "Transforme o texto abaixo em 3 a 6 tarefas pequenas e simples. Responda SÓ com uma tarefa por linha, começando com '- ', sem introdução:";
    } else {
      return;
    }

    chrome.tabs
      .sendMessage(tab.id, { type: "NEURONAV_AI_OVERLAY_LOADING", title })
      .catch(() => {});

    try {
      const resultText = await runAIRequest({
        taskType,
        prompt,
        contextText: selected,
        title: tab.title || ""
      });

      if (info.menuItemId === "neuronav-ai-tasks") {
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
              type: "NEURONAV_AI_OVERLAY_RESULT",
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
          type: "NEURONAV_AI_OVERLAY_RESULT",
          title,
          content: resultText
        })
        .catch(() => {});
    } catch (err) {
      chrome.tabs
        .sendMessage(tab.id, {
          type: "NEURONAV_AI_OVERLAY_RESULT",
          title: "Aviso",
          content: err.message || "Não deu para usar a IA agora."
        })
        .catch(() => {});
    }
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return false;

  if (msg.type === "NEURONAV_CHECK_CHROME_AI") {
    const available =
      typeof self.LanguageModel !== "undefined" ||
      !!(self.ai && self.ai.languageModel);
    sendResponse({ available });
    return false;
  }

  if (msg.type === "NEURONAV_RUN_AI") {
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
