import { ObjectId } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "../../lib/mongodb";

export const runtime = "nodejs";

export async function GET() {
  try {
    const db = await getDatabase();
    const memories = await db
      .collection("memory")
      .find(
        {},
        {
          projection: {
            chatId: 1,
            title: 1,
            question: 1,
            answer: 1,
            sources: 1,
            lastAskedAt: 1,
            timesAsked: 1,
          },
        }
      )
      .sort({ lastAskedAt: -1 })
      .toArray();

    const chats = new Map<
      string,
      {
        id: string;
        title: string;
        turns: typeof memories;
        lastAskedAt: Date;
      }
    >();

    for (const memory of memories) {
      const chatId = memory.chatId || `legacy-${memory._id.toString()}`;
      const chat = chats.get(chatId);

      if (chat) {
        chat.turns.push(memory);
        if (new Date(memory.lastAskedAt) > chat.lastAskedAt) {
          chat.lastAskedAt = new Date(memory.lastAskedAt);
        }
      } else {
        chats.set(chatId, {
          id: chatId,
          title: memory.title || memory.question,
          turns: [memory],
          lastAskedAt: new Date(memory.lastAskedAt),
        });
      }
    }

    return NextResponse.json({
      success: true,
      chats: [...chats.values()]
        .sort((a, b) => b.lastAskedAt.getTime() - a.lastAskedAt.getTime())
        .slice(0, 30)
        .map((chat) => ({
          id: chat.id,
          title: chat.title,
          lastAskedAt: chat.lastAskedAt,
          turns: chat.turns
            .sort(
              (a, b) =>
                new Date(a.lastAskedAt).getTime() -
                new Date(b.lastAskedAt).getTime()
            )
            .map((memory) => ({
              id: memory._id.toString(),
              question: memory.question,
              answer: memory.answer,
              sources: memory.sources || [],
              lastAskedAt: memory.lastAskedAt,
              timesAsked: memory.timesAsked || 1,
            })),
        })),
    });
  } catch (error: any) {
    console.error("MEMORY LIST ERROR:", error);

    return NextResponse.json(
      { success: false, message: error.message || "Could not load memory." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const chatId = new URL(request.url).searchParams.get("chatId");

    if (!chatId) {
      return NextResponse.json(
        { success: false, message: "A chat id is required." },
        { status: 400 }
      );
    }

    const db = await getDatabase();
    const result = chatId.startsWith("legacy-")
      ? await db.collection("memory").deleteOne({
          _id: new ObjectId(chatId.replace("legacy-", "")),
        })
      : await db.collection("memory").deleteMany({ chatId });

    return NextResponse.json({
      success: true,
      deleted: result.deletedCount === 1,
    });
  } catch (error: any) {
    console.error("MEMORY DELETE ERROR:", error);

    return NextResponse.json(
      { success: false, message: error.message || "Could not delete memory." },
      { status: 500 }
    );
  }
}