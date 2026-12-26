import { afterEach, describe, expect, test } from "bun:test"
import {
  fetchAutomationStatus,
  fetchEngineStatus,
} from "../apps/web/src/features/settings/api/engine-client"
import {
  createLiveRqbitClient,
  fetchCompanionState,
  fetchWatchStatus,
  moveTorrentViaCompanion,
} from "../apps/web/src/shared/api/rqbit-client"

const originalFetch = globalThis.fetch
const originalWindow = (globalThis as { window?: unknown }).window

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalWindow === undefined) {
    delete (globalThis as { window?: unknown }).window
  } else {
    ;(globalThis as { window?: unknown }).window = originalWindow
  }
})

describe("getStreamUrl and getPlaylistUrl", () => {
  test("routes through window.location.origin /api/rqbit when useProxy is true", () => {
    ;(globalThis as { window?: unknown }).window = {
      location: { origin: "http://192.168.1.42:3031" },
    }
    const client = createLiveRqbitClient(() => ({
      rqbitUrl: "http://127.0.0.1:3032",
      useProxy: true,
    }))

    expect(client.getStreamUrl(7, 2, "My Movie (2025).mkv")).toBe(
      "http://192.168.1.42:3031/api/rqbit/torrents/7/stream/2/My%20Movie%20(2025).mkv"
    )
    expect(client.getStreamUrl(7, 2)).toBe("http://192.168.1.42:3031/api/rqbit/torrents/7/stream/2")
    expect(client.getPlaylistUrl(7)).toBe("http://192.168.1.42:3031/api/rqbit/torrents/7/playlist")
  })

  test("routes directly to rqbitUrl when useProxy is false", () => {
    ;(globalThis as { window?: unknown }).window = {
      location: { origin: "http://192.168.1.42:3031" },
    }
    const client = createLiveRqbitClient(() => ({
      rqbitUrl: "http://10.0.0.5:3030///",
      useProxy: false,
    }))

    expect(client.getStreamUrl(3, 0, "song.flac")).toBe(
      "http://10.0.0.5:3030/torrents/3/stream/0/song.flac"
    )
    expect(client.getPlaylistUrl(3)).toBe("http://10.0.0.5:3030/torrents/3/playlist")
  })
})

