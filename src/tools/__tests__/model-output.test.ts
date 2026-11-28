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
- totalHits: 3
- page: 1
- hitsPerPage: 2
- totalPages: 2
- facetDistribution: {"genre":{"drama":2}}

| title | year |
| --- | --- |
| A \\| B<br>Second line | 2026 |
| Another movie |  |`,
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
      value: expect.stringContaining(
        "- estimatedTotalHits: 0\n- offset: 0\n- limit: 20\n\nNo results.",
      ),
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
