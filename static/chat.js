"use strict";

const chatListElement = document.querySelector("#chat-list");
const chatListStatus = document.querySelector("#chat-list-status");
const chatStatus = document.querySelector("#chat-status");
const messagesElement = document.querySelector("#messages");
const activeChatTitle = document.querySelector("#active-chat-title");
const newChatButton = document.querySelector("#new-chat-button");
const settingsLink = document.querySelector("#settings-link");
const logoutButton = document.querySelector("#logout-button");
const chatForm = document.querySelector("#chat-form");
const questionInput = document.querySelector("#question");
const sendButton = document.querySelector("#send-button");
const useDocumentsInput = document.querySelector("#use-documents");
const documentsLink = document.querySelector("#documents-link");
const chatPaginationElement = document.querySelector("#chat-pagination");
const olderChatsButton = document.querySelector("#older-chats-button");
const newerChatsButton = document.querySelector("#newer-chats-button");
const chatPageIndicator = document.querySelector("#chat-page-indicator");

const requiredElements = [
  chatListElement,
  chatListStatus,
  chatStatus,
  messagesElement,
  activeChatTitle,
  newChatButton,
  settingsLink,
  logoutButton,
  chatForm,
  questionInput,
  sendButton,
  useDocumentsInput,
  documentsLink,
  chatPaginationElement,
  olderChatsButton,
  newerChatsButton,
  chatPageIndicator,
];

if (requiredElements.some((element) => !(element instanceof HTMLElement))) {
  throw new Error("Die Chat-Seite ist unvollständig.");
}
if (!window.GluckSession) {
  throw new Error("Die Sitzungsfunktionen konnten nicht geladen werden.");
}

let session = null;
const sessionApi = window.GluckSession;
let chats = [];
let activeChatId = null;
let activeChatName = "";
let messages = [];
let isBusy = false;
const CHAT_PAGE_SIZE = 100;
let chatOffset = 0;
let chatTotal = 0;

function showStatus(message) {
  chatStatus.textContent = message;
}

function setBusy(busy) {
  isBusy = busy;
  const disabled = busy || !session;
  newChatButton.disabled = disabled;
  questionInput.disabled = disabled;
  sendButton.disabled = disabled;
  olderChatsButton.disabled = disabled || chatOffset <= 0;
  newerChatsButton.disabled = disabled || chatOffset + CHAT_PAGE_SIZE >= chatTotal;
  chatListElement.querySelectorAll("button").forEach((button) => {
    button.disabled = disabled;
  });
}

