import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Alert,
  BackHandler,
  Image,
  ImageBackground,
  Modal,
  type ImageSourcePropType,
  Linking,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  type StyleProp,
  Text,
  View,
  type ViewStyle
} from "react-native";
import { SafeAreaProvider, SafeAreaView as ClientSafeAreaView, initialWindowMetrics } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@features/auth/AuthProvider";
import { LoginScreen } from "@features/auth/LoginScreen";
import { syncAppUpdate } from "@services/updates/appUpdates";
import { getDisplayErrorMessage } from "@shared/errors";
import { groupTravelDocuments } from "@features/documents/documentGroups";
import { documentsApi } from "@features/documents/documentsApi";
import type { TravelDocument } from "@features/documents/types";
import { getTripDurationDays } from "@features/trips/tripDates";
import { getMapsDirectionsUrl } from "@features/trips/tripMaps";
import { tripsApi } from "@features/trips/tripsApi";
import type { Trip, TripCoordinates, TripRouteLeg, TripStatus } from "@features/trips/types";
import { buildWhatsAppUrl } from "@features/support/whatsapp";
import { env } from "@config/env";
import { agencyService } from "@features/trips/agencyService";
import { offlineTravel, permissionFailure } from "@features/trips/offlineTravel";
import { TravelerExperienceCard } from "@features/trips/TravelerExperienceCard";
import { getClientTripMoment, getClientTrips, isClientTripHistory } from "@features/trips/clientTrips";
import { availableTripDocuments, formatTravelDate, getTripSummary, goBackClient, initialNavigation, navigateClient, selectClientTrip, serviceKindByKey } from "@features/trips/clientExperience";
import { getVisibleServiceSections, type DetailSection } from "@features/trips/tripServices";
import { TripExperienceProvider, useTravelerExperience, useTripExperience } from "@features/trips/useTripExperience";

type AsyncState = {
  isLoading: boolean;
  error?: string;
};

type AppView =
  | "home"
  | "trips"
  | "documents"
  | "profile"
  | "details"
  | "service"
  | "support"
  | "destinations";

type ServiceItem = {
  key: string;
  icon: number;
  label: string;
};

type TripDetailTab = "services" | "itinerary" | "experience" | "documents";

const initialAsyncState: AsyncState = {
  isLoading: false
};

const colors = {
  wine: "#351B1A",
  burgundy: "#5A1B1A",
  gold: "#8C6B36",
  beige: "#F7F5F1",
  cream: "#FFFFFF",
  white: "#FFFFFF",
  ink: "#2B211F",
  muted: "#635750",
  line: "#EAE4DD",
  soft: "#F1ECE5",
  success: "#276A4B",
  danger: "#923B35"
};

const bottomNavHeight = 60;

const genericDestinationImage = require("../../assets/login-travel-photo.png");
const destinationImages = {
  "buenos-aires": require("../../assets/destinations/buenos-aires.jpg"),
  cancun: require("../../assets/destinations/cancun.jpg"),
  gramado: require("../../assets/destinations/gramado.jpg"),
  lisbon: require("../../assets/destinations/lisbon.jpg"),
  orlando: require("../../assets/destinations/orlando.jpg"),
  paris: require("../../assets/destinations/paris.jpg"),
  "rio-de-janeiro": require("../../assets/destinations/rio-de-janeiro.jpg"),
  rome: require("../../assets/destinations/rome.jpg"),
  santiago: require("../../assets/destinations/santiago.jpg")
} as const;
const icons = {
  document: require("../../assets/icons/document.png"),
  grid: require("../../assets/icons/grid.png"),
  heart: require("../../assets/icons/heart.png"),
  home: require("../../assets/icons/home.png"),
  hotel: require("../../assets/icons/hotel.png"),
  menu: require("../../assets/icons/menu.png"),
  plane: require("../../assets/icons/plane.png"),
  profile: require("../../assets/icons/profile.png"),
  shield: require("../../assets/icons/shield.png"),
  support: require("../../assets/icons/support.png"),
  transfer: require("../../assets/icons/transfer.png")
};

const serviceItems: ServiceItem[] = [
  { key: "air", icon: icons.plane, label: "Aéreo" },
  { key: "hotel", icon: icons.hotel, label: "Hotel" },
  { key: "transfer", icon: icons.transfer, label: "Transfer" },
  { key: "insurance", icon: icons.shield, label: "Seguro" },
  { key: "destinations", icon: icons.heart, label: "Roteiro" },
  { key: "documents", icon: icons.document, label: "Documentos" }
];

const bottomItems: Array<{ view: AppView; icon: number; label: string }> = [
  { view: "home", icon: icons.home, label: "Início" },
  { view: "trips", icon: icons.grid, label: "Viagens" },
  { view: "documents", icon: icons.document, label: "Documentos" },
  { view: "profile", icon: icons.profile, label: "Perfil" }
];

const formatDate = (value?: string, fallback = "A confirmar") => {
  return formatTravelDate(value, fallback);
};

const getGreetingName = (username?: string) => {
  const value = username?.trim();

  if (!value) return "viajante";
  if (value.includes("@")) return "viajante";
  return value.split(/\s+/)[0] || "viajante";
};

const formatTripPeriod = (trip: Trip) => {
  const start = trip.startDate ? formatDate(trip.startDate) : undefined;
  const end = trip.endDate ? formatDate(trip.endDate) : undefined;

  if (start && end) return start + " a " + end;
  if (start) return "A partir de " + start;
  if (end) return "Até " + end;
  return "Datas a confirmar";
};

const getStatusLabel = (status: TripStatus) => {
  const labels: Record<TripStatus, string> = {
    BLOCKED: "Pendente",
    CANCELLED: "Cancelada",
    COMPLETED: "Concluída",
    CONFIRMED: "Confirmada",
    DRAFT: "Em planejamento",
    IN_PROGRESS: "Em viagem"
  };

  return labels[status];
};

const getStatusColor = (status: TripStatus) => {
  if (status === "CONFIRMED" || status === "IN_PROGRESS") return colors.success;
  if (status === "CANCELLED") return colors.danger;
  if (status === "COMPLETED") return colors.muted;
  return colors.gold;
};

const normalizeDestinationText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const destinationImageRules: Array<{
  key: keyof typeof destinationImages;
  terms: string[];
}> = [
  { key: "lisbon", terms: ["lisboa", "lisbon", "portugal"] },
  { key: "rio-de-janeiro", terms: ["rio de janeiro", "rio -"] },
  { key: "gramado", terms: ["gramado", "serra gaucha"] },
  { key: "buenos-aires", terms: ["buenos aires", "argentina"] },
  { key: "rome", terms: ["roma", "rome", "italia", "italy"] },
  { key: "santiago", terms: ["santiago", "chile"] },
  { key: "paris", terms: ["paris", "franca", "france"] },
  { key: "cancun", terms: ["cancun", "mexico", "caribe"] },
  { key: "orlando", terms: ["orlando", "estados unidos", "florida", "usa"] }
];

const getDestinationImageKey = (trip: Trip): keyof typeof destinationImages | null => {
  const explicitKey = trip.destinationImageKey as keyof typeof destinationImages | undefined;

  if (explicitKey && destinationImages[explicitKey]) {
    return explicitKey;
  }

  const destination = normalizeDestinationText(`${trip.destination ?? ""} ${trip.title ?? ""}`);
  const rule = destinationImageRules.find(({ terms }) =>
    terms.some((term) => destination.includes(term))
  );

  return rule?.key ?? null;
};

const getDestinationImage = (trip: Trip): ImageSourcePropType => {
  if (trip.imageUrl?.startsWith("http")) {
    return { uri: trip.imageUrl };
  }

  const imageKey = getDestinationImageKey(trip);

  return imageKey ? destinationImages[imageKey] : genericDestinationImage;
};

const formatFileSize = (sizeBytes: number) => {
  if (sizeBytes >= 1024 * 1024) {
    return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  if (sizeBytes >= 1024) {
    return `${Math.ceil(sizeBytes / 1024)} KB`;
  }

  return `${sizeBytes} B`;
};

const getDocumentStatusLabel = (status: TravelDocument["status"]) => {
  const labels: Record<TravelDocument["status"], string> = {
    ARCHIVED: "Arquivado",
    AVAILABLE: "Disponível",
    PENDING_UPLOAD: "Pendente"
  };

  return labels[status];
};

const openWhatsAppMessage = async (message: string) => {
  if (env.demoMode) {
    Alert.alert("Atendimento de demonstração", "Na versão conectada, este botão abre a conversa com o consultor. Nenhuma mensagem foi enviada.");
    return;
  }
  if (!(agencyService.get().whatsappNumber || env.supportWhatsAppPhone).replace(/\D/g, "")) {
    Alert.alert("Atendimento", "O WhatsApp da agência ainda não foi publicado. Confira os outros canais de atendimento.");
    return;
  }
  const url = buildWhatsAppUrl({
    phoneNumber: agencyService.get().whatsappNumber || env.supportWhatsAppPhone,
    message
  });

  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert("Atendimento", "Não foi possível abrir o atendimento agora.");
  }
};

const openSupport = async () => {
  await openWhatsAppMessage("Olá, preciso de ajuda com minha viagem Casa Forte Turismo.");
};

const openContact = async (url: string) => {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert("Não foi possível abrir", "Tente novamente ou entre em contato com seu consultor.");
  }
};

const IconButton = ({
  icon,
  onPress,
  accessibilityLabel
}: {
  icon: number;
  onPress: () => void;
  accessibilityLabel: string;
}) => (
  <Pressable
    accessibilityLabel={accessibilityLabel}
    accessibilityRole="button"
    hitSlop={4}
    onPress={onPress}
    style={({ pressed }) => [styles.iconButton, pressed ? styles.pressed : undefined]}
  >
    <Image accessibilityIgnoresInvertColors resizeMode="contain" source={icon} style={styles.iconButtonImage} />
  </Pressable>
);

