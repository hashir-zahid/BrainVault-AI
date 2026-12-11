"use client";

import { useState } from "react";
import type { ChatSession } from "../types";
import { colors, shadowModal } from "../styles/theme";

type ChatHistoryProps = {
  chats: ChatSession[];
  chatId: string;
  onNewChat: () => void;
  onOpenChat: (chat: ChatSession) => void;
  onDeleteChat: (id: string) => void;
};

export function ChatHistory({
  chats,
  chatId,
  onNewChat,
  onOpenChat,
  onDeleteChat,
}: ChatHistoryProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "8px",
          marginBottom: "10px",
          padding: "0 4px",
        }}
      >
        <span
          style={{
            fontSize: "11.5px",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            color: colors.textFaint,
          }}
        >
          Chats
        </span>
        <button
          type="button"
          onClick={onNewChat}
          style={{
            border: `1px solid ${colors.borderStrong}`,
            background: colors.surface,
            color: colors.text,
            borderRadius: "7px",
            padding: "4px 9px",
            fontSize: "12px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          + New
        </button>
      </div>

      <div style={{ overflowY: "auto", flex: 1, paddingRight: "2px" }}>
        {chats.length === 0 ? (
          <div
            style={{
              color: colors.textFaint,
              fontSize: "12.5px",
              padding: "14px 8px",
            }}
          >
            No chats yet. Start a conversation below.
          </div>
        ) : (
          chats.map((chat) => {
            const isActive = chat.id === chatId;
            const menuOpen = openMenuId === chat.id;

            return (
              <div
                key={chat.id}
                className="wm-chat-row"
                style={{
                  position: "relative",
                  borderRadius: "8px",
                  padding: "8px 10px",
                  marginBottom: "3px",
                  background: isActive ? colors.primarySoft : "transparent",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "6px",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuId(null);
                    onOpenChat(chat);
                  }}
                  title={chat.title}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    border: "none",
                    background: "transparent",
                    color: colors.text,
                    padding: 0,
                    textAlign: "left",
                    fontSize: "13px",
                    fontWeight: isActive ? 600 : 400,
                    lineHeight: "1.35",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {chat.title}
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenuId(menuOpen ? null : chat.id);
                  }}
                  aria-label={`Options for ${chat.title}`}
                  title="Chat options"
                  style={{
                    border: "none",
                    background: "transparent",
                    color: colors.textMuted,
                    padding: "2px 5px",
                    fontSize: "14px",
                    lineHeight: 1,
                    cursor: "pointer",
                    flexShrink: 0,
                    borderRadius: "4px",
                  }}
                >
                  ⋯
                </button>

                {menuOpen && (
                  <div
                    style={{
                      position: "absolute",
                      right: "8px",
                      top: "34px",
                      zIndex: 20,
                      background: colors.surface,
                      border: `1px solid ${colors.border}`,
                      borderRadius: "8px",
                      padding: "4px",
                      boxShadow: shadowModal,
                      minWidth: "120px",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        onDeleteChat(chat.id);
                      }}
                      style={{
                        width: "100%",
                        border: "none",
                        background: "transparent",
                        color: colors.danger,
                        padding: "7px 10px",
                        borderRadius: "6px",
                        fontSize: "12.5px",
                        fontWeight: 600,
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      Delete chat
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}