function renderChatList() {
  chatListElement.replaceChildren();
  for (const chat of chats) {
    const row = document.createElement("div");
    row.className = "chat-list-row";

    const selectButton = document.createElement("button");
    selectButton.type = "button";
    selectButton.className = "chat-list-item";
    selectButton.textContent = chat.chat_name || "Neuer Chat";
    selectButton.setAttribute(
      "aria-current",
      chat.chat_id === activeChatId ? "true" : "false",
    );
    selectButton.disabled = isBusy || !session;
    selectButton.addEventListener("click", () => openChat(chat.chat_id));

    const menu = document.createElement("details");
    menu.className = "chat-list-menu";
    const menuToggle = document.createElement("summary");
    menuToggle.textContent = "⋮";
    menuToggle.setAttribute("aria-label", `Optionen für ${chat.chat_name || "Neuer Chat"}`);
    const menuActions = document.createElement("div");
    menuActions.className = "chat-list-menu-actions";

    const renameButton = document.createElement("button");
    renameButton.type = "button";
    renameButton.textContent = "Umbenennen";
    renameButton.disabled = isBusy || !session;
    renameButton.addEventListener("click", () => {
      menu.open = false;
      void renameChat(chat);
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "Löschen";
    deleteButton.disabled = isBusy || !session;
    deleteButton.addEventListener("click", () => {
      menu.open = false;
      void deleteChat(chat);
    });

    menuActions.append(renameButton, deleteButton);
    menu.append(menuToggle, menuActions);
    row.append(selectButton, menu);
    chatListElement.append(row);
  }
}

function renderChatPagination() {
  chatPaginationElement.hidden = chatTotal <= CHAT_PAGE_SIZE;
  chatPageIndicator.textContent =
    chatTotal === 0
      ? "0 Chats"
      : `${chatOffset + 1}–${Math.min(chatOffset + chats.length, chatTotal)} von ${chatTotal}`;
  olderChatsButton.disabled = isBusy || chatOffset <= 0;
  newerChatsButton.disabled = isBusy || chatOffset + CHAT_PAGE_SIZE >= chatTotal;
}

function lastChatPageOffset(total) {
  return total > 0 ? Math.floor((total - 1) / CHAT_PAGE_SIZE) * CHAT_PAGE_SIZE : 0;
}

async function requestChatPage(offset) {
  const data = await sessionApi.apiRequest(
    `/v2/chats?limit=${CHAT_PAGE_SIZE}&offset=${offset}`,
  );
  const pagination = data.pagination;
  if (
    !Array.isArray(data.chats) ||
    !pagination ||
    !Number.isInteger(pagination.total) ||
    pagination.total < 0 ||
    !Number.isInteger(pagination.offset) ||
    pagination.offset < 0
  ) {
    throw new Error("Die Chatliste hat ein ungültiges Format.");
  }

  return {
    chats: data.chats
      .map((chat) => ({
        chat_id: String(chat.chat_id),
        chat_name: typeof chat.chat_name === "string" ? chat.chat_name : "",
      }))
      .reverse(),
    total: pagination.total,
    offset: pagination.offset,
  };
}

function showChatPage(page) {
  chats = page.chats;
  chatTotal = page.total;
  chatOffset = page.offset;
  renderChatList();
  renderChatPagination();
}

function documentEndpoint(filePath) {
  let normalizedPath;
  try {
    normalizedPath = decodeURIComponent(filePath)
      .replace(/\\/g, "/")
      .replace(/^(?:\.\/)+/, "");
  } catch {
    return null;
  }

  if (
    !normalizedPath ||
    normalizedPath.startsWith("/") ||
    /^[a-zA-Z]:\//.test(normalizedPath) ||
    normalizedPath.includes("?") ||
    normalizedPath.includes("#")
  ) {
    return null;
  }

  const pathParts = normalizedPath.split("/");
  if (pathParts.some((part) => !part || part === "." || part === "..")) {
    return null;
  }

  try {
    return `/v2/document/${pathParts.map((part) => encodeURIComponent(part)).join("/")}`;
  } catch {
    return null;
  }
}

function createMarkdownLink(href, label) {
  const normalizedHref = href.trim();
  const lowerHref = normalizedHref.toLowerCase();
  if (
    lowerHref.startsWith("https://") ||
    lowerHref.startsWith("http://") ||
    lowerHref.startsWith("mailto:")
  ) {
    const anchor = document.createElement("a");
    anchor.href = normalizedHref;
    anchor.textContent = label;
    if (!lowerHref.startsWith("mailto:")) {
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
    }
    return anchor;
  }

  if (normalizedHref.startsWith("#")) {
    const anchor = document.createElement("a");
    anchor.href = normalizedHref;
    anchor.textContent = label;
    return anchor;
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(normalizedHref)) {
    return document.createTextNode(label);
  }

  const endpoint = documentEndpoint(normalizedHref);
  if (!endpoint) {
    return document.createTextNode(label);
  }

  const anchor = document.createElement("a");
  anchor.href = endpoint;
  anchor.textContent = label;
  anchor.dataset.documentPath = normalizedHref;
  anchor.addEventListener("click", (event) => {
    event.preventDefault();
    void downloadDocument(normalizedHref, anchor);
  });
  return anchor;
}

function renderInline(container, text) {
  const pattern =
    /`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|\*([^*\n]+)\*|_([^_\n]+)_|\[([^\]\n]+)\]\(([^)\n]+?)(?:\s+"([^"]*)")?\)/g;
  let cursor = 0;

  for (const match of text.matchAll(pattern)) {
    container.append(document.createTextNode(text.slice(cursor, match.index)));
    let node;
    if (match[1] !== undefined) {
      node = document.createElement("code");
      node.textContent = match[1];
    } else if (match[2] !== undefined || match[3] !== undefined) {
      node = document.createElement("strong");
      renderInline(node, match[2] || match[3]);
    } else if (match[4] !== undefined) {
      node = document.createElement("del");
      renderInline(node, match[4]);
    } else if (match[5] !== undefined || match[6] !== undefined) {
      node = document.createElement("em");
      renderInline(node, match[5] || match[6]);
    } else {
      node = createMarkdownLink(match[8], match[7]);
      if (node instanceof HTMLAnchorElement && match[9]) {
        node.title = match[9];
      }
    }
    container.append(node);
    cursor = match.index + match[0].length;
  }
  container.append(document.createTextNode(text.slice(cursor)));
}

function tableCells(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function renderMarkdownTable(container, headerLine, separatorLine, lines) {
  const headers = tableCells(headerLine);
  const alignments = tableCells(separatorLine).map((cell) => {
    if (cell.startsWith(":") && cell.endsWith(":")) return "center";
    if (cell.endsWith(":")) return "right";
    if (cell.startsWith(":")) return "left";
    return "";
  });
  const table = document.createElement("table");
  const head = document.createElement("thead");
  const headerRow = document.createElement("tr");
  headers.forEach((value, index) => {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.style.textAlign = alignments[index] || "";
    renderInline(cell, value);
    headerRow.append(cell);
  });
  head.append(headerRow);
  table.append(head);

  const body = document.createElement("tbody");
  for (const line of lines) {
    const values = tableCells(line);
    const row = document.createElement("tr");
    headers.forEach((_, index) => {
      const cell = document.createElement("td");
      cell.style.textAlign = alignments[index] || "";
      renderInline(cell, values[index] || "");
      row.append(cell);
    });
    body.append(row);
  }
  table.append(body);
  container.append(table);
}

function renderMarkdown(container, markdown) {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  let index = 0;
  let paragraphLines = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const paragraph = document.createElement("p");
    renderInline(paragraph, paragraphLines.join(" "));
    container.append(paragraph);
    paragraphLines = [];
  };

  while (index < lines.length) {
    const line = lines[index];
    const fence = line.match(/^ {0,3}(```+|~~~+)\s*([\w-]*)\s*$/);
    const heading = line.match(/^ {0,3}(#{1,6})(?:\s+|$)(.*?)\s*#*\s*$/);
    const unorderedItem = line.match(/^ {0,3}[-*+]\s+(.*)$/);
    const orderedItem = line.match(/^ {0,3}\d+\.\s+(.*)$/);

    if (line.trim() === "") {
      flushParagraph();
      index += 1;
      continue;
    }

    if (fence) {
      flushParagraph();
      const marker = fence[1][0];
      const markerLength = fence[1].length;
      const codeLines = [];
      index += 1;
      while (
        index < lines.length &&
        !new RegExp(`^ {0,3}${marker}{${markerLength},}\\s*$`).test(lines[index])
      ) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;

      const pre = document.createElement("pre");
      const code = document.createElement("code");
      if (/^[\w-]+$/.test(fence[2])) {
        code.className = `language-${fence[2]}`;
      }
      code.textContent = codeLines.join("\n");
      pre.append(code);
      container.append(pre);
      continue;
    }

    if (heading) {
      flushParagraph();
      const element = document.createElement(`h${heading[1].length}`);
      renderInline(element, heading[2]);
      container.append(element);
      index += 1;
      continue;
    }

    if (/^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(line)) {
      flushParagraph();
      container.append(document.createElement("hr"));
      index += 1;
      continue;
    }

    if (
      index + 1 < lines.length &&
      line.includes("|") &&
      /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[index + 1])
    ) {
      flushParagraph();
      const tableLines = [];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        tableLines.push(lines[index]);
        index += 1;
      }
      renderMarkdownTable(container, line, lines[index - tableLines.length - 1], tableLines);
      continue;
    }

    if (/^ {0,3}>/.test(line)) {
      flushParagraph();
      const quoteLines = [];
      while (index < lines.length && /^ {0,3}>/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^ {0,3}> ?/, ""));
        index += 1;
      }
      const quote = document.createElement("blockquote");
      renderMarkdown(quote, quoteLines.join("\n"));
      container.append(quote);
      continue;
    }

    if (unorderedItem || orderedItem) {
      flushParagraph();
      const isOrdered = orderedItem !== null;
      const list = document.createElement(isOrdered ? "ol" : "ul");
      while (index < lines.length) {
        const item = lines[index].match(
          isOrdered ? /^ {0,3}\d+\.\s+(.*)$/ : /^ {0,3}[-*+]\s+(.*)$/,
        );
        if (!item) break;
        const listItem = document.createElement("li");
        renderInline(listItem, item[1]);
        list.append(listItem);
        index += 1;
      }
      container.append(list);
      continue;
    }

    paragraphLines.push(line.trim());
    index += 1;
  }
  flushParagraph();
}

function getDownloadFilename(response, filePath) {
  const disposition = response.headers.get("Content-Disposition") || "";
  const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const plainName = disposition.match(/filename="([^"]+)"|filename=([^;]+)/i);
  let filename = filePath.split(/[\\/]/).pop() || "document";
  if (encodedName) {
    try {
      filename = decodeURIComponent(encodedName[1]);
    } catch {
      filename = filePath.split(/[\\/]/).pop() || "document";
    }
  } else if (plainName) {
    filename = (plainName[1] || plainName[2]).trim();
  }
  return filename.replace(/[\x00-\x1f<>:"/\\|?*]/g, "_") || "document";
}

async function downloadDocument(filePath, link) {
  if (link.getAttribute("aria-busy") === "true") return;
  const endpoint = documentEndpoint(filePath);
  if (!endpoint) {
    showStatus("Der Dokumentpfad ist ungültig.");
    return;
  }

  link.setAttribute("aria-busy", "true");
  try {
    const response = await sessionApi.authenticatedFetch(endpoint);
    if (!response.ok) {
      let data = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }
      const apiError = data.error && typeof data.error === "object" ? data.error : {};
      const parts = [apiError.message, apiError.details, apiError.suggestion, data.message];
      const message = parts.filter((part) => typeof part === "string" && part.length > 0).join(" ");
      throw new Error(message || `Der Download ist fehlgeschlagen (HTTP ${response.status}).`);
    }

    const objectUrl = URL.createObjectURL(await response.blob());
    const downloadLink = document.createElement("a");
    downloadLink.href = objectUrl;
    downloadLink.download = getDownloadFilename(response, filePath);
    document.body.append(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    showStatus("");
  } catch (error) {
    showStatus(
      error instanceof Error ? error.message : "Das Dokument konnte nicht heruntergeladen werden.",
    );
  } finally {
    link.removeAttribute("aria-busy");
  }
}

function renderSources(sources) {
  if (!Array.isArray(sources) || sources.length === 0) {
    return null;
  }

  const details = document.createElement("details");
  details.className = "message-sources";
  const summary = document.createElement("summary");
  summary.textContent = `Quellen (${sources.length})`;
  details.append(summary);

  const list = document.createElement("ul");
  for (const source of sources) {
    const item = document.createElement("li");
    const name = source && typeof source.source === "string" ? source.source : "";
    const lastViewed =
      source && typeof source.last_viewed === "string" ? source.last_viewed : "";
    if (name) {
      item.append(createMarkdownLink(name, name));
    } else {
      item.append(document.createTextNode("Quelle"));
    }
    if (lastViewed) {
      const viewed = document.createElement("span");
      viewed.textContent = ` · ${lastViewed}`;
      item.append(viewed);
    }
    list.append(item);
  }
  details.append(list);
  return details;
}

function renderMessages() {
  messagesElement.replaceChildren();
  const visibleMessages = messages.length
    ? messages
    : [{ role: "bot", content: "Hallo! Wie kann ich dir helfen?", sources: [] }];

  for (const message of visibleMessages) {
    if (message.role === "typing") {
      const typing = document.createElement("p");
      typing.className = "message message-typing";
      typing.setAttribute("role", "status");
      typing.textContent = "Gluck-Bot antwortet ...";
      messagesElement.append(typing);
      continue;
    }

    const article = document.createElement("article");
    article.className = "message";
    article.dataset.role = message.role;
    const speaker = document.createElement("span");
    speaker.className = "message-speaker";
    speaker.textContent = message.role === "user" ? "Du" : "Gluck-Bot";

    const content = document.createElement("div");
    content.className = "message-content";
    renderMarkdown(content, message.content);
    article.append(speaker, content);

    const sources = renderSources(message.sources);
    if (sources) {
      article.append(sources);
    }
    messagesElement.append(article);
  }

  messagesElement.scrollTop = messagesElement.scrollHeight;
}

function updateActiveChatTitle() {
  activeChatTitle.textContent = activeChatName || "Neuer Chat";
}

async function openChat(chatId) {
  if (isBusy || !session) {
    return;
  }

  activeChatId = String(chatId);
  const selectedChat = chats.find((chat) => chat.chat_id === activeChatId);
  activeChatName = selectedChat ? selectedChat.chat_name : "";
  messages = [];
  updateActiveChatTitle();
  renderChatList();
  renderMessages();
  showStatus("");
  setBusy(true);

  try {
    const data = await sessionApi.apiRequest(
      `/v2/chats/${encodeURIComponent(activeChatId)}/history`,
    );
    if (!Array.isArray(data.history)) {
      throw new Error("Der Chatverlauf hat ein ungültiges Format.");
    }
    messages = data.history.map((item) => ({
      role: item.role === "user" ? "user" : "bot",
      content: typeof item.content === "string" ? item.content : "",
      sources: Array.isArray(item.sources) ? item.sources : [],
    }));
    renderMessages();
  } catch (error) {
    showStatus(
      error instanceof Error ? error.message : "Der Chatverlauf konnte nicht geladen werden.",
    );
  } finally {
    setBusy(false);
  }
}

async function loadChats() {
  setBusy(true);
  try {
    let page = await requestChatPage(0);
    const newestOffset = lastChatPageOffset(page.total);
    if (newestOffset > 0) {
      page = await requestChatPage(newestOffset);
    }
    showChatPage(page);
  } finally {
    setBusy(false);
  }

  if (chats.length > 0) {
    await openChat(chats[0].chat_id);
  } else {
    renderMessages();
  }
}

async function changeChatPage(offset) {
  if (isBusy || offset < 0 || offset >= chatTotal) {
    return;
  }

  chatListStatus.textContent = "";
  setBusy(true);
  try {
    showChatPage(await requestChatPage(offset));
  } catch (error) {
    chatListStatus.textContent =
      error instanceof Error ? error.message : "Die Chatliste konnte nicht geladen werden.";
  } finally {
    setBusy(false);
    renderChatPagination();
  }
}

async function renameChat(chat) {
  if (isBusy || !session) {
    return;
  }

  const requestedName = window.prompt("Neuer Chatname (maximal 50 Zeichen):", chat.chat_name);
  if (requestedName === null) {
    return;
  }

  const newName = requestedName.trim();
  if (!newName || newName.length > 50) {
    showStatus("Der Chatname muss 1 bis 50 Zeichen lang sein.");
    return;
  }

  setBusy(true);
  showStatus("");
  try {
    await sessionApi.apiRequest(
      `/v2/chats/${encodeURIComponent(chat.chat_id)}/rename`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ new_name: newName }),
      },
    );
    chat.chat_name = newName;
    if (activeChatId === chat.chat_id) {
      activeChatName = newName;
      updateActiveChatTitle();
    }
    renderChatList();
  } catch (error) {
    showStatus(error instanceof Error ? error.message : "Der Chat konnte nicht umbenannt werden.");
  } finally {
    setBusy(false);
  }
}

