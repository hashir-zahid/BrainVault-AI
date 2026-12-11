# BrainVault AI

> BrainVault AI turns your PDFs, notes, images, web pages and Google Drive files into a searchable knowledge graph using an LLM and MongoDB, then answers your questions with sources across everything you've saved.

BrainVault AI is a personal knowledge and memory system. Upload material once, ask questions across it later, and get answers grounded in your own documents instead of invented facts. Conversations persist as GPT-style chats, and each answer includes the documents it came from.

## Features

- **Multi-format ingestion** — PDF, DOCX, TXT, Markdown and images (JPG, PNG, WebP, GIF, up to 20 MB).
- **Automatic knowledge extraction** — text is split into ~1,800-character chunks and an LLM extracts entities, facts and relationships.
- **Shared knowledge graph** — entities and relationships are stored centrally, letting facts in one document connect to another.
- **Grounded question answering** — chunk, entity and relationship search builds the prompt; the model is instructed to say when the documents do not contain enough information.
- **Persistent chat sessions** — multiple turns per chat, titled by the first question and restorable from the sidebar.
- **Flexible import** — paste a public article or PDF URL via Google Research, or connect Google Drive for read-only import (including Docs, Sheets and Slides exports).
- **Graceful degradation** — if AI extraction times out, the document text and chunks are still saved.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 App Router, React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS 4 |
| Database | MongoDB / MongoDB Atlas |
| AI | OpenRouter Chat Completions API |
| Parsing | `pdf-parse` (PDF), `mammoth` (DOCX), `cheerio` (web pages) |
| Tooling | ESLint 9 |

## Getting Started

### Prerequisites

- Node.js 20 or newer
- A reachable MongoDB server or Atlas cluster
- An OpenRouter API key
- Network access to MongoDB and `openrouter.ai`

### Installation

```bash
npm install
```

On Windows, use `npm.cmd` if PowerShell cannot resolve `npm`:

```powershell
npm.cmd install
npm.cmd run dev
```

### Configuration

Copy the example environment file and fill in your values:

```bash
cp .env.example .env    # Windows: copy .env.example .env
```

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `MONGODB_DB` | Yes | Database name (default: `brainvault`) |
| `OPENROUTER_API_KEY` | Yes | Key for the OpenRouter API |
| `OPENROUTER_MODEL` | No | Model ID; defaults to `nvidia/nemotron-3-ultra-550b-a55b:free` |
| `GEMINI_API_KEY` | No | Legacy fallback for `OPENROUTER_API_KEY` |
| `GOOGLE_DRIVE_CLIENT_ID` / `GOOGLE_DRIVE_CLIENT_SECRET` | No | Google OAuth client credentials for Drive import |
| `GOOGLE_DRIVE_TOKEN_SECRET` | No | Random secret of at least 32 characters used to encrypt Drive tokens |
| `GOOGLE_DRIVE_REDIRECT_URI` | No | Public OAuth callback URL; defaults to `http://localhost:3000/api/drive/callback` |

Never commit `.env` or expose API keys. It is ignored by Git; rotate a key immediately if it is ever exposed.

For Drive import, enable the Google Drive API in Google Cloud Console, configure the OAuth consent screen for External/Testing, add your account as a test user, and create a Web application OAuth client with the callback URL above as an authorized redirect URI. Users connect their own Google account from the app; access and refresh tokens are encrypted in an HTTP-only cookie and are not stored in MongoDB. No billing account or Google Search API key is required.

### Run

```bash
npm run dev      # http://localhost:3000
```

Development uses Webpack (`next dev --webpack`) because the PDF parser worker is unreliable with Turbopack. If Next.js has stale generated files after a dependency change, stop the server and delete `.next` before restarting.

## How It Works

1. A document, image, web page or Drive file is uploaded through `POST /api/documents`.
2. The server extracts text, creates searchable chunks and asks the configured model for JSON containing entities, facts and relationships.
3. Documents, chunks, entities, facts and relationships are written to MongoDB, with relationships and facts copied into central collections.
4. On a question, the server checks chat memory, searches chunks and entities, finds related relationships, builds context and calls OpenRouter.
5. The answer, source documents and relationship count are returned and saved in memory under the chat's `chatId`.

## API Reference

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/documents` | POST | Upload and process one file (`file` field, multipart form data) |
| `/api/documents?id=...` | DELETE | Delete a document and its associated facts and relationships |
| `/api/documents/list` | GET | List uploaded documents without the large text and chunks fields |
| `/api/ask` | POST | Answer a question: `{ "prompt": "...", "chatId": "..." }` |
| `/api/memory` | GET | List saved chats grouped by `chatId` |
| `/api/memory?chatId=...` | DELETE | Delete every saved turn in a chat |
| `/api/research` | POST | Extract readable text from `{ "url": "https://..." }` for import |
| `/api/drive/connect` | GET | Start the read-only Google Drive OAuth flow |
| `/api/drive/callback` | GET | Complete OAuth and set the encrypted token cookie |
| `/api/drive/files` | GET | List the connected user's Drive files |
| `/api/drive/download?id=...` | GET | Download or export a supported Drive file into the upload pipeline |
| `/api/drive/disconnect` | DELETE | Clear the local Drive connection cookie |

## Project Structure

```text
app/
  page.tsx                  Main chat UI and client state
  layout.tsx                Root layout
  globals.css               Global styles
  library/page.tsx          Document library
  components/               Chat history, dialogs and document panel
  api/                      Ask, documents, memory, research and Drive routes
  lib/
    gemini.ts               OpenRouter client with retries and fallback model
    mongodb.ts              MongoDB connection handling
    google-drive.ts         Drive OAuth helpers
  styles/, types/           Theme tokens and shared types
public/                     Static assets
test-docs/                  Sample PDFs for manual testing
questions.txt               Manual test questions and expected answers
```

## Data Model

| Collection | Purpose |
| --- | --- |
| `documents` | Uploaded files, extracted text, chunks and document-level knowledge |
| `entities` | Shared entities with the documents that mention them |
| `relationships` | Central graph edges (`source`, `relation`, `target`, `evidence`) used during answering |
| `facts` | Normalized subject–predicate–object records |
| `memory` | Answered questions and chat turns grouped by `chatId` |

## Validation

```bash
npm run lint
npm run build
```

Use `questions.txt` and the sample PDFs in `test-docs/` to verify cross-document answers, multi-hop relationships, handling of unsupported questions, and chat behaviour.

## Security and Limitations

- Secrets stay server-side in environment variables and are never included in client code.
- There is no authentication or per-user data isolation — treat the app as a private prototype until these are added.
- Free OpenRouter models may be rate-limited or slow; temporary errors are retried and a fallback model is attempted.
- `pdf-parse` 1.1.1 is used because its CommonJS parser works with the current bundle. PDFs with malformed cross-reference tables may need to be re-saved before upload.
