import type { IncomingMessage } from './types';

function messageCharLength(msg: IncomingMessage): number {
  const contentLen = msg.content ? msg.content.length : 0;
  const attLen = (msg.attachments || []).reduce(
    (sum, att) => sum + (att.textPreview ? Math.min(att.textPreview.length, 24000) : 200),
    0
  );
  return contentLen + attLen;
}

/**
 * Intelligently compacts conversation history so it fits safely within
 * model context limits while preserving initial intent, summarized middle
 * turns, and the most recent turns verbatim.
 */
export function compactConversationHistory(
  messages: IncomingMessage[],
  maxContextChars = 48_000
): {
  messages: IncomingMessage[];
  compacted: boolean;
  droppedCount: number;
} {
  if (messages.length === 0) {
    return { messages: [], compacted: false, droppedCount: 0 };
  }

  const totalChars = messages.reduce((sum, m) => sum + messageCharLength(m), 0);
  if (totalChars <= maxContextChars && messages.length <= 24) {
    return { messages, compacted: false, droppedCount: 0 };
  }

  // Always retain the first message (initial intent) and walk backward from newest
  const firstMsg = messages[0];
  const latestMsg = messages[messages.length - 1];

  const tail: IncomingMessage[] = [];
  let runningChars = messageCharLength(firstMsg) + 1200; // reserve space for summary block

  for (let i = messages.length - 1; i >= 1; i--) {
    const candidate = messages[i];
    const len = messageCharLength(candidate);
    if (tail.length === 0 || runningChars + len <= maxContextChars) {
      tail.unshift(candidate);
      runningChars += len;
    } else {
      break;
    }
  }

  const keptStartIdx = messages.length - tail.length;
  const middleMessages = messages.slice(1, Math.max(1, keptStartIdx));

  if (middleMessages.length === 0) {
    // Even if only first + tail fit, ensure latest message is always included
    if (tail.length === 0) {
      return {
        messages: [
          {
            ...latestMsg,
            content: latestMsg.content.slice(0, maxContextChars),
          },
        ],
        compacted: true,
        droppedCount: messages.length - 1,
      };
    }
    return { messages: [firstMsg, ...tail], compacted: false, droppedCount: 0 };
  }

  const summaryBullets = middleMessages
    .slice(-10)
    .map((m) => {
      const roleLabel = m.role === 'user' ? 'User' : 'OPENNET';
      const snippet = m.content.replace(/\s+/g, ' ').trim().slice(0, 140);
      return `- ${roleLabel}: ${snippet}${m.content.length > 140 ? '...' : ''}`;
    })
    .join('\n');

  const summaryMessage: IncomingMessage = {
    role: 'assistant',
    content: `[Context summary of ${middleMessages.length} earlier messages preserved for continuity]\n${summaryBullets}`,
  };

  return {
    messages: [firstMsg, summaryMessage, ...tail],
    compacted: true,
    droppedCount: middleMessages.length,
  };
}
