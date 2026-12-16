// The browser and the original Robin service speak the same SSE dialect.
// Only the direct model endpoint uses the chat-completions wire format.
export async function* readRobinText(body: ReadableStream<Uint8Array>, source: 'robin' | 'model' = 'robin') {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '';
  let length = 0;
  let hasText = false;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error('incomplete_reply');
      // A Chinese character, a JSON line or the blank event separator can span packets.
      buffer += decoder.decode(chunk.value, { stream: true });
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const event = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const data = event.split(/\r?\n/).filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).trimStart()).join('\n');
        if (!data) continue;
        const payload = source === 'model' && data === '[DONE]' ? null : JSON.parse(data);
        if (source === 'model' ? data === '[DONE]' : payload.type === 'done') {
          if (!hasText) throw new Error('empty_reply');
          return;
        }
        if (payload.error || payload.type === 'error') throw new Error('interrupted_reply');
        // Never forward reasoning, provider metadata or diagnostics to the chat.
        const text = source === 'model' ? payload.choices?.[0]?.delta?.content
          : payload.type === 'delta' ? payload.text : undefined;
        if (typeof text !== 'string' || !text) continue;
        length += text.length;
        if (length > 3000) throw new Error('reply_too_long');
        if (text.trim()) hasText = true;
        yield text;
      }
      if (buffer.length > 65536) throw new Error('invalid_stream');
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
