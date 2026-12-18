import { Screen } from "@/components/Screen";
import { ActionButton, Card, Heading, Pill } from "@/components/UI";
import { ledgerApi } from "@/services/ledger-api";
import { colors } from "@/theme/colors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Text, View } from "react-native";

export default function ImprovementsScreen() {
  const { t } = useTranslation();
  const [filter, setFilter] = useState("All");
  const qc = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ["improvements"],
    queryFn: ledgerApi.getImprovements,
  });
  const review = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: "approved" | "rejected";
    }) => ledgerApi.reviewImprovement(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["improvements"] }),
    onError: () => Alert.alert(t("error")),
  });
  const visible = data.filter(
    (x) =>
      filter === "All" ||
      (filter === "Pending"
        ? x.status === "pending"
        : x.status === filter.toLowerCase()),
  );
  return (
    <Screen>
      <Heading
        title={t("suggestedImprovements")}
        subtitle="Enhance your model with AI-powered recommendations."
      />
      <View style={{ flexDirection: "row", gap: 8 }}>
        {["All", "Pending", "Approved", "Rejected"].map((v) => (
          <Pill key={v} active={filter === v} onPress={() => setFilter(v)}>
            {v}
          </Pill>
        ))}
      </View>
      {visible.map((item) => (
        <Card key={item.id}>
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
          >
            <Text
              style={{
                fontWeight: "800",
                fontSize: 14,
                color: colors.ink,
                flex: 1,
              }}
            >
              {item.title}
            </Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>
              {item.status}
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: colors.muted, lineHeight: 18 }}>
            {item.description}
          </Text>
          {item.status === "pending" ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <ActionButton
                  title={t("approve")}
                  onPress={() =>
                    review.mutate({ id: item.id, status: "approved" })
                  }
                />
              </View>
              <View style={{ flex: 1 }}>
                <ActionButton
                  title={t("reject")}
                  variant="secondary"
                  onPress={() =>
                    review.mutate({ id: item.id, status: "rejected" })
                  }
                />
              </View>
            </View>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