describe("requestJson error handling and uploadTorrent only_files", () => {
  test("extracts JSON error messages even when the message itself contains 'JSON'", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: "Invalid JSON payload in request" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch

    const client = createLiveRqbitClient(() => ({
      rqbitUrl: "http://127.0.0.1:3030",
      useProxy: false,
    }))

    await expect(client.listTorrents()).rejects.toThrow("Invalid JSON payload in request")
  })

  test("extracts human_readable JSON error messages and handles non-JSON errors", async () => {
    const client = createLiveRqbitClient(() => ({
      rqbitUrl: "http://127.0.0.1:3030",
      useProxy: false,
    }))

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ human_readable: "Torrent not found" }), {
        status: 404,
      })) as unknown as typeof fetch
    await expect(client.getTorrentDetails(99)).rejects.toThrow("Torrent not found")

    globalThis.fetch = (async () =>
      new Response("<html>502 Bad Gateway</html>", { status: 502 })) as unknown as typeof fetch
    await expect(client.getTorrentDetails(99)).rejects.toThrow("<html>502 Bad Gateway</html>")

    globalThis.fetch = (async () => new Response("", { status: 401 })) as unknown as typeof fetch
    await expect(client.getTorrentDetails(99)).rejects.toThrow(/Unauthorized \(401\)/)
  })

  test("uploadTorrent preserves explicit empty only_files: [] and omits undefined", async () => {
    const requestedUrls: string[] = []
    globalThis.fetch = (async (input: string | URL | Request) => {
      requestedUrls.push(String(input))
      return new Response(
        JSON.stringify({
          id: 1,
          details: { name: "Test", info_hash: "abc", output_folder: "/downloads", files: [] },
          output_folder: "/downloads",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    }) as unknown as typeof fetch

    const client = createLiveRqbitClient(() => ({
      rqbitUrl: "http://127.0.0.1:3030",
      useProxy: false,
    }))

    await client.uploadTorrent("magnet:?xt=urn:btih:abc", { only_files: [] })
    await client.uploadTorrent("magnet:?xt=urn:btih:abc", { only_files: [0, 2] })
    await client.uploadTorrent("magnet:?xt=urn:btih:abc", {})

    const first = new URL(requestedUrls[0]!)
    const second = new URL(requestedUrls[1]!)
    const third = new URL(requestedUrls[2]!)

    expect(first.searchParams.has("only_files")).toBe(true)
    expect(first.searchParams.get("only_files")).toBe("")
    expect(second.searchParams.get("only_files")).toBe("0,2")
    expect(third.searchParams.has("only_files")).toBe(false)
  })
})

describe("fetchCompanionState and companion payload helpers", () => {
  test("discriminates null state from HTTP/network/parse errors", async () => {
    globalThis.fetch = (async () =>
      new Response("null", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch
    expect(await fetchCompanionState()).toEqual({ ok: true, state: null })

    const sample = {
      tags: [],
      torrentTags: {},
      moveHistory: [],
      movedHashes: {},
    }
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(sample), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch
    expect(await fetchCompanionState()).toEqual({ ok: true, state: sample })

    globalThis.fetch = (async () =>
      new Response("Internal Server Error", { status: 500 })) as unknown as typeof fetch
    expect(await fetchCompanionState()).toEqual({ ok: false })

    globalThis.fetch = (async () => {
      throw new TypeError("Network down")
    }) as unknown as typeof fetch
    expect(await fetchCompanionState()).toEqual({ ok: false })

    globalThis.fetch = (async () =>
      new Response("<html>SPA</html>", { status: 200 })) as unknown as typeof fetch
    expect(await fetchCompanionState()).toEqual({ ok: false })
  })

  test("moveTorrentViaCompanion and fetchWatchStatus handle non-JSON 502 responses safely", async () => {
    let capturedContentType: string | null = null
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      capturedContentType = headers.get("content-type")
      return new Response("<html>502 Bad Gateway</html>", { status: 502 })
    }) as unknown as typeof fetch

    await expect(
      moveTorrentViaCompanion({
        rqbitUrl: "http://127.0.0.1:3032",
        torrentId: 1,
        infoHash: "abc",
        targetFolder: "/downloads/movies",
        resumeAfterMove: true,
      })
    ).rejects.toThrow("Request failed (HTTP 502)")
    expect(capturedContentType as string | null).toBe("application/json")

    await expect(fetchWatchStatus()).rejects.toThrow("Request failed (HTTP 502)")
  })

  test("engine-client returns null cleanly on HTML SPA fallback instead of throwing SyntaxError", async () => {
    globalThis.fetch = (async () =>
      new Response("<!doctype html><html><body>Shoal</body></html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      })) as unknown as typeof fetch

    expect(await fetchEngineStatus()).toBeNull()
    expect(await fetchAutomationStatus()).toBeNull()
  })

  test("streamLogs reports disconnection on unexpected EOF", async () => {
    const errors: Array<string | null> = []
    const lines: string[] = []

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `${JSON.stringify({
              level: "INFO",
              timestamp: "2026-01-01T00:00:00Z",
              target: "rqbit",
              fields: { message: "hello" },
            })}\n`
          )
        )
        controller.close()
      },
    })

    globalThis.fetch = (async () => new Response(stream, { status: 200 })) as unknown as typeof fetch

    const client = createLiveRqbitClient(() => ({
      rqbitUrl: "http://127.0.0.1:3030",
      useProxy: false,
    }))

    const stop = client.streamLogs(
      (line) => lines.push(line.fields.message || ""),
      (err) => errors.push(err)
    )

    await new Promise((resolve) => setTimeout(resolve, 20))
    stop()

    expect(lines).toEqual(["hello"])
    expect(errors).toEqual([null, "Log stream disconnected"])
  })
})
