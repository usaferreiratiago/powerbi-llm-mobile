// Measure card and editor shared by the model detail and the Measures section.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { useToast } from "@/components/ui/Toast";
import { api, qk, type Measure } from "@/lib/api";
import { errorMessage } from "@/lib/http";
import { splitList } from "@/lib/roles";

import {
    Badge,
    Banner,
    Body,
    Btn,
    Card,
    CodeBlock,
    confirm,
    Field,
    icons,
    Sheet,
} from "./ui";

export function MeasureCard({
  measure,
  orgId,
  modelId,
  canEdit,
  canApprove,
  onEdit,
}: {
  measure: Measure;
  orgId: string;
  modelId: string;
  canEdit: boolean;
  canApprove: boolean;
  onEdit: (measure: Measure) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: qk.measures(orgId, modelId),
    });
    void queryClient.invalidateQueries({ queryKey: qk.llm(orgId, modelId) });
  };

  const approval = useMutation({
    mutationFn: (approve: boolean) =>
      api.setMeasureApproval(orgId, modelId, measure.id, approve),
    onSuccess: (_data, approve) => {
      refresh();
      toast.show({
        message: approve ? t("Measure approved") : t("Approval revoked"),
      });
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const remove = useMutation({
    mutationFn: () => api.deleteMeasure(orgId, modelId, measure.id),
    onSuccess: () => {
      refresh();
      toast.show({ message: t("Measure deleted") });
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const askDelete = async () => {
    const confirmed = await confirm({
      title: t("Delete"),
      message: `${measure.name}`,
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) remove.mutate();
  };

  return (
    <Card>
      <View className="flex-row items-start gap-item">
        <Text className="flex-1 font-body-semibold text-[16px] leading-[22px] text-foreground">
          {measure.name}
        </Text>
        <Badge
          label={measure.approved ? t("Approved") : t("Pending review")}
          tone={measure.approved ? "success" : "warning"}
        />
      </View>
      <CodeBlock maxHeight={160}>{measure.expression}</CodeBlock>
      {measure.businessDefinition ? (
        <Body>{measure.businessDefinition}</Body>
      ) : null}
      {measure.description ? <Body muted>{measure.description}</Body> : null}
      {measure.synonyms?.length ? (
        <View className="flex-row flex-wrap gap-stack">
          {measure.synonyms.map((synonym) => (
            <Badge key={synonym} label={synonym} />
          ))}
        </View>
      ) : null}
      {canEdit || canApprove ? (
        <View className="flex-row flex-wrap gap-stack">
          {canApprove ? (
            <Btn
              small
              variant={measure.approved ? "secondary" : "primary"}
              label={measure.approved ? t("Revoke") : t("Approve")}
              icon={measure.approved ? undefined : icons.check}
              loading={approval.isPending}
              onPress={() => approval.mutate(!measure.approved)}
            />
          ) : null}
          {canEdit ? (
            <Btn
              small
              variant="secondary"
              label={t("Edit")}
              icon={icons.edit}
              onPress={() => onEdit(measure)}
            />
          ) : null}
          {canEdit ? (
            <Btn
              small
              variant="ghost"
              label={t("Delete")}
              icon={icons.trash}
              loading={remove.isPending}
              onPress={() => void askDelete()}
            />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

export function MeasureSheet({
  visible,
  measure,
  orgId,
  modelId,
  onClose,
}: {
  visible: boolean;
  measure: Measure | null;
  orgId: string;
  modelId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [expression, setExpression] = useState("");
  const [description, setDescription] = useState("");
  const [businessDefinition, setBusinessDefinition] = useState("");
  const [synonyms, setSynonyms] = useState("");

  useEffect(() => {
    if (!visible) return;
    setName(measure?.name ?? "");
    setExpression(measure?.expression ?? "");
    setDescription(measure?.description ?? "");
    setBusinessDefinition(measure?.businessDefinition ?? "");
    setSynonyms(measure?.synonyms?.join(", ") ?? "");
  }, [visible, measure]);

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        expression: expression.trim(),
        description: description.trim() || undefined,
        businessDefinition: businessDefinition.trim() || undefined,
        synonyms: splitList(synonyms),
      };
      return measure
        ? api.updateMeasure(orgId, modelId, measure.id, body)
        : api.createMeasure(orgId, modelId, body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: qk.measures(orgId, modelId),
      });
      void queryClient.invalidateQueries({ queryKey: qk.llm(orgId, modelId) });
      toast.show({
        message: measure
          ? measure.approved
            ? t("Saved — approval revoked, needs re-review")
            : t("Measure saved")
          : t("Measure added"),
      });
      onClose();
    },
  });

  return (
    <Sheet
      visible={visible}
      title={measure ? t("Edit measure") : t("Add measure")}
      onClose={onClose}
      footer={
        <Btn
          label={measure ? t("Save") : t("Create")}
          loading={save.isPending}
          disabled={!name.trim() || !expression.trim()}
          onPress={() => save.mutate()}
        />
      }
    >
      {measure?.approved ? (
        <Banner tone="info">
          {t(
            "Editing a measure revokes its approval. Only approved measures reach the LLM.",
          )}
        </Banner>
      ) : null}
      {save.error ? (
        <Banner tone="error">{errorMessage(save.error)}</Banner>
      ) : null}
      <Field
        label={t("Name")}
        value={name}
        onChangeText={setName}
        autoCapitalize="sentences"
      />
      <Field
        label={t("Expression (DAX / SQL)")}
        value={expression}
        onChangeText={setExpression}
        area
        mono
        placeholder="SUM ( Sales[Amount] )"
        autoCorrect={false}
      />
      <Field
        label={t("Business definition")}
        value={businessDefinition}
        onChangeText={setBusinessDefinition}
        area
        autoCapitalize="sentences"
      />
      <Field
        label={t("Description")}
        value={description}
        onChangeText={setDescription}
        area
        autoCapitalize="sentences"
      />
      <Field
        label={t("Synonyms")}
        value={synonyms}
        onChangeText={setSynonyms}
        hint={t("Comma-separated")}
      />
    </Sheet>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