const ServiceCard = ({ item, onPress }: { item: ServiceItem; onPress: (item: ServiceItem) => void }) => {
  const { fontScale } = useWindowDimensions();
  return <Pressable accessibilityLabel={item.label + " da viagem"} accessibilityRole="button"
    onPress={() => onPress(item)}
    style={({ pressed }) => [styles.serviceCard, fontScale > 1.25 && { width: "47.8%" }, pressed && styles.pressed]}>
    <View style={styles.serviceIconWrap}><Image resizeMode="contain" source={item.icon} style={styles.serviceIconImage} /></View>
    <Text style={styles.serviceLabel}>{item.label}</Text>
  </Pressable>;
};

const DestinationTripCard = ({ trip, onOpenDetails }: { trip: Trip; onOpenDetails?: () => void }) => {
  const destination = trip.destination || trip.title || "Sua viagem";
  const duration = trip.startDate && trip.endDate ? getTripDurationDays(trip) : null;
  const content = <ImageBackground source={getDestinationImage(trip)} resizeMode="cover" style={styles.tripHeroImageWrap} imageStyle={styles.tripHeroImage}>
    <View style={styles.tripHeroShade} />
    <View style={styles.heroTopRow}>
      <View style={styles.heroStatus}><View style={[styles.statusDot, { backgroundColor: getStatusColor(trip.status) }]} /><Text style={styles.heroStatusText}>{getStatusLabel(trip.status)}</Text></View>
      {duration ? <Text style={styles.heroDuration}>{duration} {duration === 1 ? "dia" : "dias"}</Text> : null}
    </View>
    <View>
      <Text style={styles.tripHeroKicker}>{getClientTripMoment(trip)}</Text>
      <Text accessibilityRole="header" style={styles.tripHeroTitle}>{destination}</Text>
      <Text style={styles.tripHeroDate}>{formatTripPeriod(trip)}</Text>
    </View>
    <View style={styles.heroFooter}>
      <Text style={styles.heroOrigin}>{trip.origin ? "Saída de " + trip.origin : trip.title || "Sua viagem Casa Forte"}</Text>
      {onOpenDetails ? <Text style={styles.heroLink}>Ver detalhes →</Text> : null}
    </View>
  </ImageBackground>;
  return onOpenDetails ? <Pressable accessibilityLabel={"Ver detalhes da viagem para " + destination} accessibilityRole="button"
    onPress={onOpenDetails} style={({ pressed }) => [styles.tripHero, pressed && styles.pressed]}>{content}</Pressable>
    : <View style={styles.tripHero}>{content}</View>;
};

const TripContext = ({ trip }: { trip: Trip }) => <View style={styles.tripContext}>
  <Image source={getDestinationImage(trip)} style={styles.contextImage} />
  <View style={styles.contextText}><Text style={styles.contextTitle}>{trip.destination || trip.title || "Sua viagem"}</Text>
    <Text style={styles.summaryCaption}>{formatTripPeriod(trip)}</Text>
  </View>
  <View style={[styles.statusDot, { backgroundColor: getStatusColor(trip.status) }]} />
</View>;

const HelpCard = ({ onSupport }: { onSupport: () => void }) => (
  <View style={styles.helpCard}>
    <View style={styles.helpTextBlock}>
      <Text style={styles.helpTitle}>Precisa de ajuda?</Text>
      <Text style={styles.helpSubtitle}>Fale com seu consultor</Text>
      <Pressable
        accessibilityRole="button"
        hitSlop={4}
        onPress={onSupport}
        style={({ pressed }) => [styles.helpButton, pressed ? styles.pressed : undefined]}
      >
        <Text style={styles.helpButtonText}>Falar com especialista</Text>
      </Pressable>
    </View>
    <Pressable
      accessibilityLabel="Abrir atendimento"
      accessibilityRole="button"
      hitSlop={4}
      onPress={onSupport}
      style={({ pressed }) => [styles.whatsCircle, pressed ? styles.pressed : undefined]}
    >
      <Image accessibilityIgnoresInvertColors resizeMode="contain" source={icons.support} style={styles.whatsIconImage} />
    </Pressable>
  </View>
);

const StateCard = ({
  title,
  description,
  actionLabel,
  onAction,
  isError = false,
  icon
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  isError?: boolean;
  icon?: number;
}) => (
  <View style={styles.stateCard}>
    <View style={[styles.stateIconWrap, isError ? styles.stateIconWrapError : undefined]}>
      <Image
        accessibilityIgnoresInvertColors
        resizeMode="contain"
        source={icon ?? (isError ? icons.support : icons.plane)}
        style={[styles.stateIcon, isError ? styles.stateIconError : undefined]}
      />
    </View>
    <Text style={styles.stateTitle}>{title}</Text>
    <Text style={styles.stateDescription}>{description}</Text>
    {actionLabel && onAction ? (
      <Pressable
        accessibilityRole="button"
        hitSlop={4}
        onPress={onAction}
        style={({ pressed }) => [styles.stateAction, pressed ? styles.pressed : undefined]}
      >
        <Text style={styles.stateActionText}>{actionLabel}</Text>
      </Pressable>
    ) : null}
  </View>
);

