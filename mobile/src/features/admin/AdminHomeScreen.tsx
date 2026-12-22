import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Image,
  ImageBackground,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View
} from "react-native";
import type { Trip, TripStatus } from "@features/trips/types";
import { getDisplayErrorMessage } from "@shared/errors";
import { adminApi, tripStatusOptions, type AdminClient, type AdminTripInput } from "./adminApi";
import { getUpcomingTrips, matchesSearch } from "./adminCrm";
import { ClientForm, TripForm } from "./AdminCrmForms";
import { Avatar, BackButton, Button, Chip, ClientBadge, ClientCard, EmptyState, Feedback, icons, SearchInput, TripCard } from "./AdminCrmUi";
import { colors, styles } from "./adminCrmStyles";

const tabs = [
  { id: "home", label: "Visão geral" },
  { id: "clients", label: "Clientes" },
  { id: "trips", label: "Viagens" }
] as const;
const symbol = require("../../../assets/casa-forte-symbol.png");
const cover = require("../../../assets/destinations/lisbon.jpg");

type Tab = typeof tabs[number]["id"];
type Editor = { type: "client" } | { type: "trip"; trip?: Trip; presetClient?: AdminClient };
type Operation = "refresh" | "save" | "invite";
type CrmData = { clients: AdminClient[]; trips: Trip[] };
type AccountScreenProps = { username?: string; onSignOut: () => void };
const emptyData: CrmData = { clients: [], trips: [] };