async function deleteChat(chat) {
  if (isBusy || !session) {
    return;
  }
  if (!window.confirm(`Möchtest du den Chat "${chat.chat_name || "Neuer Chat"}" löschen?`)) {
    return;
  }

  setBusy(true);
  showStatus("");
  try {
    await sessionApi.apiRequest(
      `/v2/chats/${encodeURIComponent(chat.chat_id)}/delete`,
      { method: "DELETE" },
    );
    chatTotal = Math.max(0, chatTotal - 1);
    if (activeChatId === chat.chat_id) {
      activeChatId = null;
      activeChatName = "";
      messages = [];
      updateActiveChatTitle();
      renderMessages();
    }

    const pageOffset = Math.min(chatOffset, lastChatPageOffset(chatTotal));
    try {
      showChatPage(await requestChatPage(pageOffset));
    } catch (error) {
      chatListStatus.textContent =
        `Der Chat wurde gelöscht, aber die Liste konnte nicht aktualisiert werden: ${
          error instanceof Error ? error.message : "Unbekannter Fehler."
        }`;
    }
  } catch (error) {
    showStatus(error instanceof Error ? error.message : "Der Chat konnte nicht gelöscht werden.");
  } finally {
    setBusy(false);
    renderChatPagination();
  }
}

function startNewChat() {
  if (isBusy || !session) {
    return;
  }
  activeChatId = null;
  activeChatName = "";
  messages = [];
  showStatus("");
  updateActiveChatTitle();
  renderChatList();
  renderMessages();
}