const BottomNavigation = ({
  activeView,
  onNavigate
}: {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
}) => {
  return (
    <View accessibilityRole="tablist" accessibilityLabel="Navegação principal" style={styles.bottomNav}>
      {bottomItems.map((item) => {
        const isActive = activeView === item.view;

        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: isActive }}
            hitSlop={2}
            key={item.label}
            onPress={() => onNavigate(item.view)}
            style={[styles.bottomNavItem, isActive && styles.bottomNavItemActive]}
          >
            <Image
              resizeMode="contain"
              source={item.icon}
              style={[styles.bottomIconImage, isActive ? styles.bottomIconImageActive : undefined]}
            />
            <Text style={[styles.bottomLabel, isActive ? styles.bottomLabelActive : undefined]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const DetailCard = ({ section }: { section: DetailSection }) => section.rows.length > 0 ? (
  <View style={styles.detailCard}>
    <Text style={styles.detailCardTitle}>{section.title}</Text>
    {section.rows.map((row, index) => (
      <View key={`${section.title}-${row.label}-${index}`} style={styles.detailRow}>
        <Text style={styles.detailLabel}>{row.label}</Text>
        <Text selectable style={styles.detailValue}>{row.value}</Text>
      </View>
    ))}
  </View>
) : null;

const DocumentList = ({
  documents,
  isLoading,
  activeDownloadId,
  onDownload
}: {
  documents: TravelDocument[];
  isLoading: boolean;
  activeDownloadId: string | null;
  onDownload: (document: TravelDocument) => void;
}) => {
  if (documents.length === 0) {
    if (isLoading) {
      return (
        <View style={styles.loadingInline}>
          <ActivityIndicator color={colors.burgundy} />
          <Text style={styles.loadingInlineText}>Carregando documentos...</Text>
        </View>
      );
    }

    return (
      <StateCard
        description="Quando os documentos da viagem forem enviados, eles aparecerão aqui."
        icon={icons.document}
        title="Nenhum documento disponível"
      />
    );
  }

  const groupedDocuments = groupTravelDocuments(documents);

  const renderDocumentRow = (document: TravelDocument, label?: string) => (
    <Pressable
      accessibilityLabel={"Abrir documento " + document.fileName}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(activeDownloadId) }}
      disabled={Boolean(activeDownloadId)}
      key={document.documentId}
      onPress={() => onDownload(document)}
      style={styles.documentRow}
    >
      <View style={styles.documentText}>
        {label ? <Text style={styles.detailLabel}>{label}</Text> : null}
        <Text style={styles.documentFileName}>
          {document.fileName}
        </Text>
        <Text style={styles.summaryCaption}>
          PDF · {getDocumentStatusLabel(document.status)} ·{" "}
          {formatFileSize(document.sizeBytes)}
        </Text>
      </View>
      <Text style={styles.documentAction}>
        {activeDownloadId === document.documentId ? "Abrindo…" : "Abrir"}
      </Text>
    </Pressable>
  );

  return (
    <View style={styles.documentFallback}>
      <Text style={styles.documentSectionTitle}>Documentos da viagem</Text>
      {groupedDocuments.required.flatMap(({ category, documents: categoryDocuments }) =>
        categoryDocuments.map((document) => renderDocumentRow(document, category.label))
      )}

      {groupedDocuments.otherDocuments.length > 0 ? (
        <>
          <Text style={[styles.documentSectionTitle, styles.documentSectionSpacing]}>
            Outros documentos
          </Text>
          {groupedDocuments.otherDocuments.map((document) => renderDocumentRow(document))}
        </>
      ) : null}
    </View>
  );
};

const ScreenHeader = ({
  title,
  onBack
}: {
  title: string;
  onBack: () => void;
}) => (
  <View style={styles.detailsHeader}>
    <Pressable
      accessibilityLabel="Voltar à tela anterior"
      accessibilityRole="button"
      hitSlop={4}
      onPress={onBack}
      style={styles.backButton}
    >
      <Text style={styles.backButtonText}>Voltar</Text>
    </Pressable>
    <Text style={styles.detailsHeaderTitle}>{title}</Text>
  </View>
);

const SecondaryScreen = ({ title, onBack, children, header, refreshing = false, onRefresh }: {
  title: string; onBack: () => void; children: React.ReactNode; header?: React.ReactNode;
  refreshing?: boolean; onRefresh?: () => void;
}) => <View style={styles.secondaryScreen}>
  <View style={styles.secondaryHeader}><ScreenHeader title={title} onBack={onBack} />{header}</View>
  <ScrollView contentContainerStyle={styles.detailsContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    showsVerticalScrollIndicator={false} refreshControl={onRefresh ? <RefreshControl colors={[colors.burgundy]}
      tintColor={colors.burgundy} refreshing={refreshing} onRefresh={onRefresh} /> : undefined}>
    {children}
  </ScrollView>
</View>;

const TripSelector = ({ trips, selectedTrip, onSelect, showPeriod = false }: { trips: Trip[]; selectedTrip: Trip | null; onSelect: (tripId: string) => void; showPeriod?: boolean }) => {
  const [open, setOpen] = useState(false);
  if (!selectedTrip) return null;
  return <View style={styles.tripSelector}>
    {trips.length > 1 ? <Pressable accessibilityRole="button" accessibilityLabel="Trocar viagem" accessibilityState={{ expanded: open }}
      onPress={() => setOpen(true)} style={styles.selectionButton}>
      <View style={styles.contextText}><Text style={styles.selectionCaption}>VIAGEM SELECIONADA</Text><Text style={styles.selectionTitle}>{selectedTrip.destination || selectedTrip.title || "Sua viagem"}</Text>{showPeriod ? <Text style={styles.summaryCaption}>{formatTripPeriod(selectedTrip)}</Text> : null}</View>
      <Text style={styles.selectionAction}>Trocar⌄</Text>
    </Pressable> : <TripContext trip={selectedTrip} />}
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={styles.modalOverlay}>
        <Pressable accessible={false} onPress={() => setOpen(false)} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={styles.selectionSheet}>
          <View style={styles.selectionSheetHeader}><View style={styles.contextText}>
            <Text accessibilityRole="header" style={styles.selectionSheetTitle}>Escolha sua viagem</Text><Text style={styles.summaryCaption}>Todos os detalhes acompanham sua escolha.</Text>
          </View><Pressable accessibilityRole="button" accessibilityLabel="Fechar seleção de viagem" onPress={() => setOpen(false)} style={styles.closeButton}><Text style={styles.closeText}>×</Text></Pressable></View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.selectionList}>
            {trips.map((trip) => {
              const selected = trip.tripId === selectedTrip.tripId;
              return <Pressable key={trip.tripId} accessibilityRole="radio" accessibilityLabel={"Selecionar " + (trip.destination || trip.title || "viagem")}
                accessibilityState={{ checked: selected }} onPress={() => { onSelect(trip.tripId); setOpen(false); }}
                style={[styles.selectionRow, selected && styles.selectionRowActive]}>
                <Image source={getDestinationImage(trip)} style={styles.selectionImage} />
                <View style={styles.contextText}><Text style={styles.contextTitle}>{trip.destination || trip.title || "Sua viagem"}</Text>
                  <Text style={styles.summaryCaption}>{formatTripPeriod(trip)}</Text><Text style={[styles.selectionStatus, { color: getStatusColor(trip.status) }]}>{getStatusLabel(trip.status)}</Text>
                </View><View style={[styles.radioCircle, selected && styles.radioCircleActive]}>{selected ? <Text style={styles.radioCheck}>✓</Text> : null}</View>
              </Pressable>;
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  </View>;
};

const TripDetailsScreen = ({
  trip,
  documents,
  documentsState,
  activeDownloadId,
  onBack,
  onDownload,
  onRetryDocuments,
  scope,
  section,
  onSectionChange
}: {
  trip: Trip;
  documents: TravelDocument[];
  documentsState: AsyncState;
  activeDownloadId: string | null;
  onBack: () => void;
  onDownload: (document: TravelDocument) => void;
  onRetryDocuments: () => void;
  scope: string;
  section: TripDetailTab;
  onSectionChange: (section: TripDetailTab) => void;
}) => {
  const resource = useTravelerExperience();
  const sections = Object.values(getVisibleServiceSections(trip, resource.experience))
    .filter((section) => section.rows.length > 0);

  return <SecondaryScreen title="Detalhes da viagem" onBack={onBack}
    refreshing={resource.loading || documentsState.isLoading} onRefresh={() => { void resource.refresh(); onRetryDocuments(); }}
    header={<View accessibilityRole="tablist" accessibilityLabel="Informações da viagem" style={styles.detailTabs}>
        {([
          ["services", "Serviços"],
          ["itinerary", "Roteiro"],
          ["experience", "Preparativos"],
          ["documents", "Documentos"]
        ] as const).map(([key, label]) => (
          <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: section === key }}
            onPress={() => onSectionChange(key)} style={[styles.detailTab, section === key && styles.detailTabActive]}>
            <Text style={[styles.detailTabText, section === key && styles.tripChoiceTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>}>
    <TripContext trip={trip} />
    {section === "itinerary" ? <>
        <TravelerExperienceCard documents={[]} scope={scope} trip={trip} section="itinerary" />
        <TripRouteContent trip={trip} onSupport={openSupport} />
      </> : null}
      {section === "experience" ? env.authProvider === "local" ?
        <>
          {documentsState.error ? <StateCard title="Atualize seus documentos" description={documentsState.error} actionLabel="Tentar novamente" onAction={onRetryDocuments} isError /> : null}
          <TravelerExperienceCard documents={documents} documentsReady={!documentsState.isLoading && !documentsState.error} scope={scope} trip={trip} section="preparation" />
        </> :
        <StateCard title="Preparativos da viagem" description="Confira seus documentos e serviços antes de viajar. Seu consultor pode ajudar com os próximos passos." actionLabel="Falar com consultor" onAction={openSupport} /> : null}

      {section === "services" ? <>
        <Text style={styles.screenSubtitle}>Reservas e informações organizadas pela sua equipe de viagem.</Text>
        <TravelerExperienceCard documents={documents} scope={scope} trip={trip} section="services" hasLegacyServices={sections.length > 0} />
        {sections.map((item) => <DetailCard key={item.title} section={item} />)}
        {!sections.length && env.authProvider !== "local" ? <StateCard title="Estamos preparando sua viagem" description="As informações dos seus serviços aparecerão aqui quando forem publicadas pela equipe." /> : null}
        <HelpCard onSupport={openSupport} />
      </> : null}

      {section === "documents" ? <View style={styles.detailCard}>
        <View style={styles.documentHeader}>
          <Text style={styles.detailCardTitle}>Documentos</Text>
          {documentsState.isLoading ? <ActivityIndicator color={colors.burgundy} /> : null}
        </View>
        {documentsState.error ? (
          <StateCard
            actionLabel="Tentar novamente"
            description={documentsState.error}
            icon={icons.document}
            isError
            onAction={onRetryDocuments}
            title="Não foi possível carregar os documentos"
          />
        ) : (
          <DocumentList
            activeDownloadId={activeDownloadId}
            documents={documents}
            isLoading={documentsState.isLoading}
            onDownload={onDownload}
          />
        )}
      </View> : null}
    </SecondaryScreen>;
};

const ServiceScreen = ({
  service,
  trip,
  scope,
  onBack,
}: {
  service: ServiceItem;
  trip: Trip;
  scope: string;
  onBack: () => void;
}) => {
  const resource = useTravelerExperience();
  const section = getVisibleServiceSections(trip, resource.experience)[service.key] ?? {
    title: service.label,
    rows: []
  };

  return (
    <SecondaryScreen title={service.label} onBack={onBack}>

      <TripContext trip={trip} />
      <TravelerExperienceCard documents={[]} scope={scope} trip={trip} section="services"
        serviceKind={serviceKindByKey[service.key]} hasLegacyServices={section.rows.length > 0} />
      {section.rows.length > 0 ? (
        <DetailCard section={section} />
      ) : env.authProvider !== "local" ? (
        <StateCard
          description="Os dados desse serviço aparecerão aqui quando forem publicados pela equipe da agência."
          icon={service.icon}
          title="Informações ainda não disponíveis"
        />
      ) : null}
      <HelpCard onSupport={openSupport} />
    </SecondaryScreen>
  );
};

const TripMapDestination = ({ coordinates, destination, children, style }: {
  coordinates: TripCoordinates;
  destination: string;
  children: React.ReactNode;
  style: StyleProp<ViewStyle>;
}) => {
  const url = getMapsDirectionsUrl(coordinates);
  if (!url) return (
    <View style={style}>
      {children}
      <Text style={styles.destinationCoordinates}>Localização a confirmar</Text>
    </View>
  );

  const openRoute = async () => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Não foi possível abrir a rota", "Tente novamente ou entre em contato com seu consultor.");
    }
  };

  return (
    <Pressable
      accessibilityLabel={`Traçar rota até ${destination} no Google Maps`}
      accessibilityRole="link"
      hitSlop={2}
      onPress={() => void openRoute()}
      style={({ pressed }) => [style, pressed && styles.pressed]}
    >
      {children}
      <View style={styles.destinationMapButton}>
        <Text style={styles.destinationMapButtonText}>Traçar rota no Maps</Text>
      </View>
    </Pressable>
  );
};

const routeTransportLabels: Record<TripRouteLeg["transport"], string> = {
  FLIGHT: "Avião",
  CAR: "Carro",
  BUS: "Ônibus",
  TRAIN: "Trem",
  BOAT: "Barco",
  OTHER: "Outro"
};

const TouristDestinationsScreen = ({
  trip,
  scope,
  onBack,
  onSupport,
}: {
  trip: Trip;
  scope: string;
  onBack: () => void;
  onSupport: () => void;
}) => (
  <SecondaryScreen title="Roteiro" onBack={onBack}>

    <TripContext trip={trip} />
    <TravelerExperienceCard key={trip.tripId} documents={[]} scope={scope} trip={trip} section="itinerary" />
    <TripRouteContent trip={trip} onSupport={onSupport} />
  </SecondaryScreen>
);

const TripRouteContent = ({ trip, onSupport }: { trip: Trip; onSupport: () => void }) => {
  const destinations = trip.touristDestinations ?? [];
  const routeLegs = trip.routeLegs ?? [];

  return (
    <>
      {routeLegs.length ? (
        <View style={styles.detailCard}>
          <Text accessibilityRole="header" style={styles.detailCardTitle}>Rota da viagem</Text>
          {routeLegs.map((leg, index) => (
            <TripMapDestination coordinates={leg} destination={leg.destination} key={leg.legId} style={styles.detailRow}>
              <Text style={styles.detailLabel}>Trecho {index + 1} · {routeTransportLabels[leg.transport]}</Text>
              <Text style={styles.detailValue}>{leg.origin} → {leg.destination}</Text>
              {leg.date || leg.time ? (
                <Text style={styles.destinationIntro}>{[leg.date ? formatDate(leg.date) : undefined, leg.time].filter(Boolean).join(" · ")}</Text>
              ) : null}
            </TripMapDestination>
          ))}
        </View>
      ) : null}
      <View style={styles.detailCard}>
        <Text style={styles.detailCardTitle}>Lugares para conhecer</Text>
        <Text style={styles.destinationIntro}>
          Sugestões da sua equipe para aproveitar o destino.
        </Text>
      </View>

      {destinations.length === 0 ? (
        <StateCard
          actionLabel="Falar com um consultor"
          description="Os lugares sugeridos e seus endereços aparecerão aqui quando estiverem disponíveis para sua viagem."
          icon={icons.grid}
          onAction={onSupport}
          title="Novos lugares estão a caminho"
        />
      ) : (
        destinations.map((destination, index) => (
          <TripMapDestination coordinates={destination} destination={destination.name} key={destination.destinationId} style={styles.destinationCard}>
            <View style={styles.destinationHeading}>
              <View style={styles.destinationNumber}>
                <Text style={styles.destinationNumberText}>{index + 1}</Text>
              </View>
              <Text style={styles.destinationName}>{destination.name}</Text>
            </View>
            <Text style={styles.detailLabel}>Endereço</Text>
            <Text style={styles.detailValue}>{destination.address}</Text>
          </TripMapDestination>
        ))
      )}
    </>
  );
};

const TripsScreen = ({
  trips,
  tripsState,
  selectedTripId,
  onSelectTrip,
  onOpenDetails,
  onRefresh,
  onSupport,
  filter,
  onFilter,
}: {
  trips: Trip[];
  tripsState: AsyncState;
  selectedTripId: string | null;
  onSelectTrip: (tripId: string) => void;
  onOpenDetails: () => void;
  onRefresh: () => Promise<void>;
  onSupport: () => void;
  filter: "upcoming" | "history";
  onFilter: (filter: "upcoming" | "history") => void;
}) => {
  const upcoming = trips.filter((trip) => !isClientTripHistory(trip));
  const history = trips.filter((trip) => isClientTripHistory(trip));
  const visibleTrips = filter === "upcoming" ? upcoming : history;
  return (
  <ScrollView
    contentContainerStyle={styles.dashboardContent}
    refreshControl={
      <RefreshControl
        colors={[colors.burgundy]}
        onRefresh={onRefresh}
        refreshing={tripsState.isLoading}
        tintColor={colors.burgundy}
      />
    }
    showsVerticalScrollIndicator={false}
  >
    <Text style={styles.screenTitle}>Minhas Viagens</Text>
    <Text style={styles.screenSubtitle}>Suas próximas experiências e as viagens que já viraram lembrança.</Text>
    <View accessibilityRole="tablist" accessibilityLabel="Filtrar viagens" style={styles.tripFilters}>
      {([
        ["upcoming", "Atuais e próximas", upcoming.length],
        ["history", "Histórico", history.length]
      ] as const).map(([key, label, count]) => (
        <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: filter === key }}
          onPress={() => onFilter(key)} style={[styles.tripFilter, filter === key && styles.tripFilterActive]}>
          <Text style={[styles.tripFilterText, filter === key && styles.tripFilterTextActive]}>{label} · {count}</Text>
        </Pressable>
      ))}
    </View>
    {tripsState.error ? (
      <StateCard
        actionLabel="Tentar novamente"
        description={tripsState.error}
        isError
        onAction={onRefresh}
        title="Não foi possível carregar suas viagens"
      />
    ) : null}
    {tripsState.isLoading && trips.length === 0 ? (
      <View style={styles.loadingInline}>
        <ActivityIndicator color={colors.burgundy} />
        <Text style={styles.loadingInlineText}>Carregando suas viagens…</Text>
      </View>
    ) : null}
    {!tripsState.isLoading && !tripsState.error && trips.length === 0 ? (
      <StateCard
        actionLabel="Falar com um consultor"
        description="Quando uma viagem for cadastrada para você, os detalhes e as datas aparecerão aqui."
        onAction={onSupport}
        title="Você ainda não tem viagens"
      />
    ) : null}
    {!tripsState.isLoading && !tripsState.error && trips.length > 0 && visibleTrips.length === 0 ? (
      <StateCard
        title={filter === "history" ? "Suas lembranças ficam aqui" : "Vamos planejar sua próxima viagem?"}
        description={filter === "history" ? "As viagens concluídas aparecerão no seu histórico." : "Você pode rever seu histórico ou conversar com a equipe sobre um novo destino."}
        actionLabel={filter === "upcoming" ? history.length ? "Ver histórico" : "Falar com a equipe" : undefined}
        onAction={filter === "upcoming" ? history.length ? () => onFilter("history") : onSupport : undefined}
      />
    ) : null}
    {visibleTrips.map((trip) => {
      const isSelected = trip.tripId === selectedTripId;
      const durationDays =
        trip.startDate && trip.endDate ? getTripDurationDays(trip) : undefined;
      const durationText = durationDays === 1 ? "dia" : "dias";

      return (
        <Pressable
          accessibilityLabel={"Abrir viagem " + (trip.destination ?? trip.title ?? "Viagem")}
          accessibilityRole="button"
          accessibilityState={{ selected: isSelected }}
          hitSlop={2}
          key={trip.tripId}
          onPress={() => {
            onSelectTrip(trip.tripId);
            onOpenDetails();
          }}
          style={[styles.listCard, isSelected ? styles.listCardActive : undefined]}
        >
          <View style={styles.listCardHeader}>
            <Image accessibilityIgnoresInvertColors source={getDestinationImage(trip)} resizeMode="cover" style={styles.listThumbnail} />
            <View style={styles.listTextBlock}>
              <Text style={styles.listTitle}>{trip.destination ?? trip.title ?? "Viagem"}</Text>
              <Text style={styles.listSubtitle}>{formatTripPeriod(trip)}</Text>
            </View>
            {durationDays ? (
              <View style={styles.listDaysPill}>
                <Text style={styles.listDaysNumber}>{durationDays}</Text>
                <Text style={styles.listDaysText}>{durationText}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.listCardFooter}>
            <Text style={[styles.listStatus, { color: getStatusColor(trip.status) }]}>{getStatusLabel(trip.status)}</Text>
            <Text style={styles.listOpenText}>Ver viagem →</Text>
          </View>
        </Pressable>
      );
    })}
  </ScrollView>
  );
};

const DocumentsScreen = ({ documents, documentsState, tripsState, activeDownloadId, selectedTrip, trips, onSelectTrip, onDownload, onRefresh }: {
  documents: TravelDocument[]; documentsState: AsyncState; tripsState: AsyncState; activeDownloadId: string | null;
  selectedTrip: Trip | null; trips: Trip[]; onSelectTrip: (tripId: string) => void;
  onDownload: (document: TravelDocument) => void; onRefresh: () => void;
}) => {
  const [search, setSearch] = useState("");
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  const filtered = documents.filter((document) => normalize(document.fileName + " " + (document.documentType ?? "")).includes(normalize(search.trim())));
  return <ScrollView contentContainerStyle={styles.dashboardContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    showsVerticalScrollIndicator={false} refreshControl={<RefreshControl colors={[colors.burgundy]} onRefresh={onRefresh}
      refreshing={documentsState.isLoading || (!selectedTrip && tripsState.isLoading)} tintColor={colors.burgundy} />}>
    <Text accessibilityRole="header" style={styles.screenTitle}>Documentos</Text>
    <Text style={styles.screenSubtitle}>Vouchers e arquivos para viajar com tranquilidade.</Text>
    <TripSelector trips={trips} selectedTrip={selectedTrip} onSelect={(id) => { setSearch(""); onSelectTrip(id); }} showPeriod />
    {documents.length > 0 ? <View style={styles.searchField}>
      <Image source={icons.document} style={styles.summaryIcon} />
      <TextInput accessibilityLabel="Buscar documento" placeholder="Buscar por nome ou tipo" placeholderTextColor={colors.muted}
        value={search} onChangeText={setSearch} style={styles.searchInput} returnKeyType="search" />
      {search ? <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => setSearch("")} style={styles.closeButton}><Text style={styles.closeText}>×</Text></Pressable> : null}
    </View> : null}
    {documentsState.error ? <StateCard title="Não foi possível consultar os documentos" description={documentsState.error} actionLabel="Tentar novamente" onAction={onRefresh} icon={icons.document} isError />
      : !selectedTrip && tripsState.error ? <StateCard title="Não foi possível consultar suas viagens" description={tripsState.error} actionLabel="Tentar novamente" onAction={onRefresh} isError />
      : !selectedTrip && !tripsState.isLoading ? <StateCard title="Seus documentos estarão aqui" description="Escolha sua próxima viagem com a equipe. Os arquivos publicados aparecerão neste espaço." icon={icons.document} />
      : search.trim() && !filtered.length ? <StateCard title="Nenhum arquivo encontrado" description="Tente outro nome ou limpe a busca para ver todos os arquivos." actionLabel="Limpar busca" onAction={() => setSearch("")} icon={icons.document} />
      : <DocumentList documents={filtered} isLoading={documentsState.isLoading || tripsState.isLoading} activeDownloadId={activeDownloadId} onDownload={onDownload} />}
  </ScrollView>;
};

const ProfileScreen = ({
  username,
  onSupport,
  onSignOut,
}: {
  username?: string;
  onSupport: () => void;
  onSignOut: () => void;
}) => {
  const accountEmail = username?.trim();
  const initial = (accountEmail?.charAt(0) || "C").toLocaleUpperCase("pt-BR");
  const agency = agencyService.get();

  return (
    <ScrollView
      contentContainerStyle={styles.dashboardContent}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.screenTitle}>Perfil</Text>
      <View style={styles.profileCard}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>{initial}</Text>
        </View>
        <Text style={styles.profileName}>{accountEmail && !accountEmail.includes("@") ? accountEmail : "Minha conta"}</Text>
        {accountEmail?.includes("@") ? <Text selectable style={styles.profileEmail}>{accountEmail}</Text> : null}
        <Text style={styles.summaryCaption}>Seu espaço de viajante</Text>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailCardTitle}>{agency.companyName}</Text>
        <Text style={styles.screenSubtitle}>{agency.about || "Sua equipe de viagem, do planejamento até a volta para casa."}</Text>
        <Text style={styles.summaryCaption}>As informações da sua viagem são organizadas pela agência. Para atualizar seus dados, fale com o atendimento.</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        hitSlop={4}
        onPress={onSupport}
        style={({ pressed }) => [styles.profileAction, pressed ? styles.pressed : undefined]}
      >
        <Text style={styles.profileActionText}>Falar com atendimento</Text>
      </Pressable>
      {/^https:\/\//i.test(agency.privacyUrl || env.privacyPolicyUrl) ? (
        <Pressable accessibilityRole="link" onPress={() => void openContact(agency.privacyUrl || env.privacyPolicyUrl)} style={styles.profileAction}>
          <Text style={styles.profileActionText}>Política de privacidade ↗</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        hitSlop={4}
        onPress={onSignOut}
        style={({ pressed }) => [styles.signOutButton, pressed ? styles.pressed : undefined]}
      >
        <Text style={styles.signOutButtonText}>Sair da conta</Text>
      </Pressable>
    </ScrollView>
  );
};

const SupportScreen = ({ onBack }: { onBack: () => void }) => {
  const agency = agencyService.get();
  return (
  <SecondaryScreen title="Atendimento" onBack={onBack}>

    <HelpCard onSupport={openSupport} />
    <View style={styles.detailCard}>
      <Text style={styles.detailCardTitle}>{agency.supportName || "Sua equipe de viagem"}</Text>
      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>WhatsApp</Text>
        <Text style={styles.detailValue}>{env.demoMode ? "Atendimento de demonstração" : agency.whatsappNumber || env.supportWhatsAppPhone ? "Converse com a equipe pelo botão acima" : "Contato ainda não publicado"}</Text>
      </View>
      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>Atendimento</Text>
        <Text style={styles.detailValue}>Acompanhamento antes e durante a viagem. Os horários e as informações dos serviços são publicados pela equipe.</Text>
      </View>
      {agency.supportPhone ? <Pressable accessibilityRole="link" accessibilityLabel="Ligar para o atendimento"
        onPress={() => void openContact(`tel:${agency.supportPhone.replace(/[^\d+]/g, "")}`)} style={styles.profileAction}>
        <Text style={styles.detailLabel}>Telefone</Text>
        <Text selectable style={styles.profileActionText}>{agency.supportPhone}</Text>
      </Pressable> : null}
      {agency.supportEmail ? <Pressable accessibilityRole="link" accessibilityLabel="Enviar e-mail para o atendimento"
        onPress={() => void openContact(`mailto:${agency.supportEmail}`)} style={styles.profileAction}>
        <Text style={styles.detailLabel}>E-mail</Text>
        <Text selectable style={styles.profileActionText}>{agency.supportEmail}</Text>
      </Pressable> : null}
    </View>
  </SecondaryScreen>
  );
};

const DashboardHome = ({ trip, trips, documents, documentsState, tripState, onSelectTrip, onOpenDetails, onSelectService, onSupport, onOpenPreparations, onRefresh }: {
  trip: Trip | null; trips: Trip[]; documents: TravelDocument[]; documentsState: AsyncState; tripState: AsyncState;
  onSelectTrip: (tripId: string) => void; onOpenDetails: () => void; onSelectService: (service: ServiceItem) => void;
  onSupport: () => void; onOpenPreparations: () => void; onRefresh: () => Promise<void>;
}) => {
  const auth = useAuth();
  const { experience } = useTravelerExperience();
  const summary = trip ? getTripSummary(trip, experience) : null;
  const unread = experience?.notifications.filter((item) => !item.readAt).length ?? 0;
  return <ScrollView contentContainerStyle={styles.dashboardContent} showsVerticalScrollIndicator={false}
    refreshControl={<RefreshControl colors={[colors.burgundy]} refreshing={tripState.isLoading} tintColor={colors.burgundy} onRefresh={onRefresh} />}>
    <View style={styles.homeHeading}><Text accessibilityRole="header" style={styles.homeTitle}>Olá, {getGreetingName(auth.username)}</Text>
      <Text style={styles.homeCaption}>{trip ? "Vamos aproveitar cada momento." : "Seu próximo destino começa aqui."}</Text>
    </View>
    {tripState.error ? <StateCard title="Não foi possível consultar suas viagens" description={tripState.error} actionLabel="Tentar novamente" onAction={() => void onRefresh()} isError /> : null}
    {tripState.isLoading && !trip ? <View style={styles.loadingInline}><ActivityIndicator color={colors.burgundy} /><Text style={styles.loadingInlineText}>Carregando suas viagens…</Text></View> : null}
    {!tripState.isLoading && !tripState.error && !trip ? <StateCard title="Vamos planejar sua próxima viagem?" description="Quando a equipe publicar sua viagem, os detalhes e documentos aparecerão aqui." actionLabel="Falar com a equipe" onAction={onSupport} /> : null}
    {trip && summary ? <>
      {trips.length > 1 ? <TripSelector trips={trips} selectedTrip={trip} onSelect={onSelectTrip} /> : null}
      <DestinationTripCard onOpenDetails={onOpenDetails} trip={trip} />
      <View style={styles.travelSummary}>
        <Pressable accessibilityRole="button" accessibilityLabel={"Consultar " + summary.label.toLowerCase()}
          onPress={() => onSelectService(serviceItems.find((item) => item.key === summary.service) ?? serviceItems[0])}
          style={({ pressed }) => [styles.summaryItem, pressed && styles.pressed]}>
          <View style={styles.summaryHeader}><Image source={summary.service === "hotel" ? icons.hotel : summary.service === "destinations" ? icons.heart : icons.plane} style={styles.summaryIcon} /><Text style={styles.summaryLabel}>{summary.label}</Text></View>
          <Text numberOfLines={2} style={styles.summaryValue}>{summary.value}</Text><Text style={styles.summaryCaption}>{summary.caption}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Consultar documentos da viagem" onPress={() => onSelectService(serviceItems[5])}
          style={({ pressed }) => [styles.summaryItem, pressed && styles.pressed]}>
          <View style={styles.summaryHeader}><Image source={icons.document} style={styles.summaryIcon} /><Text style={styles.summaryLabel}>Documentos</Text></View>
          <Text style={styles.summaryValue}>{documentsState.isLoading ? "Consultando…" : documentsState.error ? "Tentar novamente" : documents.length + (documents.length === 1 ? " arquivo" : " arquivos")}</Text>
          <Text style={styles.summaryCaption}>{documentsState.error ? "Toque para atualizar" : "Vouchers e PDFs →"}</Text>
        </Pressable>
      </View>
      <Text accessibilityRole="header" style={styles.sectionTitle}>Sua viagem organizada</Text>
      <View style={styles.serviceGrid}>{serviceItems.map((item) => <ServiceCard item={item} key={item.key} onPress={onSelectService} />)}</View>
      <Pressable accessibilityRole="button" onPress={onOpenPreparations} style={({ pressed }) => [styles.preparationCard, pressed && styles.pressed]}>
        <View style={styles.serviceIconWrap}><Image source={icons.shield} style={styles.serviceIconImage} /></View>
        <View style={styles.preparationText}><Text style={styles.preparationTitle}>{isClientTripHistory(trip) ? "Sua experiência de viagem" : "Cuide dos últimos detalhes"}</Text>
          <Text style={styles.summaryCaption}>{unread ? unread + (unread === 1 ? " aviso da equipe · " : " avisos da equipe · ") : ""}{env.authProvider === "local" ? "Checklist, avisos e cópia offline" : "Documentos e informações da viagem"}</Text>
        </View><Text style={styles.preparationArrow}>›</Text>
      </Pressable>
    </> : null}
    <HelpCard onSupport={onSupport} />
  </ScrollView>;
};

const Dashboard = () => {
  const auth = useAuth();
  const [navigation, setNavigation] = useState(initialNavigation);
  const view = navigation.page;
  const [selectedService, setSelectedService] = useState<ServiceItem>(serviceItems[0]);
  const [detailSection, setDetailSection] = useState<TripDetailTab>("services");
  const [tripFilter, setTripFilter] = useState<"upcoming" | "history">("upcoming");
  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [tripState, setTripState] = useState<AsyncState>({ isLoading: true });
  const [offlineMode, setOfflineMode] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [documentData, setDocumentData] = useState<{ tripId: string; documents: TravelDocument[]; isLoading: boolean; error?: string; offline?: boolean }>({ tripId: "", documents: [], isLoading: false });
  const [activeDownloadId, setActiveDownloadId] = useState<string | null>(null);
  const documentRevision = useRef(0);
  const tripRevision = useRef(0);
  const downloadRevision = useRef(0);
  const downloadLock = useRef(false);
  const refreshLock = useRef(false);
  const selection = useRef<string | null>(null);
  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;

  const displayTrips = useMemo(() => getClientTrips(trips), [trips]);
  const selectedTrip = selectClientTrip(displayTrips, selectedTripId);
  selection.current = selectedTrip?.tripId ?? null;
  const experience = useTripExperience(selectedTrip, auth.userId ?? "");
  const documents = documentData.tripId === selectedTrip?.tripId ? documentData.documents : [];
  const documentsState: AsyncState = selectedTrip && documentData.tripId !== selectedTrip.tripId
    ? { isLoading: true } : { isLoading: documentData.isLoading, error: documentData.error };
  const navigate = useCallback((page: AppView) => setNavigation((current) => navigateClient(current, page)), []);
  const goBack = useCallback(() => setNavigation((current) => goBackClient(current)), []);

  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      if (view === "home") return false;
      goBack();
      return true;
    });
    return () => handler.remove();
  }, [view, goBack]);

  useEffect(() => () => {
    documentRevision.current += 1;
    tripRevision.current += 1;
    downloadRevision.current += 1;
  }, []);

  const selectTrip = (tripId: string) => {
    if (!displayTrips.some((trip) => trip.tripId === tripId) || selection.current === tripId) return;
    documentRevision.current += 1;
    downloadRevision.current += 1;
    downloadLock.current = false;
    selection.current = tripId;
    setActiveDownloadId(null);
    setDocumentData({ tripId, documents: [], isLoading: true });
    setSelectedTripId(tripId);
    setTripFilter(isClientTripHistory(displayTrips.find((trip) => trip.tripId === tripId)!) ? "history" : "upcoming");
    setDetailSection("services");
  };

  const loadDocuments = useCallback(async (tripId: string) => {
    const revision = ++documentRevision.current;
    const active = () => revision === documentRevision.current && selection.current === tripId;
    setDocumentData({ tripId, documents: [], isLoading: true });
    try {
      const result = availableTripDocuments(await documentsApi.listForTrip(tripId), tripId);
      if (active()) setDocumentData({ tripId, documents: result, isLoading: false });
    } catch (failure) {
      if (!active()) return;
      const saved = auth.userId && !permissionFailure(failure)
        ? (await offlineTravel.list(auth.userId).catch(() => [])).find((item) => item.trip.tripId === tripId) : undefined;
      if (!active()) return;
      setDocumentData(saved
        ? { tripId, documents: availableTripDocuments(saved.documents, tripId), isLoading: false, offline: true }
        : { tripId, documents: [], isLoading: false, error: getDisplayErrorMessage(failure) });
    }
  }, [auth.userId]);

  const loadTrips = useCallback(async (): Promise<Trip | null> => {
    const revision = ++tripRevision.current;
    setTripState({ isLoading: true });
    try {
      const result = getClientTrips(await tripsApi.list());
      if (revision !== tripRevision.current) return null;
      const chosen = selectClientTrip(result, selection.current);
      selection.current = chosen?.tripId ?? null;
      setTrips(result);
      setSelectedTripId(chosen?.tripId ?? null);
      setTripState(initialAsyncState);
      setOfflineMode(false);
      return chosen;
    } catch (failure) {
      if (revision !== tripRevision.current) return null;
      const saved = auth.userId && !permissionFailure(failure) ? await offlineTravel.list(auth.userId).catch(() => []) : [];
      if (revision !== tripRevision.current) return null;
      const result = getClientTrips(saved.map((item) => item.trip));
      if (result.length) {
        const chosen = selectClientTrip(result, selection.current);
        selection.current = chosen?.tripId ?? null;
        setTrips(result);
        setSelectedTripId(chosen?.tripId ?? null);
        setTripState(initialAsyncState);
        setOfflineMode(true);
        return chosen;
      }
      selection.current = null;
      documentRevision.current += 1;
      setTrips([]);
      setSelectedTripId(null);
      setDocumentData({ tripId: "", documents: [], isLoading: false });
      setTripState({ isLoading: false, error: getDisplayErrorMessage(failure) });
      return null;
    }
  }, [auth.userId]);

  useEffect(() => { void loadTrips(); }, [loadTrips]);
  useEffect(() => {
    if (selectedTrip?.tripId) void loadDocuments(selectedTrip.tripId);
    else setDocumentData({ tripId: "", documents: [], isLoading: false });
    return () => { documentRevision.current += 1; };
  }, [loadDocuments, selectedTrip?.tripId]);

  const handleRefresh = async () => {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshing(true);
    const previousId = selection.current;
    try {
      const chosen = await loadTrips();
      if (chosen && chosen.tripId === previousId) await Promise.all([loadDocuments(chosen.tripId), experience.refresh()]);
    } finally {
      refreshLock.current = false;
      setRefreshing(false);
    }
  };

  const refreshRef = useRef(handleRefresh);
  refreshRef.current = handleRefresh;
  useEffect(() => {
    let previous = AppState.currentState;
    const listener = AppState.addEventListener("change", (next) => {
      if (previous !== "active" && next === "active") void refreshRef.current();
      previous = next;
    });
    return () => listener.remove();
  }, []);

  const handleRetryDocuments = () => {
    if (selection.current) void loadDocuments(selection.current);
    else void handleRefresh();
  };

  const handleDownload = async (document: TravelDocument) => {
    if (downloadLock.current || document.tripId !== selection.current || document.status !== "AVAILABLE") return;
    const revision = ++downloadRevision.current;
    const active = () => revision === downloadRevision.current && document.tripId === selection.current
      && ["documents", "details"].includes(navigationRef.current.page);
    downloadLock.current = true;
    setActiveDownloadId(document.documentId);
    try {
      const result = await documentsApi.createDownloadUrl({ tripId: document.tripId, documentId: document.documentId });
      if (!active()) return;
      if (env.demoMode) await offlineTravel.open(result.download.url);
      else await Linking.openURL(result.download.url);
    } catch (failure) {
      if (!active()) return;
      if (auth.userId && !permissionFailure(failure)) {
        const saved = (await offlineTravel.list(auth.userId).catch(() => [])).find((item) => item.trip.tripId === document.tripId);
        const file = saved?.files.find((item) => item.documentId === document.documentId);
        if (file && active()) { try { await offlineTravel.open(file.uri); return; } catch { /* Report the original failure. */ } }
      }
      if (active()) Alert.alert("Não foi possível abrir o documento", getDisplayErrorMessage(failure));
    } finally {
      if (revision === downloadRevision.current) { downloadLock.current = false; setActiveDownloadId(null); }
    }
  };

  const handleSignOut = () => Alert.alert("Sair da conta?", "As cópias offline desta conta serão removidas do aparelho.", [
    { text: "Continuar no app", style: "cancel" },
    { text: "Sair", style: "destructive", onPress: () => void auth.signOut().catch((failure) => Alert.alert("Conta", getDisplayErrorMessage(failure))) }
  ]);
  const handleServicePress = (service: ServiceItem) => {
    if (service.key === "documents") { navigate("documents"); return; }
    if (service.key === "destinations") { navigate("destinations"); return; }
    setSelectedService(service);
    navigate("service");
  };
  const openDetails = (section: TripDetailTab = "services") => {
    setDetailSection(section);
    navigate("details");
  };
  const renderContent = () => {
    if (view === "support") return <SupportScreen onBack={goBack} />;
    if (["details", "service", "destinations"].includes(view) && !selectedTrip) return (
      <ScrollView contentContainerStyle={styles.detailsContent}>
        <ScreenHeader onBack={goBack} title="Suas viagens" />
        <StateCard title="Escolha uma viagem" description="Selecione uma viagem para consultar seus detalhes." actionLabel="Ver minhas viagens" onAction={() => navigate("trips")} />
      </ScrollView>
    );
    if (view === "details" && selectedTrip) return <TripDetailsScreen key={selectedTrip.tripId}
      trip={selectedTrip} scope={auth.userId ?? ""} documents={documents} documentsState={documentsState}
      activeDownloadId={activeDownloadId} onBack={goBack} onDownload={handleDownload} onRetryDocuments={handleRetryDocuments}
      section={detailSection} onSectionChange={setDetailSection} />;
    if (view === "service" && selectedTrip) return <ServiceScreen key={selectedTrip.tripId + ":" + selectedService.key}
      trip={selectedTrip} scope={auth.userId ?? ""} service={selectedService} onBack={goBack} />;
    if (view === "destinations" && selectedTrip) return <TouristDestinationsScreen key={selectedTrip.tripId}
      trip={selectedTrip} scope={auth.userId ?? ""} onBack={goBack} onSupport={() => navigate("support")} />;
    if (view === "trips") return <TripsScreen trips={displayTrips} selectedTripId={selectedTrip?.tripId ?? null}
      tripsState={{ ...tripState, isLoading: tripState.isLoading || refreshing }} onRefresh={handleRefresh} onSelectTrip={selectTrip}
      onOpenDetails={() => openDetails()} onSupport={() => navigate("support")} filter={tripFilter} onFilter={setTripFilter} />;
    if (view === "documents") return <DocumentsScreen documents={documents} documentsState={documentsState}
      activeDownloadId={activeDownloadId} selectedTrip={selectedTrip} trips={displayTrips} tripsState={tripState}
      onSelectTrip={selectTrip} onDownload={handleDownload} onRefresh={handleRetryDocuments} />;
    if (view === "profile") return <ProfileScreen username={auth.username} onSupport={() => navigate("support")} onSignOut={handleSignOut} />;
    return <DashboardHome trip={selectedTrip} trips={displayTrips} documents={documents} documentsState={documentsState}
      tripState={{ ...tripState, isLoading: tripState.isLoading || refreshing }} onSelectTrip={selectTrip} onOpenDetails={() => openDetails()}
      onOpenPreparations={() => openDetails("experience")} onSelectService={handleServicePress}
      onSupport={() => navigate("support")} onRefresh={handleRefresh} />;
  };

  const agency = agencyService.get();
  const offline = offlineMode || (documentData.tripId === selectedTrip?.tripId && documentData.offline) || experience.offline;
  return <TripExperienceProvider value={experience}>
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.dashboardShell}>
      <View style={styles.topBar}>
        <View style={styles.brandHeader}><Image source={/^https:\/\//i.test(agency.logoUrl) ? { uri: agency.logoUrl } : require("../../assets/casa-forte-symbol.png")} resizeMode="contain" style={styles.brandImage} />
          <View style={styles.contextText}><Text style={styles.brandTitle}>{agency.companyName}</Text><Text style={styles.brandCaption}>Sua viagem em boas mãos</Text></View>
        </View>
        <IconButton accessibilityLabel="Abrir atendimento" icon={icons.support} onPress={() => navigate("support")} />
        <IconButton accessibilityLabel="Abrir meu perfil" icon={icons.profile} onPress={() => navigate("profile")} />
      </View>
      {env.demoMode ? <View style={styles.demoBanner}><View style={styles.demoDot} /><Text style={styles.demoText}>Demonstração · Dados fictícios</Text></View> : null}
      {offline ? <View style={styles.offlineBanner}><Text style={styles.offlineBannerText}>Consultando a cópia salva. Atualize quando estiver conectado.</Text>
        <Pressable accessibilityRole="button" onPress={() => void handleRefresh()} style={styles.inlineRetry}><Text style={styles.summaryLink}>Atualizar</Text></Pressable>
      </View> : null}
      <View key={view} style={styles.screenBody}>{renderContent()}</View>
      <BottomNavigation activeView={navigation.tab} onNavigate={navigate} />
    </KeyboardAvoidingView>
  </TripExperienceProvider>;
};

