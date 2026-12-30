# gluck-bot-web-client
The webclient for the gluck bot

The server serves `templates/index.html` as its landing page and exposes files from `static/` at `/static/`. The landing page routes visitors with a saved session to `/chat` and other visitors to `/login`.

> Note: This repo is not really interesting. It is only a client, that serves as a functional frontend.
> The much more interesting parts of this project can be found [in the main](https://github.com/Willibald-Gluck-Gymnasium/gluck-bot) and [backend repo](https://github.com/Willibald-Gluck-Gymnasium/gluck-bot-backend).

- [gluck-bot-web-client](#gluck-bot-web-client)
  - [Login/Register](#loginregister)
  - [Chat](#chat)
  - [Document uploads](#document-uploads)
  - [Settings](#settings)
  - [Legal](#legal)

## Login/Register
The login and registration pages are served at `/login` and `/register`. The webclient keeps only non-sensitive session metadata in browser storage. Access and refresh tokens are held in `HttpOnly` cookies and rotated through the V2 refresh endpoint. Logging out clears the server-side cookies.


## Chat
The chat page is served at `/chat`. It uses the V2 chat API for history and questions, refreshes access tokens shortly before expiry, and retries once after an unexpected 401 response.

Visitors without a usable session are redirected to `/login`.

The chat history supports pagination, renaming, and deleting chats.     
Chat messages render common Markdown formatting without interpreting raw HTML.
Links to internal document paths and source entries use the authenticated V2 document endpoint and download the file.


## Document uploads
Teachers can upload supported documents from the separate `/documents` page.
The upload form shows the selected file name and size and organizes files by grade and subject. New uploads are restricted to teachers by default.
Supported types are HTML, TXT, Markdown, CSV, JSON, PDF, and DOCX files up to 50 MB (defined in backend)


## Settings

The authenticated settings page is served at `/settings`. It supports changing the username or password and deleting the account


## Legal

The public legal pages are available at `/nutzungshinweise`, and `/datenschutzerklaerung`.
Links are shown on each webclient page.