async function createServerChat() {
  const data = await sessionApi.apiRequest("/v2/chats/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (typeof data.chat_id !== "string" && typeof data.chat_id !== "number") {
    throw new Error("Der Server hat keine gültige Chat-ID gesendet.");
  }

  activeChatId = String(data.chat_id);
  activeChatName = "";
  chatTotal += 1;
  const newestOffset = lastChatPageOffset(chatTotal);
  if (newestOffset === chatOffset) {
    chats.unshift({ chat_id: activeChatId, chat_name: "" });
    if (chats.length > CHAT_PAGE_SIZE) {
      chats.pop();
    }
    renderChatList();
    renderChatPagination();
  } else {
    showChatPage(await requestChatPage(newestOffset));
  }
  updateActiveChatTitle();
}

async function sendQuestion() {
  const question = questionInput.value.trim();
  if (!question || isBusy || !session) {
    return;
  }

  showStatus("");
  messages.push({ role: "user", content: question, sources: [] });
  messages.push({ role: "typing" });
  questionInput.value = "";
  renderMessages();
  setBusy(true);

  try {
    if (!activeChatId) {
      await createServerChat();
    }

    const data = await sessionApi.apiRequest(
      `/v2/chats/${encodeURIComponent(activeChatId)}/ask`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          use_documents: useDocumentsInput.checked,
          generate_chat_name: !activeChatName,
        }),
      },
    );
    if (typeof data.message !== "string") {
      throw new Error("Der Server hat keine gültige Antwort gesendet.");
    }

    messages.pop();
    messages.push({
      role: "bot",
      content: data.message,
      sources: Array.isArray(data.sources) ? data.sources : [],
    });
    if (typeof data.chat_name === "string" && data.chat_name) {
      activeChatName = data.chat_name;
      const selectedChat = chats.find((chat) => chat.chat_id === activeChatId);
      if (selectedChat) {
        selectedChat.chat_name = activeChatName;
      }
    }
    updateActiveChatTitle();
    renderChatList();
    renderMessages();
  } catch (error) {
    if (messages.length > 0 && messages[messages.length - 1].role === "typing") {
      messages.pop();
      renderMessages();
    }
    showStatus(
      error instanceof Error ? error.message : "Die Nachricht konnte nicht gesendet werden.",
    );
  } finally {
    setBusy(false);
  }
}

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  sendQuestion();
});

questionInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

questionInput.addEventListener("input", () => {
  questionInput.style.height = "auto";
  questionInput.style.height = `${Math.min(questionInput.scrollHeight, 192)}px`;
});

newChatButton.addEventListener("click", startNewChat);
olderChatsButton.addEventListener("click", () => {
  void changeChatPage(chatOffset - CHAT_PAGE_SIZE);
});
newerChatsButton.addEventListener("click", () => {
  void changeChatPage(chatOffset + CHAT_PAGE_SIZE);
});
logoutButton.addEventListener("click", sessionApi.clearSession);

async function initializeChat() {
  try {
    session = sessionApi.readSession();
    if (!session) {
      window.location.replace("/login");
      return;
    }
    settingsLink.hidden = sessionApi.isAnonymous();
    documentsLink.hidden = session.is_teacher !== true;

    await loadChats();
  } catch (error) {
    if (!session) {
      window.location.replace("/login");
      return;
    }
    showStatus(
      error instanceof Error ? error.message : "Der Chat konnte nicht geladen werden.",
    );
  } finally {
    setBusy(false);
  }
}

initializeChat();
