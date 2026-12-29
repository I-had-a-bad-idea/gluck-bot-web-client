"use strict";

const sessionApi = window.GluckSession;
const uploadForm = document.querySelector("#document-upload-form");
const uploadFileInput = document.querySelector("#upload-file");
const uploadFileStatus = document.querySelector("#upload-file-status");
const uploadNameInput = document.querySelector("#upload-name");
const uploadTeacherOnlyInput = document.querySelector("#upload-teacher-only");
const uploadStatus = document.querySelector("#upload-status");
const uploadSubmitButton = document.querySelector("#upload-submit");
const logoutButton = document.querySelector("#logout-button");

if (
  !sessionApi ||
  !(uploadForm instanceof HTMLFormElement) ||
  !(uploadFileInput instanceof HTMLInputElement) ||
  !(uploadFileStatus instanceof HTMLElement) ||
  !(uploadNameInput instanceof HTMLInputElement) ||
  !(uploadTeacherOnlyInput instanceof HTMLInputElement) ||
  !(uploadStatus instanceof HTMLElement) ||
  !(uploadSubmitButton instanceof HTMLButtonElement) ||
  !(logoutButton instanceof HTMLButtonElement)
) {
  throw new Error("Die Dokumentenseite ist unvollständig.");
}

let suggestedName = "";

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} Byte`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function updateSelectedFile() {
  const file = uploadFileInput.files && uploadFileInput.files[0];
  if (!file) {
    suggestedName = "";
    uploadFileStatus.textContent = "Noch keine Datei ausgewählt.";
    return;
  }

  uploadFileStatus.textContent = `Ausgewählt: ${file.name} (${formatFileSize(file.size)})`;
  const fileName = file.name.replace(/\.[^.]+$/, "");
  if (!uploadNameInput.value || uploadNameInput.value === suggestedName) {
    uploadNameInput.value = fileName;
  }
  suggestedName = fileName;
}

function setBusy(busy) {
  uploadForm.querySelectorAll("input, select, button").forEach((element) => {
    element.disabled = busy;
  });
}

async function uploadDocument(event) {
  event.preventDefault();
  const file = uploadFileInput.files && uploadFileInput.files[0];
  const documentName = uploadNameInput.value.trim();

  if (!file) {
    uploadStatus.textContent = "Bitte wähle zuerst eine Datei aus.";
    uploadStatus.dataset.state = "error";
    return;
  }
  if (!documentName || /[\\/\u0000-\u001f]/.test(documentName)) {
    uploadStatus.textContent = "Bitte gib einen gültigen Dateinamen ohne Pfadtrenner ein.";
    uploadStatus.dataset.state = "error";
    return;
  }

  const extensionMatch = file.name.match(/(\.[^.]+)$/);
  if (!extensionMatch) {
    uploadStatus.textContent = "Die ausgewählte Datei hat keine Dateiendung.";
    uploadStatus.dataset.state = "error";
    return;
  }
  const extension = extensionMatch[1].toLowerCase();
  if (![".html", ".txt", ".md", ".csv", ".json", ".pdf", ".docx"].includes(extension)) {
    uploadStatus.textContent = "Dieser Dateityp wird nicht unterstützt.";
    uploadStatus.dataset.state = "error";
    return;
  }
  if (file.size === 0 || file.size > 50_000_000) {
    uploadStatus.textContent =
      file.size === 0
        ? "Die ausgewählte Datei ist leer."
        : "Die Datei darf höchstens 50 MB groß sein.";
    uploadStatus.dataset.state = "error";
    return;
  }

  const normalizedName = documentName.toLowerCase().endsWith(extension)
    ? documentName.slice(0, -extension.length).trim()
    : documentName;
  if (!normalizedName) {
    uploadStatus.textContent = "Bitte gib einen gültigen Dateinamen ein.";
    uploadStatus.dataset.state = "error";
    return;
  }

  const path = [
    uploadForm.elements.namedItem("grade").value,
    uploadForm.elements.namedItem("subject").value,
    `${normalizedName}${extension}`,
  ].join("/");
  const formData = new FormData();
  formData.set("file", file, file.name);
  formData.set("path", path);
  formData.set("is_teacher_document", String(uploadTeacherOnlyInput.checked));

  setBusy(true);
  uploadStatus.textContent = "";
  delete uploadStatus.dataset.state;
  try {
    const data = await sessionApi.apiRequest("/v2/document/add", {
      method: "PUT",
      body: formData,
    });
    uploadStatus.textContent =
      typeof data.message === "string" && data.message
        ? data.message
        : "Das Dokument wurde hochgeladen.";
    uploadStatus.dataset.state = "success";
    uploadForm.reset();
    updateSelectedFile();
  } catch (error) {
    uploadStatus.textContent =
      error instanceof Error ? error.message : "Das Dokument konnte nicht hochgeladen werden.";
    uploadStatus.dataset.state = "error";
  } finally {
    setBusy(false);
  }
}

async function initializeDocumentsPage() {
  try {
    const session = sessionApi.readSession();
    if (!session) {
      window.location.replace("/login");
      return;
    }
    if (session.is_teacher !== true) {
      window.location.replace("/chat");
      return;
    }
    uploadFileInput.addEventListener("change", updateSelectedFile);
    uploadForm.addEventListener("submit", (event) => {
      void uploadDocument(event);
    });
  } catch (error) {
    uploadStatus.textContent =
      error instanceof Error ? error.message : "Die Sitzung konnte nicht geladen werden.";
    uploadStatus.dataset.state = "error";
  }
}

logoutButton.addEventListener("click", sessionApi.clearSession);
initializeDocumentsPage();
