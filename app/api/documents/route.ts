import { NextRequest, NextResponse } from "next/server";
import { ObjectId, type Document } from "mongodb";
import { getDatabase } from "../../lib/mongodb";
import { generateContentWithRetry } from "../../lib/gemini";

import mammoth from "mammoth";

export const runtime = "nodejs";
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const IMAGE_MIME_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id || !/^[a-f\d]{24}$/i.test(id)) {
    return NextResponse.json(
      { success: false, message: "A valid document ID is required." },
      { status: 400 }
    );
  }

  try {
    const db = await getDatabase();
    const documentId = new ObjectId(id);
    const document = await db.collection("documents").findOne(
      { _id: documentId },
      { projection: { name: 1 } }
    );

    if (!document) {
      return NextResponse.json(
        { success: false, message: "Document not found." },
        { status: 404 }
      );
    }

    const hasDuplicateName =
      (await db.collection("documents").countDocuments({
        name: document.name,
        _id: { $ne: documentId },
      })) > 0;
    const memoryFilter = {
      $or: [
        { sources: { $elemMatch: { documentId: id } } },
        ...(!hasDuplicateName
          ? [
              {
                sources: {
                  $elemMatch: {
                    documentName: document.name,
                    documentId: { $exists: false },
                  },
                },
              },
            ]
          : []),
      ],
    };
    const memoriesToDelete = await db
      .collection("memory")
      .find(memoryFilter, { projection: { _id: 1 } })
      .toArray();

    await Promise.all([
      db.collection("facts").deleteMany({ documentId }),
      db.collection<Document & { documentIds?: ObjectId[] }>("entities").updateMany(
        { documentIds: documentId },
        {
          $pull: { documentIds: documentId },
          $set: { updatedAt: new Date() },
        }
      ),
      db.collection("memory").deleteMany({
        _id: { $in: memoriesToDelete.map((memory) => memory._id) },
      }),
    ]);

    await db.collection("entities").deleteMany({ documentIds: { $size: 0 } });
    await db.collection("documents").deleteOne({ _id: documentId });

    return NextResponse.json({
      success: true,
      deletedMemoryIds: memoriesToDelete.map((memory) => memory._id.toString()),
    });
  } catch (error) {
    console.error("DOCUMENT DELETE ERROR:", error);
    return NextResponse.json(
      { success: false, message: "Could not delete this document." },
      { status: 500 }
    );
  }
}

type DocumentChunk = {
  type: "document_chunk";
  index: number;
  title: string;
  description: string;
  text: string;
};

function splitText(text: string, documentName: string, size = 1800, overlap = 250): DocumentChunk[] {
  const normalizedText = text.replace(/\r\n?/g, "\n").trim();
  const baseName = documentName.replace(/\.[^.]+$/, "").trim() || "Document";
  const chunks: DocumentChunk[] = [];
  let start = 0;

  while (start < normalizedText.length) {
    let end = Math.min(start + size, normalizedText.length);

    if (end < normalizedText.length) {
      const minimumBoundary = start + Math.floor(size * 0.6);
      const boundaries = [
        normalizedText.lastIndexOf("\n\n", end),
        normalizedText.lastIndexOf(". ", end),
        normalizedText.lastIndexOf("? ", end),
        normalizedText.lastIndexOf("! ", end),
        normalizedText.lastIndexOf(" ", end),
      ];
      const boundary = Math.max(...boundaries);
      if (boundary >= minimumBoundary) end = boundary + 1;
    }

    const chunkText = normalizedText.slice(start, end).trim();
    if (chunkText) {
      const firstSentence = chunkText.match(/^.{1,240}?(?:[.!?](?:\s|$)|$)/)?.[0];
      const description = (firstSentence || chunkText.slice(0, 240))
        .replace(/\s+/g, " ")
        .trim();

      chunks.push({
        type: "document_chunk",
        index: chunks.length,
        title: `${baseName} - Part ${chunks.length + 1}`,
        description,
        text: chunkText,
      });
    }

    if (end >= normalizedText.length) break;
    const nextStart = Math.max(start + 1, end - overlap);
    const nextBoundary = normalizedText.indexOf(" ", nextStart);
    start = nextBoundary >= 0 && nextBoundary < end ? nextBoundary + 1 : nextStart;
  }

  return chunks;
}

