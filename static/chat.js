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

function showStatus(message) {
  chatStatus.textContent = message;
}

function setBusy(busy) {
  isBusy = busy;
  const disabled = busy || !session;
  newChatButton.disabled = disabled;
  questionInput.disabled = disabled;
  sendButton.disabled = disabled;
  chatListElement.querySelectorAll("button").forEach((button) => {
    button.disabled = disabled;
  });
}

function renderChatList() {
  chatListElement.replaceChildren();
  for (const chat of chats) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chat-list-item";
    button.textContent = chat.chat_name || "Neuer Chat";
    button.setAttribute(
      "aria-current",
      chat.chat_id === activeChatId ? "true" : "false",
    );
    button.disabled = isBusy || !session;
    button.addEventListener("click", () => openChat(chat.chat_id));
    chatListElement.append(button);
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
    const name =
      source && typeof source.source === "string" ? source.source : "Quelle";
    const lastViewed =
      source && typeof source.last_viewed === "string" ? source.last_viewed : "";
    item.textContent = lastViewed ? `${name} · ${lastViewed}` : name;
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

    const content = document.createElement("p");
    content.className = "message-content";
    content.textContent = message.content;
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
    const data = await sessionApi.apiRequest("/v2/chats?limit=100");
    if (!Array.isArray(data.chats)) {
      throw new Error("Die Chatliste hat ein ungültiges Format.");
    }

    chats = data.chats
      .map((chat) => ({
        chat_id: String(chat.chat_id),
        chat_name: typeof chat.chat_name === "string" ? chat.chat_name : "",
      }))
      .reverse();
    renderChatList();

    if (data.pagination && data.pagination.total > chats.length) {
      chatListStatus.textContent = "Es werden höchstens 100 Chats angezeigt.";
    }
  } finally {
    setBusy(false);
  }

  if (chats.length > 0) {
    await openChat(chats[0].chat_id);
  } else {
    renderMessages();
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
  chats.unshift({ chat_id: activeChatId, chat_name: "" });
  renderChatList();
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
logoutButton.addEventListener("click", sessionApi.clearSession);

async function initializeChat() {
  try {
    session = sessionApi.readSession();
    if (!session) {
      window.location.replace("/login");
      return;
    }
    settingsLink.hidden = sessionApi.isAnonymous();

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
