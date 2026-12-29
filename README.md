# gluck-bot-web-client
The webclient for the gluck bot

The server serves `templates/index.html` as its landing page and exposes files
from `static/` at `/static/`. The landing page routes visitors with a saved
session to `/chat` and other visitors to `/login`.

The login and registration pages are served at `/login` and `/register`. Their
form handler posts to the V2 account API and keeps the returned session tokens
in `localStorage` across browser visits. The chat refreshes short-lived access
tokens automatically and persists the rotated tokens; logging out removes the
stored session. The login page also supports starting an anonymous session.

The chat page is served at `/chat`. It uses the V2 chat API for history and
questions, refreshes access tokens shortly before expiry, and retries once
after an unexpected 401 response. Visitors without a usable session are
redirected to `/login`. The chat history supports pagination, renaming, and
deleting chats. Chat messages render common Markdown formatting without
interpreting raw HTML. Links to internal document paths and source entries use
the authenticated V2 document endpoint and download the file.
Teachers can upload supported documents from the separate `/documents` page.
The upload form shows the selected file name and size and organizes files by
grade and subject. New uploads are restricted to teachers by default.
Supported types are HTML, TXT, Markdown, CSV, JSON, PDF, and DOCX files up to
50 MB.

The authenticated settings page is served at `/settings`. It supports changing
the username or password and deleting the account

The public legal pages are available at `/nutzungshinweise`, and `/datenschutzerklaerung`.
Links are shown on each webclient page.
