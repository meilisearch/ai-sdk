const modelMetadata = [
  "estimatedTotalHits",
  "totalHits",
  "offset",
  "limit",
  "page",
  "hitsPerPage",
  "totalPages",
  "semanticHitCount",
  "facetDistribution",
  "facetStats",
  "facetsByIndex",
];

function formatValue(value: unknown): string {
  const text = typeof value === "string" ? value : (JSON.stringify(value) ?? "");
  return text
    .replace(/\\/g, "\\\\")
    .replace(/[|`*_[\]~]/g, "\\$&")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r\n|\r|\n/g, "<br>");
}

export function formatSearchResponse(
  response: { hits: readonly object[] },
  indexUid?: string,
): string {
  const lines = [
    indexUid === undefined ? "## Search results" : `## Results from ${formatValue(indexUid)}`,
  ];
  const metadata = new Map(Object.entries(response));
  for (const key of modelMetadata) {
    if (metadata.get(key) !== undefined) {
      lines.push(`- ${key}: ${formatValue(metadata.get(key))}`);
    }
  }

  if (response.hits.length === 0) {
    return [...lines, "", "No results."].join("\n");
  }

  const rows = response.hits.map((hit) => new Map(Object.entries(hit)));
  const columns = [...new Set(rows.flatMap((row) => [...row.keys()]))];
  if (columns.length === 0) {
    return [...lines, "", `${rows.length} result(s) with no returned fields.`].join("\n");
  }

  const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
  lines.push("", row(columns.map(formatValue)), row(columns.map(() => "---")));
  for (const fields of rows) {
    lines.push(row(columns.map((key) => formatValue(fields.get(key)))));
  }
  return lines.join("\n");
}