function getImageMimeType(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  return IMAGE_MIME_TYPES[extension];
}

function hasValidImageSignature(buffer: Buffer, mimeType: string) {
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimeType === "image/webp") {
    return buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  }
  if (mimeType === "image/gif") {
    const signature = buffer.toString("ascii", 0, 6);
    return signature === "GIF87a" || signature === "GIF89a";
  }
  return false;
}

async function describeImage(buffer: Buffer, mimeType: string) {
  const apiKey = process.env.OPENROUTER_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Image analysis requires an OpenRouter API key. Set OPENROUTER_API_KEY in .env."
    );
  }

  const messages = [
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `Analyze this image for a personal knowledge library. Describe only visible content, transcribe legible text, and do not infer identities or unsupported facts. Return ONLY valid JSON with this exact structure:
{
  "description": "A concise searchable description of the image, including visible text when relevant.",
  "entities": [{ "name": "Entity name", "type": "PERSON | ORGANIZATION | PROJECT | TECHNOLOGY | CONCEPT | PLACE | OTHER" }],
  "facts": [{ "subject": "subject", "predicate": "predicate", "object": "object" }]
}
Use empty arrays when the image does not support entities or facts. Do not guess names, dates, or unsupported claims.`,
        },
        {
          type: "image_url",
          image_url: {
            url: `data:${mimeType};base64,${buffer.toString("base64")}`,
          },
        },
      ],
    },
  ];
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": "http://localhost:3000",
    "X-Title": "BrainVault",
  };
  const models = [
    process.env.OPENROUTER_IMAGE_MODEL || "google/gemma-4-26b-a4b-it:free",
    "google/gemma-4-31b-it:free",
    "openrouter/free",
  ].filter((model, index, list) => list.indexOf(model) === index);
  let lastError: (Error & { status?: number }) | undefined;

  for (const model of models) {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages,
        temperature: 0,
        max_tokens: 2048,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(60_000),
    });

    const data = await response.json();
    if (!response.ok) {
      const error = new Error(
        data?.error?.message || `OpenRouter image request failed (${response.status}).`
      ) as Error & { status?: number };
      error.status = response.status;
      lastError = error;
      if (response.status === 429 || response.status >= 500) continue;
      throw error;
    }

    const content = data.choices?.[0]?.message?.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content
        .map((part: { text?: string }) => part.text || "")
        .join("");
    }
    return "";
  }

  throw lastError || new Error("All free OpenRouter image models are temporarily unavailable.");
}

