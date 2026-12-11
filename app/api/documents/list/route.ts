import { NextResponse } from "next/server";
import { getDatabase } from "../../../lib/mongodb";

export const runtime = "nodejs";

export async function GET() {
  try {
    const db = await getDatabase();

    const documents = await db
      .collection("documents")
      .find(
        {},
        {
          projection: {
            _id: 1,
            name: 1,
            type: 1,
            size: 1,
            createdAt: 1,
            chunks: 1,
          },
        }
      )
      .sort({
        createdAt: -1,
      })
      .toArray();

    return NextResponse.json({
      success: true,
      documents,
    });
  } catch (error: any) {
    console.error(error);

    return NextResponse.json(
      {
        success: false,
        message: error.message,
      },
      {
        status: 500,
      }
    );
  }
}