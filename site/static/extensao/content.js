(function () {
  "use strict";

  if (window.__cognifyContentLoaded) return;
  window.__cognifyContentLoaded = true;

  const IS_TOP_FRAME = true;

  const DEFAULTS = {
    // Leitura
    fontFamily: "default",
    fontScale: 100,
    lineHeightScale: 100,
    letterSpacing: 0,
    reduceEmphasis: false,
    // Foco & Navegação
    flFocus: false,
    flCalm: false,
    reduceMotion: false,
    blockPopupWindows: false,
    confirmExternalLinks: false,
    blockAutoRefresh: false,
    // Acessível
    removeColor: false,
    virtualKeyboard: false,
    ttsRate: 1,
    // Organização
    lastStep: "",
    showWidget: false,
    // Eficiência
    autoScroll: false,
    highlightForms: false
  };

  let settings = { ...DEFAULTS };
  let spotlight = null;
  let onMouseMove = null;
  let scrollInterval = null;
  let widgetEl = null;
  let widgetDismissedSession = false;
  let metaObserver = null;
  let lastUserNavIntent = 0;

  // Estado da régua e áudio
  let currentRulerY = window.innerHeight / 2;
  let rulerHoverLocked = false;
  let isRulerSpeaking = false;
  let rulerAudioBtn = null;
  const BAND_HALF_HEIGHT = 70;

  // Estado do teclado virtual
  let vkEl = null;
  let vkMinimized = false;
  let vkShiftState = 0; // 0 = off, 1 = next char upper, 2 = caps lock
  let vkSymbolsMode = false;
  let vkPendingAccent = "";
  let lastFocusedEditable = null;

  const FONT_CSS_URLS = {
    Lexend: "https://fonts.googleapis.com/css2?family=Lexend:wght@400;500;600&display=swap",
    "Atkinson Hyperlegible": "https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&display=swap"
  };

  function ensureStyleTag(id) {
    let tag = document.getElementById(id);
    if (!tag) {
      tag = document.createElement("style");
      tag.id = id;
      (document.head || document.documentElement).appendChild(tag);
    }
    return tag;
  }

  function ensureFontLink(fontName) {
    const linkId = "Cognify-font-link";
    let link = document.getElementById(linkId);
    if (!FONT_CSS_URLS[fontName]) {
      if (link) link.remove();
      return;
    }
    if (!link) {
      link = document.createElement("link");
      link.id = linkId;
      link.rel = "stylesheet";
      (document.head || document.documentElement).appendChild(link);
    }
    link.href = FONT_CSS_URLS[fontName];
  }

  /* 0. Tirar a Cor (Escala de Cinza em toda a tela) */
  function applyRemoveColor() {
    if (!IS_TOP_FRAME) return;
    const id = "cognify-grayscale-overlay";
    let overlay = document.getElementById(id);
    if (settings.removeColor) {
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = id;
        document.documentElement.appendChild(overlay);
      }
    } else if (overlay) {
      overlay.remove();
    }
  }

  /* 1. Leitura e Legibilidade */
  function applyReadingStyles() {
    const style = ensureStyleTag("Cognify-reading-style");
    ensureFontLink(settings.fontFamily);

    const hasCustomFont = settings.fontFamily && settings.fontFamily !== "default";
    const hasCustomScale = Number(settings.fontScale) !== 100;
    const hasCustomLine = Number(settings.lineHeightScale) !== 100;
    const hasCustomLetter = Number(settings.letterSpacing) !== 0;

    if (!hasCustomFont && !hasCustomScale && !hasCustomLine && !hasCustomLetter) {
      style.textContent = "";
      return;
    }

    const scale = Number(settings.fontScale) / 100;
    const lineMult = Number(settings.lineHeightScale) / 100;
    const letterSp = Number(settings.letterSpacing);

    let fontRule = "";
    if (settings.fontFamily === "OpenDyslexic") {
      fontRule = `font-family: "OpenDyslexic", "Comic Sans MS", Verdana, sans-serif !important;`;
    } else if (hasCustomFont) {
      fontRule = `font-family: '${settings.fontFamily}', sans-serif !important;`;
    }

    const baseLine = settings.fontFamily === "OpenDyslexic" ? 1.7 : 1.4;
    const lineRule =
      hasCustomLine || hasCustomFont
        ? `line-height: ${(baseLine * lineMult).toFixed(2)} !important;`
        : "";

    let letterRule = "";
    if (hasCustomLetter) {
      letterRule = `letter-spacing: ${letterSp}px !important;`;
    } else if (settings.fontFamily === "OpenDyslexic") {
      letterRule = `letter-spacing: 0.03em !important; word-spacing: 0.09em !important;`;
    }

    const htmlRule = hasCustomScale
      ? `html { font-size: ${Math.round(scale * 100)}% !important; }`
      : "";

    const bodyRules = [fontRule, lineRule, letterRule].filter(Boolean).join("\n        ");

    style.textContent = `
      ${htmlRule}
      ${bodyRules ? `body, body p, body li, body span, body a, body h1, body h2, body h3, body h4, body td, body th, body label, body blockquote, body div:not(#cognify-virtual-keyboard):not(#cognify-virtual-keyboard *):not(#fl-focus-overlay):not(#fl-focus-overlay *) { ${bodyRules} }` : ""}
    `;
  }

  function applyReduceEmphasis() {
    const style = ensureStyleTag("Cognify-emphasis-style");
    style.textContent = settings.reduceEmphasis
      ? `
        body, body p, body span, body li, body a, body h1, body h2, body h3 {
          text-transform: none !important;
        }
        body b, body strong {
          font-weight: 600 !important;
        }
      `
      : "";
  }

  /* 2. Foco, Régua com Áudio e Redução de Estímulos */
  function applyReduceMotion() {
    const style = ensureStyleTag("Cognify-motion-style");
    if (settings.reduceMotion) {
      style.textContent = `
        *, *::before, *::after {
          animation-play-state: paused !important;
          animation-duration: 0.001s !important;
          transition: none !important;
          scroll-behavior: auto !important;
        }
      `;
    } else {
      style.textContent = "";
    }
  }

  function applyCalmMode() {
    document.documentElement.classList.toggle("fl-calm-mode", !!settings.flCalm);
  }

  function updateRulerAudioBtnUI(label, speaking = false) {
    if (!rulerAudioBtn) return;
    isRulerSpeaking = speaking;
    rulerAudioBtn.classList.toggle("is-speaking", speaking);
    const iconSvg = speaking
      ? `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`
      : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>`;
    rulerAudioBtn.innerHTML = `${iconSvg}<span>${label}</span>`;
  }

  function stopRulerSpeech() {
    try {
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch (_) {}
    updateRulerAudioBtnUI("Ouvir", false);
  }

  function extractTextInRulerBand(bandTop, bandBottom) {
    if (!document.body) return "";

    const ignoredIds = new Set([
      "fl-focus-overlay",
      "cognify-virtual-keyboard",
      "betahub-widget",
      "Cognify-ai-overlay",
      "cognify-grayscale-overlay"
    ]);
    const ignoredTags = new Set([
      "SCRIPT",
      "STYLE",
      "NOSCRIPT",
      "TEMPLATE",
      "TEXTAREA",
      "INPUT",
      "SELECT",
      "OPTION",
      "SVG",
      "CANVAS"
    ]);

    const fragments = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (!node.nodeValue || !node.nodeValue.trim()) {
            return NodeFilter.FILTER_REJECT;
          }
          const el = node.parentElement;
          if (!el || ignoredTags.has(el.tagName)) {
            return NodeFilter.FILTER_REJECT;
          }
          let cur = el;
          while (cur && cur !== document.body) {
            if (cur.id && ignoredIds.has(cur.id)) {
              return NodeFilter.FILTER_REJECT;
            }
            cur = cur.parentElement;
          }
          const style = window.getComputedStyle(el);
          if (
            style.display === "none" ||
            style.visibility === "hidden" ||
            parseFloat(style.opacity) === 0
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const range = document.createRange();
    let textNode;
    while ((textNode = walker.nextNode())) {
      range.selectNodeContents(textNode);
      const box = range.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) continue;
      if (box.bottom < bandTop || box.top > bandBottom) continue;
      if (box.right < 115 || box.left > window.innerWidth) continue;

      // Se o nó inteiro está dentro da faixa da régua
      if (box.top >= bandTop - 8 && box.bottom <= bandBottom + 8) {
        const cleaned = textNode.nodeValue.replace(/\s+/g, " ").trim();
        if (cleaned) {
          fragments.push({ top: box.top, left: box.left, text: cleaned });
        }
        continue;
      }

      // Se o texto atravessa várias linhas, pega apenas as palavras dentro da régua
      const raw = textNode.nodeValue;
      const wordRegex = /\S+/g;
      let match;
      let lineWords = [];
      let firstTop = null;
      let firstLeft = null;

      while ((match = wordRegex.exec(raw)) !== null) {
        try {
          range.setStart(textNode, match.index);
          range.setEnd(textNode, match.index + match[0].length);
          const wBox = range.getBoundingClientRect();
          if (wBox.width <= 0 || wBox.height <= 0) continue;
          const centerY = (wBox.top + wBox.bottom) / 2;
          if (centerY >= bandTop && centerY <= bandBottom && wBox.right >= 115) {
            if (firstTop === null) {
              firstTop = wBox.top;
              firstLeft = wBox.left;
            }
            lineWords.push(match[0]);
          }
        } catch (_) {}
      }

      if (lineWords.length > 0) {
        fragments.push({
          top: firstTop,
          left: firstLeft,
          text: lineWords.join(" ")
        });
      }
    }

    fragments.sort((a, b) => {
      if (Math.abs(a.top - b.top) > 10) return a.top - b.top;
      return a.left - b.left;
    });

    return fragments.map((f) => f.text).join(" ").replace(/\s+/g, " ").trim();
  }

  function speakRulerText() {
    if (!window.speechSynthesis) {
      updateRulerAudioBtnUI("Sem áudio", false);
      setTimeout(() => updateRulerAudioBtnUI("Ouvir", false), 1500);
      return;
    }

    if (isRulerSpeaking) {
      stopRulerSpeech();
      return;
    }

    const bandTop = Math.max(0, currentRulerY - BAND_HALF_HEIGHT);
    const bandBottom = Math.min(window.innerHeight, currentRulerY + BAND_HALF_HEIGHT);
    const text = extractTextInRulerBand(bandTop, bandBottom);

    if (!text) {
      updateRulerAudioBtnUI("Sem texto", false);
      setTimeout(() => {
        if (!isRulerSpeaking) updateRulerAudioBtnUI("Ouvir", false);
      }, 1400);
      return;
    }

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const docLang = (document.documentElement.lang || "").toLowerCase();
    const targetLang = docLang.startsWith("en")
      ? "en-US"
      : docLang.startsWith("es")
      ? "es-ES"
      : "pt-BR";
    utter.lang = targetLang;
    utter.rate = Number(settings.ttsRate) || 1;

    const voices = window.speechSynthesis.getVoices();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2)));
    if (matchedVoice) {
      utter.voice = matchedVoice;
    }

    utter.onstart = () => updateRulerAudioBtnUI("Parar", true);
    utter.onend = () => updateRulerAudioBtnUI("Ouvir", false);
    utter.onerror = () => updateRulerAudioBtnUI("Ouvir", false);

    updateRulerAudioBtnUI("Parar", true);
    window.speechSynthesis.speak(utter);
  }

  function enableFocusMode() {
    if (!IS_TOP_FRAME) return;
    if (spotlight) return;
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", enableFocusMode, { once: true });
      return;
    }

    if (window.speechSynthesis) {
      window.speechSynthesis.getVoices();
    }

    spotlight = document.createElement("div");
    spotlight.id = "fl-focus-overlay";
    spotlight.innerHTML = `
      <div class="fl-focus-band fl-focus-band--top"></div>
      <div class="fl-focus-band fl-focus-band--bottom"></div>
    `;

    rulerAudioBtn = document.createElement("button");
    rulerAudioBtn.id = "cognify-ruler-audio-btn";
    rulerAudioBtn.type = "button";
    rulerAudioBtn.title = "Ouvir o texto que está na régua";
    rulerAudioBtn.setAttribute("aria-label", "Ouvir o texto que está na régua");
    updateRulerAudioBtnUI("Ouvir", false);

    rulerAudioBtn.addEventListener("mouseenter", () => {
      rulerHoverLocked = true;
    });
    rulerAudioBtn.addEventListener("mouseleave", () => {
      rulerHoverLocked = false;
    });
    rulerAudioBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      speakRulerText();
    });

    spotlight.appendChild(rulerAudioBtn);
    document.documentElement.appendChild(spotlight);

    const top = spotlight.querySelector(".fl-focus-band--top");
    const bottom = spotlight.querySelector(".fl-focus-band--bottom");

    const position = (y) => {
      const clampedY = Math.max(0, Math.min(window.innerHeight, y));
      currentRulerY = clampedY;
      top.style.height = `${Math.max(0, clampedY - BAND_HALF_HEIGHT)}px`;
      bottom.style.top = `${clampedY + BAND_HALF_HEIGHT}px`;
      if (rulerAudioBtn) {
        const btnY = Math.max(28, Math.min(window.innerHeight - 28, clampedY));
        rulerAudioBtn.style.top = `${btnY}px`;
      }
    };

    position(window.innerHeight / 2);
    onMouseMove = (e) => {
      if (rulerHoverLocked) return;
      position(e.clientY);
    };
    window.addEventListener("mousemove", onMouseMove, { passive: true });
  }

  function disableFocusMode() {
    if (!spotlight) return;
    stopRulerSpeech();
    window.removeEventListener("mousemove", onMouseMove);
    spotlight.remove();
    spotlight = null;
    rulerAudioBtn = null;
    rulerHoverLocked = false;
    onMouseMove = null;
  }

  /* 3. Teclado Virtual na Tela */
  function isEditableElement(el) {
    if (!el || !el.isConnected) return false;
    if (vkEl && vkEl.contains(el)) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === "TEXTAREA") return !el.disabled && !el.readOnly;
    if (el.tagName === "INPUT") {
      const blockedTypes = new Set([
        "button",
        "submit",
        "reset",
        "checkbox",
        "radio",
        "file",
        "image",
        "color",
        "range",
        "hidden"
      ]);
      const type = (el.type || "text").toLowerCase();
      return !blockedTypes.has(type) && !el.disabled && !el.readOnly;
    }
    return false;
  }

  document.addEventListener(
    "focusin",
    (e) => {
      if (isEditableElement(e.target)) {
        lastFocusedEditable = e.target;
      }
    },
    true
  );

  function resolveTargetEditable() {
    if (isEditableElement(document.activeElement)) {
      lastFocusedEditable = document.activeElement;
      return document.activeElement;
    }
    if (isEditableElement(lastFocusedEditable)) {
      lastFocusedEditable.focus();
      return lastFocusedEditable;
    }
    const candidates = document.querySelectorAll(
      'input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="url"], input[type="tel"], input[type="number"], input[type="password"], textarea, [contenteditable="true"]'
    );
    for (const el of candidates) {
      if (isEditableElement(el) && el.offsetParent !== null) {
        el.focus();
        lastFocusedEditable = el;
        return el;
      }
    }
    return null;
  }

  function setNativeInputValue(el, value) {
    const proto =
      el.tagName === "TEXTAREA"
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
  }

  const ACCENT_MAP = {
    "´": { a: "á", e: "é", i: "í", o: "ó", u: "ú", A: "Á", E: "É", I: "Í", O: "Ó", U: "Ú" },
    "~": { a: "ã", o: "õ", n: "ñ", A: "Ã", O: "Õ", N: "Ñ" },
    "^": { a: "â", e: "ê", i: "î", o: "ô", u: "û", A: "Â", E: "Ê", I: "Î", O: "Ô", U: "Û" },
    "`": { a: "à", e: "è", i: "ì", o: "ò", u: "ù", A: "À", E: "È", I: "Ì", O: "Ò", U: "Ù" }
  };

  function insertTextToEditable(text) {
    const el = resolveTargetEditable();
    if (!el) return;

    if (el.isContentEditable) {
      el.focus();
      document.execCommand("insertText", false, text);
      return;
    }

    const current = el.value || "";
    const start = typeof el.selectionStart === "number" ? el.selectionStart : current.length;
    const end = typeof el.selectionEnd === "number" ? el.selectionEnd : current.length;
    const nextVal = current.slice(0, start) + text + current.slice(end);
    setNativeInputValue(el, nextVal);
    try {
      el.setSelectionRange(start + text.length, start + text.length);
    } catch (_) {}
    el.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: text
      })
    );
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function handleBackspaceEditable() {
    const el = resolveTargetEditable();
    if (!el) return;

    if (el.isContentEditable) {
      el.focus();
      document.execCommand("delete", false);
      return;
    }

    const current = el.value || "";
    const start = typeof el.selectionStart === "number" ? el.selectionStart : current.length;
    const end = typeof el.selectionEnd === "number" ? el.selectionEnd : current.length;

    let nextVal = current;
    let nextPos = start;
    if (start !== end) {
      nextVal = current.slice(0, start) + current.slice(end);
      nextPos = start;
    } else if (start > 0) {
      nextVal = current.slice(0, start - 1) + current.slice(end);
      nextPos = start - 1;
    }

    setNativeInputValue(el, nextVal);
    try {
      el.setSelectionRange(nextPos, nextPos);
    } catch (_) {}
    el.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "deleteContentBackward"
      })
    );
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function moveCursorEditable(delta) {
    const el = resolveTargetEditable();
    if (!el || el.isContentEditable) return;
    const len = (el.value || "").length;
    const pos = typeof el.selectionStart === "number" ? el.selectionStart : len;
    const nextPos = Math.max(0, Math.min(len, pos + delta));
    try {
      el.setSelectionRange(nextPos, nextPos);
    } catch (_) {}
  }

  function clearEditable() {
    const el = resolveTargetEditable();
    if (!el) return;
    if (el.isContentEditable) {
      el.textContent = "";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    setNativeInputValue(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function handleEnterEditable() {
    const el = resolveTargetEditable();
    if (!el) return;
    if (el.tagName === "TEXTAREA" || el.isContentEditable) {
      insertTextToEditable("\n");
      return;
    }
    const keyOpts = {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true
    };
    el.dispatchEvent(new KeyboardEvent("keydown", keyOpts));
    el.dispatchEvent(new KeyboardEvent("keypress", keyOpts));
    el.dispatchEvent(new KeyboardEvent("keyup", keyOpts));
    if (el.form) {
      if (typeof el.form.requestSubmit === "function") {
        el.form.requestSubmit();
      } else {
        el.form.submit();
      }
    }
  }

  function renderVirtualKeyboardKeys() {
    if (!vkEl) return;
    const body = vkEl.querySelector(".cognify-vk-body");
    if (!body) return;
    body.innerHTML = "";

    const isUpper = vkShiftState > 0;
    const rows = vkSymbolsMode
      ? [
          ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", { action: "backspace", label: "Apagar", cls: "cognify-vk-key--special" }],
          ["@", "#", "$", "%", "&", "*", "(", ")", "-", "=", "+"],
          ["/", "\\", ":", ";", '"', "'", "!", "?", "_", "~"],
          [
            { action: "symbols", label: "ABC", cls: "cognify-vk-key--special" },
            { action: "left", label: "←", cls: "cognify-vk-key--special" },
            { action: "space", label: "Espaço", cls: "cognify-vk-key--space" },
            { action: "right", label: "→", cls: "cognify-vk-key--special" },
            { action: "clear", label: "Limpar", cls: "cognify-vk-key--special" },
            { action: "enter", label: "Enter", cls: "cognify-vk-key--primary" }
          ]
        ]
      : [
          ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", { action: "backspace", label: "Apagar", cls: "cognify-vk-key--special" }],
          ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", { accent: "´", label: "´" }],
          ["a", "s", "d", "f", "g", "h", "j", "k", "l", "ç", { accent: "~", label: "~" }],
          [
            {
              action: "shift",
              label: vkShiftState === 2 ? "FIXA" : "Shift",
              cls: `cognify-vk-key--special${vkShiftState > 0 ? " is-active" : ""}`
            },
            "z",
            "x",
            "c",
            "v",
            "b",
            "n",
            "m",
            ",",
            ".",
            { accent: "^", label: "^" }
          ],
          [
            { action: "symbols", label: "123 / @", cls: "cognify-vk-key--special" },
            { action: "left", label: "←", cls: "cognify-vk-key--special" },
            { action: "space", label: "Espaço", cls: "cognify-vk-key--space" },
            { action: "right", label: "→", cls: "cognify-vk-key--special" },
            { action: "clear", label: "Limpar", cls: "cognify-vk-key--special" },
            { action: "enter", label: "Enter", cls: "cognify-vk-key--primary" }
          ]
        ];

    rows.forEach((row) => {
      const rowEl = document.createElement("div");
      rowEl.className = "cognify-vk-row";

      row.forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.tabIndex = -1;
        btn.className = "cognify-vk-key";

        if (typeof item === "string") {
          const ch = isUpper ? item.toUpperCase() : item;
          btn.textContent = ch;
          btn.addEventListener("click", () => {
            let out = ch;
            if (vkPendingAccent) {
              const map = ACCENT_MAP[vkPendingAccent];
              if (map && map[ch]) {
                out = map[ch];
              } else {
                out = vkPendingAccent + ch;
              }
              vkPendingAccent = "";
            }
            insertTextToEditable(out);
            if (vkShiftState === 1) {
              vkShiftState = 0;
            }
            renderVirtualKeyboardKeys();
          });
        } else if (item.accent) {
          btn.textContent = item.label;
          if (vkPendingAccent === item.accent) {
            btn.classList.add("is-active");
          }
          btn.addEventListener("click", () => {
            if (vkPendingAccent === item.accent) {
              insertTextToEditable(item.accent);
              vkPendingAccent = "";
            } else {
              vkPendingAccent = item.accent;
            }
            renderVirtualKeyboardKeys();
          });
        } else {
          if (item.cls) btn.className += ` ${item.cls}`;
          btn.textContent = item.label;
          btn.addEventListener("click", () => {
            switch (item.action) {
              case "backspace":
                if (vkPendingAccent) {
                  vkPendingAccent = "";
                } else {
                  handleBackspaceEditable();
                }
                renderVirtualKeyboardKeys();
                break;
              case "space":
                if (vkPendingAccent) {
                  insertTextToEditable(vkPendingAccent + " ");
                  vkPendingAccent = "";
                } else {
                  insertTextToEditable(" ");
                }
                renderVirtualKeyboardKeys();
                break;
              case "shift":
                vkShiftState = (vkShiftState + 1) % 3;
                renderVirtualKeyboardKeys();
                break;
              case "symbols":
                vkSymbolsMode = !vkSymbolsMode;
                vkPendingAccent = "";
                renderVirtualKeyboardKeys();
                break;
              case "left":
                moveCursorEditable(-1);
                break;
              case "right":
                moveCursorEditable(1);
                break;
              case "clear":
                vkPendingAccent = "";
                clearEditable();
                renderVirtualKeyboardKeys();
                break;
              case "enter":
                vkPendingAccent = "";
                handleEnterEditable();
                renderVirtualKeyboardKeys();
                break;
            }
          });
        }

        rowEl.appendChild(btn);
      });

      body.appendChild(rowEl);
    });
  }

  function enableVirtualKeyboard() {
    if (!IS_TOP_FRAME) return;
    if (vkEl) return;
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", enableVirtualKeyboard, { once: true });
      return;
    }

    vkEl = document.createElement("div");
    vkEl.id = "cognify-virtual-keyboard";
    vkEl.setAttribute("role", "region");
    vkEl.setAttribute("aria-label", "Teclado virtual");

    // Impede que clicar nas teclas tire o foco do campo de texto da página
    vkEl.addEventListener("mousedown", (e) => {
      e.preventDefault();
    });

    const header = document.createElement("div");
    header.className = "cognify-vk-header";

    const title = document.createElement("span");
    title.className = "cognify-vk-title";
    title.textContent = "Teclado virtual";

    const actions = document.createElement("div");
    actions.className = "cognify-vk-header-actions";

    const minBtn = document.createElement("button");
    minBtn.type = "button";
    minBtn.tabIndex = -1;
    minBtn.className = "cognify-vk-header-btn";
    minBtn.textContent = vkMinimized ? "Abrir" : "Minimizar";
    minBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      vkMinimized = !vkMinimized;
      vkEl.classList.toggle("is-minimized", vkMinimized);
      minBtn.textContent = vkMinimized ? "Abrir" : "Minimizar";
    });

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.tabIndex = -1;
    closeBtn.className = "cognify-vk-header-btn";
    closeBtn.textContent = "Fechar";
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      chrome.storage.local.set({ virtualKeyboard: false });
    });

    actions.appendChild(minBtn);
    actions.appendChild(closeBtn);
    header.appendChild(title);
    header.appendChild(actions);

    const body = document.createElement("div");
    body.className = "cognify-vk-body";

    vkEl.appendChild(header);
    vkEl.appendChild(body);
    document.documentElement.appendChild(vkEl);

    if (vkMinimized) {
      vkEl.classList.add("is-minimized");
    }

    // Permitir arrastar o teclado pela barra superior
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;

    header.addEventListener("mousedown", (e) => {
      if (e.target.tagName === "BUTTON") return;
      dragging = true;
      const rect = vkEl.getBoundingClientRect();
      vkEl.style.left = `${rect.left}px`;
      vkEl.style.top = `${rect.top}px`;
      vkEl.style.bottom = "auto";
      vkEl.style.right = "auto";
      vkEl.style.transform = "none";
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
    });

    window.addEventListener("mousemove", (e) => {
      if (!dragging || !vkEl) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const maxLeft = Math.max(0, window.innerWidth - vkEl.offsetWidth);
      const maxTop = Math.max(0, window.innerHeight - vkEl.offsetHeight);
      vkEl.style.left = `${Math.max(0, Math.min(maxLeft, origLeft + dx))}px`;
      vkEl.style.top = `${Math.max(0, Math.min(maxTop, origTop + dy))}px`;
    });

    window.addEventListener("mouseup", () => {
      dragging = false;
    });

    renderVirtualKeyboardKeys();
  }

  function disableVirtualKeyboard() {
    if (!vkEl) return;
    vkEl.remove();
    vkEl = null;
    vkPendingAccent = "";
  }

  /* 4. Navegação Contida */
  function stripMetaRefresh() {
    if (!settings.blockAutoRefresh) return;
    document.querySelectorAll('meta[http-equiv="refresh" i]').forEach((el) => el.remove());
  }

  function setupMetaRefreshGuard() {
    stripMetaRefresh();
    if (settings.blockAutoRefresh && !metaObserver) {
      metaObserver = new MutationObserver(stripMetaRefresh);
      metaObserver.observe(document.documentElement, { childList: true, subtree: true });
    } else if (!settings.blockAutoRefresh && metaObserver) {
      metaObserver.disconnect();
      metaObserver = null;
    }
  }

  document.addEventListener(
    "click",
    (e) => {
      if (e.isTrusted) {
        lastUserNavIntent = Date.now();
      }

      const anchor = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!anchor) return;

      if (settings.blockPopupWindows && !e.isTrusted && anchor.target === "_blank") {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }

      if (settings.confirmExternalLinks && e.isTrusted) {
        const rawHref = anchor.getAttribute("href");
        if (
          !rawHref ||
          rawHref.startsWith("#") ||
          rawHref.startsWith("javascript:") ||
          rawHref.startsWith("mailto:") ||
          rawHref.startsWith("tel:")
        ) {
          return;
        }
        try {
          const targetUrl = new URL(anchor.href, window.location.href);
          if (
            (targetUrl.protocol === "http:" || targetUrl.protocol === "https:") &&
            targetUrl.hostname !== window.location.hostname
          ) {
            const ok = window.confirm(
              `Você vai sair de ${window.location.hostname} e abrir:\n${targetUrl.href}\n\nQuer continuar?`
            );
            if (!ok) {
              e.preventDefault();
              e.stopImmediatePropagation();
            }
          }
        } catch (_) {}
      }
    },
    true
  );

  document.addEventListener(
    "submit",
    (e) => {
      if (e.isTrusted) lastUserNavIntent = Date.now();
    },
    true
  );

  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r")) {
        lastUserNavIntent = Date.now();
      }
    },
    true
  );

  window.addEventListener("beforeunload", (e) => {
    stopRulerSpeech();
    if (!settings.blockAutoRefresh) return;
    const isUserInitiated = Date.now() - lastUserNavIntent < 1500;
    if (!isUserInitiated) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  /* 5. Widget Flutuante "Onde Parei?" */
  function renderWidget(lastStep) {
    if (!IS_TOP_FRAME) return;
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", () => renderWidget(lastStep), { once: true });
      return;
    }

    if (!lastStep || widgetDismissedSession) {
      removeWidget();
      return;
    }

    if (!widgetEl) {
      widgetEl = document.createElement("div");
      widgetEl.id = "betahub-widget";
      document.body.appendChild(widgetEl);
    }

    widgetEl.innerHTML = "";
    const header = document.createElement("div");
    header.className = "betahub-widget-header";

    const title = document.createElement("span");
    title.textContent = "Onde parei?";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.title = "Esconder nesta aba";
    closeBtn.textContent = "Fechar";
    closeBtn.addEventListener("click", () => {
      widgetDismissedSession = true;
      removeWidget();
    });

    header.appendChild(title);
    header.appendChild(closeBtn);

    const body = document.createElement("div");
    body.className = "betahub-widget-body";
    body.textContent = lastStep;

    widgetEl.appendChild(header);
    widgetEl.appendChild(body);
  }

  function removeWidget() {
    if (widgetEl) {
      widgetEl.remove();
      widgetEl = null;
    }
  }

  function applyWidget() {
    if (settings.showWidget && settings.lastStep) {
      renderWidget(settings.lastStep);
    } else {
      removeWidget();
    }
  }

  /* 6. Ferramentas de Eficiência */
  function applyAutoScroll() {
    if (scrollInterval) {
      clearInterval(scrollInterval);
      scrollInterval = null;
    }
    if (settings.autoScroll) {
      scrollInterval = setInterval(() => {
        window.scrollBy({ top: 1, behavior: "smooth" });
      }, 50);
    }
  }

  function applyHighlightForms() {
    document.documentElement.classList.toggle("gamma-highlight-forms", !!settings.highlightForms);
  }

  function applyAll() {
    applyRemoveColor();
    applyReadingStyles();
    applyReduceEmphasis();
    applyReduceMotion();
    applyCalmMode();
    if (settings.flFocus) enableFocusMode();
    else disableFocusMode();
    if (settings.virtualKeyboard) enableVirtualKeyboard();
    else disableVirtualKeyboard();
    setupMetaRefreshGuard();
    applyWidget();
    applyAutoScroll();
    applyHighlightForms();
  }

  chrome.storage.local.get(DEFAULTS, (data) => {
    settings = { ...DEFAULTS, ...data };
    applyAll();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.showWidget && changes.showWidget.newValue === true) {
      widgetDismissedSession = false;
    }
    if (changes.lastStep) {
      widgetDismissedSession = false;
    }
    let changedSetting = false;
    for (const key in changes) {
      if (key in DEFAULTS) {
        settings[key] =
          changes[key].newValue === undefined ? DEFAULTS[key] : changes[key].newValue;
        changedSetting = true;
      }
    }
    if (changedSetting) applyAll();
  });

  /* 7. Overlay Flutuante de Resposta da IA (Menu de Contexto) */
  let aiOverlayEl = null;

  function showAiOverlay(titleText, bodyText, showCopy = true) {
    if (!IS_TOP_FRAME) return;
    const mount = () => {
      if (!aiOverlayEl) {
        aiOverlayEl = document.createElement("div");
        aiOverlayEl.id = "Cognify-ai-overlay";
        document.body.appendChild(aiOverlayEl);
      }

      aiOverlayEl.innerHTML = "";

      const header = document.createElement("div");
      header.className = "Cognify-ai-overlay-header";

      const titleSpan = document.createElement("span");
      titleSpan.textContent = titleText;

      const actions = document.createElement("div");
      actions.className = "Cognify-ai-overlay-actions";

      if (showCopy) {
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "Cognify-ai-overlay-btn";
        copyBtn.textContent = "Copiar";
        copyBtn.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(bodyText);
            copyBtn.textContent = "Copiado";
            setTimeout(() => {
              copyBtn.textContent = "Copiar";
            }, 1500);
          } catch (_) {}
        });
        actions.appendChild(copyBtn);
      }

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "Cognify-ai-overlay-close";
      closeBtn.title = "Fechar";
      closeBtn.textContent = "Fechar";
      closeBtn.addEventListener("click", () => {
        if (aiOverlayEl) {
          aiOverlayEl.remove();
          aiOverlayEl = null;
        }
      });
      actions.appendChild(closeBtn);

      header.appendChild(titleSpan);
      header.appendChild(actions);

      const body = document.createElement("div");
      body.className = "Cognify-ai-overlay-body";
      body.textContent = bodyText;

      aiOverlayEl.appendChild(header);
      aiOverlayEl.appendChild(body);
    };

    if (!document.body) {
      document.addEventListener("DOMContentLoaded", mount, { once: true });
    } else {
      mount();
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "Cognify_AI_OVERLAY_LOADING") {
      showAiOverlay(msg.title || "Cognify IA", "Pensando...", false);
    } else if (msg.type === "Cognify_AI_OVERLAY_RESULT") {
      showAiOverlay(msg.title || "Cognify IA", msg.content || "", true);
    }
  });
})();
