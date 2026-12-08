import type { Meilisearch } from "meilisearch";
import { describe, expect, test, vi } from "vite-plus/test";

import { meilisearchMultiSearch } from "../multi-search.ts";
import { meilisearchSearchSimilar } from "../search-similar.ts";
import { meilisearchSearch } from "../search.ts";

const options = {
  client: {} as Meilisearch,
  description: "Search movies",
  indexUid: "movies",
};
const multiOptions = { ...options, queries: [{ indexUid: "movies" }, { indexUid: "actors" }] };
const call = { input: { q: "example" }, toolCallId: "call-1" };
const response = {
  hits: [{ title: "A | B\nSecond line", year: 2026 }, { title: "Another movie" }],
  query: "example",
  processingTimeMs: 1,
  totalHits: 3,
  page: 1,
  hitsPerPage: 2,
  totalPages: 2,
  facetDistribution: { genre: { drama: 2 } },
};

describe("Meilisearch model output", () => {
  test("formats search hits for the model and keeps the execute result intact", async () => {
    const client = {
      index: vi.fn().mockReturnValue({ search: vi.fn().mockResolvedValue(response) }),
    } as unknown as Meilisearch;
    const search = meilisearchSearch({ ...options, client });

    await expect(
      search.execute?.(call.input, { ...call, messages: [], context: {} } as never),
    ).resolves.toBe(response);
    const result = await search.toModelOutput?.({ ...call, output: response });
    expect(result).toEqual({
      type: "text",
      value: `## Results from movies

totalHits: 3
page: 1
hitsPerPage: 2
totalPages: 2
facetDistribution: {"genre":{"drama":2}}

### 1
title: A | B
  Second line
year: 2026

### 2
title: Another movie`,
    });
  });

  test("renders empty similar-search results and preserves zero counts", async () => {
    const similar = meilisearchSearchSimilar(options);
    const result = await similar.toModelOutput?.({
      input: { id: 1 },
      toolCallId: call.toolCallId,
      output: {
        hits: [],
        query: "",
        processingTimeMs: 1,
        offset: 0,
        limit: 20,
        estimatedTotalHits: 0,
      },
    });
    expect(result).toMatchObject({
      type: "text",
      value: expect.stringContaining("estimatedTotalHits: 0\noffset: 0\nlimit: 20\n\nNo results."),
    });
  });

  test("formats grouped and federated multi-search with index attribution", async () => {
    const grouped = meilisearchMultiSearch(multiOptions);
    const groupedOutput = await grouped.toModelOutput?.({
      ...call,
      output: {
        results: [
          { ...response, indexUid: "movies" },
          { ...response, indexUid: "actors", hits: [] },
        ],
      },
    });
    expect(groupedOutput).toMatchObject({
      type: "text",
      value: expect.stringMatching(/Results from movies[\s\S]*Results from actors/),
    });

    const federated = meilisearchMultiSearch({ ...multiOptions, federation: {} });
    const federatedOutput = await federated.toModelOutput?.({
      ...call,
      output: {
        ...response,
        hits: [
          {
            title: "Another movie",
            _federation: { indexUid: "movies", queriesPosition: 0, weightedRankingScore: 0.9 },
          },
        ],
        facetsByIndex: { movies: { distribution: { genre: { drama: 1 } }, stats: {} } },
      },
    });
    expect(federatedOutput).toMatchObject({
      type: "text",
      value: expect.stringMatching(/facetsByIndex:.*movies[\s\S]*"indexUid":"movies"/),
    });
  });

  test("keeps identifiers and values lossless for follow-up queries", async () => {
    const search = meilisearchSearch(options);
    const result = await search.toModelOutput?.({
      ...call,
      output: {
        hits: [
          {
            id: 42,
            title: "A | B * `code` <tag>",
            release_date: "2026-01-15",
            _rankingScore: 0.1,
            genres: ["sci_fi"],
            available: false,
            score: 0,
            note: null,
            label: "",
          },
          {},
          { title: "Only title" },
        ],
        estimatedTotalHits: 1,
        facetDistribution: { release_date: { "2026-01-15": 1 } },
      },
    });

    expect(result).toEqual({
      type: "text",
      value: `## Results from movies

estimatedTotalHits: 1
facetDistribution: {"release_date":{"2026-01-15":1}}

### 1
id: 42
title: A | B * \`code\` <tag>
release_date: 2026-01-15
_rankingScore: 0.1
genres: ["sci_fi"]
available: false
score: 0
note: null
label: 

### 2
(no fields)

### 3
title: Only title`,
    });

    if (result?.type !== "text") {
      throw new Error("expected text model output");
    }
    const facetLine = result.value
      .split("\n")
      .find((line) => line.startsWith("facetDistribution: "));
    expect(JSON.parse(facetLine?.slice("facetDistribution: ".length) ?? "")).toEqual({
      release_date: { "2026-01-15": 1 },
    });
  });

  test("uses the AI SDK's default JSON conversion when explicitly requested", () => {
    expect(meilisearchSearch({ ...options, modelOutput: "json" }).toModelOutput).toBeUndefined();
    expect(
      meilisearchSearchSimilar({ ...options, modelOutput: "json" }).toModelOutput,
    ).toBeUndefined();
    expect(
      meilisearchMultiSearch({ ...multiOptions, modelOutput: "json" }).toModelOutput,
    ).toBeUndefined();
  });
});