async function extractText(file: File) {
  const buffer = Buffer.from(await file.arrayBuffer());

  const name = file.name.toLowerCase();

  // PDF
  if (name.endsWith(".pdf")) {
    const pdf = require("pdf-parse/lib/pdf-parse.js");
    const result = await pdf(buffer);
    return result.text;
  }

  // DOCX
  if (name.endsWith(".docx")) {
    const result = await mammoth.extractRawText({
      buffer,
    });

    return result.value;
  }

  // TXT / Markdown
  if (
    name.endsWith(".txt") ||
    name.endsWith(".md") ||
    name.endsWith(".markdown")
  ) {
    return buffer.toString("utf-8");
  }

  throw new Error(
    "Unsupported file type. Use PDF, DOCX, TXT or Markdown."
  );
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();

    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        {
          success: false,
          message: "No file uploaded",
        },
        { status: 400 }
      );
    }

    const sourceUrlValue = formData.get("sourceUrl");
    let sourceUrl: string | undefined;
    if (typeof sourceUrlValue === "string" && sourceUrlValue.trim()) {
      try {
        const parsedSourceUrl = new URL(sourceUrlValue.trim());
        if (parsedSourceUrl.protocol !== "https:" || parsedSourceUrl.username || parsedSourceUrl.password) {
          throw new Error("Invalid source URL");
        }
        sourceUrl = parsedSourceUrl.toString();
      } catch {
        return NextResponse.json(
          { success: false, message: "Source URL must be a valid HTTPS URL." },
          { status: 400 }
        );
      }
    }

    console.log("Processing file:", file.name);
    const imageMimeType = getImageMimeType(file);
    let imageBuffer: Buffer | null = null;
    let text = "";

    // --------------------------------------------------
    // 1. Extract text
    // --------------------------------------------------

    if (imageMimeType) {
      if (file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { success: false, message: "Images must be 20 MB or smaller." },
          { status: 413 }
        );
      }
      imageBuffer = Buffer.from(await file.arrayBuffer());
      if (!hasValidImageSignature(imageBuffer, imageMimeType)) {
        return NextResponse.json(
          { success: false, message: "The file does not match its image format." },
          { status: 415 }
        );
      }
    } else {
      text = await extractText(file);
      if (!text || !text.trim()) {
        return NextResponse.json(
          { success: false, message: "Could not extract text from this document." },
          { status: 400 }
        );
      }
      console.log("Text extracted successfully.");
    }

    // --------------------------------------------------
    // 2. Split document into chunks
    // --------------------------------------------------

    let chunks = text ? splitText(text, file.name) : [];

    if (imageMimeType) {
      console.log("Image received; generating searchable description.");
    } else {
      console.log("Chunks created:", chunks.length);
    }

    // --------------------------------------------------
    // 3. Ask Gemini to extract knowledge
    // --------------------------------------------------

    const extractionPrompt = `
You are the knowledge extraction engine of BrainVault.

Analyze the following document carefully.

Your job is to extract:

1. Entities
2. Important facts
3. Concepts

Return ONLY valid JSON using exactly this structure:

{
  "entities": [
    {
      "name": "Entity name",
      "type": "PERSON | ORGANIZATION | PROJECT | TECHNOLOGY | CONCEPT | PLACE | OTHER"
    }
  ],
  "facts": [
    {
      "subject": "subject",
      "predicate": "predicate",
      "object": "object"
    }
  ]
}

IMPORTANT RULES:

- Only extract information explicitly supported by the document.
- Do not invent information.
- Keep entity names consistent.
- Facts should contain meaningful information from the document.
- If the document contains no entities, return an empty entities array.
- If the document contains no facts, return an empty facts array.

DOCUMENT:

${text.substring(0, 30000)}
`;

    console.log("Sending document for knowledge extraction...");

    let responseText = "";
    let knowledgeExtractionSucceeded = false;

    try {
      const response = imageMimeType && imageBuffer
        ? { text: await describeImage(imageBuffer, imageMimeType) }
        : await generateContentWithRetry({
            model:
              process.env.OPENROUTER_MODEL ||
              "google/gemma-4-26b-a4b-it:free",
            contents: extractionPrompt,
            config: {
              temperature: 0,
              responseMimeType: "application/json",
            },
          });

      responseText = response.text || "";
      knowledgeExtractionSucceeded = responseText.trim().length > 0;
    } catch (error) {
      if (imageMimeType) {
        throw error;
      }
      console.error("KNOWLEDGE EXTRACTION ERROR:", error);
      console.log("Saving the document without AI-extracted knowledge.");
    }

    // --------------------------------------------------
    // 4. Parse model response
    // --------------------------------------------------

    let knowledge;

    try {
      const trimmedResponse = responseText
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
      const jsonStart = trimmedResponse.indexOf("{");
      const jsonEnd = trimmedResponse.lastIndexOf("}");
      const jsonText = jsonStart >= 0 && jsonEnd > jsonStart
        ? trimmedResponse.slice(jsonStart, jsonEnd + 1)
        : trimmedResponse;
      knowledge = JSON.parse(jsonText || "{}");
    } catch (error) {
      console.error("Knowledge JSON parsing error:", error);

      knowledge = {
        entities: [],
        facts: [],
      };
    }

    // Make sure arrays always exist
    knowledge.entities = Array.isArray(knowledge.entities)
      ? knowledge.entities
      : [];

    knowledge.facts = Array.isArray(knowledge.facts)
      ? knowledge.facts
      : [];

    if (imageMimeType) {
      text = typeof knowledge.description === "string"
        ? knowledge.description.trim()
        : "";
      if (!text) {
        return NextResponse.json(
          { success: false, message: "Gemini could not describe this image." },
          { status: 502 }
        );
      }
      chunks = splitText(text, file.name);
    }

    console.log("Entities:", knowledge.entities.length);
    console.log("Facts:", knowledge.facts.length);

    // --------------------------------------------------
    // 5. Connect to MongoDB
    // --------------------------------------------------

    const db = await getDatabase();

    // --------------------------------------------------
    // 6. Store complete document
    // --------------------------------------------------

    const document = {
      name: file.name,
      type: file.type || "unknown",
      size: file.size,
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(imageMimeType ? { description: text } : {}),

      text,
      chunks,

      entities: knowledge.entities,
      facts: knowledge.facts,

      createdAt: new Date(),
    };

    const result = await db
      .collection("documents")
      .insertOne(document);

    // --------------------------------------------------
    // 8. Store / update entities centrally
    // --------------------------------------------------

    if (knowledge.entities.length > 0) {
      for (const entity of knowledge.entities) {
        if (!entity.name) {
          continue;
        }

        await db.collection("entities").updateOne(
          {
            name: entity.name,
          },
          {
            $set: {
              name: entity.name,
              type: entity.type || "OTHER",
              updatedAt: new Date(),
            },

            $addToSet: {
              documentIds: result.insertedId,
            },
          },
          {
            upsert: true,
          }
        );
      }
    }

    // --------------------------------------------------
    // 9. Store facts centrally
    // --------------------------------------------------

    if (knowledge.facts.length > 0) {
      const factDocuments = knowledge.facts
        .filter(
          (fact: any) =>
            fact.subject &&
            fact.predicate &&
            fact.object
        )
        .map((fact: any) => ({
          subject: fact.subject,
          predicate: fact.predicate,
          object: fact.object,

          documentId: result.insertedId,
          documentName: file.name,

          createdAt: new Date(),
        }));

      if (factDocuments.length > 0) {
        await db
          .collection("facts")
          .insertMany(factDocuments);
      }
    }

    // --------------------------------------------------
    // 10. Return response
    // --------------------------------------------------

    return NextResponse.json({
      success: true,

      message:
        knowledgeExtractionSucceeded
          ? "Document uploaded and knowledge extracted successfully."
          : "Document uploaded. AI knowledge extraction is temporarily unavailable; the document text was saved.",

      documentId: result.insertedId,

      document: {
        name: file.name,
        type: file.type || "unknown",
        size: file.size,
        chunks: chunks.length,
      },

      entities: knowledge.entities.length,
      facts: knowledge.facts.length,
    });
  } catch (error: any) {
    console.error("UPLOAD ERROR:", error);

    const message = error?.message || "Something went wrong while processing the document.";
    const isOpenRouterConfigError = message.includes("OpenRouter API key");
    const isOpenRouterRateLimit = error?.status === 429;
    const isPdfFormatError =
      message.includes("bad XRef") ||
      message.includes("Invalid PDF") ||
      message.includes("FormatError");

    return NextResponse.json(
      {
        success: false,
        message: isPdfFormatError
          ? "This PDF appears to be damaged or invalid. Please re-save or export it as a new PDF and upload it again."
          : isOpenRouterRateLimit
            ? "OpenRouter's free image models are rate-limited right now. Please retry in a few minutes."
          : message,
      },
      {
        status: isPdfFormatError ? 400 : isOpenRouterConfigError ? 503 : isOpenRouterRateLimit ? 429 : 500,
      }
    );
  }
}