export const AdminHomeScreen = ({ username, onSignOut }: AccountScreenProps) => {
  const [tab, setTab] = useState<Tab>("home");
  const [selectedClientId, setSelectedClientId] = useState<string>();
  const [editor, setEditor] = useState<Editor>();
  const [data, setData] = useState<CrmData>();
  const [operation, setOperation] = useState<Operation>();
  const operationRef = useRef<Operation | undefined>(undefined);
  const [loadError, setLoadError] = useState("");
  const [feedback, setFeedback] = useState<{ message: string; success: boolean }>();
  const [clientQuery, setClientQuery] = useState("");
  const [tripQuery, setTripQuery] = useState("");
  const [status, setStatus] = useState<TripStatus>();
  const { clients, trips } = data ?? emptyData;

  const run = useCallback(async (next: Operation, action: () => Promise<void>) => {
    if (operationRef.current) return;
    operationRef.current = next;
    setOperation(next);
    try {
      await action();
    } finally {
      operationRef.current = undefined;
      setOperation(undefined);
    }
  }, []);

  const refresh = useCallback(() => run("refresh", async () => {
    setLoadError("");
    try {
      const [nextClients, nextTrips] = await Promise.all([adminApi.listClients(), adminApi.listTrips()]);
      setData({ clients: nextClients, trips: nextTrips });
    } catch (error) {
      setLoadError(getDisplayErrorMessage(error, { fallback: "Não foi possível carregar clientes e viagens." }));
    }
  }), [run]);

  useEffect(() => { void refresh(); }, [refresh]);

  const closePage = useCallback(() => {
    if (operationRef.current === "save" || operationRef.current === "invite") return;
    if (editor) setEditor(undefined);
    else if (selectedClientId) setSelectedClientId(undefined);
    else setTab("home");
    setFeedback(undefined);
  }, [editor, selectedClientId]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!editor && !selectedClientId && tab === "home") return false;
      closePage();
      return true;
    });
    return () => subscription.remove();
  }, [closePage, editor, selectedClientId, tab]);

  const clientById = useMemo(() => new Map(clients.map((client) => [client.clientId, client])), [clients]);
  const tripsByClient = useMemo(() => {
    const grouped = new Map<string, Trip[]>();
    const newestFirst = [...trips].sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""));
    for (const trip of newestFirst) {
      const clientTrips = grouped.get(trip.clientId) ?? [];
      clientTrips.push(trip);
      grouped.set(trip.clientId, clientTrips);
    }
    return grouped;
  }, [trips]);

  const visibleClients = useMemo(() => clients
    .filter((client) => matchesSearch(clientQuery, client.username, client.email))
    .sort((a, b) => a.username.localeCompare(b.username, "pt-BR")), [clients, clientQuery]);
  const visibleTrips = useMemo(() => trips
    .filter((trip) => (!status || trip.status === status) &&
      matchesSearch(tripQuery, trip.title, trip.destination, clientById.get(trip.clientId)?.username ?? trip.clientName))
    .sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? "")), [trips, status, tripQuery, clientById]);
  const upcomingTrips = useMemo(() => getUpcomingTrips(trips).slice(0, 3), [trips]);

  const saveClient = (input: Parameters<typeof adminApi.createClient>[0]) => run("save", async () => {
    const client = await adminApi.createClient(input);
    setData((current) => ({
      ...(current ?? emptyData),
      clients: [client, ...(current?.clients ?? []).filter(({ clientId }) => clientId !== client.clientId)]
    }));
    setTab("clients");
    setSelectedClientId(client.clientId);
    setEditor(undefined);
    setClientQuery("");
    setFeedback({ message: "Cliente cadastrado. Convite de acesso enviado por e-mail.", success: true });
  });

  const saveTrip = (input: AdminTripInput) => run("save", async () => {
    const trip = await adminApi.saveTrip(input);
    setData((current) => ({
      ...(current ?? emptyData),
      trips: [trip, ...(current?.trips ?? []).filter(({ tripId }) => tripId !== trip.tripId)]
    }));
    if (!selectedClientId) {
      setTab("trips");
      setTripQuery("");
      setStatus(undefined);
    }
    setEditor(undefined);
    setFeedback({ message: input.tripId ? "Viagem atualizada." : "Viagem cadastrada.", success: true });
  });

  const resendInvite = (client: AdminClient) => run("invite", async () => {
    setFeedback(undefined);
    try {
      await adminApi.resendActivationEmail(client.userId);
      setFeedback({ message: `Convite reenviado para ${client.email}.`, success: true });
    } catch (error) {
      setFeedback({ message: getDisplayErrorMessage(error, { fallback: "Não foi possível reenviar o convite." }), success: false });
    }
  });

  const openEditor = (next: Editor) => {
    setFeedback(undefined);
    setEditor(next);
  };

  const selectedClient = selectedClientId ? clientById.get(selectedClientId) : undefined;
  const isRefreshing = operation === "refresh";
  const isSaving = operation === "save";
  const isInviting = operation === "invite";
  const loading = !data && !loadError;
  const actionsDisabled = !data || Boolean(operation);
  const showBack = Boolean(editor || selectedClientId);
  const heading = editor?.type === "client" ? "Novo cliente" : editor?.type === "trip"
    ? (editor.trip ? "Editar viagem" : "Nova viagem")
    : "Ficha do cliente";

  const messages = (
    <>
      {loadError && !editor ? <Feedback message={loadError} onRetry={() => void refresh()} /> : null}
      {feedback ? <Feedback message={feedback.message} success={feedback.success} /> : null}
    </>
  );

  const renderTrip = (trip: Trip, showClient: boolean) => (
    <TripCard
      key={trip.tripId}
      trip={trip}
      clientName={showClient ? clientById.get(trip.clientId)?.username ?? trip.clientName : undefined}
      onPress={() => openEditor({ type: "trip", trip })}
    />
  );

  const renderContent = () => {
    if (editor) {
      return (
        <ScrollView key={editor.type} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[styles.frame, styles.content]}>
          {editor.type === "client" ? (
            <ClientForm onSave={saveClient} onCancel={closePage} busy={isSaving} disabled={actionsDisabled} />
          ) : (
            <TripForm
              clients={clients}
              existing={editor.trip}
              presetClient={editor.presetClient}
              onSave={saveTrip}
              onCancel={closePage}
              onAddClient={() => openEditor({ type: "client" })}
              busy={isSaving}
              disabled={actionsDisabled}
            />
          )}
        </ScrollView>
      );
    }

    if (selectedClientId) {
      const clientTrips = tripsByClient.get(selectedClientId) ?? [];
      return (
        <FlatList
          key={selectedClientId}
          data={clientTrips}
          keyExtractor={({ tripId }) => tripId}
          renderItem={({ item }) => renderTrip(item, false)}
          onRefresh={() => void refresh()}
          refreshing={isRefreshing}
          contentContainerStyle={[styles.frame, styles.content]}
          ListHeaderComponent={
            <>
              {messages}
              {selectedClient ? (
                <View style={styles.box}>
                  <View style={styles.row}>
                    <Avatar name={selectedClient.username} />
                    <View style={styles.grow}>
                      <Text accessibilityRole="header" style={styles.sectionTitle}>{selectedClient.username}</Text>
                      {selectedClient.email ? <Text style={styles.caption}>{selectedClient.email}</Text> : null}
                    </View>
                  </View>
                  <ClientBadge client={selectedClient} />
                  {selectedClient.active && selectedClient.passwordSetupRequired ? (
                    <Button label="Reenviar convite" variant="secondary" disabled={Boolean(operation)} busy={isInviting} onPress={() => void resendInvite(selectedClient)} />
                  ) : null}
                </View>
              ) : <EmptyState label="Cliente indisponível." />}
              <View style={styles.sectionHeading}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>Histórico de viagens</Text>
                {selectedClient?.active ? (
                  <Button label="+ Nova viagem" disabled={actionsDisabled} onPress={() => openEditor({ type: "trip", presetClient: selectedClient })} />
                ) : null}
              </View>
            </>
          }
          ListEmptyComponent={<EmptyState label="Este cliente ainda não tem viagens cadastradas." />}
        />
      );
    }

    if (tab === "clients") {
      return (
        <FlatList
          key="clients"
          data={visibleClients}
          keyExtractor={({ clientId }) => clientId}
          onRefresh={() => void refresh()}
          refreshing={isRefreshing}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={[styles.frame, styles.content]}
          ListHeaderComponent={
            <>
              {messages}
              <View style={styles.sectionHeading}>
                <Text accessibilityRole="header" style={styles.pageTitle}>Clientes</Text>
                <Button label="+ Novo cliente" disabled={actionsDisabled} onPress={() => openEditor({ type: "client" })} />
              </View>
              <SearchInput label="Buscar por nome ou e-mail" value={clientQuery} onChange={setClientQuery} />
            </>
          }
          renderItem={({ item }) => (
            <ClientCard
              client={item}
              tripCount={tripsByClient.get(item.clientId)?.length ?? 0}
              onPress={() => { setFeedback(undefined); setSelectedClientId(item.clientId); }}
            />
          )}
          ListEmptyComponent={data ? <EmptyState label={clientQuery.trim() ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado."} /> : null}
        />
      );
    }

    if (tab === "trips") {
      return (
        <FlatList
          key="trips"
          data={visibleTrips}
          keyExtractor={({ tripId }) => tripId}
          onRefresh={() => void refresh()}
          refreshing={isRefreshing}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={[styles.frame, styles.content]}
          ListHeaderComponent={
            <>
              {messages}
              <View style={styles.sectionHeading}>
                <Text accessibilityRole="header" style={styles.pageTitle}>Viagens</Text>
                <Button label="+ Nova viagem" disabled={actionsDisabled} onPress={() => openEditor({ type: "trip" })} />
              </View>
              <SearchInput label="Buscar por viagem, destino ou cliente" value={tripQuery} onChange={setTripQuery} />
              <View style={styles.chips}>
                <Chip label="Todas" selected={!status} onPress={() => setStatus(undefined)} />
                {tripStatusOptions.map((option) => (
                  <Chip key={option.value} label={option.label} selected={status === option.value} onPress={() => setStatus(option.value)} />
                ))}
              </View>
            </>
          }
          renderItem={({ item }) => renderTrip(item, true)}
          ListEmptyComponent={data ? <EmptyState label={status || tripQuery.trim() ? "Nenhuma viagem encontrada." : "Nenhuma viagem cadastrada."} /> : null}
        />
      );
    }

    const firstName = username && !username.includes("@") ? username.trim().split(/\s+/)[0] : "";
    const stats = [
      { value: clients.length, label: "Clientes" },
      { value: trips.filter((trip) => trip.status === "CONFIRMED").length, label: "Confirmadas" },
      { value: trips.filter((trip) => trip.status === "IN_PROGRESS").length, label: "Em viagem" }
    ];
    return (
      <ScrollView
        key="home"
        contentContainerStyle={[styles.frame, styles.content]}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void refresh()} tintColor={colors.brand} />}
      >
        {messages}
        <ImageBackground source={cover} style={styles.hero} resizeMode="cover">
          <View style={styles.heroBody}>
            <Text accessibilityRole="header" style={styles.heroTitle}>{firstName ? `Olá, ${firstName}` : "Visão geral"}</Text>
            <Button label="+ Novo cliente" variant="gold" disabled={actionsDisabled} onPress={() => openEditor({ type: "client" })} />
          </View>
        </ImageBackground>
        <View style={styles.stats}>
          {stats.map(({ value, label }) => (
            <View key={label} style={styles.stat}>
              <Text style={styles.statValue}>{data ? value : "—"}</Text>
              <Text style={styles.statLabel}>{label}</Text>
            </View>
          ))}
        </View>
        <View style={styles.sectionHeading}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Próximas saídas</Text>
          <Button label="+ Nova viagem" variant="secondary" disabled={actionsDisabled} onPress={() => openEditor({ type: "trip" })} />
        </View>
        {loading ? <ActivityIndicator accessibilityLabel="Carregando dados do CRM" color={colors.brand} /> : null}
        {data && upcomingTrips.length === 0 ? <EmptyState label="Nenhuma saída prevista." /> : null}
        {upcomingTrips.map((trip) => renderTrip(trip, true))}
      </ScrollView>
    );
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={[styles.headerRow, styles.frame]}>
          {showBack ? <BackButton onPress={closePage} disabled={isSaving || isInviting} /> : (
            <View style={styles.brandTile}><Image source={symbol} style={styles.logo} resizeMode="contain" /></View>
          )}
          <View style={styles.headerContent}>
            <Text style={styles.headerCaption}>Casa Forte Turismo</Text>
            <Text accessibilityRole="header" style={styles.headerTitle}>{showBack ? heading : "CRM de viagens"}</Text>
          </View>
          {!showBack ? (
            <Button label="Sair" variant="secondary" onPress={() => Alert.alert("Sair do CRM", "Deseja encerrar a sessão?", [
              { text: "Cancelar", style: "cancel" },
              { text: "Sair", style: "destructive", onPress: onSignOut }
            ])} />
          ) : null}
        </View>
      </View>
      <View style={styles.scroll}>{renderContent()}</View>
      {!showBack ? (
        <View accessibilityRole="tablist" style={styles.nav}>
          <View style={[styles.navRow, styles.frame]}>
            {tabs.map(({ id, label }) => (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === id }}
                onPress={() => { setTab(id); setFeedback(undefined); }}
                style={styles.navItem}
              >
                <View style={[styles.navIcon, tab === id && styles.navIconActive]}>
                  <Image source={icons[id]} style={styles.icon} />
                </View>
                <Text style={[styles.navText, tab === id && styles.navTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
};

export const SellerAccessScreen = ({ username, onSignOut }: AccountScreenProps) => (
  <View style={styles.screen}>
    <View style={styles.header}>
      <View style={[styles.headerRow, styles.frame]}>
        <View style={styles.headerContent}>
          <Text style={styles.headerCaption}>Casa Forte Turismo</Text>
          <Text style={styles.headerTitle}>Olá, {username?.trim() || "vendedor"}</Text>
        </View>
      </View>
    </View>
    <View style={[styles.frame, styles.content]}>
      <View style={styles.box}>
        <Text style={styles.sectionTitle}>Use o painel web</Text>
        <Text style={styles.caption}>O app mobile está disponível para clientes e administradores. Vendedores devem acessar suas viagens pelo painel web.</Text>
        <Button label="Sair" onPress={onSignOut} />
      </View>
    </View>
  </View>
);