const Root = () => {
  const auth = useAuth();
  const [, updateTheme] = useState(0);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const agency = await agencyService.load();
      if (!active || !/^#[\da-f]{6}$/i.test(agency.primaryColor) || !/^#[\da-f]{6}$/i.test(agency.secondaryColor)) return;
      colors.burgundy = agency.primaryColor; colors.gold = agency.secondaryColor;
      colors.wine = `#${[1, 3, 5].map((offset) => Math.round(parseInt(agency.primaryColor.slice(offset, offset + 2), 16) * 0.68).toString(16).padStart(2, "0")).join("")}`;
      styles = createStyles(); updateTheme((current) => current + 1);
    };
    void refresh(); const interval = setInterval(() => void refresh(), 60_000);
    return () => { active = false; clearInterval(interval); };
  }, []);

  useEffect(() => {
    if (!env.demoMode) void syncAppUpdate();
  }, []);

  if (auth.isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar backgroundColor={colors.beige} barStyle="dark-content" />
        <View style={styles.loadingScreen}>
          <ActivityIndicator color={colors.burgundy} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  if (!auth.isAuthenticated || auth.role !== "CLIENT") {
    return <LoginScreen />;
  }

  return (
    <ClientSafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <Dashboard />
    </ClientSafeAreaView>
  );
};

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AuthProvider>
        <Root />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const createStyles = () => StyleSheet.create({
  secondaryScreen: { flex: 1 },
  secondaryHeader: { paddingHorizontal: 16, paddingTop: 10, backgroundColor: colors.beige },
  homeHeading: { marginBottom: 14, gap: 3 },
  homeCaption: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  brandHeader: { flexDirection: "row", alignItems: "center", flex: 1, gap: 9 },
  brandImage: { width: 34, height: 34 },
  brandTitle: { color: colors.ink, fontSize: 14, fontWeight: "700", lineHeight: 20 },
  brandCaption: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  demoBanner: { minHeight: 26, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 5, backgroundColor: "#F3EBD9" },
  demoDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.gold },
  demoText: { color: "#705B35", fontSize: 10, lineHeight: 15, fontWeight: "500" },
  inlineRetry: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  selectionButton: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 54, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, backgroundColor: colors.cream, borderWidth: 1, borderColor: colors.line },
  selectionCaption: { color: colors.muted, fontSize: 9, fontWeight: "700", letterSpacing: 0.7, lineHeight: 14 },
  selectionAction: { color: colors.burgundy, fontSize: 12, lineHeight: 20, fontWeight: "700" },
  modalOverlay: { flex: 1, backgroundColor: "rgba(22,15,12,0.5)", justifyContent: "center", paddingHorizontal: 20, paddingVertical: 36 },
  selectionSheet: { width: "100%", maxWidth: 560, maxHeight: "85%", alignSelf: "center", backgroundColor: colors.cream, borderRadius: 22, overflow: "hidden" },
  selectionSheetHeader: { flexDirection: "row", alignItems: "center", gap: 12, padding: 18, borderBottomWidth: 1, borderColor: colors.line },
  selectionSheetTitle: { color: colors.ink, fontSize: 20, fontWeight: "700", lineHeight: 28, marginBottom: 4 },
  selectionList: { padding: 12, gap: 8 },
  selectionRow: { minHeight: 92, flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 14 },
  selectionRowActive: { borderColor: colors.burgundy, backgroundColor: colors.soft },
  selectionImage: { width: 48, height: 62, borderRadius: 9 },
  selectionStatus: { fontSize: 11, fontWeight: "600", lineHeight: 18 },
  radioCircle: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  radioCircleActive: { backgroundColor: colors.burgundy, borderColor: colors.burgundy },
  radioCheck: { color: colors.white, fontSize: 14, fontWeight: "700" },
  closeButton: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  closeText: { color: colors.muted, fontSize: 26, lineHeight: 30 },
  heroTopRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" },
  heroStatus: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.95)", paddingVertical: 5, paddingHorizontal: 10, borderRadius: 20 },
  heroStatusText: { color: colors.ink, fontSize: 10, fontWeight: "700", lineHeight: 15 },
  heroDuration: { color: colors.white, fontSize: 12, fontWeight: "600", lineHeight: 18 },
  heroFooter: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, borderTopWidth: 1, borderColor: "rgba(255,255,255,0.3)", paddingTop: 10 },
  heroOrigin: { color: "#FFF4E4", fontSize: 10, lineHeight: 16, flexShrink: 1 },
  heroLink: { color: colors.white, fontSize: 12, fontWeight: "700", lineHeight: 18 },
  tripContext: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.cream, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.line, marginBottom: 14 },
  contextImage: { width: 40, height: 46, borderRadius: 8 },
  contextText: { flex: 1, gap: 2 },
  contextTitle: { color: colors.ink, fontSize: 14, fontWeight: "700", lineHeight: 21 },
  summaryLabel: { color: colors.muted, fontSize: 11, fontWeight: "500", lineHeight: 17 },
  searchField: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, paddingLeft: 14, paddingRight: 4, backgroundColor: colors.cream, borderWidth: 1, borderColor: colors.line, borderRadius: 12, marginBottom: 16 },
  searchInput: { flex: 1, minHeight: 46, color: colors.ink, fontSize: 13, lineHeight: 20, paddingVertical: 10 },
  safeArea: { backgroundColor: colors.beige, flex: 1 },
  loadingScreen: {
    alignItems: "center",
    backgroundColor: colors.beige,
    flex: 1,
    justifyContent: "center"
  },
  dashboardShell: { backgroundColor: colors.beige, flex: 1, width: "100%", maxWidth: 900, alignSelf: "center" },
  screenBody: { flex: 1, minHeight: 0 },
  serviceIconWrap: { width: 34, height: 34, borderRadius: 11, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" },
  summaryHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  summaryIcon: { width: 16, height: 16, tintColor: colors.burgundy },
  summaryLink: { color: colors.burgundy, fontSize: 12, fontWeight: "700", lineHeight: 20 },
  preparationCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.cream, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 14, marginBottom: 16 },
  preparationText: { flex: 1, gap: 6 },
  preparationTitle: { color: colors.ink, fontSize: 14, fontWeight: "700", lineHeight: 21 },
  preparationArrow: { color: colors.burgundy, fontSize: 24 },
  tripFilters: { flexDirection: "row", flexWrap: "wrap", gap: 5, backgroundColor: colors.soft, borderRadius: 13, padding: 4, marginBottom: 16 },
  tripFilter: { flex: 1, flexBasis: 120, paddingHorizontal: 10, paddingVertical: 10, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  tripFilterActive: { backgroundColor: colors.burgundy },
  tripFilterText: { color: colors.muted, fontSize: 13, fontWeight: "700", lineHeight: 20, textAlign: "center" },
  tripFilterTextActive: { color: colors.white },
  documentFileName: { color: colors.ink, fontSize: 13, fontWeight: "600", lineHeight: 20, marginVertical: 3 },
  homeTitle: { color: colors.ink, fontSize: 22, fontWeight: "700", lineHeight: 29 },
  screenSubtitle: { color: colors.muted, fontSize: 13, lineHeight: 21, marginBottom: 16 },
  sectionEyebrow: { color: colors.muted, fontSize: 10, fontWeight: "800", letterSpacing: 1, lineHeight: 16 },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: "700", lineHeight: 24, marginBottom: 10 },
  tripSelector: { marginBottom: 12 },
  tripChoices: { gap: 8, paddingRight: 12 },
  tripChoice: { borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.cream, paddingHorizontal: 16, paddingVertical: 12, minHeight: 48, maxWidth: 300, gap: 4 },
  tripChoiceActive: { backgroundColor: colors.burgundy, borderColor: colors.burgundy },
  tripChoiceText: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  tripChoiceDate: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  tripChoiceTextActive: { color: colors.white },
  selectionTitle: { color: colors.ink, fontSize: 14, fontWeight: "700", lineHeight: 21 },
  overviewButton: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.burgundy, borderRadius: 14, marginBottom: 18 },
  overviewButtonText: { color: colors.white, fontSize: 14, fontWeight: "700", flexShrink: 1 },
  travelSummary: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 18 },
  summaryItem: { flex: 1, flexBasis: 140, minHeight: 100, backgroundColor: colors.cream, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 12, gap: 5 },
  summaryValue: { color: colors.ink, fontSize: 15, fontWeight: "700", lineHeight: 21 },
  summaryCaption: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  detailTabs: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 16 },
  detailTab: { flexGrow: 1, flexBasis: 128, minHeight: 44, paddingHorizontal: 10, paddingVertical: 10, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: colors.line, borderRadius: 10, backgroundColor: colors.cream },
  detailTabActive: { backgroundColor: colors.burgundy, borderColor: colors.burgundy },
  detailTabText: { color: colors.muted, fontSize: 12, lineHeight: 18, fontWeight: "600", textAlign: "center" },
  offlineBanner: { backgroundColor: "#F3EBD9", paddingHorizontal: 16, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  offlineBannerText: { color: colors.ink, fontSize: 12, lineHeight: 18, flex: 1 },
  dashboardContent: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 24 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.cream, borderBottomWidth: 1, borderColor: colors.line },
  userHeader: {
    alignItems: "center",
    flex: 1,
    paddingHorizontal: 12
  },
  helloText: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 24
  },
  iconButton: { width: 42, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: colors.soft },
  iconButtonImage: { width: 21, height: 21, tintColor: colors.burgundy },
  smallCaption: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
    marginBottom: 9,
    marginTop: 4
  },
  screenTitle: { color: colors.ink, fontSize: 23, fontWeight: "700", lineHeight: 31, marginBottom: 5 },
  tripHero: { borderRadius: 18, overflow: "hidden", marginBottom: 12 },
  tripHeroImageWrap: { minHeight: 196, padding: 16, justifyContent: "space-between", gap: 18 },
  tripHeroImage: { borderRadius: 18 },
  tripHeroShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(16,14,11,0.44)" },
  tripHeroInfo: {
    flexDirection: "row",
    justifyContent: "space-between"
  },
  tripHeroText: {
    flex: 1,
    paddingRight: 8
  },
  tripHeroKicker: { color: "#FFF4E4", fontSize: 11, lineHeight: 17, fontWeight: "500" },
  tripHeroTitle: { color: colors.white, fontSize: 25, fontWeight: "700", lineHeight: 32, marginTop: 2 },
  tripHeroDate: { color: colors.white, fontSize: 12, lineHeight: 18, marginTop: 4 },
  daysPill: {
    alignSelf: "flex-start",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.78)",
    borderRadius: 14,
    minWidth: 58,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  daysPillNumber: {
    color: colors.burgundy,
    fontSize: 19,
    fontWeight: "900",
    lineHeight: 22
  },
  daysPillText: {
    color: colors.ink,
    fontSize: 10,
    fontWeight: "900",
    lineHeight: 13
  },
  statusPill: {
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.92)",
    borderRadius: 24,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "space-between",
    minHeight: 42,
    paddingHorizontal: 14
  },
  statusPillLabel: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "600"
  },
  statusValueWrap: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7
  },
  statusPillValue: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "700"
  },
  statusDot: {
    borderRadius: 5,
    height: 9,
    width: 9
  },
  stateCard: { alignItems: "center", backgroundColor: colors.cream, borderColor: colors.line, borderRadius: 16, borderWidth: 1, marginBottom: 14, paddingHorizontal: 20, paddingVertical: 22 },
  stateIconWrap: { alignItems: "center", backgroundColor: colors.soft, borderRadius: 18, height: 44, width: 44, justifyContent: "center", marginBottom: 12 },
  stateIconWrapError: {
    backgroundColor: "#F8EDEA"
  },
  stateIcon: { width: 22, height: 22, tintColor: colors.burgundy },
  stateIconError: {
    tintColor: colors.danger
  },
  stateTitle: { color: colors.ink, fontSize: 17, fontWeight: "700", lineHeight: 25, textAlign: "center" },
  stateDescription: { color: colors.muted, fontSize: 13, lineHeight: 21, marginTop: 8, textAlign: "center" },
  stateAction: { alignItems: "center", justifyContent: "center", backgroundColor: colors.burgundy, borderRadius: 12, marginTop: 16, minHeight: 46, paddingHorizontal: 16 },
  stateActionText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: "700"
  },
  loadingInline: {
    alignItems: "center",
    backgroundColor: colors.cream,
    borderColor: colors.line,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    marginBottom: 18,
    minHeight: 72,
    paddingHorizontal: 18
  },
  loadingInlineText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "500"
  },
  serviceGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "space-between", marginBottom: 16 },
  serviceCard: { width: "31.6%", minHeight: 86, alignItems: "center", justifyContent: "center", backgroundColor: colors.cream, borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 6, paddingVertical: 12 },
  serviceIconImage: { width: 21, height: 21, tintColor: colors.burgundy },
  serviceLabel: { color: colors.ink, fontSize: 12, fontWeight: "600", lineHeight: 18, marginTop: 6, textAlign: "center" },
  helpCard: { alignItems: "center", backgroundColor: colors.burgundy, borderRadius: 16, flexDirection: "row", justifyContent: "space-between", marginBottom: 4, padding: 16 },
  helpTextBlock: {
    flex: 1,
    paddingRight: 12
  },
  helpTitle: { color: colors.white, fontSize: 15, fontWeight: "700", lineHeight: 22 },
  helpSubtitle: { color: "#F4E7D6", fontSize: 12, lineHeight: 19, marginTop: 3 },
  helpButton: { minHeight: 44, justifyContent: "center", marginTop: 10, alignSelf: "flex-start" },
  helpButtonText: { color: colors.white, fontSize: 13, fontWeight: "700", lineHeight: 20 },
  whatsCircle: { width: 42, height: 42, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  whatsIconImage: { width: 24, height: 24, tintColor: colors.white },
  bottomNav: { alignItems: "center", backgroundColor: colors.cream, borderTopWidth: 1, borderColor: colors.line, flexDirection: "row", justifyContent: "space-around", minHeight: bottomNavHeight, paddingHorizontal: 8, paddingVertical: 3 },
  bottomNavItem: { alignItems: "center", flex: 1, justifyContent: "center", minHeight: 54, paddingVertical: 6, paddingHorizontal: 2, borderRadius: 12 },
  bottomNavItemActive: { backgroundColor: colors.soft },
  bottomIconImage: { width: 20, height: 20, tintColor: colors.muted, opacity: 0.75 },
  bottomIconImageActive: {
    opacity: 1,
    tintColor: colors.burgundy
  },
  bottomLabel: { color: colors.muted, fontSize: 10, fontWeight: "500", lineHeight: 15, marginTop: 3, textAlign: "center" },
  bottomLabelActive: {
    color: colors.burgundy,
    fontWeight: "700"
  },
  detailsContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  detailsHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 },
  backButton: { minWidth: 64, minHeight: 44, justifyContent: "center", paddingHorizontal: 10, backgroundColor: colors.cream, borderRadius: 12, borderWidth: 1, borderColor: colors.line },
  backButtonText: { color: colors.burgundy, fontSize: 13, fontWeight: "700", lineHeight: 20 },
  detailsHeaderTitle: { flex: 1, color: colors.ink, fontSize: 19, fontWeight: "700", lineHeight: 27 },
  detailCard: { backgroundColor: colors.cream, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 16, marginBottom: 14 },
  detailCardTitle: { color: colors.ink, fontSize: 17, fontWeight: "700", lineHeight: 25, marginBottom: 8 },
  destinationIntro: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21
  },
  destinationCard: {
    backgroundColor: colors.cream,
    borderColor: colors.line,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 14,
    padding: 18
  },
  destinationHeading: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    marginBottom: 16
  },
  destinationNumber: {
    alignItems: "center",
    backgroundColor: colors.burgundy,
    borderRadius: 18,
    height: 36,
    justifyContent: "center",
    width: 36
  },
  destinationNumberText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: "700"
  },
  destinationName: {
    color: colors.ink,
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24
  },
  destinationCoordinates: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10
  },
  destinationMapButton: {
    alignItems: "center",
    backgroundColor: colors.burgundy,
    borderRadius: 14,
    justifyContent: "center",
    marginTop: 16,
    minHeight: 48
  },
  destinationMapButtonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: "700"
  },
  detailRow: { gap: 3, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line },
  detailLabel: { color: colors.muted, fontSize: 11, lineHeight: 17, fontWeight: "500" },
  detailValue: { color: colors.ink, fontSize: 14, lineHeight: 22, fontWeight: "500" },
  documentHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between"
  },
  documentFallback: {
    marginTop: 2
  },
  documentSectionTitle: { color: colors.ink, fontSize: 15, fontWeight: "700", lineHeight: 22, marginBottom: 10 },
  documentSectionSpacing: {
    marginTop: 8
  },
  documentRow: { alignItems: "center", backgroundColor: colors.cream, borderWidth: 1, borderColor: colors.line, borderRadius: 14, flexDirection: "row", gap: 12, marginBottom: 10, padding: 14, minHeight: 78 },
  documentText: {
    flex: 1
  },
  documentAction: { color: colors.burgundy, fontSize: 12, lineHeight: 20, fontWeight: "700" },
  listCard: { backgroundColor: colors.cream, borderColor: colors.line, borderWidth: 1, borderRadius: 16, marginBottom: 12, padding: 14 },
  listCardActive: { borderColor: colors.burgundy, borderWidth: 1 },
  listCardHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between"
  },
  listThumbnail: { width: 48, height: 62, borderRadius: 9, backgroundColor: colors.soft },
  listCardFooter: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 12 },
  listOpenText: { color: colors.burgundy, fontSize: 12, fontWeight: "700", lineHeight: 20 },
  listTextBlock: {
    flex: 1
  },
  listTitle: { color: colors.ink, fontSize: 17, fontWeight: "700", lineHeight: 24 },
  listSubtitle: { color: colors.muted, fontSize: 12, lineHeight: 19, marginTop: 3 },
  listDaysPill: {
    alignItems: "center",
    backgroundColor: "rgba(77, 12, 11, 0.08)",
    borderColor: colors.line,
    borderRadius: 12,
    borderWidth: 1,
    minWidth: 54,
    paddingHorizontal: 8,
    paddingVertical: 6
  },
  listDaysNumber: {
    color: colors.burgundy,
    fontSize: 18,
    fontWeight: "900",
    lineHeight: 21
  },
  listDaysText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 16
  },
  listStatus: {
    color: colors.burgundy,
    fontSize: 12,
    fontWeight: "900",
    lineHeight: 17
  },
  profileCard: { backgroundColor: colors.cream, borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 20, alignItems: "center", gap: 8, marginTop: 12, marginBottom: 16 },
  avatarCircle: { width: 60, height: 60, borderRadius: 20, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.burgundy, fontSize: 24, fontWeight: "700" },
  profileName: { color: colors.ink, fontSize: 19, lineHeight: 27, fontWeight: "700", textAlign: "center" },
  profileEmail: { color: colors.muted, fontSize: 13, lineHeight: 20, textAlign: "center" },
  profileAction: { minHeight: 52, padding: 14, gap: 4, borderRadius: 13, backgroundColor: colors.cream, borderWidth: 1, borderColor: colors.line, marginBottom: 10 },
  profileActionText: { color: colors.burgundy, fontSize: 14, lineHeight: 22, fontWeight: "600" },
  signOutButton: { minHeight: 48, padding: 14, justifyContent: "center", alignItems: "center", borderRadius: 13, borderWidth: 1, borderColor: colors.line, marginTop: 10 },
  signOutButtonText: { color: colors.danger, fontSize: 14, lineHeight: 22, fontWeight: "600" },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }]
  }
});

let styles = createStyles();
