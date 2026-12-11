import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { load } from "cheerio";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_PAGE_CHARS = 60_000;
const MAX_REDIRECTS = 3;

export async function GET() {
  return NextResponse.json({ success: true });
}

function isPrivateAddress(address: string) {
  if (isIP(address) === 4) {
    const octets = address.split(".").map(Number);
    const [first, second] = octets;
    return (
      first === 0 ||
      first === 10 ||
      first === 127 ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168) ||
      first >= 224
    );
  }

  const normalized = address.toLowerCase();
  if (normalized.startsWith("::ffff:")) {
    const mappedIpv4 = normalized.slice("::ffff:".length);
    return isIP(mappedIpv4) === 4 && isPrivateAddress(mappedIpv4);
  }

  return (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    /^fe[89ab]/.test(normalized) ||
    normalized.startsWith("ff")
  );
}

async function validatePageUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Use a public HTTPS webpage URL.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local")
  ) {
    throw new Error("Local and private network addresses cannot be imported.");
  }

  const addresses = isIP(hostname)
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true, verbatim: true });
  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error("Local and private network addresses cannot be imported.");
  }

  return url;
}

async function readLimitedBody(response: Response, maxBytes: number) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("The webpage returned an empty response.");

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error(
          `The file is larger than the ${Math.floor(maxBytes / (1024 * 1024))} MB import limit.`
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}

async function fetchPublicPage(initialUrl: URL) {
  let currentUrl = initialUrl;

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    const response = await fetch(currentUrl, {
      headers: {
        Accept: "application/pdf,text/html,application/xhtml+xml,text/plain;q=0.9",
        "User-Agent": "BrainVaultDocumentImporter/1.0",
      },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || redirectCount === MAX_REDIRECTS) {
        throw new Error("The webpage redirected too many times.");
      }
      currentUrl = await validatePageUrl(new URL(location, currentUrl).toString());
      continue;
    }

    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`The webpage returned HTTP ${response.status}.`);
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() || "";
    const isPdf = contentType.includes("application/pdf");
    if (!isPdf && !contentType.includes("text/html") && !contentType.includes("text/plain")) {
      await response.body?.cancel();
      throw new Error("This URL does not point to an HTML, plain-text, or PDF research paper.");
    }

    const maxBytes = isPdf ? MAX_PDF_BYTES : MAX_PAGE_BYTES;
    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > maxBytes) {
      await response.body?.cancel();
      throw new Error(
        `The file is larger than the ${Math.floor(maxBytes / (1024 * 1024))} MB import limit.`
      );
    }

    return {
      url: currentUrl,
      contentType,
      body: await readLimitedBody(response, maxBytes),
    };
  }

  throw new Error("The webpage could not be opened.");
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const inputUrl = typeof body.url === "string" ? body.url.trim() : "";
    if (!inputUrl || inputUrl.length > 2048) {
      return NextResponse.json(
        { message: "Enter a valid webpage URL (up to 2,048 characters)." },
        { status: 400 }
      );
    }

    const validatedUrl = await validatePageUrl(inputUrl);
    const page = await fetchPublicPage(validatedUrl);

    if (page.contentType.includes("application/pdf")) {
      if (page.body.subarray(0, 5).toString("ascii") !== "%PDF-") {
        return NextResponse.json(
          { message: "The linked file is not a valid PDF." },
          { status: 422 }
        );
      }

      const pathName = decodeURIComponent(page.url.pathname.split("/").pop() || "");
      const fileName = (pathName.toLowerCase().endsWith(".pdf") ? pathName : "research-paper.pdf")
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .slice(0, 120);

      return new Response(page.body, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${fileName || "research-paper.pdf"}"`,
          "X-Source-URL": page.url.toString(),
          "Cache-Control": "no-store",
        },
      });
    }

    let title = page.url.hostname;
    let content: string;

    if (page.contentType.includes("text/plain")) {
      content = page.body.toString("utf8");
    } else {
      const $ = load(page.body.toString("utf8"));
      title =
        $("meta[property='og:title']").attr("content")?.trim() ||
        $("title").first().text().trim() ||
        title;
      $("script, style, noscript, svg, iframe, nav, header, footer, form, button").remove();
      const main = $("article").first().length
        ? $("article").first()
        : $("main").first().length
          ? $("main").first()
          : $("body");
      const paragraphs = main
        .find("h1, h2, h3, p, li, blockquote, pre")
        .map((_, element) => $(element).text().trim())
        .get()
        .filter((text) => text.length > 0);
      content = paragraphs.join("\n\n") || main.text().replace(/\s+/g, " ").trim();
    }

    content = content.trim().slice(0, MAX_PAGE_CHARS);
    if (content.length < 80) {
      return NextResponse.json(
        { message: "Could not extract enough readable text from this webpage." },
        { status: 422 }
      );
    }

    const markdown = `# ${title}\n\nSource: ${page.url.toString()}\n\n${content}`;
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 70);

    return NextResponse.json({
      success: true,
      markdown,
      fileName: `${slug || "webpage"}.md`,
      sourceUrl: page.url.toString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not import this webpage.";
    const status = /valid webpage URL|Use a public HTTPS|private network/i.test(message)
      ? 400
      : /(?:2|20) MB/.test(message)
        ? 413
        : /HTTP \d+/.test(message)
          ? 502
          : 502;
    return NextResponse.json({ message }, { status });
  }
}