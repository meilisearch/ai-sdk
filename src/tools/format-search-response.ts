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

function sanitizeSingleLine(value: string): string {
  return value.replace(/\r\n|\r|\n/g, " ");
}

function formatFieldValue(value: unknown): string {
  if (typeof value === "string") {
    return value.replace(/\r\n|\r|\n/g, "\n  ");
  }
  return JSON.stringify(value) ?? "";
}

function formatMetadataValue(value: unknown): string {
  return typeof value === "string" ? sanitizeSingleLine(value) : (JSON.stringify(value) ?? "");
}

export function formatSearchResponse(
  response: { hits: readonly object[] },
  indexUid?: string,
): string {
  const lines = [
    indexUid === undefined
      ? "## Search results"
      : `## Results from ${sanitizeSingleLine(indexUid)}`,
  ];

  const metadata = new Map(Object.entries(response));
  const metadataLines: string[] = [];
  for (const key of modelMetadata) {
    const value = metadata.get(key);
    if (value !== undefined) {
      metadataLines.push(`${key}: ${formatMetadataValue(value)}`);
    }
  }
  if (metadataLines.length > 0) {
    lines.push("", ...metadataLines);
  }

  if (response.hits.length === 0) {
    return [...lines, "", "No results."].join("\n");
  }

  response.hits.forEach((hit, index) => {
    lines.push("", `### ${index + 1}`);
    const entries = Object.entries(hit).filter(([, value]) => value !== undefined);
    if (entries.length === 0) {
      lines.push("(no fields)");
      return;
    }
    for (const [key, value] of entries) {
      lines.push(`${sanitizeSingleLine(key)}: ${formatFieldValue(value)}`);
    }
  });

  return lines.join("\n");
}
