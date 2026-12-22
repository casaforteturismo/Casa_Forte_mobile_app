import React, { useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, TextInput, View, type DimensionValue } from "react-native";
import { env } from "@config/env";
import { getDisplayErrorMessage } from "@shared/errors";
import type { TravelDocument } from "@features/documents/types";
import type { Trip } from "./types";
import type { ServiceKind } from "./officeContract";
import { agencyService } from "./agencyService";
import { offlineTravel } from "./offlineTravel";
import { useTravelerExperience } from "./useTripExperience";
import { formatTravelDate, publishedServices } from "./clientExperience";
import { getMapsDirectionsUrl } from "./tripMaps";

const labels: Record<string, string> = {
  documents: "Conferir documentos e vouchers", baggage: "Organizar bagagem",
  insurance: "Conferir seguro e assistência", checkin: "Conferir check-in", emergency: "Salvar contatos de emergência"
};
type Props = {
  trip: Trip; documents: TravelDocument[]; scope: string;
  section?: "all" | "itinerary" | "preparation" | "services";
  documentsReady?: boolean; serviceKind?: ServiceKind; hasLegacyServices?: boolean;
};

export function TravelerExperienceCard({ trip, documents, section = "all", documentsReady = true, serviceKind, hasLegacyServices = false }: Props) {
  const resource = useTravelerExperience();
  const [score, setScore] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const agency = agencyService.get();
  const { experience, busy, offline, savedAt, files } = resource;
  const button = [styles.button, { backgroundColor: agency.primaryColor }];
  const run = async (work: () => Promise<unknown>) => {
    try { await work(); } catch (failure) {
      if ((failure as { response?: { status?: number } } | null)?.response?.status === 409) {
        await resource.refresh();
        Alert.alert("Viagem atualizada", "As informações mudaram. Confira os dados atualizados e tente novamente.");
      } else Alert.alert("Sua viagem", getDisplayErrorMessage(failure));
    }
  };
  if (env.authProvider !== "local") return null;
  if (!experience || experience.tripId !== trip.tripId) return <View style={styles.card}>
    {resource.loading ? <View style={styles.loading}><ActivityIndicator color={agency.primaryColor} /><Text style={styles.caption}>Consultando sua viagem…</Text></View> : <>
      <Text accessibilityRole="alert" style={styles.body}>{resource.error || "Não foi possível consultar a viagem."}</Text>
      <Pressable accessibilityRole="button" onPress={() => void resource.refresh()} style={button}><Text style={styles.buttonText}>Tentar novamente</Text></Pressable>
    </>}
  </View>;
  const services = publishedServices(experience, serviceKind);
  const preparation = section === "all" || section === "preparation";
  const completed = experience.checklist.items.filter((item) => item.done).length;
  const total = experience.checklist.items.length;
  return <View style={styles.container}>
    {offline ? <View style={styles.notice}>
      <Text style={styles.subtitle}>Informações da cópia salva</Text><Text style={styles.caption}>Conecte-se e atualize para consultar as novidades.</Text>
      <Pressable accessibilityRole="button" onPress={() => void resource.refresh()} style={styles.fileButton}><Text style={[styles.link, { color: agency.primaryColor }]}>Tentar atualizar →</Text></Pressable>
    </View> : null}
    {preparation ? <>
      {experience.notifications.filter((item) => !item.readAt).map((item) => <View key={item.notificationId} style={styles.notice}>
        <Text style={styles.eyebrow}>AVISO DA SUA EQUIPE</Text><Text style={styles.subtitle}>{item.title}</Text><Text style={styles.body}>{item.message}</Text>
      </View>)}
      <View style={styles.card}>
        <Text style={styles.eyebrow}>ANTES DE VIAJAR</Text><Text accessibilityRole="header" style={styles.title}>Seus preparativos</Text>
        <Text accessibilityLiveRegion="polite" style={styles.caption}>{total ? completed + " de " + total + " concluídos" : "Nenhum preparativo publicado pela equipe."}</Text>
        {total > 0 ? <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: completed }} style={styles.progressTrack}>
          <View style={[styles.progressFill, { backgroundColor: agency.primaryColor, width: (completed / total * 100 + "%") as DimensionValue }]} />
        </View> : null}
        {experience.checklist.items.map((item) => <Pressable key={item.key} accessibilityRole="checkbox" accessibilityLabel={labels[item.key] ?? item.key}
          accessibilityState={{ checked: item.done, disabled: busy || offline }} disabled={busy || offline}
          onPress={() => void run(() => resource.toggleChecklist(item.key))} style={styles.checkRow}>
          <View style={[styles.checkBox, { borderColor: agency.primaryColor }, item.done && { backgroundColor: agency.primaryColor }]}><Text style={styles.checkMark}>{item.done ? "✓" : ""}</Text></View>
          <Text style={styles.checkText}>{labels[item.key] ?? item.key}</Text>
        </Pressable>)}
        {offline ? <Text style={styles.caption}>O checklist pode ser atualizado quando você estiver conectado.</Text> : null}
      </View>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>SUA VIAGEM OFFLINE</Text><Text accessibilityRole="header" style={styles.title}>Leve tudo com você</Text>
        <Text style={styles.body}>Guarde os detalhes, o roteiro e os PDFs neste aparelho para consultar sem internet.</Text>
        {savedAt ? <View style={styles.savedNotice}><Text style={styles.savedTitle}>Cópia salva neste aparelho</Text><Text style={styles.caption}>{new Date(savedAt).toLocaleString("pt-BR")}</Text></View> : null}
        <Pressable accessibilityRole="button" disabled={busy || offline || !documentsReady} accessibilityState={{ disabled: busy || offline || !documentsReady }}
          onPress={() => void run(() => resource.save(documents))} style={[...button, (busy || offline || !documentsReady) && styles.disabled]}>
          <Text style={styles.buttonText}>{busy ? "Salvando…" : offline ? "Cópia disponível neste aparelho" : !documentsReady ? "Aguarde a consulta dos documentos" : savedAt ? "Atualizar cópia da viagem" : "Salvar viagem e PDFs"}</Text>
        </Pressable>
        <Text style={styles.caption}>Salve novamente após alterações. A cópia é removida quando você sai da conta.</Text>
        {files.map((file) => <Pressable key={file.uri} accessibilityRole="button" disabled={busy} onPress={() => void run(() => offlineTravel.open(file.uri))} style={styles.fileButton}>
          <Text style={[styles.link, { color: agency.primaryColor }]}>PDF · {file.name} ↗</Text>
        </Pressable>)}
      </View>
    </> : null}
    {(section === "all" || section === "itinerary") && experience.itinerary ? <View style={styles.card}>
      <Text style={styles.eyebrow}>PROGRAMAÇÃO PUBLICADA</Text><Text accessibilityRole="header" style={styles.title}>{experience.itinerary.title}</Text>
      {experience.itinerary.introduction ? <Text style={styles.body}>{experience.itinerary.introduction}</Text> : null}
      {experience.itinerary.days.map((day, index) => <View key={day.date} style={styles.section}>
        <View style={styles.dayHeader}>
          <View style={[styles.dayBadge, { backgroundColor: agency.primaryColor }]}><Text style={styles.buttonText}>{String(index + 1).padStart(2, "0")}</Text></View>
          <View style={styles.dayText}><Text style={styles.caption}>{formatTravelDate(day.date)}</Text><Text style={styles.subtitle}>{day.title}</Text></View>
        </View>
        {day.activities.map((activity) => <View key={activity.activityId} style={styles.activity}>
          {activity.time ? <Text style={[styles.activityTime, { color: agency.primaryColor }]}>{activity.time}</Text> : null}
          <Text style={styles.subtitle}>{activity.title}</Text>
          {activity.location ? <Text selectable style={styles.caption}>{activity.location}</Text> : null}
          {activity.notes ? <Text style={styles.body}>{activity.notes}</Text> : null}
        </View>)}
        {!day.activities.length ? <Text style={styles.caption}>Nenhuma atividade publicada para este dia.</Text> : null}
      </View>)}
    </View> : section === "itinerary" ? <View style={styles.card}>
      <Text style={styles.title}>Seu roteiro está sendo preparado</Text><Text style={styles.body}>A programação aparecerá aqui quando a equipe publicar.</Text>
    </View> : null}
    {(section === "all" || section === "services") && services.length > 0 ? services.map((service) => {
      const mapUrl = getMapsDirectionsUrl(service);
      return <View key={service.serviceId} style={styles.card}>
        <View style={styles.dayHeader}><Text style={[styles.subtitle, styles.dayText]}>{service.title}</Text>
          <Text style={[styles.status, { color: service.status === "CONFIRMED" ? "#276A4B" : service.status === "CANCELLED" ? "#923B35" : "#635750" }]}>{service.status === "CONFIRMED" ? "Confirmado" : service.status === "CANCELLED" ? "Cancelado" : "A confirmar"}</Text>
        </View>
        {service.description ? <Text style={styles.body}>{service.description}</Text> : null}
        <Text style={styles.body}>{formatTravelDate(service.date)}{service.time ? " · " + service.time : ""}</Text>
        {service.time && service.timezone ? <Text style={styles.caption}>Horário do serviço · {service.timezone}</Text> : null}
        {service.endDate || service.endTime ? <Text style={styles.caption}>Até {formatTravelDate(service.endDate)}{service.endTime ? " · " + service.endTime : ""}{service.endTimezone ? " · " + service.endTimezone : ""}</Text> : null}
        {service.reference ? <View style={styles.reference}><Text style={styles.eyebrow}>LOCALIZADOR / RESERVA</Text><Text selectable style={styles.referenceText}>{service.reference}</Text></View> : null}
        {service.address ? <Text selectable style={styles.body}>{service.address}</Text> : null}
        {service.publicNotes ? <Text style={styles.body}>{service.publicNotes}</Text> : null}
        {mapUrl ? <Pressable accessibilityRole="link" onPress={() => void run(() => Linking.openURL(mapUrl))} style={styles.fileButton}><Text style={[styles.link, { color: agency.primaryColor }]}>Abrir localização no Maps ↗</Text></Pressable> : null}
      </View>;
    }) : section === "services" && !hasLegacyServices ? <View style={styles.card}>
      <Text style={styles.subtitle}>Informações em preparação</Text><Text style={styles.body}>As reservas aparecerão aqui quando forem publicadas pela equipe.</Text>
    </View> : null}
    {(preparation ? experience.surveys : []).map((survey) => survey.responded ? <View key={survey.caseId} style={styles.savedNotice}>
      <Text style={styles.savedTitle}>Obrigado pela sua avaliação!</Text><Text style={styles.caption}>Sua resposta já foi registrada.</Text>
    </View> : <View key={survey.caseId} style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>Como foi sua viagem?</Text>
      {agency.satisfactionIntroduction ? <Text style={styles.body}>{agency.satisfactionIntroduction}</Text> : null}
      <Text style={styles.caption}>Escolha uma nota de 0 a 10.</Text>
      <View accessibilityLabel="Sua avaliação de zero a dez" style={styles.scores}>
        {Array.from({ length: 11 }, (_, value) => <Pressable key={value} accessibilityLabel={"Nota " + value} accessibilityRole="button"
          accessibilityState={{ selected: score === value, disabled: busy || offline }} disabled={busy || offline}
          onPress={() => setScore(value)} style={[styles.score, score === value && { backgroundColor: agency.primaryColor }]}>
          <Text style={score === value ? styles.buttonText : styles.subtitle}>{value}</Text>
        </Pressable>)}
      </View>
      <TextInput accessibilityLabel="Comentários sobre a experiência" maxLength={4000} multiline editable={!busy && !offline}
        onChangeText={setComment} placeholder="Conte como foi sua experiência (opcional)" placeholderTextColor="#716961" style={styles.input} value={comment} />
      <Pressable accessibilityRole="button" disabled={busy || offline || score === null} accessibilityState={{ disabled: busy || offline || score === null }}
        onPress={() => { if (score !== null) void run(() => resource.submitSurvey(survey.caseId, score, comment)); }} style={[...button, (busy || offline || score === null) && styles.disabled]}>
        <Text style={styles.buttonText}>{busy ? "Enviando…" : "Enviar avaliação"}</Text>
      </Pressable>
      {offline ? <Text style={styles.caption}>Conecte-se para enviar sua avaliação.</Text> : null}
    </View>)}
    {busy ? <ActivityIndicator accessibilityLabel="Salvando alterações" color={agency.primaryColor} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 12, marginBottom: 16 }, card: { backgroundColor: "#FFFFFF", padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "#EAE4DD", gap: 10 },
  eyebrow: { color: "#716961", fontSize: 10, fontWeight: "700", letterSpacing: 0.8, lineHeight: 16 },
  title: { color: "#2B211F", fontSize: 18, fontWeight: "700", lineHeight: 25 }, subtitle: { color: "#2B211F", fontSize: 14, fontWeight: "700", lineHeight: 21 },
  body: { color: "#635750", fontSize: 14, lineHeight: 22 }, caption: { color: "#716961", fontSize: 12, lineHeight: 19 },
  loading: { flexDirection: "row", alignItems: "center", gap: 10 }, button: { minHeight: 48, justifyContent: "center", alignItems: "center", borderRadius: 12, padding: 12 },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", lineHeight: 20, textAlign: "center" }, disabled: { opacity: 0.45 },
  fileButton: { minHeight: 44, justifyContent: "center" }, link: { fontWeight: "700", fontSize: 13, lineHeight: 21 },
  section: { paddingTop: 16, marginTop: 4, borderTopWidth: 1, borderColor: "#EAE4DD", gap: 10 },
  dayHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }, dayBadge: { minWidth: 36, minHeight: 36, padding: 8, borderRadius: 10, justifyContent: "center", alignItems: "center" }, dayText: { flex: 1 },
  activity: { borderLeftWidth: 2, borderColor: "#D3C1A2", paddingLeft: 14, paddingVertical: 6, marginLeft: 17, gap: 4 }, activityTime: { fontSize: 12, fontWeight: "700", lineHeight: 18 },
  notice: { backgroundColor: "#F6EDD9", padding: 14, borderRadius: 14, gap: 6 },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: "#EAE4DD", overflow: "hidden", marginVertical: 4 }, progressFill: { height: "100%", borderRadius: 3 },
  checkRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }, checkBox: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  checkMark: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" }, checkText: { flex: 1, color: "#2B211F", fontSize: 14, lineHeight: 21 },
  savedNotice: { padding: 14, borderRadius: 12, backgroundColor: "#EDF4ED", gap: 5 }, savedTitle: { color: "#276A4B", fontSize: 14, fontWeight: "700", lineHeight: 21 },
  reference: { backgroundColor: "#F7F5F1", borderRadius: 10, padding: 12, gap: 4 }, referenceText: { color: "#2B211F", fontSize: 17, fontWeight: "700", lineHeight: 25 }, status: { fontSize: 11, fontWeight: "700", lineHeight: 18 },
  scores: { flexDirection: "row", flexWrap: "wrap", gap: 6 }, score: { minWidth: 42, minHeight: 44, padding: 8, borderRadius: 10, justifyContent: "center", alignItems: "center", backgroundColor: "#F7F5F1" },
  input: { minHeight: 105, borderWidth: 1, borderColor: "#EAE4DD", borderRadius: 12, padding: 12, fontSize: 14, lineHeight: 22, color: "#2B211F", textAlignVertical: "top" }
});
