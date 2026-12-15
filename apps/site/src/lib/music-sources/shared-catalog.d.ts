declare module '@catalog/music-catalog.mjs' {
  export function searchCatalog(
    input: {channel: string; query: string},
    call: (source: string, method: string, params: {keywords: string; limit: number; offset: number}) => Promise<{ body: unknown }>,
    request: (target: string, options: {method?: string; body?: object; headers?: Record<string,string>}) => Promise<{body: unknown}>,
  ): Promise<{items: {
    id: string; name: string; artist: string; album: string; cover: string; durationMs: number;
    lx: {songmid: string; songId?: string; albumId?: string; albumMid?: string; strMediaMid?: string; copyrightId?: string; _types: Record<string, unknown>};
  }[]}>;
}
