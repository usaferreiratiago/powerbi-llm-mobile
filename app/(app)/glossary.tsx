import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { RowItem } from "@/components/RowItem";
import { Screen } from "@/components/Screen";
import { Card, Heading, Pill, SearchField } from "@/components/UI";
import { ledgerApi } from "@/services/ledger-api";

interface GlossaryTerm {
  id: string;
  term: string;
  definition: string;
  domain: string;
  acronym?: string | null;
  models: number;
}

const filters = ["All", "Sales", "Finance", "Customers"] as const;

export default function GlossaryScreen() {
  const { t } = useTranslation();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<string>("All");

  const { data = [] } = useQuery<GlossaryTerm[]>({
    queryKey: ["glossary"],
    queryFn: ledgerApi.getGlossary,
  });

  const visible = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return data.filter((item) => {
      const matchesSearch =
        item.term.toLowerCase().includes(normalizedSearch) ||
        item.definition.toLowerCase().includes(normalizedSearch);

      const matchesFilter = filter === "All" || item.domain === filter;

      return matchesSearch && matchesFilter;
    });
  }, [data, search, filter]);

  return (
    <Screen>
      <Heading
        title={t("glossary")}
        subtitle="Shared business language across your semantic layer."
      />

      <SearchField
        value={search}
        onChangeText={setSearch}
        placeholder={t("searchTerms")}
      />

      <View style={{ flexDirection: "row", gap: 8 }}>
        {filters.map((value) => (
          <Pill
            key={value}
            active={filter === value}
            onPress={() => setFilter(value)}
          >
            {value === "All" ? t("all") : value}
          </Pill>
        ))}
      </View>

      <Card>
        {visible.map((term) => (
          <View key={term.id} style={{ gap: 4, paddingVertical: 8 }}>
            <RowItem
              icon={term.acronym?.slice(0, 2) ?? "Aa"}
              title={term.term}
              subtitle={`${term.domain} · ${t("modelsCount", {
                count: term.models,
              })}`}
            />

            <Text
              style={{
                fontSize: 12,
                color: "#747986",
                lineHeight: 18,
                paddingLeft: 50,
              }}
            >
              {term.definition}
            </Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */