const MODEL_STATUS_TRANSLATIONS: Record<
  string,
  { key: string; fallback: string }
> = {
  DRAFT: { key: "pipeline.draft", fallback: "Draft" },
  ENRICHED: { key: "pipeline.enriched", fallback: "Enriched" },
  REVIEWED: { key: "pipeline.enriched", fallback: "Enriched" },
  IN_REVIEW: { key: "pipeline.enriched", fallback: "Enriched" },
  APPROVED: { key: "pipeline.approved", fallback: "Approved" },
  PUBLISHED: { key: "pipeline.approved", fallback: "Approved" },
  VERIFIED: { key: "pipeline.approved", fallback: "Approved" },
  ARCHIVED: { key: "pipeline.archived", fallback: "Archived" },
  DEPRECATED: { key: "pipeline.archived", fallback: "Archived" },
  INACTIVE: { key: "pipeline.archived", fallback: "Archived" },
};

export function getModelStatusTranslation(status: unknown) {
  const raw = String(status ?? "").trim();
  const normalized = raw
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toUpperCase();

  return MODEL_STATUS_TRANSLATIONS[normalized] ?? {
    key: "",
    fallback: raw || "Unknown",
  };
}
